import { FleetMap } from '../types/telemetry';
import { getSupabaseClient, isSupabaseConfigured } from './supabaseClient';

export const STORAGE_KEY = 'shuttle_last_known_vehicles';

/**
 * Persists the latest fleet coordinates to localStorage.
 */
export function saveLastKnownVehicles(vehicles: FleetMap): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(vehicles));
  } catch (err) {
    console.warn('Failed to save last known vehicles to localStorage:', err);
  }
}

/**
 * Loads cached fleet coordinates from localStorage.
 */
export function loadLastKnownVehicles(): FleetMap {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return parsed as FleetMap;
    }
    return {};
  } catch {
    return {};
  }
}

/**
 * Fetches the latest telemetry position per vehicle from Supabase vehicle_latest_telemetry table (1 row/vehicle).
 */
export async function fetchLastKnownTelemetry(): Promise<FleetMap> {
  if (!isSupabaseConfigured()) {
    return {};
  }

  const supabase = getSupabaseClient();
  if (!supabase) return {};

  try {
    const { data, error } = await supabase
      .from('vehicle_latest_telemetry')
      .select('vehicle_id, lat, lng, speed, heading, gps_fix, satellites, movement, recorded_at');

    if (error || !data) {
      if (error) console.warn('Supabase fetchLastKnownTelemetry error:', error.message);
      return {};
    }

    const latestFleet: FleetMap = {};
    for (const row of data as any[]) {
      const vId = row.vehicle_id;
      if (!vId) continue;

      const parsedTime = row.recorded_at ? new Date(row.recorded_at).getTime() : 0;
      latestFleet[vId] = {
        vehicle_id: vId,
        lat: Number(row.lat),
        lng: Number(row.lng),
        speed: Number(row.speed) || 0,
        heading: Number(row.heading) || 0,
        timestamp: Number.isFinite(parsedTime) ? parsedTime : 0,
        ...(typeof row.gps_fix === 'boolean' ? { gps_fix: row.gps_fix } : {}),
        ...(typeof row.satellites === 'number' ? { satellites: row.satellites } : {}),
        ...(row.movement ? { movement: row.movement } : {}),
      };
    }

    return latestFleet;
  } catch (err) {
    console.warn('Unexpected error in fetchLastKnownTelemetry:', err);
    return {};
  }
}
