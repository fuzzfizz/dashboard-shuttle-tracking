import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Route, Maximize2, Search, X, Filter, ChevronDown, Check } from 'lucide-react';
import { DailyMetricsMap } from '../types/metrics';
import { FleetMap } from '../types/telemetry';
import { VehicleLabelMap } from '../types/vehicle';
import { getVehicleDisplayName } from '../services/vehicleRegistryService';
import { OFFLINE_THRESHOLD_MS, resolveVehicleMovementDisplay } from '../services/fleetStatus';
import { formatLastSeen } from '../services/historicalDateUtils';

export type SortMode = 'distance-desc' | 'id-asc';
export type StatusFilter = 'all' | 'online' | 'offline';

export const formatDistanceKm = (distanceKm: number): string => {
  return `${distanceKm.toFixed(2)} km`;
};

export interface DailyDistanceTableProps {
  dailyMetrics: DailyMetricsMap;
  vehicles: FleetMap;
  lastSeenMap: Record<string, number>;
  selectedVehicleId: string | null;
  onOpenVehicleMap: (vehicleId: string) => void;
  vehicleLabels?: VehicleLabelMap;
  now?: number;
  className?: string;
}

export interface LicensePlateBadgeProps {
  plateNumber: string;
  isSelected?: boolean;
  className?: string;
}

/**
 * LicensePlateBadge renders a license plate holder frame matching the
 * rounded bezel silhouette with a top center clip bar and thicker bottom lip.
 */
export const LicensePlateBadge: React.FC<LicensePlateBadgeProps> = ({
  plateNumber,
  isSelected = false,
  className = '',
}) => {
  const barColorClass = isSelected ? 'bg-[#4a7c0b]' : 'bg-slate-900';

  return (
    <div
      data-testid="license-plate-badge"
      className={`inline-flex flex-col items-stretch rounded-[6px] bg-white border-2 overflow-hidden transition-colors select-none shadow-xs ${
        isSelected
          ? 'border-[#4a7c0b] ring-2 ring-[#5c990e]/35 shadow-sm'
          : 'border-slate-900 hover:border-black'
      } ${className}`}
      title={`License Plate: ${plateNumber}`}
    >
      {/* Top Center Plate Holder Clip Bar */}
      <span
        data-testid="license-plate-top-tab"
        aria-hidden="true"
        className={`block w-[72%] h-[3.5px] mx-auto rounded-b-[4px] transition-colors ${barColorClass}`}
      />
      {/* License Plate String */}
      <span className="px-2.5 lg:px-3 pt-[3px] pb-[3px] font-mono tabular-nums font-bold text-slate-900 text-xs lg:text-sm tracking-wider uppercase leading-none text-center whitespace-nowrap">
        {plateNumber}
      </span>
      {/* Bottom Solid Plate Holder Lip */}
      <span
        data-testid="license-plate-bottom-bar"
        aria-hidden="true"
        className={`block w-full h-[4px] transition-colors ${barColorClass}`}
      />
    </div>
  );
};

export const DailyDistanceTable: React.FC<DailyDistanceTableProps> = ({
  dailyMetrics,
  vehicles,
  lastSeenMap,
  selectedVehicleId,
  onOpenVehicleMap,
  vehicleLabels,
  now,
  className,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [isStatusMenuOpen, setIsStatusMenuOpen] = useState(false);
  const statusMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (statusMenuRef.current && !statusMenuRef.current.contains(e.target as Node)) {
        setIsStatusMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const allVehicleIds = useMemo(() => {
    const ids = new Set<string>();
    Object.keys(dailyMetrics).forEach((id) => ids.add(id));
    Object.keys(vehicles).forEach((id) => ids.add(id));
    return Array.from(ids);
  }, [dailyMetrics, vehicles]);

  const rows = useMemo(() => {
    const currentTime = now ?? Date.now();
    return allVehicleIds.map((id) => {
      const metric = dailyMetrics[id];
      const vehicle = vehicles[id];
      const distanceKm = metric?.total_distance_km ?? 0;
      const parsedLastUpdated = metric?.last_updated_at ? Date.parse(metric.last_updated_at) : 0;
      const lastSeen = lastSeenMap[id] ?? vehicle?.timestamp ?? (Number.isFinite(parsedLastUpdated) ? parsedLastUpdated : 0);
      const isOnline = lastSeen > 0 && currentTime - lastSeen < OFFLINE_THRESHOLD_MS;
      const liveSpeed = vehicle?.speed ?? 0;
      const lastSeenFormatted = formatLastSeen(lastSeen, currentTime);
      const movementDisplay = resolveVehicleMovementDisplay(vehicle, isOnline);

      return {
        vehicleId: id,
        licensePlate: getVehicleDisplayName(id, vehicleLabels),
        distanceKm,
        isOnline,
        movementDisplay,
        liveSpeed,
        lastSeen,
        lastSeenFormatted,
      };
    });
  }, [allVehicleIds, dailyMetrics, vehicles, lastSeenMap, vehicleLabels, now]);

  const onlineCount = useMemo(() => rows.filter((r) => r.isOnline).length, [rows]);
  const offlineCount = useMemo(() => rows.filter((r) => !r.isOnline).length, [rows]);

  const filteredRows = useMemo(() => {
    return rows.filter((row) => {
      if (statusFilter === 'online' && !row.isOnline) return false;
      if (statusFilter === 'offline' && row.isOnline) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const matchesId = row.vehicleId.toLowerCase().includes(q);
        const matchesPlate = row.licensePlate.toLowerCase().includes(q);
        if (!matchesId && !matchesPlate) return false;
      }

      return true;
    });
  }, [rows, statusFilter, searchQuery]);

  const sortedRows = useMemo(() => {
    return [...filteredRows].sort((a, b) => {
      if (b.distanceKm !== a.distanceKm) return b.distanceKm - a.distanceKm;
      return a.vehicleId.localeCompare(b.vehicleId);
    });
  }, [filteredRows]);

  const getStatusFilterLabel = (filter: StatusFilter) => {
    switch (filter) {
      case 'all':
        return `All (${allVehicleIds.length})`;
      case 'online':
        return `Online (${onlineCount})`;
      case 'offline':
        return `Signal Lost (${offlineCount})`;
    }
  };

  const containerClasses =
    className ??
    'bg-white border border-slate-200 text-slate-800 shadow-xl dark:bg-slate-900 dark:border-slate-800 dark:text-slate-100 rounded-2xl p-3.5 sm:p-5 flex flex-col gap-3.5 sm:gap-4 transition-colors max-w-full';

  return (
    <div className={containerClasses}>
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
        <div className="flex items-center gap-2.5">
          <div className="p-2 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 rounded-xl">
            <Route className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base lg:text-lg font-semibold text-slate-800 dark:text-slate-200">
              <span>Daily Distance</span>
            </h2>
            <p className="text-xs sm:text-sm lg:text-base text-slate-500 dark:text-slate-400">ระยะทางสะสมรายคันวันนี้</p>
          </div>
        </div>

        {/* Right Header Area: Vehicle count badge */}
        <div className="flex items-center gap-2 sm:gap-2.5">
          {/* Vehicle count badge */}
          <div className="flex items-center gap-1.5 px-3 lg:px-3.5 py-1 rounded-full text-xs lg:text-sm font-medium bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
            <span>{allVehicleIds.length} {allVehicleIds.length === 1 ? 'vehicle' : 'vehicles'}</span>
          </div>
        </div>
      </div>

      {/* Modern & Intuitive Filter Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 p-2.5 sm:p-3 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200 dark:border-slate-800">
        {/* Search Input */}
        <div className="relative w-full sm:flex-1 sm:max-w-xs md:max-w-sm">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search vehicle or plate..."
            className="w-full pl-9 pr-8 py-2 sm:py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 text-sm text-slate-800 dark:text-slate-200 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-emerald-500 transition-all min-h-[44px] sm:min-h-0"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 min-h-[36px] min-w-[36px] flex items-center justify-center"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Combined Status Filter Dropdown */}
        <div ref={statusMenuRef} className="relative w-full sm:w-auto min-w-0">
          <button
            type="button"
            onClick={() => setIsStatusMenuOpen(!isStatusMenuOpen)}
            aria-label="Filter by status"
            aria-expanded={isStatusMenuOpen}
            className="w-full sm:w-auto flex items-center justify-between gap-2 px-3 py-2 sm:py-1.5 rounded-xl bg-white hover:bg-slate-50 text-slate-800 hover:text-slate-900 border border-slate-200/90 dark:bg-slate-900 dark:hover:bg-slate-800 dark:text-slate-200 dark:hover:text-white dark:border-slate-700/80 text-xs sm:text-sm font-semibold transition-all shadow-xs hover:border-slate-300 dark:hover:border-slate-600 min-h-[44px] sm:min-h-0 min-w-0"
          >
            <div className="flex items-center gap-1.5 min-w-0 overflow-hidden">
              <Filter className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              {statusFilter === 'online' && <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />}
              {statusFilter === 'offline' && <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />}
              <span className="truncate">{getStatusFilterLabel(statusFilter)}</span>
            </div>
            <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 shrink-0 ${isStatusMenuOpen ? 'rotate-180 text-emerald-500' : ''}`} />
          </button>

          {isStatusMenuOpen && (
            <div className="absolute left-0 mt-2 w-64 max-w-[calc(100vw-3rem)] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-1.5 z-[60] animate-in fade-in zoom-in-95 duration-100">
              <div className="px-2.5 py-1 text-[11px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-0.5">
                Filter by Status
              </div>
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('all');
                  setIsStatusMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs sm:text-sm font-medium text-left transition-colors min-h-[44px] sm:min-h-0 ${
                  statusFilter === 'all'
                    ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 font-semibold border border-emerald-200/60 dark:border-emerald-800/50'
                    : 'text-slate-700 hover:bg-slate-100/80 dark:text-slate-300 dark:hover:bg-slate-800/80'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span>All Vehicles</span>
                  {statusFilter === 'all' && <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />}
                </div>
                <span className="text-xs font-mono tabular-nums px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">{allVehicleIds.length}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('online');
                  setIsStatusMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs sm:text-sm font-medium text-left transition-colors min-h-[44px] sm:min-h-0 ${
                  statusFilter === 'online'
                    ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 font-semibold border border-emerald-200/60 dark:border-emerald-800/50'
                    : 'text-slate-700 hover:bg-slate-100/80 dark:text-slate-300 dark:hover:bg-slate-800/80'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                    <span>Online</span>
                  </span>
                  {statusFilter === 'online' && <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />}
                </div>
                <span className="text-xs font-mono tabular-nums px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">{onlineCount}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('offline');
                  setIsStatusMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs sm:text-sm font-medium text-left transition-colors min-h-[44px] sm:min-h-0 ${
                  statusFilter === 'offline'
                    ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 font-semibold border border-emerald-200/60 dark:border-emerald-800/50'
                    : 'text-slate-700 hover:bg-slate-100/80 dark:text-slate-300 dark:hover:bg-slate-800/80'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
                    <span>Signal Lost</span>
                  </span>
                  {statusFilter === 'offline' && <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />}
                </div>
                <span className="text-xs font-mono tabular-nums px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">{offlineCount}</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {allVehicleIds.length === 0 ? (
        <div className="py-8 px-4 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
          <Route className="w-7 h-7 text-slate-400 dark:text-slate-600 mx-auto mb-2 animate-pulse" />
          <p className="text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-400">No distance recorded today</p>
          <p className="text-[10px] sm:text-xs text-slate-500 mt-0.5">
            Distance metrics will update automatically once vehicles start moving
          </p>
        </div>
      ) : sortedRows.length === 0 ? (
        <div className="py-8 px-4 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
          <Search className="w-7 h-7 text-slate-400 dark:text-slate-600 mx-auto mb-2" />
          <p className="text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-400">No vehicles match your search criteria</p>
          <button
            onClick={() => {
              setSearchQuery('');
              setStatusFilter('all');
            }}
            className="mt-2 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <>
          {/* Desktop View: HTML Table */}
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs lg:text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 uppercase text-xs lg:text-sm font-semibold tracking-wider">
                  <th className="py-2.5 px-3 lg:py-3 lg:px-4 font-semibold">Vehicle</th>
                  <th className="py-2.5 px-3 lg:py-3 lg:px-4 font-semibold">Status</th>
                  <th className="py-2.5 px-3 lg:py-3 lg:px-4 font-semibold">
                    <div className="flex items-center gap-1">
                      <span>Today&apos;s Distance</span>
                      <span className="text-xs lowercase px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-mono font-bold">
                        (km)
                      </span>
                    </div>
                  </th>
                  <th className="py-2.5 px-3 lg:py-3 lg:px-4 font-semibold">Last Seen</th>
                  <th className="py-2.5 px-3 lg:py-3 lg:px-4 font-semibold text-right">Map</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                {sortedRows.map((row) => {
                  const isSelected = selectedVehicleId === row.vehicleId;

                  return (
                    <tr
                      key={row.vehicleId}
                      data-testid={`vehicle-row-${row.vehicleId}`}
                      className={`transition-colors group ${
                        isSelected
                          ? 'bg-emerald-500/10'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      {/* Vehicle Column */}
                      <td
                        data-testid="vehicle-id-cell"
                        className="py-2.5 px-3 lg:py-3.5 lg:px-4 flex items-center"
                      >
                        <LicensePlateBadge
                          plateNumber={row.licensePlate}
                          isSelected={isSelected}
                        />
                      </td>

                      {/* Status Column */}
                      <td className="py-2.5 px-3 lg:py-3.5 lg:px-4">
                        <div className="flex items-center gap-2">
                          <span className="relative flex h-2 w-2 lg:h-2.5 lg:w-2.5 shrink-0">
                            {row.isOnline && row.movementDisplay.tone === 'emerald' && (
                              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                            )}
                            <span
                              className={`relative inline-flex rounded-full h-2 w-2 lg:h-2.5 lg:w-2.5 ${
                                row.movementDisplay.tone === 'emerald'
                                  ? 'bg-emerald-500'
                                  : row.movementDisplay.tone === 'amber'
                                  ? 'bg-amber-500'
                                  : row.movementDisplay.tone === 'slate'
                                  ? 'bg-slate-400'
                                  : 'bg-rose-500'
                              }`}
                            />
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`text-xs sm:text-sm font-medium ${
                                row.movementDisplay.tone === 'emerald'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : row.movementDisplay.tone === 'amber'
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : row.movementDisplay.tone === 'slate'
                                  ? 'text-slate-600 dark:text-slate-300'
                                  : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {row.movementDisplay.label}
                            </span>
                            {row.isOnline && (
                              <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/50">
                                Online
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Today's Distance Column */}
                      <td className="py-2.5 px-3 lg:py-3.5 lg:px-4 font-mono font-bold text-sm lg:text-base text-slate-800 dark:text-slate-200">
                        {formatDistanceKm(row.distanceKm)}
                      </td>

                      {/* Last Seen Column */}
                      <td className="py-2.5 px-3 lg:py-3.5 lg:px-4">
                        <div className={`text-xs lg:text-sm font-semibold ${row.lastSeenFormatted.isToday ? 'font-mono text-slate-800 dark:text-slate-200' : 'text-slate-500 dark:text-slate-400'}`}>
                          {row.lastSeenFormatted.mainText}
                        </div>
                        <div className={`text-xs lg:text-sm ${row.isOnline && row.lastSeenFormatted.isToday ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-slate-400 dark:text-slate-500'}`}>
                          {row.lastSeenFormatted.subText}
                        </div>
                      </td>

                      {/* Action Column */}
                      <td className="py-2.5 px-3 lg:py-3.5 lg:px-4 text-right">
                        <button
                          type="button"
                          onClick={() => onOpenVehicleMap(row.vehicleId)}
                          aria-label={`Open map for ${row.licensePlate}`}
                          title={`Open map for ${row.licensePlate}`}
                          className="inline-flex items-center gap-1.5 px-2.5 lg:px-3.5 py-1 lg:py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 hover:text-slate-900 border border-slate-200 dark:bg-slate-800 dark:hover:bg-slate-750 dark:text-slate-300 dark:hover:text-white dark:border-slate-700/80 text-xs lg:text-sm font-semibold transition-all group-hover:border-emerald-500/50"
                        >
                          <Maximize2 className="w-3.5 h-3.5 lg:w-4 lg:h-4 text-emerald-600 dark:text-emerald-400" />
                          <span>Open Map</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile View: Stacked Card List with min-h-[44px] Accessible Tap Targets */}
          <div className="sm:hidden space-y-3">
            {sortedRows.map((row) => {
              const isSelected = selectedVehicleId === row.vehicleId;

              return (
                <div
                  key={row.vehicleId}
                  data-testid={`mobile-vehicle-card-${row.vehicleId}`}
                  className={`p-3 rounded-2xl border transition-all min-h-[44px] flex flex-col gap-2.5 shadow-sm ${
                    isSelected
                      ? 'bg-emerald-500/10 border-emerald-500/80 shadow-md ring-1 ring-emerald-500/30'
                      : 'bg-white border-slate-200 hover:border-slate-300 dark:bg-slate-850 dark:border-slate-800 dark:hover:border-slate-700'
                  }`}
                >
                  {/* Card Header: Vehicle Identity & Live Status Badge */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <LicensePlateBadge
                        plateNumber={row.licensePlate}
                        isSelected={isSelected}
                      />
                    </div>

                    {/* Status Pill Badge */}
                    <span
                      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-semibold ${
                        row.movementDisplay.tone === 'emerald'
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60'
                          : row.movementDisplay.tone === 'amber'
                          ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60'
                          : row.movementDisplay.tone === 'slate'
                          ? 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                          : 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60'
                      }`}
                    >
                      <span className="relative flex h-2 w-2 shrink-0">
                        {row.isOnline && row.movementDisplay.tone === 'emerald' && (
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                        )}
                        <span
                          className={`relative inline-flex rounded-full h-2 w-2 ${
                            row.movementDisplay.tone === 'emerald'
                              ? 'bg-emerald-500'
                              : row.movementDisplay.tone === 'amber'
                              ? 'bg-amber-500'
                              : row.movementDisplay.tone === 'slate'
                              ? 'bg-slate-400'
                              : 'bg-rose-500'
                          }`}
                        />
                      </span>
                      <span>
                        {row.isOnline ? `Online · ${row.movementDisplay.label}` : row.movementDisplay.label}
                      </span>
                    </span>
                  </div>

                  {/* 2-Metric Grid (Distance & Last Seen) with high-contrast typography */}
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="bg-slate-50 dark:bg-slate-900/60 rounded-xl p-2.5 border border-slate-200/80 dark:border-slate-800/80">
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400 block mb-0.5">
                        Today&apos;s Distance (km)
                      </span>
                      <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 text-sm sm:text-base">
                        {formatDistanceKm(row.distanceKm)}
                      </span>
                    </div>
                    <div className="bg-slate-50 dark:bg-slate-900/60 rounded-xl p-2.5 border border-slate-200/80 dark:border-slate-800/80">
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400 block mb-0.5">
                        Last Seen
                      </span>
                      <div className={`text-xs font-semibold ${row.lastSeenFormatted.isToday ? 'font-mono text-slate-800 dark:text-slate-200' : 'text-slate-600 dark:text-slate-400'}`}>
                        {row.lastSeenFormatted.mainText}
                      </div>
                      <div className={`text-xs mt-0.5 ${row.isOnline && row.lastSeenFormatted.isToday ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-slate-400 dark:text-slate-500'}`}>
                        {row.lastSeenFormatted.subText}
                      </div>
                    </div>
                  </div>

                  {/* Mobile Action Button with min-h-[44px] Accessible Target */}
                  <button
                    type="button"
                    onClick={() => onOpenVehicleMap(row.vehicleId)}
                    aria-label={`View map for ${row.licensePlate}`}
                    title={`View map for ${row.licensePlate}`}
                    className="w-full min-h-[44px] flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 active:bg-slate-300 text-slate-800 border border-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 dark:active:bg-slate-650 dark:text-slate-200 dark:border-slate-700 text-xs sm:text-sm font-semibold transition-all shadow-sm"
                  >
                    <Maximize2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Open Map</span>
                  </button>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};
