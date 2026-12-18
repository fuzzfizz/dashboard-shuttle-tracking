import mqtt from 'mqtt';
import { EventEmitter } from 'events';
import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const MAX_SEGMENT_SECONDS = 120;
const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000;
const MIN_GPS_TIMESTAMP_MS = Date.UTC(2000, 0, 1);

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
  const merged = { ...baseMap };
  for (const [h, dist] of Object.entries(deltaMap || {})) {
    const val = Number(dist) || 0;
    if (val > 0) merged[h] = (Number(merged[h]) || 0) + val;
  }
  return merged;
}

function createDayMetrics(savedDistanceKm = 0, savedHourlyKm = {}, maxSpeedKmh = 0) {
  return {
    savedDistanceKm,
    savedHourlyKm,
    maxSpeedKmh,
    pending: { distanceKm: 0, hourlyKm: {}, activeSeconds: 0 },
  };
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
  const brokerUrl = options.broker || process.env.MQTT_BROKER || 'mqtt://localhost:1883';
  const topic = options.topic || process.env.MQTT_TOPIC || process.env.VITE_MQTT_TOPIC || 'VehicleTracking/Vehicle/+';
  const username = options.username || process.env.MQTT_USERNAME;
  const password = options.password || process.env.MQTT_PASSWORD;
  const ca = options.ca || process.env.MQTT_CA_CERT;
  const persistentClientId = options.clientId || process.env.MQTT_CLIENT_ID;
  const SUPABASE_URL = options.supabaseUrl || process.env.SUPABASE_URL;
  const SUPABASE_KEY = options.supabaseKey || process.env.SUPABASE_SERVICE_ROLE_KEY;

  let supabase = null;
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    console.warn('[Worker Warning] SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY not fully provided.');
    console.warn('[Worker Warning] Running in in-memory simulation/telemetry pass-through mode without database persistence.');
  } else {
    supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: false },
      global: {
        fetch: (input, init) => {
          const timeout = AbortSignal.timeout(8000);
          const signal = init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
          return fetch(input, { ...init, signal });
        },
      },
    });
  }

  // In-memory state tracking per vehicle
  const emitter = new EventEmitter();
  const latestTelemetryMap = new Map();
  const vehicleState = new Map();
  const registeredVehicles = new Set();
  let totalPacketsReceived = 0;
  let connectionStatus = 'connecting';
  let client = null;
  let isShuttingDown = false;
  let lastLiveTelemetryAt = null;
  let lastDatabaseWriteAt = null;
  let lastDatabaseErrorAt = null;
  let databaseChecked = false;
  const failedWrites = new Set();

  function connectToBroker() {
    try {
      const url = new URL(brokerUrl);
      const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
      const isTls = ['mqtts:', 'wss:'].includes(url.protocol);
      const isCampusMqtt = url.protocol === 'mqtt:' && url.hostname === 'iot.pharmacy.cmu.ac.th' &&
        (url.port === '1883' || url.port === '');
      if (!isTls && !isCampusMqtt && !(isLocal && ['mqtt:', 'ws:'].includes(url.protocol))) {
        throw new Error('MQTT_BROKER must use mqtts:// or wss:// for a remote broker');
      }
      if (url.username || url.password) {
        throw new Error('Set MQTT credentials using MQTT_USERNAME and MQTT_PASSWORD');
      }
      if (isCampusMqtt) console.warn('[Worker] Using the temporary campus MQTT connection without TLS.');
      client = mqtt.connect(brokerUrl, {
        clientId: persistentClientId || `shuttle_ingest_worker_${Math.random().toString(16).slice(2, 8)}`,
        clean: !persistentClientId,
        resubscribe: false,
        connectTimeout: 8000,
        reconnectPeriod: 5000,
        rejectUnauthorized: true,
        ...(username ? { username } : {}),
        ...(password ? { password } : {}),
        ...(ca ? { ca } : {}),
      });
    } catch (err) {
      connectionStatus = 'error';
      console.error('[Worker] Failed to initialize MQTT:', err.message);
      return;
    }

    client.on('connect', () => {
      client.subscribe(topic, { qos: 1 }, (err, grants) => {
        if (err || !grants?.length || grants.some(({ qos }) => qos > 2)) {
          connectionStatus = 'error';
          console.error('[Worker] MQTT subscription failed:', err?.message || 'Subscription not granted');
          return;
        }
        connectionStatus = 'connected';
      });
    });
    client.on('close', () => { connectionStatus = 'offline'; });
    client.on('reconnect', () => { connectionStatus = 'connecting'; });
    client.on('error', (err) => {
      connectionStatus = 'error';
      console.error('[Worker] MQTT error:', err.code || err.message);
    });
    client.on('message', handleIncomingMessage);
  }

  // Hydrate initial state from Supabase on startup so restart preserves today's distance & last coordinate
  async function hydrateFromSupabase() {
    if (!supabase) return;
    const today = getBangkokDate();
    try {
      const signal = AbortSignal.timeout(8000);
      const [latestRes, metricsRes] = await Promise.all([
        supabase
          .from('vehicle_latest_telemetry')
          .select('vehicle_id, lat, lng, speed, heading, gps_fix, satellites, movement, recorded_at')
          .abortSignal(signal),
        supabase
          .from('daily_vehicle_metrics')
          .select('vehicle_id, total_distance_km, max_speed_kmh, hourly_distance_km')
          .eq('date', today)
          .abortSignal(signal),
      ]);
      if (latestRes.error || metricsRes.error) lastDatabaseErrorAt = new Date().toISOString();
      databaseChecked = !latestRes.error && !metricsRes.error;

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
          const recordedMs = Date.parse(row.recorded_at);
          if (!Number.isFinite(recordedMs) || recordedMs > Date.now() + MAX_CLOCK_SKEW_MS) continue;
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
            timestamp: recordedMs,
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
            days: new Map([[today, createDayMetrics(savedDist, savedHourly, Number(metric?.max_speed_kmh) || 0)]]),
            lastFlushTime: Date.now(),
            hasDirtyLatest: false,
          });
        }
      }
    } catch (err) {
      lastDatabaseErrorAt = new Date().toISOString();
      console.warn('[Worker] Startup hydration warning:', err.message);
    }
  }

  const hydration = hydrateFromSupabase();
  connectToBroker();

  async function flushLatest(vehicle_id, state) {
    if (!state.hasDirtyLatest) return;
    state.hasDirtyLatest = false;
    const writeKey = `latest:${vehicle_id}`;
    try {
      const { error } = await supabase.from('vehicle_latest_telemetry').upsert({
        vehicle_id,
        lat: state.lastLat,
        lng: state.lastLng,
        speed: state.lastSpeed,
        heading: state.lastHeading,
        gps_fix: state.lastGpsFix,
        satellites: state.lastSatellites ?? null,
        movement: state.lastMovement || null,
        recorded_at: new Date(state.lastTime).toISOString(),
      });
      if (error) throw error;
      databaseChecked = true;
      failedWrites.delete(writeKey);
      lastDatabaseWriteAt = new Date().toISOString();
    } catch (err) {
      state.hasDirtyLatest = true;
      failedWrites.add(writeKey);
      lastDatabaseErrorAt = new Date().toISOString();
      console.error(`[Worker] Failed to save latest telemetry for ${vehicle_id}:`, err.message);
    }
  }

  async function flushDay(vehicle_id, date, day) {
    const batch = day.pending;
    if (batch.distanceKm === 0 && batch.activeSeconds < 60) return;

    day.pending = { distanceKm: 0, hourlyKm: {}, activeSeconds: 0 };
    day.inFlight = batch;
    const writeKey = `metrics:${date}:${vehicle_id}`;
    try {
      const { data: existing, error: readError } = await supabase
        .from('daily_vehicle_metrics')
        .select('total_distance_km, max_speed_kmh, active_minutes, avg_speed_kmh, hourly_distance_km')
        .eq('vehicle_id', vehicle_id)
        .eq('date', date)
        .maybeSingle();
      if (readError) throw readError;

      const totalKm = Math.round(((Number(existing?.total_distance_km) || 0) + batch.distanceKm) * 10000) / 10000;
      const activeMinutes = (Number(existing?.active_minutes) || 0) + Math.floor(batch.activeSeconds / 60);
      const hourlyKm = mergeHourlyMaps(existing?.hourly_distance_km, batch.hourlyKm);
      const { error: writeError } = await supabase.from('daily_vehicle_metrics').upsert({
        vehicle_id,
        date,
        total_distance_km: totalKm,
        max_speed_kmh: Math.max(Number(existing?.max_speed_kmh) || 0, Math.round(day.maxSpeedKmh * 10) / 10),
        avg_speed_kmh: activeMinutes > 0 ? Math.round((totalKm * 600) / activeMinutes) / 10 : (Number(existing?.avg_speed_kmh) || 0),
        active_minutes: activeMinutes,
        hourly_distance_km: hourlyKm,
        last_updated_at: new Date().toISOString(),
      });
      if (writeError) throw writeError;

      day.savedDistanceKm = totalKm;
      day.savedHourlyKm = hourlyKm;
      day.pending.activeSeconds += batch.activeSeconds % 60;
      databaseChecked = true;
      failedWrites.delete(writeKey);
      lastDatabaseWriteAt = new Date().toISOString();
    } catch (err) {
      day.pending.distanceKm += batch.distanceKm;
      day.pending.hourlyKm = mergeHourlyMaps(day.pending.hourlyKm, batch.hourlyKm);
      day.pending.activeSeconds += batch.activeSeconds;
      failedWrites.add(writeKey);
      lastDatabaseErrorAt = new Date().toISOString();
      console.error(`[Worker] Failed to save metrics for ${vehicle_id} on ${date}:`, err.message);
    } finally {
      day.inFlight = null;
    }
  }

  function flushVehicle(vehicle_id, state) {
    if (!supabase || state.flushPromise) return state.flushPromise;
    state.lastFlushTime = Date.now();
    state.flushPromise = (async () => {
      await flushLatest(vehicle_id, state);
      const currentDate = getBangkokDate(state.lastTime);
      for (const [date, day] of state.days) {
        await flushDay(vehicle_id, date, day);
        if (date < currentDate && day.pending.distanceKm === 0 && day.pending.activeSeconds < 60) {
          state.days.delete(date);
        }
      }
    })().finally(() => {
      state.flushPromise = null;
    });
    return state.flushPromise;
  }

  async function flushAllVehicles() {
    await Promise.allSettled(Array.from(vehicleState, ([vehicleId, state]) => flushVehicle(vehicleId, state)));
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
      await hydration;
      if (isShuttingDown) return;
      const isRetained = Boolean(packet?.retain);
      totalPacketsReceived++;
      const data = JSON.parse(message.toString());
      let topicVehicleId;
      if (topicReceived) {
        const parts = topicReceived.split('/');
        if (parts.length === 3 && parts[0] === 'VehicleTracking' && parts[1] === 'Vehicle') {
          topicVehicleId = parts[2].trim();
        } else if (parts[0] === 'shuttle' && parts.length === 2) {
          topicVehicleId = parts[1];
        } else if (parts.length >= 4 && parts[parts.length - 1] === 'telemetry') {
          topicVehicleId = parts[parts.length - 2];
        }
      }
      if (topicVehicleId && data.vehicle_id && data.vehicle_id !== topicVehicleId) return;
      const vehicle_id = topicVehicleId || data.vehicle_id;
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

      if (typeof vehicle_id !== 'string' || !vehicle_id.trim() || vehicle_id.length > 64) return;

      const now = Date.now();
      const payloadTimestamp = parseTimestampMs(timestamp, NaN);
      if (!(payloadTimestamp >= MIN_GPS_TIMESTAMP_MS && payloadTimestamp <= now + MAX_CLOCK_SKEW_MS)) return;
      let state = vehicleState.get(vehicle_id);
      if (state && payloadTimestamp <= state.lastTime) return;

      const hasValidIncomingCoords = Number.isFinite(rawLat) && Math.abs(rawLat) <= 90 &&
        Number.isFinite(rawLng) && Math.abs(rawLng) <= 180 && !(rawLat === 0 && rawLng === 0);
      if (!hasValidIncomingCoords && (gpsFix || !state)) return;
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

      const numericSpeed = Number.isFinite(speed) && speed >= 0 && speed <= 150 ? speed : 0;
      const numericHeading = Number.isFinite(heading) && heading >= 0 && heading <= 360 ? heading : 0;
      const packetDate = getBangkokDate(payloadTimestamp);
      const packetHour = getBangkokHour(payloadTimestamp);
      const movement = normalizeMovement(data.movement, gpsFix, numericSpeed);

      const day = state?.days.get(packetDate) ?? createDayMetrics();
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
          days: new Map(),
          lastFlushTime: now,
          hasDirtyLatest: true,
        };
        vehicleState.set(vehicle_id, state);
      } else {
        const timeElapsedSec = (payloadTimestamp - state.lastTime) / 1000;
        if (gpsFix && state.lastGpsFix && timeElapsedSec <= MAX_SEGMENT_SECONDS) {
          const dist = haversineDistance(state.lastLat, state.lastLng, effectiveLat, effectiveLng);
          const isJitter = dist < 0.008 && numericSpeed < 1.5;
          const isTeleportGlitch = (dist * 3600) / timeElapsedSec > 150;

          if (!isJitter && !isTeleportGlitch) {
            day.pending.distanceKm += dist;
            const hourKey = String(packetHour);
            day.pending.hourlyKm[hourKey] = (day.pending.hourlyKm[hourKey] || 0) + dist;
          }

          if (!isTeleportGlitch && (numericSpeed >= 2 || dist >= 0.008)) {
            day.pending.activeSeconds += timeElapsedSec;
          }
        }

        state.lastLat = effectiveLat;
        state.lastLng = effectiveLng;
        state.lastSpeed = gpsFix ? numericSpeed : 0;
        state.lastHeading = numericHeading;
        state.lastTime = payloadTimestamp;
        state.lastGpsFix = gpsFix;
        state.lastSatellites = satellites;
        state.lastMovement = movement;
        state.hasDirtyLatest = true;
      }

      state.days.set(packetDate, day);
      if (!supabase && state.days.size > 1) {
        for (const date of state.days.keys()) if (date !== packetDate) state.days.delete(date);
      }
      if (gpsFix) day.maxSpeedKmh = Math.max(day.maxSpeedKmh, numericSpeed);
      const liveHourlyKm = mergeHourlyMaps(mergeHourlyMaps(day.savedHourlyKm, day.inFlight?.hourlyKm), day.pending.hourlyKm);
      const liveDailyDistanceKm = Math.round((day.savedDistanceKm + (day.inFlight?.distanceKm ?? 0) + day.pending.distanceKm) * 100) / 100;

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
      if (!isRetained) {
        const eventTime = new Date(Math.min(now, payloadTimestamp)).toISOString();
        if (!lastLiveTelemetryAt || eventTime > lastLiveTelemetryAt) lastLiveTelemetryAt = eventTime;
      }
      emitter.emit('telemetry', isRetained ? { ...currentPayload, is_snapshot: true } : currentPayload);
      if (typeof options.onTelemetry === 'function') {
        try {
          options.onTelemetry(currentPayload);
        } catch (cbErr) {
          console.error('[Worker] onTelemetry callback error:', cbErr.message);
        }
      }

      // Flush latest telemetry + daily metrics if 5s interval exceeded
      if (now - state.lastFlushTime >= 5000) {
        await flushVehicle(vehicle_id, state);
      }
    } catch (err) {
      console.error('[Worker] Message processing error:', err.message);
    }
  };

  const getStats = () => ({
    status: connectionStatus,
    activeVehicles: vehicleState.size,
    totalPacketsReceived,
    currentBangkokDate: getBangkokDate(),
    supabaseConfigured: Boolean(supabase),
    databaseStatus: !supabase ? 'unconfigured' : (failedWrites.size || (!databaseChecked && lastDatabaseErrorAt))
      ? 'error' : databaseChecked ? 'ok' : 'checking',
    lastLiveTelemetryAt,
    lastDatabaseWriteAt,
    lastDatabaseErrorAt,
  });

  const getFleetSnapshot = () => Object.fromEntries(
    Array.from(latestTelemetryMap, ([id, data]) => [id, { ...data }])
  );

  const shutdown = async () => {
    isShuttingDown = true;
    console.log('\n[Worker] Gracefully shutting down ingestion pipeline...');
    clearInterval(flushInterval);

    try {
      console.log('[Worker] Flushing pending vehicle buffers to Supabase...');
      await Promise.allSettled(Array.from(vehicleState.values(), (state) => state.flushPromise));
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
