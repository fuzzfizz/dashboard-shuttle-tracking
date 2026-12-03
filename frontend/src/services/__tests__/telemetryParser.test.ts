import { describe, it, expect } from 'vitest';
import { parseTelemetryPayload } from '../telemetryParser';

describe('parseTelemetryPayload', () => {
  it('parses valid telemetry JSON', () => {
    const raw = JSON.stringify({
      vehicle_id: 'shuttle-01',
      lat: 13.7563,
      lng: 100.5018,
      speed: 25.4,
      heading: 180,
      timestamp: 1729412400000,
    });
    const parsed = parseTelemetryPayload(raw);
    expect(parsed).toEqual({
      vehicle_id: 'shuttle-01',
      lat: 13.7563,
      lng: 100.5018,
      speed: 25.4,
      heading: 180,
      timestamp: 1729412400000,
      movement: 'MOVING',
    });
  });

  it('parses new hardware JSON with latitude/longitude, ISO timestamp, gps_fix, movement, and relay distance', () => {
    const raw = JSON.stringify({
      vehicle_id: 'CAR001',
      latitude: 18.796143,
      longitude: 98.952134,
      speed: 45.5,
      heading: 180,
      altitude: 310.5,
      satellites: 12,
      gps_fix: true,
      ignition: true,
      movement: 'MOVING',
      timestamp: '2026-12-03T09:30:00+07:00',
      daily_distance_km: 12.34,
      hourly_distance_km: { '9': 4.5 },
    });

    const parsed = parseTelemetryPayload(raw, 'VehicleTracking/Vehicle/CAR001');
    expect(parsed).toEqual({
      vehicle_id: 'CAR001',
      lat: 18.796143,
      lng: 98.952134,
      speed: 45.5,
      heading: 180,
      timestamp: Date.parse('2026-12-03T09:30:00+07:00'),
      gps_fix: true,
      satellites: 12,
      movement: 'MOVING',
      altitude: 310.5,
      ignition: true,
      daily_distance_km: 12.34,
      hourly_distance_km: { 9: 4.5 },
    });
  });

  it('normalizes IDLE/PARKED to UNKNOWN and gps_fix false to NO_GPS', () => {
    const parkedRaw = JSON.stringify({
      vehicle_id: 'CAR001',
      latitude: 18.79,
      longitude: 98.95,
      speed: 0,
      movement: 'PARKED',
      gps_fix: true,
      timestamp: '2026-12-03T09:30:00+07:00',
    });
    expect(parseTelemetryPayload(parkedRaw)?.movement).toBe('UNKNOWN');

    const noGpsRaw = JSON.stringify({
      vehicle_id: 'CAR001',
      latitude: 0,
      longitude: 0,
      gps_fix: false,
      timestamp: '2026-12-03T09:30:00+07:00',
    });
    const noGpsParsed = parseTelemetryPayload(noGpsRaw);
    expect(noGpsParsed?.movement).toBe('NO_GPS');
    expect(noGpsParsed?.speed).toBe(0);
  });

  it('extracts vehicle_id from topic when payload does not specify vehicle_id', () => {
    const rawWithoutId = JSON.stringify({
      lat: 18.7891,
      lng: 98.9752,
      speed: 30.0,
      heading: 90,
      timestamp: 1729412400000,
    });

    const parsedFromVehicleTrackingTopic = parseTelemetryPayload(
      rawWithoutId,
      'VehicleTracking/Vehicle/CAR001'
    );
    expect(parsedFromVehicleTrackingTopic?.vehicle_id).toBe('CAR001');

    const parsedFromNewTopic = parseTelemetryPayload(rawWithoutId, 'shuttle/shuttle-cmu-01');
    expect(parsedFromNewTopic?.vehicle_id).toBe('shuttle-cmu-01');

    const parsedFromLegacyTopic = parseTelemetryPayload(rawWithoutId, 'shuttle/fleet/v1/shuttle-cmu-02/telemetry');
    expect(parsedFromLegacyTopic?.vehicle_id).toBe('shuttle-cmu-02');
  });

  it('rejects invalid or incomplete payloads', () => {
    expect(parseTelemetryPayload('invalid json')).toBeNull();
    expect(parseTelemetryPayload(JSON.stringify({ lat: 13.75 }))).toBeNull();
    expect(parseTelemetryPayload(JSON.stringify({ vehicle_id: 'v1', lat: 'not-a-number', lng: 100 }))).toBeNull();
  });
});
