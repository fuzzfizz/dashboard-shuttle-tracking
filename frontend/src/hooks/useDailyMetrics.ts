import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { FleetMap } from '../types/telemetry';
import { DailyMetricsMap } from '../types/metrics';
import { getSupabaseClient, isSupabaseConfigured } from '../services/supabaseClient';
import { calculateDistanceIncrement, CoordinatePoint } from '../services/distanceCalculator';
import { getBangkokDate, getBangkokHour } from '../services/historicalDateUtils';
import { DailyRecordItem } from '../services/analyticsCalculator';
import { fetch7DayVehicleMetrics } from '../services/historicalTelemetryService';

export { getBangkokDate };

type HourlyDistanceMap = Record<string, Record<number, number>>;
const EMPTY_HOURLY_MAP: HourlyDistanceMap = {};

function normalizeHourlyMap(raw: unknown): Record<number, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const map: Record<number, number> = {};
  for (const [hStr, distVal] of Object.entries(raw as Record<string, unknown>)) {
    const h = Number(hStr);
    if (Number.isInteger(h) && h >= 0 && h <= 23 && typeof distVal === 'number' && Number.isFinite(distVal) && distVal >= 0) {
      map[h] = Math.round(distVal * 100) / 100;
    }
  }
  return map;
}

export function useDailyMetrics(vehicles: FleetMap) {
  const [dailyRecords, setDailyMetrics] = useState<DailyMetricsMap>({});
  const [past7DayRecords, setPast7DayRecords] = useState<DailyRecordItem[]>([]);
  const [hourlyRecords, setHourlyRecords] = useState<{ date: string; distances: HourlyDistanceMap }>();
  const [isLoading, setIsLoading] = useState<boolean>(false);

  // In-memory tracking of previous coordinate and active seconds per vehicle (for direct-MQTT fallback)
  const prevCoordsRef = useRef<Record<string, CoordinatePoint>>({});
  const activeSecondsRef = useRef<Record<string, number>>({});
  const isMountedRef = useRef<boolean>(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const todayStr = getBangkokDate();
  const currentDateRef = useRef(todayStr);
  currentDateRef.current = todayStr;
  const dailyMetrics = useMemo(() => Object.fromEntries(
    Object.entries(dailyRecords).filter(([, metric]) => metric.date === todayStr)
  ), [dailyRecords, todayStr]);
  const hourlyDistanceMap = hourlyRecords?.date === todayStr ? hourlyRecords.distances : EMPTY_HOURLY_MAP;

  // Fetch metrics (including hourly_distance_km JSONB) from Supabase if configured
  const fetchSupabaseMetrics = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase || !isMountedRef.current) return;

    try {
      if (isMountedRef.current) setIsLoading(true);

      const [metricsResult, sevenDayResult] = await Promise.allSettled([
        supabase
          .from('daily_vehicle_metrics')
          .select('*')
          .eq('date', todayStr),
        fetch7DayVehicleMetrics(),
      ]);
      if (!isMountedRef.current || currentDateRef.current !== todayStr) return;

      if (metricsResult.status === 'fulfilled') {
        const { data, error } = metricsResult.value;
        if (!error && data) {
          setDailyMetrics((prev) => {
            const next: DailyMetricsMap = { ...prev };
            for (const row of data) {
              const vId = row.vehicle_id;
              const existing = prev[vId]?.date === todayStr ? prev[vId] : undefined;
              if (row.date !== todayStr) continue;
              const remoteDistance = Math.round((Number(row.total_distance_km) || 0) * 100) / 100;
              const remoteMaxSpeed = Number(row.max_speed_kmh) || 0;
              const remoteActiveMinutes = Number(row.active_minutes) || 0;

              next[vId] = {
                vehicle_id: vId,
                date: row.date,
                total_distance_km: existing
                  ? Math.max(existing.total_distance_km, remoteDistance)
                  : remoteDistance,
                max_speed_kmh: existing
                  ? Math.max(existing.max_speed_kmh, remoteMaxSpeed)
                  : remoteMaxSpeed,
                avg_speed_kmh: Number(row.avg_speed_kmh) || (existing?.avg_speed_kmh ?? 0),
                active_minutes: existing
                  ? Math.max(existing.active_minutes, remoteActiveMinutes)
                  : remoteActiveMinutes,
                hourly_distance_km: row.hourly_distance_km || existing?.hourly_distance_km,
                last_updated_at: row.last_updated_at || existing?.last_updated_at || new Date().toISOString(),
              };
            }
            return next;
          });

          setHourlyRecords((prev) => {
            const next = prev?.date === todayStr ? { ...prev.distances } : {};
            for (const row of data) {
              if (row.date !== todayStr) continue;
              const vId = row.vehicle_id;
              const remoteHourly = normalizeHourlyMap(row.hourly_distance_km);
              if (Object.keys(remoteHourly).length === 0) continue;

              next[vId] = { ...(next[vId] || {}) };
              for (const [hStr, dist] of Object.entries(remoteHourly)) {
                const h = Number(hStr);
                next[vId][h] = Math.max(next[vId][h] || 0, dist);
              }
            }
            return { date: todayStr, distances: next };
          });
        }
      } else {
        console.warn('Supabase daily metrics query error:', metricsResult.reason);
      }

      if (sevenDayResult.status === 'fulfilled' && sevenDayResult.value) {
        setPast7DayRecords(sevenDayResult.value);
      }
    } catch (err) {
      console.warn('Supabase daily metrics query error:', err);
    } finally {
      if (isMountedRef.current && currentDateRef.current === todayStr) {
        setIsLoading(false);
      }
    }
  }, [todayStr]);

  // Initial fetch and 30-second refetch interval
  useEffect(() => {
    if (isSupabaseConfigured()) {
      fetchSupabaseMetrics();
      const interval = setInterval(fetchSupabaseMetrics, 30000);
      return () => clearInterval(interval);
    }
  }, [fetchSupabaseMetrics]);

  // Real-time distance & hourly updates:
  // Uses authoritative daily_distance_km / hourly_distance_km streamed from worker SSE when present;
  // falls back to calculateDistanceIncrement only when running direct MQTT without backend relay.
  useEffect(() => {
    const relayUpdates: Record<
      string,
      { totalDistanceKm: number; speed: number; hourlyMap?: Record<number, number> }
    > = {};
    const fallbackUpdates: Record<string, { distance: number; maxSpeed: number; addedMinutes: number }> = {};
    const fallbackHourlyUpdates: Record<string, number> = {};

    for (const vehicle of Object.values(vehicles)) {
      const { vehicle_id, lat, lng, speed, timestamp, gps_fix, movement, daily_distance_km, hourly_distance_km } =
        vehicle;

      if (typeof daily_distance_km === 'number' && Number.isFinite(daily_distance_km)) {
        if (getBangkokDate(new Date(timestamp)) !== todayStr || (gps_fix === false && daily_distance_km === 0)) continue;
        relayUpdates[vehicle_id] = {
          totalDistanceKm: Math.round(daily_distance_km * 100) / 100,
          speed: Math.round(speed * 10) / 10,
          hourlyMap: hourly_distance_km ? normalizeHourlyMap(hourly_distance_km) : undefined,
        };
        prevCoordsRef.current[vehicle_id] = { lat, lng, speed, timestamp };
        continue;
      }

      // Skip fallback accumulation when GPS fix is unavailable
      if (gps_fix === false || movement === 'NO_GPS') {
        continue;
      }

      const currPoint: CoordinatePoint = { lat, lng, speed, timestamp };
      const prevPoint = prevCoordsRef.current[vehicle_id];

      let distanceIncrement = 0;
      let addedMinutes = 0;

      if (prevPoint) {
        distanceIncrement = calculateDistanceIncrement(prevPoint, currPoint);

        const timeDiffSec = Math.abs((currPoint.timestamp - prevPoint.timestamp) / 1000);
        const isMoving = currPoint.speed >= 2.0 || distanceIncrement > 0.008;

        if (isMoving && timeDiffSec > 0 && timeDiffSec <= 120) {
          const acc = (activeSecondsRef.current[vehicle_id] || 0) + timeDiffSec;
          if (acc >= 60) {
            addedMinutes = Math.floor(acc / 60);
            activeSecondsRef.current[vehicle_id] = acc % 60;
          } else {
            activeSecondsRef.current[vehicle_id] = acc;
          }
        }
      }

      if (distanceIncrement > 0 || addedMinutes > 0) {
        fallbackUpdates[vehicle_id] = {
          distance: distanceIncrement,
          maxSpeed: Math.round(speed * 10) / 10,
          addedMinutes,
        };
        if (distanceIncrement > 0) {
          fallbackHourlyUpdates[vehicle_id] = distanceIncrement;
        }
      }

      prevCoordsRef.current[vehicle_id] = currPoint;
    }

    if (Object.keys(relayUpdates).length > 0 || Object.keys(fallbackUpdates).length > 0) {
      setDailyMetrics((prev) => {
        const next: DailyMetricsMap = { ...prev };
        const nowIso = new Date().toISOString();

        for (const [vehicleId, { totalDistanceKm, speed }] of Object.entries(relayUpdates)) {
          const rawExisting = prev[vehicleId];
          const isSameDay = rawExisting && rawExisting.date === todayStr;
          const existing = isSameDay
            ? rawExisting
            : {
                vehicle_id: vehicleId,
                date: todayStr,
                total_distance_km: 0,
                max_speed_kmh: 0,
                avg_speed_kmh: 0,
                active_minutes: 0,
                last_updated_at: nowIso,
              };

          next[vehicleId] = {
            ...existing,
            total_distance_km: Math.max(existing.total_distance_km, totalDistanceKm),
            max_speed_kmh: Math.max(existing.max_speed_kmh, speed),
            last_updated_at: nowIso,
          };
        }

        for (const [vehicleId, { distance, maxSpeed, addedMinutes }] of Object.entries(fallbackUpdates)) {
          const rawExisting = prev[vehicleId];
          const isSameDay = rawExisting && rawExisting.date === todayStr;

          const existing = isSameDay
            ? rawExisting
            : {
                vehicle_id: vehicleId,
                date: todayStr,
                total_distance_km: 0,
                max_speed_kmh: 0,
                avg_speed_kmh: 0,
                active_minutes: 0,
                last_updated_at: nowIso,
              };

          next[vehicleId] = {
            ...existing,
            total_distance_km: Math.round((existing.total_distance_km + distance) * 100) / 100,
            max_speed_kmh: Math.max(existing.max_speed_kmh, maxSpeed),
            active_minutes: existing.active_minutes + addedMinutes,
            last_updated_at: nowIso,
          };
        }

        return next;
      });
    }

    if (
      Object.values(relayUpdates).some((u) => u.hourlyMap && Object.keys(u.hourlyMap).length > 0) ||
      Object.keys(fallbackHourlyUpdates).length > 0
    ) {
      const currBangkokHour = getBangkokHour(new Date());
      setHourlyRecords((prev) => {
        const next = prev?.date === todayStr ? { ...prev.distances } : {};

        for (const [vehicleId, { hourlyMap }] of Object.entries(relayUpdates)) {
          if (!hourlyMap) continue;
          const vehicleHours = { ...(next[vehicleId] || {}) };
          for (const [hStr, dist] of Object.entries(hourlyMap)) {
            const h = Number(hStr);
            vehicleHours[h] = Math.max(vehicleHours[h] || 0, dist);
          }
          next[vehicleId] = vehicleHours;
        }

        for (const [vehicleId, dist] of Object.entries(fallbackHourlyUpdates)) {
          const vehicleHours = { ...(next[vehicleId] || {}) };
          const currentDist = vehicleHours[currBangkokHour] || 0;
          vehicleHours[currBangkokHour] = Math.round((currentDist + dist) * 100) / 100;
          next[vehicleId] = vehicleHours;
        }

        return { date: todayStr, distances: next };
      });
    }
  }, [vehicles, todayStr]);

  const totalFleetDistanceKm = Math.round(
    Object.values(dailyMetrics).reduce((sum, m) => sum + m.total_distance_km, 0) * 100
  ) / 100;

  return {
    dailyMetrics,
    totalFleetDistanceKm,
    past7DayRecords,
    hourlyDistanceMap,
    isLoading,
    refetch: fetchSupabaseMetrics,
  };
}
