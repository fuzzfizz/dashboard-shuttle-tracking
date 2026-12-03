export type ConnectionStatus = 'connecting' | 'connected' | 'disconnected' | 'error';

export type VehicleMovementStatus = 'MOVING' | 'NO_GPS' | 'UNKNOWN' | 'IDLE' | 'PARKED' | string;

export interface TelemetryPayload {
  vehicle_id: string;
  lat: number;
  lng: number;
  speed: number;
  heading?: number;
  timestamp: number;
  gps_fix?: boolean;
  satellites?: number;
  movement?: VehicleMovementStatus;
  altitude?: number;
  ignition?: boolean;
  daily_distance_km?: number;
  hourly_distance_km?: Record<number, number>;
  is_snapshot?: boolean;
}

export type FleetMap = Record<string, TelemetryPayload>;

export interface VehicleStatus {
  telemetry: TelemetryPayload;
  lastSeen: number;
  isOnline: boolean;
}

export interface FleetStats {
  totalVehicles: number;
  onlineVehicles: number;
  averageSpeed: number;
}

export interface UseShuttleTelemetryOptions {
  brokerUrl?: string;
  topic?: string;
  username?: string;
  password?: string;
  streamUrl?: string;
  mode?: 'mqtt' | 'sse' | 'auto';
}
