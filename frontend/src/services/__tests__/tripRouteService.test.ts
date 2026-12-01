import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  calculateTripRoute,
  getCachedTripRoute,
  clearTripRouteCache,
} from '../tripRouteService';
import { TripLocation } from '../../types/trip';

describe('tripRouteService', () => {
  const pickup: TripLocation = { lat: 18.7883, lng: 98.9853, name: 'Faculty of Pharmacy' };
  const dropoff: TripLocation = { lat: 18.7900, lng: 98.9900, name: 'Maharaj Hospital' };

  beforeEach(() => {
    clearTripRouteCache();
    localStorage.removeItem('mapbox_access_token');
    vi.restoreAllMocks();
  });

  afterEach(() => {
    clearTripRouteCache();
    localStorage.removeItem('mapbox_access_token');
  });

  it('returns straight geodesic fallback without calling OSRM when no Mapbox token is configured', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const trip = await calculateTripRoute('EV-01', pickup, dropoff);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(trip.vehicleId).toBe('EV-01');
    expect(trip.plannedPath).toEqual([
      [18.7883, 98.9853],
      [18.7900, 98.9900],
    ]);
  });

  it('serves cached route without making a network request when called with identical coordinates', async () => {
    localStorage.setItem('mapbox_access_token', 'pk.testToken');

    const mockMapboxResponse = {
      code: 'Ok',
      routes: [
        {
          geometry: {
            coordinates: [
              [98.9853, 18.7883],
              [98.9900, 18.7900],
            ],
          },
          distance: 850,
          duration: 120,
        },
      ],
    };

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => mockMapboxResponse,
    } as Response);

    // Call 1 -> Network fetch
    const trip1 = await calculateTripRoute('EV-01', pickup, dropoff);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    // Call 2 -> Cache hit (0 requests)
    const trip2 = await calculateTripRoute('EV-01', pickup, dropoff);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(trip2.plannedPath).toEqual(trip1.plannedPath);

    // Direct cache check
    const cached = getCachedTripRoute('EV-01', pickup, dropoff);
    expect(cached).not.toBeNull();
  });

  it('provides straight geodesic fallback path when Mapbox API fails (never falls back to OSRM)', async () => {
    localStorage.setItem('mapbox_access_token', 'pk.testToken');
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('Network error'));

    const trip = await calculateTripRoute('EV-01', pickup, dropoff);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).not.toHaveBeenCalledWith(expect.stringContaining('project-osrm.org'));
    expect(trip.vehicleId).toBe('EV-01');
    expect(trip.plannedPath).toHaveLength(2);
    expect(trip.plannedPath[0]).toEqual([18.7883, 98.9853]);
    expect(trip.plannedPath[1]).toEqual([18.7900, 98.9900]);
  });

  it('uses Mapbox Directions with alternatives and extracts divergent branches when token is configured', async () => {
    localStorage.setItem('mapbox_access_token', 'pk.testToken');

    const mockMapboxResponse = {
      code: 'Ok',
      routes: [
        {
          geometry: {
            coordinates: [
              [98.9850, 18.7800],
              [98.7850, 18.7850],
              [98.9850, 18.7900],
            ],
          },
          distance: 1100,
          duration: 140,
        },
        {
          geometry: {
            coordinates: [
              [98.9850, 18.7800],
              [98.9950, 18.7850], // Divergent detour
              [98.9850, 18.7900],
            ],
          },
          distance: 1300,
          duration: 170,
        },
      ],
    };

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => mockMapboxResponse,
    } as Response);

    const trip = await calculateTripRoute('EV-01', pickup, dropoff);

    expect(fetchSpy).toHaveBeenCalledWith(expect.stringContaining('api.mapbox.com/directions/v5/mapbox/driving-traffic'));
    expect(fetchSpy).toHaveBeenCalledWith(expect.stringContaining('alternatives=true'));
    expect(trip.plannedPath).toHaveLength(3);
    expect(trip.alternativePaths).toBeDefined();
    expect(trip.alternativePaths!.length).toBeGreaterThan(0);
  });
});
