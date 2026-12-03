import { TelemetryPayload, VehicleMovementStatus } from '../types/telemetry';

function parseTimestampMs(rawTimestamp: unknown): number | null {
  if (typeof rawTimestamp === 'number' && Number.isFinite(rawTimestamp)) {
    return rawTimestamp;
  }
  if (typeof rawTimestamp === 'string' && rawTimestamp.trim().length > 0) {
    const parsed = Date.parse(rawTimestamp.trim());
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return null;
}

function normalizeMovement(
  rawMovement: unknown,
  gpsFix: boolean | undefined,
  speed: number
): VehicleMovementStatus | undefined {
  if (gpsFix === false || rawMovement === 'NO_GPS') {
    return 'NO_GPS';
  }
  if (rawMovement === 'MOVING') {
    return 'MOVING';
  }
  if (rawMovement === 'UNKNOWN' || rawMovement === 'IDLE' || rawMovement === 'PARKED') {
    return 'UNKNOWN';
  }
  if (typeof rawMovement === 'string' && rawMovement.trim().length > 0) {
    return rawMovement.trim().toUpperCase();
  }
  return speed > 2 ? 'MOVING' : undefined;
}

function parseHourlyMap(raw: unknown): Record<number, number> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const result: Record<number, number> = {};
  let hasEntry = false;
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    const hour = Number(key);
    const dist = Number(val);
    if (Number.isInteger(hour) && hour >= 0 && hour <= 23 && Number.isFinite(dist) && dist >= 0) {
      result[hour] = dist;
      hasEntry = true;
    }
  }
  return hasEntry ? result : undefined;
}

export function parseTelemetryPayload(raw: string, topic?: string): TelemetryPayload | null {
  try {
    const data = JSON.parse(raw);

    // Extract vehicle_id from topic if missing in payload
    let topicVehicleId: string | undefined;
    if (topic) {
      const parts = topic.split('/');
      if (parts.length === 3 && parts[0] === 'VehicleTracking' && parts[1] === 'Vehicle') {
        topicVehicleId = parts[2].trim() || undefined;
      } else if (parts[0] === 'shuttle' && parts.length === 2) {
        topicVehicleId = parts[1];
      } else if (parts.length >= 4 && parts[parts.length - 1] === 'telemetry') {
        topicVehicleId = parts[parts.length - 2];
      }
    }

    const vehicleId = (typeof data.vehicle_id === 'string' && data.vehicle_id.trim()) || topicVehicleId;
    const lat =
      typeof data.lat === 'number' && !isNaN(data.lat)
        ? data.lat
        : typeof data.latitude === 'number' && !isNaN(data.latitude)
        ? data.latitude
        : null;
    const lng =
      typeof data.lng === 'number' && !isNaN(data.lng)
        ? data.lng
        : typeof data.longitude === 'number' && !isNaN(data.longitude)
        ? data.longitude
        : null;
    const timestamp = parseTimestampMs(data.timestamp);
    const gpsFix = typeof data.gps_fix === 'boolean' ? data.gps_fix : undefined;
    const rawSpeed =
      typeof data.speed === 'number' && !isNaN(data.speed)
        ? data.speed
        : gpsFix === false || data.movement === 'NO_GPS'
        ? 0
        : null;

    if (
      typeof vehicleId === 'string' &&
      vehicleId.length > 0 &&
      lat !== null &&
      lng !== null &&
      rawSpeed !== null &&
      timestamp !== null
    ) {
      const movement = normalizeMovement(data.movement, gpsFix, rawSpeed);
      const hourlyMap = parseHourlyMap(data.hourly_distance_km);

      const payload: TelemetryPayload = {
        vehicle_id: vehicleId,
        lat,
        lng,
        speed: rawSpeed,
        heading: typeof data.heading === 'number' && !isNaN(data.heading) ? data.heading : 0,
        timestamp,
      };

      if (gpsFix !== undefined) payload.gps_fix = gpsFix;
      if (typeof data.satellites === 'number' && !isNaN(data.satellites)) {
        payload.satellites = data.satellites;
      }
      if (movement !== undefined) payload.movement = movement;
      if (typeof data.altitude === 'number' && !isNaN(data.altitude)) {
        payload.altitude = data.altitude;
      }
      if (typeof data.ignition === 'boolean') payload.ignition = data.ignition;
      if (typeof data.daily_distance_km === 'number' && !isNaN(data.daily_distance_km)) {
        payload.daily_distance_km = data.daily_distance_km;
      }
      if (hourlyMap) payload.hourly_distance_km = hourlyMap;
      if (data.is_snapshot === true) payload.is_snapshot = true;

      return payload;
    }
    return null;
  } catch {
    return null;
  }
}
