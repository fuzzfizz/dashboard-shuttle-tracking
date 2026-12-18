import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  fetch7DayVehicleMetrics,
  fetchHistoricalMetricsRange,
  fetchTimeframeVehicleMetrics,
  fetchHistoricalVehicles,
} from '../historicalTelemetryService';
import * as supabaseClientModule from '../supabaseClient';

describe('historicalTelemetryService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('fetch7DayVehicleMetrics', () => {
    it('returns empty array when Supabase is not configured', async () => {
      vi.spyOn(supabaseClientModule, 'getSupabaseClient').mockReturnValue(null);

      const result = await fetch7DayVehicleMetrics();
      expect(result).toEqual([]);
    });

    it('returns empty array when query returns error', async () => {
      const mockQueryBuilder = {
        select: vi.fn().mockReturnThis(),
        gte: vi.fn().mockReturnThis(),
        lte: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        range: vi.fn().mockResolvedValue({ data: null, error: { message: 'DB Error' } }),
      };

      const mockSupabase = {
        from: vi.fn().mockReturnValue(mockQueryBuilder),
      } as any;

      vi.spyOn(supabaseClientModule, 'getSupabaseClient').mockReturnValue(mockSupabase);

      const result = await fetch7DayVehicleMetrics();
      expect(result).toEqual([]);
    });

    it('handles unexpected exceptions gracefully and returns empty array', async () => {
      const mockSupabase = {
        from: vi.fn().mockImplementation(() => {
          throw new Error('Network crash');
        }),
      } as any;

      vi.spyOn(supabaseClientModule, 'getSupabaseClient').mockReturnValue(mockSupabase);

      const result = await fetch7DayVehicleMetrics();
      expect(result).toEqual([]);
    });


    it('queries daily_vehicle_metrics for 7 days in Bangkok timezone and returns mapped records', async () => {
      const mockData = [
        { vehicle_id: 'shuttle-01', date: '2026-10-31', total_distance_km: 12.5 },
        { vehicle_id: 'shuttle-02', date: '2026-10-31', total_distance_km: 15.0 },
        { vehicle_id: 'shuttle-01', date: '2026-11-06', total_distance_km: 18.2 },
      ];

      const mockQueryBuilder = {
        select: vi.fn().mockReturnThis(),
        gte: vi.fn().mockReturnThis(),
        lte: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        range: vi.fn().mockResolvedValue({ data: mockData, count: mockData.length, error: null }),
      };

      const mockSupabase = {
        from: vi.fn().mockReturnValue(mockQueryBuilder),
      } as any;

      vi.spyOn(supabaseClientModule, 'getSupabaseClient').mockReturnValue(mockSupabase);

      // Reference date: 2026-11-06 at 15:00 Bangkok time (UTC 08:00)
      const refDate = new Date('2026-11-06T08:00:00.000Z');
      const result = await fetch7DayVehicleMetrics(refDate);

      expect(mockSupabase.from).toHaveBeenCalledWith('daily_vehicle_metrics');
      expect(mockQueryBuilder.select).toHaveBeenCalledWith('vehicle_id, date, total_distance_km', { count: 'exact' });
      // 7-day range ending on 2026-11-06 starts on 2026-10-31
      expect(mockQueryBuilder.gte).toHaveBeenCalledWith('date', '2026-10-31');
      expect(mockQueryBuilder.lte).toHaveBeenCalledWith('date', '2026-11-06');
      expect(mockQueryBuilder.order).toHaveBeenCalledWith('date', { ascending: true });

      expect(result).toEqual([
        { vehicle_id: 'shuttle-01', date: '2026-10-31', total_distance_km: 12.5 },
        { vehicle_id: 'shuttle-02', date: '2026-10-31', total_distance_km: 15.0 },
        { vehicle_id: 'shuttle-01', date: '2026-11-06', total_distance_km: 18.2 },
      ]);
    });
  });

  describe('fetchHistoricalMetricsRange', () => {
    it('continues from the actual row count when Supabase caps a page', async () => {
      const first = { vehicle_id: 'BUS-01', date: '2026-11-01', total_distance_km: 30.5 };
      const second = { vehicle_id: 'BUS-02', date: '2026-11-01', total_distance_km: 42.1 };
      const query = {
        select: vi.fn().mockReturnThis(),
        gte: vi.fn().mockReturnThis(),
        lte: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        range: vi.fn()
          .mockResolvedValueOnce({ data: [first], count: 2, error: null })
          .mockResolvedValueOnce({ data: [second], count: null, error: null }),
      };
      vi.spyOn(supabaseClientModule, 'getSupabaseClient').mockReturnValue({ from: vi.fn().mockReturnValue(query) } as any);

      expect(await fetchHistoricalMetricsRange('2026-11-01', '2026-11-18')).toEqual([first, second]);
      expect(query.range).toHaveBeenNthCalledWith(2, 1, 500);
    });

    it('returns empty array when Supabase is not configured', async () => {
      vi.spyOn(supabaseClientModule, 'getSupabaseClient').mockReturnValue(null);

      const result = await fetchHistoricalMetricsRange('2026-11-01', '2026-11-18');
      expect(result).toEqual([]);
    });

    it('returns empty array when startDateStr or endDateStr is missing', async () => {
      const mockSupabase = { from: vi.fn() } as any;
      vi.spyOn(supabaseClientModule, 'getSupabaseClient').mockReturnValue(mockSupabase);

      const res1 = await fetchHistoricalMetricsRange('', '2026-11-18');
      const res2 = await fetchHistoricalMetricsRange('2026-11-01', '');
      expect(res1).toEqual([]);
      expect(res2).toEqual([]);
      expect(mockSupabase.from).not.toHaveBeenCalled();
    });

    it('queries daily_vehicle_metrics between startDate and endDate in ascending order', async () => {
      const mockRows = [
        { vehicle_id: 'BUS-01', date: '2026-11-01', total_distance_km: 30.5 },
        { vehicle_id: 'BUS-02', date: '2026-11-02', total_distance_km: 42.1 },
      ];

      const mockQueryBuilder = {
        select: vi.fn().mockReturnThis(),
        gte: vi.fn().mockReturnThis(),
        lte: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        range: vi.fn().mockResolvedValue({ data: mockRows, count: mockRows.length, error: null }),
      };

      const mockSupabase = {
        from: vi.fn().mockReturnValue(mockQueryBuilder),
      } as any;

      vi.spyOn(supabaseClientModule, 'getSupabaseClient').mockReturnValue(mockSupabase);

      const result = await fetchHistoricalMetricsRange('2026-11-01', '2026-11-18');

      expect(mockSupabase.from).toHaveBeenCalledWith('daily_vehicle_metrics');
      expect(mockQueryBuilder.select).toHaveBeenCalledWith('vehicle_id, date, total_distance_km', { count: 'exact' });
      expect(mockQueryBuilder.gte).toHaveBeenCalledWith('date', '2026-11-01');
      expect(mockQueryBuilder.lte).toHaveBeenCalledWith('date', '2026-11-18');
      expect(mockQueryBuilder.order).toHaveBeenCalledWith('date', { ascending: true });
      expect(result).toEqual([
        { vehicle_id: 'BUS-01', date: '2026-11-01', total_distance_km: 30.5 },
        { vehicle_id: 'BUS-02', date: '2026-11-02', total_distance_km: 42.1 },
      ]);
    });

    it('returns empty array when Supabase query returns an error', async () => {
      const mockQueryBuilder = {
        select: vi.fn().mockReturnThis(),
        gte: vi.fn().mockReturnThis(),
        lte: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        range: vi.fn().mockResolvedValue({ data: null, error: { message: 'Database error' } }),
      };

      const mockSupabase = {
        from: vi.fn().mockReturnValue(mockQueryBuilder),
      } as any;

      vi.spyOn(supabaseClientModule, 'getSupabaseClient').mockReturnValue(mockSupabase);

      const result = await fetchHistoricalMetricsRange('2026-11-01', '2026-11-18');
      expect(result).toEqual([]);
    });

    it('handles unexpected exceptions gracefully and returns empty array', async () => {
      const mockSupabase = {
        from: vi.fn().mockImplementation(() => {
          throw new Error('Connection timeout');
        }),
      } as any;

      vi.spyOn(supabaseClientModule, 'getSupabaseClient').mockReturnValue(mockSupabase);

      const result = await fetchHistoricalMetricsRange('2026-11-01', '2026-11-18');
      expect(result).toEqual([]);
    });
  });

  describe('fetchTimeframeVehicleMetrics', () => {
    it('computes correct 6-days prior date for "week" timeframe', async () => {
      const mockQueryBuilder = {
        select: vi.fn().mockReturnThis(),
        gte: vi.fn().mockReturnThis(),
        lte: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        range: vi.fn().mockResolvedValue({ data: [], error: null }),
      };
      const mockSupabase = {
        from: vi.fn().mockReturnValue(mockQueryBuilder),
      } as any;
      vi.spyOn(supabaseClientModule, 'getSupabaseClient').mockReturnValue(mockSupabase);

      // Reference date: 2026-11-06 (UTC 08:00 is Bangkok 15:00)
      const refDate = new Date('2026-11-06T08:00:00.000Z');
      await fetchTimeframeVehicleMetrics('week', refDate);

      expect(mockQueryBuilder.gte).toHaveBeenCalledWith('date', '2026-10-31');
      expect(mockQueryBuilder.lte).toHaveBeenCalledWith('date', '2026-11-06');
    });

    it('computes correct 29-days prior date for "month" timeframe', async () => {
      const mockQueryBuilder = {
        select: vi.fn().mockReturnThis(),
        gte: vi.fn().mockReturnThis(),
        lte: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        range: vi.fn().mockResolvedValue({ data: [], error: null }),
      };
      const mockSupabase = {
        from: vi.fn().mockReturnValue(mockQueryBuilder),
      } as any;
      vi.spyOn(supabaseClientModule, 'getSupabaseClient').mockReturnValue(mockSupabase);

      const refDate = new Date('2026-11-06T08:00:00.000Z');
      await fetchTimeframeVehicleMetrics('month', refDate);

      // 2026-11-06 minus 29 days is 2026-10-08
      expect(mockQueryBuilder.gte).toHaveBeenCalledWith('date', '2026-10-08');
      expect(mockQueryBuilder.lte).toHaveBeenCalledWith('date', '2026-11-06');
    });

    it('computes correct 364-days prior date for "year" timeframe', async () => {
      const mockQueryBuilder = {
        select: vi.fn().mockReturnThis(),
        gte: vi.fn().mockReturnThis(),
        lte: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        range: vi.fn().mockResolvedValue({ data: [], error: null }),
      };
      const mockSupabase = {
        from: vi.fn().mockReturnValue(mockQueryBuilder),
      } as any;
      vi.spyOn(supabaseClientModule, 'getSupabaseClient').mockReturnValue(mockSupabase);

      const refDate = new Date('2026-11-06T08:00:00.000Z');
      await fetchTimeframeVehicleMetrics('year', refDate);

      // 2026-11-06 minus 364 days is 2025-11-07
      expect(mockQueryBuilder.gte).toHaveBeenCalledWith('date', '2025-11-07');
      expect(mockQueryBuilder.lte).toHaveBeenCalledWith('date', '2026-11-06');
    });

    it('uses current Bangkok date when referenceDate is omitted', async () => {
      const mockQueryBuilder = {
        select: vi.fn().mockReturnThis(),
        gte: vi.fn().mockReturnThis(),
        lte: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        range: vi.fn().mockResolvedValue({ data: [], error: null }),
      };
      const mockSupabase = {
        from: vi.fn().mockReturnValue(mockQueryBuilder),
      } as any;
      vi.spyOn(supabaseClientModule, 'getSupabaseClient').mockReturnValue(mockSupabase);

      const result = await fetchTimeframeVehicleMetrics('week');
      expect(result).toEqual([]);
      expect(mockQueryBuilder.gte).toHaveBeenCalled();
      expect(mockQueryBuilder.lte).toHaveBeenCalled();
    });
  });

  describe('fetchHistoricalVehicles', () => {
    it('uses vehicles registry as primary source without scanning daily_vehicle_metrics when populated', async () => {
      const queriedTables: string[] = [];
      const mockSupabase = {
        from: vi.fn((table: string) => {
          queriedTables.push(table);
          if (table === 'vehicles') {
            return {
              select: vi.fn().mockResolvedValue({
                data: [
                  { vehicle_id: 'shuttle-02', license_plate: 'ขค-5678' },
                  { vehicle_id: 'shuttle-01', license_plate: 'กข-1234' },
                ],
                error: null,
              }),
            };
          }
          return {
            select: vi.fn().mockResolvedValue({ data: [], error: null }),
          };
        }),
      } as any;

      vi.spyOn(supabaseClientModule, 'getSupabaseClient').mockReturnValue(mockSupabase);

      const result = await fetchHistoricalVehicles();

      expect(queriedTables).toEqual(['vehicles']);
      expect(result).toEqual([
        { id: 'shuttle-01', name: 'กข-1234' },
        { id: 'shuttle-02', name: 'ขค-5678' },
      ]);
    });
  });
});
