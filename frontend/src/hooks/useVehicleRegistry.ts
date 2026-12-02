import { useCallback, useEffect, useState } from 'react';
import { VehicleLabelMap } from '../types/vehicle';
import { fetchVehicleLabels, getVehicleDisplayName } from '../services/vehicleRegistryService';
import { isSupabaseConfigured } from '../services/supabaseClient';

/**
 * Loads vehicle_id -> license_plate mappings once on mount / page refresh.
 */
export function useVehicleRegistry() {
  const [vehicleLabels, setVehicleLabels] = useState<VehicleLabelMap>({});

  useEffect(() => {
    if (!isSupabaseConfigured()) return;

    let isMounted = true;
    fetchVehicleLabels().then((labels) => {
      if (isMounted && labels && Object.keys(labels).length > 0) {
        setVehicleLabels(labels);
      }
    });

    return () => {
      isMounted = false;
    };
  }, []);

  const resolveVehicleLabel = useCallback(
    (vehicleId: string) => getVehicleDisplayName(vehicleId, vehicleLabels),
    [vehicleLabels]
  );

  return {
    vehicleLabels,
    resolveVehicleLabel,
  };
}
