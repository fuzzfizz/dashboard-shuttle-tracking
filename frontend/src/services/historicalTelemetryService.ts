import { getSupabaseClient } from './supabaseClient';
import { getBangkokDate } from './historicalDateUtils';
import { DailyRecordItem } from './analyticsCalculator';
import { fetchVehicleLabels, getVehicleDisplayName } from './vehicleRegistryService';

export async function fetchHistoricalVehicles(): Promise<Array<{ id: string; name: string }>> {
  const supabase = getSupabaseClient();
  if (!supabase) return [];

  try {
    // 1. Primary source: `vehicles` registry table
    const labels = await fetchVehicleLabels();
    const registeredIds = Object.keys(labels);
    if (registeredIds.length > 0) {
      return registeredIds
        .map((id) => ({
          id,
          name: getVehicleDisplayName(id, labels),
        }))
        .sort((a, b) => a.name.localeCompare(b.name));
    }

    // 2. Fallback when `vehicles` is empty: query unique vehicle_ids from daily_vehicle_metrics
    const { data: metricsData, error: metricsError } = await supabase
      .from('daily_vehicle_metrics')
      .select('vehicle_id');

    const idsSet = new Set<string>();
    if (!metricsError && metricsData) {
      metricsData.forEach((row: any) => {
        if (row.vehicle_id) idsSet.add(row.vehicle_id);
      });
    }

    return Array.from(idsSet).map((id) => ({
      id,
      name: id,
    }));
  } catch (err) {
    console.warn('Failed to fetch historical vehicles from database:', err);
    return [];
  }
}

export async function fetchHistoricalMetricsRange(
  startDateStr: string,
  endDateStr: string
): Promise<DailyRecordItem[]> {
  const supabase = getSupabaseClient();
  if (!supabase || !startDateStr || !endDateStr) return [];

  try {
    const { data, error } = await supabase
      .from('daily_vehicle_metrics')
      .select('vehicle_id, date, total_distance_km')
      .gte('date', startDateStr)
      .lte('date', endDateStr)
      .order('date', { ascending: true });

    if (error || !data) {
      if (error) {
        console.warn('Failed to fetch historical metrics range:', error);
      }
      return [];
    }

    return data.map((row: any) => ({
      vehicle_id: String(row.vehicle_id || ''),
      date: String(row.date),
      total_distance_km: Number(row.total_distance_km) || 0,
    }));
  } catch (err) {
    console.warn('Exception during fetchHistoricalMetricsRange:', err);
    return [];
  }
}

export async function fetchTimeframeVehicleMetrics(
  timeframe: 'week' | 'month' | 'year',
  referenceDate: Date = new Date()
): Promise<DailyRecordItem[]> {
  const todayDateStr = getBangkokDate(referenceDate);
  const [year, month, day] = todayDateStr.split('-').map(Number);
  const startDate = new Date(Date.UTC(year, month - 1, day));

  if (timeframe === 'week') {
    startDate.setUTCDate(startDate.getUTCDate() - 6);
  } else if (timeframe === 'month') {
    startDate.setUTCDate(startDate.getUTCDate() - 29);
  } else if (timeframe === 'year') {
    startDate.setUTCDate(startDate.getUTCDate() - 364);
  }

  const startDateStr = startDate.toISOString().slice(0, 10);
  return fetchHistoricalMetricsRange(startDateStr, todayDateStr);
}

export async function fetch7DayVehicleMetrics(
  referenceDate: Date = new Date()
): Promise<DailyRecordItem[]> {
  return fetchTimeframeVehicleMetrics('week', referenceDate);
}
