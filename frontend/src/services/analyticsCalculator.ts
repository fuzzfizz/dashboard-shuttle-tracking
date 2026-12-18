import { DailyMetricsMap } from '../types/metrics';
import { FleetMap } from '../types/telemetry';
import { getAnalyticsDateRange, shiftBangkokDate } from './historicalDateUtils';

export interface FleetAnalyticsSummary {
  totalDistanceKm: number;
  avgDistanceKm: number;
  topVehicleId: string;
  topVehicleDistanceKm: number;
  totalActiveMinutes: number;
  vehicleCount: number;
}

export interface VehicleComparisonItem {
  vehicleId: string;
  distanceKm: number | null;
  percentageOfMax: number;
  activeMinutes: number;
}

export interface DailyRecordItem {
  vehicle_id?: string;
  date: string;
  total_distance_km: number;
}

export type AnalyticsTimeframe = 'today' | 'week' | 'month' | 'year';

export interface TrendDayPoint {
  date: string;
  dayLabel: string;
  totalDistanceKm: number | null;
  isToday: boolean;
  recordedDays?: number;
  elapsedDays?: number;
}

export interface HourlyActivityPoint {
  hour: number;
  hourLabel: string;
  intensity: number; // 0 to 1 scale
  distanceKm: number | null;
  isPeak: boolean;
}

export function calculateFleetAnalyticsSummary(
  dailyMetrics: DailyMetricsMap,
  vehicles: FleetMap
): FleetAnalyticsSummary {
  const allIds = Array.from(new Set([...Object.keys(dailyMetrics), ...Object.keys(vehicles)]));
  if (allIds.length === 0) {
    return {
      totalDistanceKm: 0,
      avgDistanceKm: 0,
      topVehicleId: '-',
      topVehicleDistanceKm: 0,
      totalActiveMinutes: 0,
      vehicleCount: 0,
    };
  }

  let totalDistance = 0;
  let totalMinutes = 0;
  let maxDistance = -1;
  let topId = '-';

  for (const id of allIds) {
    const metric = dailyMetrics[id];
    const dist = metric?.total_distance_km ?? 0;
    const mins = metric?.active_minutes ?? 0;
    totalDistance += dist;
    totalMinutes += mins;

    if (dist > maxDistance) {
      maxDistance = dist;
      topId = id;
    }
  }

  const vehicleCount = allIds.length;
  const avgDistance = vehicleCount > 0 ? totalDistance / vehicleCount : 0;

  return {
    totalDistanceKm: Math.round(totalDistance * 100) / 100,
    avgDistanceKm: Math.round(avgDistance * 100) / 100,
    topVehicleId: topId,
    topVehicleDistanceKm: maxDistance > 0 ? Math.round(maxDistance * 100) / 100 : 0,
    totalActiveMinutes: totalMinutes,
    vehicleCount,
  };
}

function comparisonItems(distances: Map<string, number | null>, dailyMetrics: DailyMetricsMap): VehicleComparisonItem[] {
  const max = Math.max(1, ...Array.from(distances.values(), (distance) => distance ?? 0));
  return Array.from(distances, ([vehicleId, distanceKm]) => ({
    vehicleId,
    distanceKm: distanceKm === null ? null : Math.round(distanceKm * 100) / 100,
    percentageOfMax: Math.round(((distanceKm ?? 0) / max) * 100),
    activeMinutes: dailyMetrics[vehicleId]?.active_minutes ?? 0,
  })).sort((a, b) => (b.distanceKm ?? -1) - (a.distanceKm ?? -1) || a.vehicleId.localeCompare(b.vehicleId));
}

export function computeVehicleComparisonData(dailyMetrics: DailyMetricsMap, vehicles: FleetMap): VehicleComparisonItem[] {
  const ids = new Set([...Object.keys(vehicles), ...Object.keys(dailyMetrics)]);
  return comparisonItems(new Map(Array.from(ids, (id) => [id, dailyMetrics[id]?.total_distance_km ?? null])), dailyMetrics);
}

function collectDistanceRecords(
  dailyMetrics: DailyMetricsMap,
  historicalRecords: DailyRecordItem[],
  start: string,
  end: string
) {
  const byDate = new Map<string, Map<string | undefined, number>>();
  const add = (record: DailyRecordItem) => {
    if (record.date < start || record.date > end || !Number.isFinite(record.total_distance_km) || record.total_distance_km < 0) return;
    const day = byDate.get(record.date) ?? new Map<string | undefined, number>();
    day.set(record.vehicle_id, record.total_distance_km);
    byDate.set(record.date, day);
  };
  historicalRecords.forEach(add);
  Object.values(dailyMetrics).filter((metric) => metric.date === end).forEach(add);
  return byDate;
}

export function computeVehicleComparisonForTimeframe(
  timeframe: AnalyticsTimeframe,
  dailyMetrics: DailyMetricsMap,
  historicalRecords: DailyRecordItem[] = [],
  vehicles: FleetMap = {},
  referenceDate?: Date
): { items: VehicleComparisonItem[]; avgDistanceKm: number | null } {
  const sample = Object.values(dailyMetrics)[0]?.date;
  const ref = referenceDate ?? (sample ? new Date(sample + 'T12:00:00Z') : new Date());
  const { start, end } = getAnalyticsDateRange(timeframe, ref);
  const distances = new Map<string, number | null>(
    Array.from(new Set([...Object.keys(vehicles), ...Object.keys(dailyMetrics)]), (id) => [id, null])
  );
  for (const day of collectDistanceRecords(dailyMetrics, historicalRecords, start, end).values()) {
    for (const [id, distance] of day) {
      if (id) distances.set(id, (distances.get(id) ?? 0) + distance);
    }
  }

  const items = comparisonItems(distances, dailyMetrics);
  const observed = items.flatMap((item) => item.distanceKm === null ? [] : [item.distanceKm]);
  const avgDistanceKm = observed.length
    ? Math.round(observed.reduce((sum, km) => sum + km, 0) * 100 / observed.length) / 100
    : null;
  return { items, avgDistanceKm };
}

export function compute7DayTrendData(
  dailyMetrics: DailyMetricsMap,
  pastDailyRecords: DailyRecordItem[] = [],
  referenceDate: Date = new Date(),
  selectedVehicleId?: string | null
): TrendDayPoint[] {
  return computeTimeframeTrendData('week', dailyMetrics, pastDailyRecords, referenceDate, selectedVehicleId);
}

export function computeTimeframeTrendData(
  timeframe: AnalyticsTimeframe,
  dailyMetrics: DailyMetricsMap,
  pastDailyRecords: DailyRecordItem[] = [],
  referenceDate: Date = new Date(),
  selectedVehicleId?: string | null
): TrendDayPoint[] {
  const { start, end } = getAnalyticsDateRange(timeframe, referenceDate);
  const records = collectDistanceRecords(dailyMetrics, pastDailyRecords, start, end);
  const specificVehicle = selectedVehicleId && selectedVehicleId !== 'all' ? selectedVehicleId : null;
  const monthly = timeframe === 'year';
  const periods = new Map<string, TrendDayPoint>();
  const labelFormat = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Bangkok',
    ...(monthly ? { month: 'short' } : timeframe === 'week'
      ? { weekday: 'short', day: 'numeric' }
      : { day: 'numeric', month: 'short' }),
  });

  for (let date = start; date <= end; date = shiftBangkokDate(date, 1)) {
    const key = monthly ? date.slice(0, 7) + '-01' : date;
    let point = periods.get(key);
    if (!point) {
      point = {
        date: key,
        dayLabel: !monthly && date === end ? 'Today' : labelFormat.format(new Date(key + 'T12:00:00Z')),
        totalDistanceKm: null,
        isToday: monthly ? key.slice(0, 7) === end.slice(0, 7) : date === end,
        recordedDays: 0,
        elapsedDays: 0,
      };
      periods.set(key, point);
    }
    point.elapsedDays = (point.elapsedDays ?? 0) + 1;

    const day = records.get(date);
    const values = specificVehicle ? [day?.get(specificVehicle)] : Array.from(day?.values() ?? []);
    for (const value of values) {
      if (value !== undefined) point.totalDistanceKm = (point.totalDistanceKm ?? 0) + value;
    }
    if (values.some((value) => value !== undefined)) point.recordedDays = (point.recordedDays ?? 0) + 1;
  }

  return Array.from(periods.values(), (point) => ({
    ...point,
    totalDistanceKm: point.totalDistanceKm === null ? null : Math.round(point.totalDistanceKm * 100) / 100,
  }));
}

export function computeHourlyActivityData(
  hourlyMap: Record<string, Record<number, number>>,
  selectedVehicleId?: string | null
): HourlyActivityPoint[] {
  const maps = selectedVehicleId && selectedVehicleId !== 'all'
    ? [hourlyMap[selectedVehicleId] ?? {}]
    : Object.values(hourlyMap);
  const recorded = new Map<number, number>();
  for (const map of maps) {
    for (const [key, distance] of Object.entries(map)) {
      const hour = Number(key);
      if (!Number.isInteger(hour) || hour < 0 || hour > 23 || !Number.isFinite(distance) || distance < 0) continue;
      recorded.set(hour, (recorded.get(hour) ?? 0) + distance);
    }
  }
  const minHour = Math.min(6, ...recorded.keys());
  const maxHour = Math.max(20, ...recorded.keys());
  const maxDistance = Math.max(0, ...recorded.values());

  return Array.from({ length: maxHour - minHour + 1 }, (_, index) => {
    const hour = index + minHour;
    const distance = recorded.get(hour);
    return {
      hour,
      hourLabel: String(hour).padStart(2, '0') + ':00',
      distanceKm: distance === undefined ? null : Math.round(distance * 100) / 100,
      intensity: maxDistance > 0 ? (distance ?? 0) / maxDistance : 0,
      isPeak: maxDistance > 0 && distance === maxDistance,
    };
  });
}
