export interface VehicleRecord {
  vehicle_id: string;
  license_plate: string;
  created_at: string;
  updated_at: string;
}

export type VehicleLabelMap = Record<string, string>;
