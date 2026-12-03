import mqtt from 'mqtt';
import { EventEmitter } from 'events';
import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

// Format YYYY-MM-DD in Asia/Bangkok (UTC+7) timezone
export function getBangkokDate(timestamp = Date.now()) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(new Date(timestamp));
}

// Get hour (0-23) in Asia/Bangkok (UTC+7) timezone
export function getBangkokHour(timestamp = Date.now()) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Bangkok',
    hour: 'numeric',
    hour12: false,
  });
  const hourNum = Number(formatter.format(new Date(timestamp)));
  return hourNum === 24 ? 0 : hourNum;
}

// Parse epoch ms or ISO-8601 timestamp string safely
export function parseTimestampMs(rawTimestamp, fallbackMs = Date.now()) {
  if (typeof rawTimestamp === 'number' && Number.isFinite(rawTimestamp)) {
    return rawTimestamp;
  }
  if (typeof rawTimestamp === 'string' && rawTimestamp.trim()) {
    const parsed = Date.parse(rawTimestamp.trim());
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return fallbackMs;
}

// Normalize movement payload excluding IDLE/PARKED per UI specification
export function normalizeMovement(rawMovement, gpsFix, speed) {
  if (gpsFix === false || rawMovement === 'NO_GPS') {
    return 'NO_GPS';
  }
  if (rawMovement === 'MOVING') {
    return 'MOVING';
  }
  if (rawMovement === 'UNKNOWN' || rawMovement === 'IDLE' || rawMovement === 'PARKED') {
    return 'UNKNOWN';
  }
  if (typeof rawMovement === 'string' && rawMovement.trim()) {
    return rawMovement.trim().toUpperCase();
  }
  return speed > 2 ? 'MOVING' : 'UNKNOWN';
}

function mergeHourlyMaps(baseMap = {}, deltaMap = {}) {
  const merged = {};
  for (const [h, dist] of Object.entries(baseMap || {})) {
    const val = Number(dist) || 0;
    if (val > 0) merged[h] = Math.round(val * 100) / 100;
  }
  for (const [h, dist] of Object.entries(deltaMap || {})) {
    const val = Number(dist) || 0;
    if (val > 0) {
      merged[h] = Math.round(((merged[h] || 0) + val) * 100) / 100;
    }
  }
  return merged;
}

// Haversine formula for distance between GPS coordinates in kilometers
export function haversineDistance(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 6371 * 2 * Math.atan2(Math.sqrt(Math.min(1, Math.max(0, a))), Math.sqrt(1 - Math.min(1, Math.max(0, a))));
}

export function startWorker(options = {}) {
  const primaryBroker = options.broker || process.env.MQTT_BROKER || process.env.VITE_MQTT_BROKER_URL || 'mqtt://iot.pharmacy.cmu.ac.th:1883';
  const TOPIC = options.topic || process.env.VITE_MQTT_TOPIC || process.env.MQTT_TOPIC || 'VehicleTracking/Vehicle/+';
  const USERNAME = options.username || process.env.VITE_MQTT_USERNAME || process.env.MQTT_USERNAME || 'pharmacy';
  const PASSWORD = options.password || process.env.VITE_MQTT_PASSWORD || process.env.MQTT_PASSWORD || 'pharmacy';
  const SUPABASE_URL = options.supabaseUrl || process.env.SUPABASE_URL;
  const SUPABASE_KEY = options.supabaseKey || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;

  // Build candidate brokers list for automatic transport/port failover (Faculty broker prioritized)
  const pharmacyTcp = 'mqtt://iot.pharmacy.cmu.ac.th:1883';
  const pharmacyWss = 'wss://iot.pharmacy.cmu.ac.th:8083/mqtt';
  const hivemqMqtts = 'mqtts://65f2ec1d516f46368f91e15a90eb91a1.s1.eu.hivemq.cloud:8883';
  const hivemqWss = 'wss://65f2ec1d516f46368f91e15a90eb91a1.s1.eu.hivemq.cloud:8884/mqtt';
  const candidateBrokers = [];
  if (primaryBroker) candidateBrokers.push(primaryBroker);
  if (!candidateBrokers.includes(pharmacyTcp)) candidateBrokers.push(pharmacyTcp);
  if (!candidateBrokers.includes(pharmacyWss)) candidateBrokers.push(pharmacyWss);
  if (!candidateBrokers.includes(hivemqMqtts)) candidateBrokers.push(hivemqMqtts);
  if (!candidateBrokers.includes(hivemqWss)) candidateBrokers.push(hivemqWss);
  if (!candidateBrokers.includes('wss://broker.emqx.io:8084/mqtt')) {
    candidateBrokers.push('wss://broker.emqx.io:8084/mqtt');
  }

  let supabase = null;
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    console.warn('[Worker Warning] SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY not fully provided.');
    console.warn('[Worker Warning] Running in in-memory simulation/telemetry pass-through mode without database persistence.');
  } else {
    supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: false },
    });
  }

  // In-memory state tracking per vehicle
  const emitter = new EventEmitter();
  const latestTelemetryMap = new Map();
  const vehicleState = new Map();
  const registeredVehicles = new Set();
  let totalPacketsReceived = 0;
  let connectionStatus = 'connecting';
  let activeBroker = null;
  let lastErrorMessage = null;
  let lastErrorTime = null;
  const brokerErrors = {};
  let currentBrokerIndex = 0;
  let failoverTimer = null;
  let client = null;
  let isShuttingDown = false;

  function connectToBroker(index = 0) {
    if (isShuttingDown) return;
    currentBrokerIndex = index % candidateBrokers.length;
    const brokerUrl = candidateBrokers[currentBrokerIndex];
    const isHiveMQ = brokerUrl.includes('hivemq.cloud');
    const isPharmacy = brokerUrl.includes('pharmacy.cmu.ac.th');

    let username = USERNAME;
    let password = PASSWORD;

    if (isHiveMQ) {
      username = process.env.HIVEMQ_USERNAME || (USERNAME && USERNAME !== 'pharmacy' ? USERNAME : process.env.MQTT_USERNAME);
      password = process.env.HIVEMQ_PASSWORD || (PASSWORD && PASSWORD !== 'pharmacy' ? PASSWORD : process.env.MQTT_PASSWORD);
    } else if (isPharmacy) {
      username = USERNAME || 'pharmacy';
      password = PASSWORD || 'pharmacy';
    }

    console.log(`[Worker] Connecting to MQTT broker (${currentBrokerIndex + 1}/${candidateBrokers.length}): ${brokerUrl}...`);
    connectionStatus = 'connecting';

    try {
      client = mqtt.connect(brokerUrl, {
        clientId: `shuttle_ingest_worker_${Math.random().toString(16).slice(2, 8)}`,
        connectTimeout: 8000,
        reconnectPeriod: 5000,
        rejectUnauthorized: false, // In case of expired/self-signed SSL certificates on campus brokers
        ...(username ? { username } : {}),
        ...(password ? { password } : {}),
      });
    } catch (e) {
      console.error(`[Worker] Failed to initialize MQTT client for ${brokerUrl}:`, e.message);
      lastErrorMessage = e.message;
      lastErrorTime = new Date().toISOString();
      tryNextBroker();
      return;
    }

    let hasConnected = false;
    clearTimeout(failoverTimer);
    failoverTimer = setTimeout(() => {
      if (!hasConnected && !isShuttingDown) {
        brokerErrors[brokerUrl] = 'Connection timed out after 8s';
        lastErrorMessage = brokerErrors[brokerUrl];
        lastErrorTime = new Date().toISOString();
        console.warn(`[Worker] Connection to ${brokerUrl} timed out after 8s. Attempting failover to next candidate...`);
        tryNextBroker();
      }
    }, 8000);

    client.on('connect', () => {
      hasConnected = true;
      clearTimeout(failoverTimer);
      connectionStatus = 'connected';
      activeBroker = brokerUrl;
      lastErrorMessage = null;
      console.log(`[Worker] Connected to MQTT broker! (${brokerUrl}) Subscribing to: ${TOPIC}`);
      client.subscribe(TOPIC, (err) => {
        if (err) {
          console.error('[Worker] Subscribe error:', err.message);
        } else {
          console.log('[Worker] Ingestion pipeline is active and listening for telemetry.');
        }
      });
    });

    client.on('offline', () => {
      if (connectionStatus === 'connected') {
        connectionStatus = 'offline';
      }
    });

    client.on('error', (err) => {
      brokerErrors[brokerUrl] = err.message;
      lastErrorMessage = err.message;
      lastErrorTime = new Date().toISOString();
      console.error(`[Worker] MQTT client error on ${brokerUrl}:`, err.message);
      if (!hasConnected && candidateBrokers.length > 1) {
        clearTimeout(failoverTimer);
        tryNextBroker();
      } else {
        connectionStatus = 'error';
      }
    });

    client.on('message', handleIncomingMessage);
  }

  function tryNextBroker() {
    if (isShuttingDown) return;
    clearTimeout(failoverTimer);
    if (client) {
      try {
        client.removeAllListeners();
        client.end(true);
      } catch {}
      client = null;
    }
    setTimeout(() => {
      if (!isShuttingDown) {
        connectToBroker(currentBrokerIndex + 1);
      }
    }, 1000);
  }

  // Start connecting to primary candidate
  connectToBroker(0);

  // Hydrate initial state from Supabase on startup so restart preserves today's distance & last coordinate
  async function hydrateFromSupabase() {
    if (!supabase) return;
    const today = getBangkokDate();
    try {
      const [latestRes, metricsRes] = await Promise.all([
        supabase
          .from('vehicle_latest_telemetry')
          .select('vehicle_id, lat, lng, speed, heading, gps_fix, satellites, movement, recorded_at'),
        supabase
          .from('daily_vehicle_metrics')
          .select('vehicle_id, total_distance_km, max_speed_kmh, hourly_distance_km')
          .eq('date', today),
      ]);

      const metricsByVehicle = new Map();
      if (!metricsRes.error && Array.isArray(metricsRes.data)) {
        for (const m of metricsRes.data) {
          metricsByVehicle.set(m.vehicle_id, m);
        }
      }

      if (!latestRes.error && Array.isArray(latestRes.data)) {
        for (const row of latestRes.data) {
          const vId = row.vehicle_id;
          if (!vId || vehicleState.has(vId)) continue;

          const metric = metricsByVehicle.get(vId);
          const recordedMs = row.recorded_at ? Date.parse(row.recorded_at) : Date.now();
          const savedDist = Number(metric?.total_distance_km) || 0;
          const savedHourly = metric?.hourly_distance_km && typeof metric.hourly_distance_km === 'object'
            ? metric.hourly_distance_km
            : {};

          const hydratedPayload = {
            vehicle_id: vId,
            lat: Number(row.lat),
            lng: Number(row.lng),
            speed: Number(row.speed) || 0,
            heading: Number(row.heading) || 0,
            timestamp: Number.isFinite(recordedMs) ? recordedMs : Date.now(),
            gps_fix: row.gps_fix !== false,
            ...(typeof row.satellites === 'number' ? { satellites: row.satellites } : {}),
            ...(row.movement ? { movement: row.movement } : {}),
            daily_distance_km: Math.round(savedDist * 100) / 100,
            hourly_distance_km: savedHourly,
          };

          latestTelemetryMap.set(vId, hydratedPayload);
          vehicleState.set(vId, {
            lastLat: hydratedPayload.lat,
            lastLng: hydratedPayload.lng,
            lastSpeed: hydratedPayload.speed,
            lastHeading: hydratedPayload.heading,
            lastTime: hydratedPayload.timestamp,
            lastGpsFix: hydratedPayload.gps_fix,
            lastSatellites: hydratedPayload.satellites,
            lastMovement: hydratedPayload.movement || 'UNKNOWN',
            savedDistanceKm: savedDist,
            savedHourlyKm: savedHourly,
            pendingDistanceKm: 0,
            pendingHourlyKm: {},
            pendingActiveSeconds: 0,
            maxSpeedKmh: Number(metric?.max_speed_kmh) || hydratedPayload.speed,
            lastFlushTime: Date.now(),
            hasDirtyLatest: false,
            isFlushing: false,
            currentDate: getBangkokDate(hydratedPayload.timestamp),
          });
        }
      }
    } catch (err) {
      console.warn('[Worker] Startup hydration warning:', err.message);
    }
  }

  hydrateFromSupabase();

  async function flushVehicle(vehicle_id, state) {
    const hasDistance = state.pendingDistanceKm > 0;
    const hasActiveTime = (state.pendingActiveSeconds || 0) >= 30;
    const hasDirtyLatest = Boolean(state.hasDirtyLatest);
    if (!supabase || state.isFlushing || (!hasDistance && !hasActiveTime && !hasDirtyLatest)) return;

    state.isFlushing = true;
    const distanceToFlush = state.pendingDistanceKm;
    const hourlyToFlush = { ...(state.pendingHourlyKm || {}) };
    const activeSecondsToFlush = state.pendingActiveSeconds || 0;
    const shouldWriteLatest = hasDirtyLatest;

    state.pendingDistanceKm = 0;
    state.pendingHourlyKm = {};
    state.pendingActiveSeconds = 0;
    state.hasDirtyLatest = false;
    state.lastFlushTime = Date.now();
    const targetDate = state.currentDate || getBangkokDate();

    try {
      // 1. Upsert latest telemetry (1 row per vehicle, every 5s)
      if (shouldWriteLatest && Number.isFinite(state.lastLat) && Number.isFinite(state.lastLng)) {
        const { error: latestErr } = await supabase.from('vehicle_latest_telemetry').upsert({
          vehicle_id,
          lat: state.lastLat,
          lng: state.lastLng,
          speed: state.lastSpeed ?? 0,
          heading: state.lastHeading ?? 0,
          gps_fix: state.lastGpsFix !== false,
          satellites: typeof state.lastSatellites === 'number' ? state.lastSatellites : null,
          movement: state.lastMovement || null,
          recorded_at: new Date(state.lastTime || Date.now()).toISOString(),
        });

        if (latestErr) {
          console.error(`[Worker Error] Failed to upsert latest telemetry for ${vehicle_id}:`, latestErr.message);
          state.hasDirtyLatest = true;
        }
      }

      // 2. Upsert daily metrics + hourly_distance_km (1 row per vehicle per day)
      if (hasDistance || hasActiveTime) {
        const { data: existing, error: fetchErr } = await supabase
          .from('daily_vehicle_metrics')
          .select('total_distance_km, max_speed_kmh, active_minutes, avg_speed_kmh, hourly_distance_km')
          .eq('vehicle_id', vehicle_id)
          .eq('date', targetDate)
          .maybeSingle();

        if (fetchErr) {
          console.error(`[Worker Error] Failed to fetch current metrics for ${vehicle_id}:`, fetchErr.message);
          state.pendingDistanceKm += distanceToFlush;
          state.pendingHourlyKm = mergeHourlyMaps(state.pendingHourlyKm, hourlyToFlush);
          state.pendingActiveSeconds += activeSecondsToFlush;
          return;
        }

        const existingDistance = Number(existing?.total_distance_km) || 0;
        const existingMaxSpeed = Number(existing?.max_speed_kmh) || 0;
        const existingActiveMinutes = Number(existing?.active_minutes) || 0;
        const existingHourly =
          existing?.hourly_distance_km && typeof existing.hourly_distance_km === 'object'
            ? existing.hourly_distance_km
            : {};

        const newTotalDistance = Math.round((existingDistance + distanceToFlush) * 10000) / 10000;
        const newMaxSpeed = Math.max(existingMaxSpeed, Math.round(state.maxSpeedKmh * 10) / 10);
        const mergedHourly = mergeHourlyMaps(existingHourly, hourlyToFlush);

        const addedMinutes = Math.floor(activeSecondsToFlush / 60);
        const remainingSeconds = activeSecondsToFlush % 60;
        state.pendingActiveSeconds += remainingSeconds;
        const newActiveMinutes = existingActiveMinutes + addedMinutes;

        const newAvgSpeed = newActiveMinutes > 0 && newTotalDistance > 0
          ? Math.round((newTotalDistance / (newActiveMinutes / 60)) * 10) / 10
          : (Number(existing?.avg_speed_kmh) || 0);

        const { error: upsertErr } = await supabase.from('daily_vehicle_metrics').upsert({
          vehicle_id,
          date: targetDate,
          total_distance_km: newTotalDistance,
          max_speed_kmh: newMaxSpeed,
          avg_speed_kmh: newAvgSpeed,
          active_minutes: newActiveMinutes,
          hourly_distance_km: mergedHourly,
          last_updated_at: new Date().toISOString(),
        });

        if (upsertErr) {
          console.error(`[Worker Error] Failed to upsert metrics for ${vehicle_id}:`, upsertErr.message);
          state.pendingDistanceKm += distanceToFlush;
          state.pendingHourlyKm = mergeHourlyMaps(state.pendingHourlyKm, hourlyToFlush);
          state.pendingActiveSeconds += activeSecondsToFlush;
        } else {
          state.savedDistanceKm = newTotalDistance;
          state.savedHourlyKm = mergedHourly;
          console.log(`[Worker] Updated ${vehicle_id}: +${distanceToFlush.toFixed(3)} km, +${addedMinutes}m active (Total: ${newTotalDistance.toFixed(2)} km, ${newActiveMinutes} min, Date: ${targetDate})`);
        }
      }
    } catch (flushErr) {
      console.error(`[Worker Error] Unexpected error during flush for ${vehicle_id}:`, flushErr.message);
      state.pendingDistanceKm += distanceToFlush;
      state.pendingHourlyKm = mergeHourlyMaps(state.pendingHourlyKm, hourlyToFlush);
      state.pendingActiveSeconds += activeSecondsToFlush;
      if (shouldWriteLatest) state.hasDirtyLatest = true;
    } finally {
      state.isFlushing = false;
    }
  }

  async function flushAllVehicles() {
    const promises = [];
    for (const [vehicle_id, state] of vehicleState.entries()) {
      const hasDistance = state.pendingDistanceKm > 0;
      const hasActiveTime = (state.pendingActiveSeconds || 0) >= 30;
      const hasDirtyLatest = Boolean(state.hasDirtyLatest);
      if ((hasDistance || hasActiveTime || hasDirtyLatest) && !state.isFlushing) {
        promises.push(flushVehicle(vehicle_id, state));
      }
    }
    await Promise.allSettled(promises);
  }

  // Background timer to flush idle vehicles every 5 seconds
  const flushInterval = setInterval(flushAllVehicles, 5000);

  function ensureVehicleRegistered(vehicle_id) {
    if (!supabase || !vehicle_id || registeredVehicles.has(vehicle_id)) return;
    registeredVehicles.add(vehicle_id);

    supabase
      .from('vehicles')
      .upsert(
        { vehicle_id, license_plate: vehicle_id },
        { onConflict: 'vehicle_id', ignoreDuplicates: true }
      )
      .then(({ error }) => {
        if (error) {
          registeredVehicles.delete(vehicle_id);
          console.warn(`[Worker] Auto-register vehicle warning for ${vehicle_id}:`, error.message);
        }
      });
  }

  async function handleIncomingMessage(topicReceived, message, packet) {
    try {
      const isRetained = Boolean(packet?.retain);
      totalPacketsReceived++;
      const data = JSON.parse(message.toString());
      let vehicle_id = data.vehicle_id;
      if (!vehicle_id && topicReceived) {
        const parts = topicReceived.split('/');
        if (parts.length === 3 && parts[0] === 'VehicleTracking' && parts[1] === 'Vehicle') {
          vehicle_id = parts[2].trim() || undefined;
        } else if (parts[0] === 'shuttle' && parts.length === 2) {
          vehicle_id = parts[1];
        } else if (parts.length >= 4 && parts[parts.length - 1] === 'telemetry') {
          vehicle_id = parts[parts.length - 2];
        }
      }
      const rawLat = typeof data.lat === 'number' && !isNaN(data.lat)
        ? data.lat
        : (typeof data.latitude === 'number' && !isNaN(data.latitude) ? data.latitude : null);
      const rawLng = typeof data.lng === 'number' && !isNaN(data.lng)
        ? data.lng
        : (typeof data.longitude === 'number' && !isNaN(data.longitude) ? data.longitude : null);
      const { speed, heading, timestamp } = data;
      const gpsFix = data.gps_fix !== false && data.movement !== 'NO_GPS';
      const satellites = typeof data.satellites === 'number' && !isNaN(data.satellites) ? data.satellites : undefined;
      const altitude = typeof data.altitude === 'number' && !isNaN(data.altitude) ? data.altitude : undefined;
      const ignition = typeof data.ignition === 'boolean' ? data.ignition : undefined;

      if (!vehicle_id) {
        return;
      }

      let state = vehicleState.get(vehicle_id);
      const hasValidIncomingCoords = rawLat !== null && rawLng !== null && !(rawLat === 0 && rawLng === 0);
      const effectiveLat = gpsFix && hasValidIncomingCoords
        ? rawLat
        : (state && Number.isFinite(state.lastLat) ? state.lastLat : rawLat);
      const effectiveLng = gpsFix && hasValidIncomingCoords
        ? rawLng
        : (state && Number.isFinite(state.lastLng) ? state.lastLng : rawLng);

      if (effectiveLat === null || effectiveLng === null) {
        return;
      }

      ensureVehicleRegistered(vehicle_id);

      const now = Date.now();
      const numericSpeed = typeof speed === 'number' && !isNaN(speed) ? speed : 0;
      const numericHeading = typeof heading === 'number' && !isNaN(heading) ? heading : 0;
      const payloadTimestamp = parseTimestampMs(timestamp, now);
      const packetDate = getBangkokDate(payloadTimestamp);
      const packetHour = getBangkokHour(payloadTimestamp);
      const movement = normalizeMovement(data.movement, gpsFix, numericSpeed);

      if (!state) {
        state = {
          lastLat: effectiveLat,
          lastLng: effectiveLng,
          lastSpeed: gpsFix ? numericSpeed : 0,
          lastHeading: numericHeading,
          lastTime: payloadTimestamp,
          lastGpsFix: gpsFix,
          lastSatellites: satellites,
          lastMovement: movement,
          savedDistanceKm: 0,
          savedHourlyKm: {},
          pendingDistanceKm: 0,
          pendingHourlyKm: {},
          pendingActiveSeconds: 0,
          maxSpeedKmh: gpsFix ? numericSpeed : 0,
          lastFlushTime: now,
          hasDirtyLatest: true,
          isFlushing: false,
          currentDate: packetDate,
        };
        vehicleState.set(vehicle_id, state);
      } else {
        if (state.currentDate !== packetDate) {
          await flushVehicle(vehicle_id, state);
          state.currentDate = packetDate;
          state.savedDistanceKm = 0;
          state.savedHourlyKm = {};
          state.pendingDistanceKm = 0;
          state.pendingHourlyKm = {};
          state.pendingActiveSeconds = 0;
          state.maxSpeedKmh = gpsFix ? numericSpeed : 0;
        }

        if (gpsFix && hasValidIncomingCoords) {
          const dist = haversineDistance(state.lastLat, state.lastLng, effectiveLat, effectiveLng);
          const timeElapsedSec = Math.abs(payloadTimestamp - state.lastTime) / 1000;
          const timeElapsedHours = timeElapsedSec / 3600;
          const impliedSpeed = timeElapsedHours > 0 ? dist / timeElapsedHours : 0;

          const isJitter = dist < 0.008 && numericSpeed < 1.5;
          const isTeleportGlitch = (timeElapsedHours === 0 && dist > 0.008) || impliedSpeed > 150;

          if (!isJitter && !isTeleportGlitch) {
            state.pendingDistanceKm += dist;
            const hourKey = String(packetHour);
            state.pendingHourlyKm[hourKey] = (state.pendingHourlyKm[hourKey] || 0) + dist;
          }

          // Active running time: vehicle is moving (speed >= 2.0 km/h or dist >= 0.008 km)
          // and time gap between consecutive pings is within 120 seconds
          const isMoving = numericSpeed >= 2.0 || (!isJitter && !isTeleportGlitch && dist >= 0.008);
          if (isMoving && timeElapsedSec > 0 && timeElapsedSec <= 120) {
            state.pendingActiveSeconds = (state.pendingActiveSeconds || 0) + timeElapsedSec;
          }

          state.lastLat = effectiveLat;
          state.lastLng = effectiveLng;
          state.maxSpeedKmh = Math.max(state.maxSpeedKmh, numericSpeed);
        }

        state.lastSpeed = gpsFix ? numericSpeed : 0;
        state.lastHeading = numericHeading;
        state.lastTime = payloadTimestamp;
        state.lastGpsFix = gpsFix;
        state.lastSatellites = satellites;
        state.lastMovement = movement;
        state.hasDirtyLatest = true;
      }

      const liveHourlyKm = mergeHourlyMaps(state.savedHourlyKm, state.pendingHourlyKm);
      const liveDailyDistanceKm = Math.round((state.savedDistanceKm + state.pendingDistanceKm) * 100) / 100;

      const currentPayload = {
        vehicle_id,
        lat: effectiveLat,
        lng: effectiveLng,
        speed: gpsFix ? numericSpeed : 0,
        heading: numericHeading,
        timestamp: payloadTimestamp,
        gps_fix: gpsFix,
        ...(satellites !== undefined ? { satellites } : {}),
        movement,
        ...(altitude !== undefined ? { altitude } : {}),
        ...(ignition !== undefined ? { ignition } : {}),
        daily_distance_km: liveDailyDistanceKm,
        hourly_distance_km: liveHourlyKm,
      };
      latestTelemetryMap.set(vehicle_id, currentPayload);
      emitter.emit('telemetry', isRetained ? { ...currentPayload, is_snapshot: true } : currentPayload);
      if (typeof options.onTelemetry === 'function') {
        try {
          options.onTelemetry(currentPayload);
        } catch (cbErr) {
          console.error('[Worker] onTelemetry callback error:', cbErr.message);
        }
      }

      // Flush latest telemetry + daily metrics if 5s interval exceeded
      if (now - state.lastFlushTime >= 5000 && (state.pendingDistanceKm > 0 || state.hasDirtyLatest)) {
        await flushVehicle(vehicle_id, state);
      }
    } catch (err) {
      console.error('[Worker] Message processing error:', err.message);
    }
  };

  const getStats = () => ({
    broker: activeBroker || candidateBrokers[currentBrokerIndex],
    activeBroker,
    candidateBrokers,
    brokerErrors,
    topic: TOPIC,
    status: connectionStatus,
    lastError: lastErrorMessage,
    lastErrorTime,
    activeVehicles: vehicleState.size,
    vehicleIds: Array.from(vehicleState.keys()),
    totalPacketsReceived,
    currentBangkokDate: getBangkokDate(),
    supabaseConnected: Boolean(supabase),
  });

  const getFleetSnapshot = () => {
    const snapshot = {};
    for (const [id, data] of latestTelemetryMap.entries()) {
      snapshot[id] = { ...data };
    }
    return snapshot;
  };

  const shutdown = async () => {
    isShuttingDown = true;
    clearTimeout(failoverTimer);
    console.log('\n[Worker] Gracefully shutting down ingestion pipeline...');
    clearInterval(flushInterval);

    try {
      console.log('[Worker] Flushing pending vehicle buffers to Supabase...');
      await flushAllVehicles();
    } catch (err) {
      console.error('[Worker] Error flushing buffers on shutdown:', err.message);
    }

    return new Promise((resolve) => {
      if (client) {
        client.end(false, () => {
          console.log('[Worker] Disconnected from MQTT broker.');
          resolve();
        });
      } else {
        resolve();
      }
    });
  };

  return {
    client,
    shutdown,
    getStats,
    getFleetSnapshot,
    on: emitter.on.bind(emitter),
    off: emitter.off.bind(emitter),
    once: emitter.once.bind(emitter),
    emit: emitter.emit.bind(emitter),
  };
}

// Auto-run if executed directly as a script
const isMainModule = () => {
  try {
    const currentFile = fileURLToPath(import.meta.url);
    const invokedFile = process.argv[1] ? path.resolve(process.argv[1]) : '';
    return currentFile === invokedFile;
  } catch {
    return false;
  }
};

if (isMainModule()) {
  const worker = startWorker();
  const handleExit = async () => {
    await worker.shutdown();
    process.exit(0);
  };
  process.on('SIGINT', handleExit);
  process.on('SIGTERM', handleExit);
}
