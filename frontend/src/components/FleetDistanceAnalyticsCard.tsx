import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  BarChart3,
  TrendingUp,
  ChevronDown,
  ChevronUp,
  Bus,
  Check,
} from 'lucide-react';
import { DailyMetricsMap } from '../types/metrics';
import { FleetMap } from '../types/telemetry';
import { VehicleLabelMap } from '../types/vehicle';
import { getVehicleDisplayName } from '../services/vehicleRegistryService';
import {
  computeVehicleComparisonForTimeframe,
  computeTimeframeTrendData,
  computeHourlyActivityData,
  AnalyticsTimeframe,
  DailyRecordItem,
} from '../services/analyticsCalculator';
import { fetchTimeframeVehicleMetrics } from '../services/historicalTelemetryService';
import { formatDateDisplay, getAnalyticsDateRange, getBangkokDate } from '../services/historicalDateUtils';
import { VehicleComparisonChart } from './charts/VehicleComparisonChart';
import { Trend7DayChart } from './charts/Trend7DayChart';
import { HourlyActivityChart } from './charts/HourlyActivityChart';

export interface FleetDistanceAnalyticsCardProps {
  dailyMetrics: DailyMetricsMap;
  vehicles: FleetMap;
  lastSeenMap: Record<string, number>;
  past7DayRecords?: DailyRecordItem[];
  hourlyDistanceMap?: Record<string, Record<number, number>>;
  now?: number;
  vehicleLabels?: VehicleLabelMap;
  className?: string;
}

export const FleetDistanceAnalyticsCard: React.FC<FleetDistanceAnalyticsCardProps> = ({
  dailyMetrics,
  vehicles,
  past7DayRecords,
  hourlyDistanceMap,
  now,
  vehicleLabels,
  className,
}) => {
  const [timeframe, setTimeframe] = useState<AnalyticsTimeframe>('today');
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>('all');
  const [isVehicleMenuOpen, setIsVehicleMenuOpen] = useState(false);
  const vehicleMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (vehicleMenuRef.current && !vehicleMenuRef.current.contains(e.target as Node)) {
        setIsVehicleMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);
  const [recordsCache, setRecordsCache] = useState<Record<string, DailyRecordItem[]>>({});
  const reportDate = getBangkokDate(now === undefined ? new Date() : new Date(now));
  const reportReference = useMemo(() => new Date(`${reportDate}T12:00:00+07:00`), [reportDate]);
  const range = useMemo(() => getAnalyticsDateRange(timeframe, reportReference), [timeframe, reportReference]);
  const rangeLabel = range.start === range.end ? formatDateDisplay(range.end)
    : `${formatDateDisplay(range.start)} – ${formatDateDisplay(range.end)}`;
  const historyKey = `${timeframe}:${reportDate}`;
  const cachedHistory = recordsCache[historyKey];
  const loadingHistory = (timeframe === 'month' || timeframe === 'year') && !cachedHistory;
  const handleTimeframeChange = setTimeframe;

  useEffect(() => {
    if (timeframe === 'today' || timeframe === 'week' || cachedHistory) return;
    let cancelled = false;
    const saveHistory = (rows: DailyRecordItem[]) => {
      if (!cancelled) setRecordsCache((prev) => ({ ...prev, [historyKey]: rows }));
    };
    fetchTimeframeVehicleMetrics(timeframe, reportReference).then(saveHistory, () => saveHistory([]));
    return () => { cancelled = true; };
  }, [timeframe, reportReference, cachedHistory, historyKey]);

  const activeRecords = useMemo(() => {
    if (timeframe === 'week') {
      return past7DayRecords ?? [];
    }
    if (timeframe === 'month') {
      return cachedHistory ?? [];
    }
    if (timeframe === 'year') {
      return cachedHistory ?? [];
    }
    return [];
  }, [timeframe, cachedHistory, past7DayRecords]);

  const uniqueVehicleIds = useMemo(() => {
    const ids = new Set<string>();
    Object.keys(vehicles).forEach((id) => ids.add(id));
    Object.keys(dailyMetrics).forEach((id) => ids.add(id));
    past7DayRecords?.forEach((r) => {
      if (r.vehicle_id) ids.add(r.vehicle_id);
    });
    Object.values(recordsCache).forEach((list) => {
      list?.forEach((r) => {
        if (r.vehicle_id) ids.add(r.vehicle_id);
      });
    });
    return Array.from(ids).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [vehicles, dailyMetrics, past7DayRecords, recordsCache]);

  const comparisonData = useMemo(
    () =>
      computeVehicleComparisonForTimeframe(
        timeframe,
        dailyMetrics,
        activeRecords,
        vehicles,
        reportReference
      ),
    [timeframe, dailyMetrics, activeRecords, vehicles, reportReference]
  );

  const hourlyPoints = useMemo(
    () => computeHourlyActivityData(hourlyDistanceMap ?? {}, selectedVehicleId),
    [hourlyDistanceMap, selectedVehicleId]
  );

  const trendPoints = useMemo(
    () =>
      timeframe === 'today'
        ? []
        : computeTimeframeTrendData(
            timeframe,
            dailyMetrics,
            activeRecords,
            reportReference,
            selectedVehicleId
          ),
    [timeframe, dailyMetrics, activeRecords, reportReference, selectedVehicleId]
  );

  const recordedDays = trendPoints.reduce((sum, point) => sum + (point.recordedDays ?? 0), 0);
  const elapsedDays = trendPoints.reduce((sum, point) => sum + (point.elapsedDays ?? 0), 0);
  const recordedHours = hourlyPoints.filter((point) => point.distanceKm !== null).length;

  const comparisonLabel = useMemo(() => {
    switch (timeframe) {
      case 'today':
        return 'Today';
      case 'week':
        return '7 Days';
      case 'month':
        return '30 Days';
      case 'year':
        return '12 Months';
    }
  }, [timeframe]);

  const trendLabel = useMemo(() => {
    switch (timeframe) {
      case 'today':
        return 'Today (Hourly)';
      case 'month':
        return 'Last 30 Days';
      case 'year':
        return 'Last 12 Months';
      case 'week':
      default:
        return 'Last 7 Days';
    }
  }, [timeframe]);

  const timeframeOptions: Array<{ id: AnalyticsTimeframe; label: string }> = [
    { id: 'today', label: 'Today' },
    { id: 'week', label: 'Week' },
    { id: 'month', label: 'Month' },
    { id: 'year', label: 'Year' },
  ];

  const containerClasses =
    className ??
    'bg-white border border-slate-200 text-slate-800 shadow-sm dark:bg-slate-900 dark:border-slate-800 dark:text-slate-100 rounded-2xl p-4 sm:p-5 flex flex-col gap-4 transition-colors';

  return (
    <section aria-label="Fleet Mileage Analytics Card" className={containerClasses}>
      {/* Header: Title and Collapse Button */}
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 flex-1 min-w-0">
          <div className="p-2 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 rounded-xl shrink-0">
            <BarChart3 className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-sm sm:text-base lg:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2 truncate">
              <span>Distance Analytics</span>
            </h2>
            <p className="text-xs sm:text-sm lg:text-base text-slate-500 dark:text-slate-400 font-sans truncate">
              เปรียบเทียบระยะทางรายคันและแนวโน้มย้อนหลัง
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setIsCollapsed(!isCollapsed)}
            aria-label={isCollapsed ? 'Expand analytics card' : 'Collapse analytics card'}
            title={isCollapsed ? 'Expand analytics card' : 'Collapse analytics card'}
            className="flex items-center gap-1 px-2.5 lg:px-3.5 py-2 sm:py-1.5 lg:py-2 rounded-lg text-xs lg:text-sm font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 transition-colors min-h-[38px] sm:min-h-0 shrink-0 whitespace-nowrap"
          >
            {isCollapsed ? (
              <>
                <span>Expand</span>
                <ChevronDown className="w-3.5 h-3.5" />
              </>
            ) : (
              <>
                <span>Collapse</span>
                <ChevronUp className="w-3.5 h-3.5" />
              </>
            )}
          </button>
        </div>
      </div>

      {!isCollapsed && (
        <>
          {/* Controls Bar: Timeframe Selector & Vehicle Filter */}
          <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 relative z-30">
            {/* Timeframe Selector Pills */}
            <div
              role="group"
              aria-label="Select analytics timeframe"
              className="flex items-center p-1 bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/60 rounded-xl gap-1 w-full sm:w-auto"
            >
              {timeframeOptions.map((opt) => {
                const isSelected = timeframe === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => handleTimeframeChange(opt.id)}
                    className={`flex-1 sm:flex-initial px-2.5 lg:px-3.5 py-1 lg:py-1.5 rounded-lg text-xs lg:text-sm font-semibold transition-all min-h-[38px] sm:min-h-0 flex items-center justify-center ${
                      isSelected
                        ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {/* Custom Vehicle Selector Dropdown matching DailyDistanceTable */}
            <div ref={vehicleMenuRef} className="relative w-full sm:w-auto min-w-0 z-40">
              <label htmlFor="vehicle-analytics-select" className="sr-only">
                Select vehicle for charts
              </label>

              {/* Accessible native select for keyboard & screen readers & test automation */}
              <select
                id="vehicle-analytics-select"
                aria-label="Select vehicle for charts"
                value={selectedVehicleId}
                onChange={(e) => setSelectedVehicleId(e.target.value)}
                className="sr-only"
                tabIndex={-1}
              >
                <option value="all">All Vehicles</option>
                {uniqueVehicleIds.map((vId) => (
                  <option key={vId} value={vId}>
                    {getVehicleDisplayName(vId, vehicleLabels)}
                  </option>
                ))}
              </select>

              {/* Custom Styled Trigger Button */}
              <button
                type="button"
                onClick={() => setIsVehicleMenuOpen(!isVehicleMenuOpen)}
                aria-expanded={isVehicleMenuOpen}
                className="w-full sm:w-auto flex items-center justify-between gap-2.5 px-3 py-2 sm:py-1.5 rounded-xl bg-white hover:bg-slate-50 text-slate-800 hover:text-slate-900 border border-slate-200/90 dark:bg-slate-900 dark:hover:bg-slate-800 dark:text-slate-200 dark:hover:text-white dark:border-slate-700/80 text-xs sm:text-sm font-semibold transition-all shadow-xs hover:border-slate-300 dark:hover:border-slate-600 min-h-[42px] sm:min-h-0 min-w-0 cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Bus className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span className="truncate">
                    {selectedVehicleId === 'all' ? 'All Vehicles' : getVehicleDisplayName(selectedVehicleId, vehicleLabels)}
                  </span>
                </div>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 shrink-0 ${
                    isVehicleMenuOpen ? 'rotate-180 text-emerald-500' : ''
                  }`}
                />
              </button>

              {/* Custom Dropdown Menu matching DailyDistanceTable */}
              {isVehicleMenuOpen && (
                <div className="absolute right-0 mt-2 w-64 max-w-[calc(100vw-2rem)] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-1.5 z-[100] animate-in fade-in zoom-in-95 duration-100 max-h-72 overflow-y-auto">
                  <div className="px-2.5 py-1 text-[11px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-0.5">
                    Select Vehicle
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setSelectedVehicleId('all');
                      setIsVehicleMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs sm:text-sm font-medium text-left transition-colors min-h-[40px] sm:min-h-0 cursor-pointer ${
                      selectedVehicleId === 'all'
                        ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 font-semibold border border-emerald-200/60 dark:border-emerald-800/50'
                        : 'text-slate-700 hover:bg-slate-100/80 dark:text-slate-300 dark:hover:bg-slate-800/80'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <Bus className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>All Vehicles</span>
                    </div>
                    {selectedVehicleId === 'all' && (
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    )}
                  </button>

                  {uniqueVehicleIds.map((vId) => {
                    const isSelected = selectedVehicleId === vId;
                    return (
                      <button
                        key={vId}
                        type="button"
                        onClick={() => {
                          setSelectedVehicleId(vId);
                          setIsVehicleMenuOpen(false);
                        }}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs sm:text-sm font-medium text-left transition-colors min-h-[40px] sm:min-h-0 cursor-pointer ${
                          isSelected
                            ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 font-semibold border border-emerald-200/60 dark:border-emerald-800/50'
                            : 'text-slate-700 hover:bg-slate-100/80 dark:text-slate-300 dark:hover:bg-slate-800/80'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-mono">{getVehicleDisplayName(vId, vehicleLabels)}</span>
                        </div>
                        {isSelected && (
                          <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Dual Chart Grid: Side-by-Side on Desktop, Stacked on Mobile */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-5">
            {/* Panel 1: Per-Vehicle Comparison */}
            <div className="bg-slate-50/60 dark:bg-slate-800/20 border border-slate-200/70 dark:border-slate-800/70 rounded-xl p-3 sm:p-4 lg:p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs sm:text-sm lg:text-base font-semibold text-slate-800 dark:text-slate-200">
                  <BarChart3 className="w-4 h-4 lg:w-5 lg:h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>Vehicle Comparison</span>
                </div>
                <span className="px-2 lg:px-2.5 py-0.5 rounded-md text-[11px] lg:text-xs font-medium bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700/80 whitespace-nowrap">
                  {comparisonLabel}
                </span>
              </div>
              <VehicleComparisonChart
                items={comparisonData.items}
                avgDistanceKm={comparisonData.avgDistanceKm}
                selectedVehicleId={selectedVehicleId}
                vehicleLabels={vehicleLabels}
                pending={loadingHistory}
              />
            </div>

            {/* Panel 2: Hourly Activity (Today) / Historical Distance Trend (Week, Month, Year) */}
            <div className="bg-slate-50/60 dark:bg-slate-800/20 border border-slate-200/70 dark:border-slate-800/70 rounded-xl p-3 sm:p-4 lg:p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs sm:text-sm lg:text-base font-semibold text-slate-800 dark:text-slate-200">
                  <TrendingUp className="w-4 h-4 lg:w-5 lg:h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>Distance Trend</span>
                </div>
                <span className="px-2 lg:px-2.5 py-0.5 rounded-md text-[11px] lg:text-xs font-medium bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700/80 whitespace-nowrap">
                  {trendLabel}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {loadingHistory ? null : timeframe === 'today'
                  ? `วันนี้มีบันทึกรายชั่วโมง ${recordedHours} ชั่วโมง (เวลาไทย)`
                  : `มีบันทึก ${recordedDays} จาก ${elapsedDays} วัน${selectedVehicleId === 'all' ? ' จากรถอย่างน้อยหนึ่งคัน' : ''} (เวลาไทย)`}
                <span className="block">{rangeLabel}{timeframe === 'today' ? ' · ยอดระหว่างวัน' : ''}</span>
              </p>
              {timeframe === 'today' ? (
                <HourlyActivityChart
                  hours={hourlyPoints}
                  selectedVehicleId={selectedVehicleId}
                  vehicleLabel={selectedVehicleId !== 'all' ? getVehicleDisplayName(selectedVehicleId, vehicleLabels) : undefined}
                />
              ) : (
                <Trend7DayChart
                  points={trendPoints}
                  selectedVehicleId={selectedVehicleId}
                  vehicleLabel={selectedVehicleId !== 'all' ? getVehicleDisplayName(selectedVehicleId, vehicleLabels) : undefined}
                  timeframe={timeframe}
                  pending={loadingHistory}
                />
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
};
