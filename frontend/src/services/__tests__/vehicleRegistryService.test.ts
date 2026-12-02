import { describe, it, expect, beforeEach, vi } from 'vitest';
import { fetchVehicleLabels, getVehicleDisplayName } from '../vehicleRegistryService';
import * as supabaseClientModule from '../supabaseClient';

describe('vehicleRegistryService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('getVehicleDisplayName', () => {
    it('returns mapped license plate when available', () => {
      const labels = { 'shuttle-01': '30-1234 ชม', 'shuttle-02': 'นข 5678' };
      expect(getVehicleDisplayName('shuttle-01', labels)).toBe('30-1234 ชม');
      expect(getVehicleDisplayName('shuttle-02', labels)).toBe('นข 5678');
    });

    it('falls back to raw vehicle_id when label is missing or blank', () => {
      const labels = { 'shuttle-01': '   ' };
      expect(getVehicleDisplayName('shuttle-01', labels)).toBe('shuttle-01');
      expect(getVehicleDisplayName('shuttle-99', labels)).toBe('shuttle-99');
      expect(getVehicleDisplayName('shuttle-99')).toBe('shuttle-99');
    });
  });

  describe('fetchVehicleLabels', () => {
    it('returns empty object when Supabase is not configured', async () => {
      vi.spyOn(supabaseClientModule, 'getSupabaseClient').mockReturnValue(null);
      const result = await fetchVehicleLabels();
      expect(result).toEqual({});
    });

    it('maps vehicle_id to license_plate from Supabase vehicles table', async () => {
      const mockSelect = vi.fn().mockResolvedValue({
        data: [
          { vehicle_id: 'shuttle-01', license_plate: '30-1234 ชม' },
          { vehicle_id: 'shuttle-02', license_plate: ' นข-5678 ' },
          { vehicle_id: 'shuttle-03', license_plate: '   ' },
        ],
        error: null,
      });
      const mockFrom = vi.fn().mockReturnValue({ select: mockSelect });
      vi.spyOn(supabaseClientModule, 'getSupabaseClient').mockReturnValue({ from: mockFrom } as any);

      const result = await fetchVehicleLabels();
      expect(mockFrom).toHaveBeenCalledWith('vehicles');
      expect(mockSelect).toHaveBeenCalledWith('vehicle_id, license_plate');
      expect(result).toEqual({
        'shuttle-01': '30-1234 ชม',
        'shuttle-02': 'นข-5678',
      });
    });

    it('returns empty object gracefully on database error', async () => {
      const mockSelect = vi.fn().mockResolvedValue({
        data: null,
        error: { message: 'relation "vehicles" does not exist' },
      });
      const mockFrom = vi.fn().mockReturnValue({ select: mockSelect });
      vi.spyOn(supabaseClientModule, 'getSupabaseClient').mockReturnValue({ from: mockFrom } as any);

      const result = await fetchVehicleLabels();
      expect(result).toEqual({});
    });
  });
});
