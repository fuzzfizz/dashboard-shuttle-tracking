import { FleetMap, FleetStats, TelemetryPayload, VehicleStatus } from '../types/telemetry';

export const OFFLINE_THRESHOLD_MS = 15000;

export type MovementTone = 'emerald' | 'amber' | 'slate' | 'rose';

export interface VehicleMovementDisplay {
  key: 'MOVING' | 'NO_GPS' | 'UNKNOWN' | 'SIGNAL_LOST';
  label: string;
  tone: MovementTone;
}

/**
 * Resolves display status from connection liveness + payload movement/gps_fix (excluding IDLE/PARKED).
 */
export function resolveVehicleMovementDisplay(
  telemetry: TelemetryPayload | null | undefined,
  isOnline: boolean = true
): VehicleMovementDisplay {
  if (!isOnline) {
    return { key: 'SIGNAL_LOST', label: 'Signal Lost', tone: 'rose' };
  }
  if (telemetry?.gps_fix === false || telemetry?.movement === 'NO_GPS') {
    return { key: 'NO_GPS', label: 'ไม่สามารถระบุพิกัด GPS', tone: 'amber' };
  }
  if (
    telemetry?.movement === 'MOVING' ||
    (telemetry?.movement === undefined && (telemetry?.speed ?? 0) > 2)
  ) {
    return { key: 'MOVING', label: 'รถกำลังเคลื่อนที่', tone: 'emerald' };
  }
  return { key: 'UNKNOWN', label: 'ไม่สามารถระบุสถานะรถ', tone: 'slate' };
}

export function computeVehicleStatus(
  telemetry: TelemetryPayload,
  lastSeen: number,
  now: number = Date.now()
): VehicleStatus {
  return {
    telemetry,
    lastSeen,
    isOnline: now - lastSeen < OFFLINE_THRESHOLD_MS,
  };
}

export function calculateFleetStats(
  fleet: FleetMap,
  lastSeenMap: Record<string, number>,
  now: number = Date.now()
): FleetStats {
  const vehicleList = Object.values(fleet);
  if (vehicleList.length === 0) {
    return { totalVehicles: 0, onlineVehicles: 0, averageSpeed: 0 };
  }

  let onlineCount = 0;
  let totalSpeed = 0;

  for (const v of vehicleList) {
    const lastSeen = lastSeenMap[v.vehicle_id] || 0;
    if (now - lastSeen < OFFLINE_THRESHOLD_MS) {
      onlineCount++;
    }
    totalSpeed += v.speed;
  }

  return {
    totalVehicles: vehicleList.length,
    onlineVehicles: onlineCount,
    averageSpeed: Math.round((totalSpeed / vehicleList.length) * 10) / 10,
  };
}
