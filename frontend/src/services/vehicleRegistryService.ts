import { getSupabaseClient } from './supabaseClient';
import { VehicleLabelMap } from '../types/vehicle';

/**
 * Fetches vehicle_id -> license_plate mapping from the Supabase `vehicles` table.
 * Returns an empty map safely if Supabase is not configured or the table does not exist yet.
 */
export async function fetchVehicleLabels(): Promise<VehicleLabelMap> {
  const supabase = getSupabaseClient();
  if (!supabase) return {};

  try {
    const { data, error } = await supabase
      .from('vehicles')
      .select('vehicle_id, license_plate');

    if (error || !data) {
      if (error) {
        console.warn('Failed to fetch vehicles registry from database:', error.message);
      }
      return {};
    }

    const labels: VehicleLabelMap = {};
    for (const row of data as Array<{
      vehicle_id?: string | null;
      license_plate?: string | null;
    }>) {
      const id = typeof row.vehicle_id === 'string' ? row.vehicle_id.trim() : '';
      const plate = typeof row.license_plate === 'string' ? row.license_plate.trim() : '';
      if (id && plate) {
        labels[id] = plate;
      }
    }
    return labels;
  } catch (err) {
    console.warn('Failed to fetch vehicles registry from database:', err);
    return {};
  }
}

/**
 * Resolves a human-readable vehicle label (license plate) from a vehicle_id,
 * falling back to the raw vehicle_id when no custom label is registered.
 */
export function getVehicleDisplayName(
  vehicleId: string,
  vehicleLabels?: VehicleLabelMap
): string {
  if (!vehicleId) return '';
  const mapped = vehicleLabels?.[vehicleId]?.trim();
  return mapped && mapped.length > 0 ? mapped : vehicleId;
}
