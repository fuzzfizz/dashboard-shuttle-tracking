import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Bus, Maximize2, Minimize2, Calendar, ChevronLeft, ChevronRight, ChevronDown, Check } from 'lucide-react';
import { ReplayToolbar } from './ReplayToolbar';
import { ReplayMap } from './ReplayMap';
import { ReplayPlayerBar } from './ReplayPlayerBar';
import { useHistoricalTrip } from '../hooks/useHistoricalTrip';
import { useTripPlayback } from '../hooks/useTripPlayback';
import { getBangkokDate } from '../hooks/useDailyMetrics';
import { getBangkokMinRetentionDate, shiftBangkokDate } from '../services/historicalDateUtils';
import { haversineDistance } from '../services/distanceCalculator';
import { fetchHistoricalVehicles } from '../services/historicalTelemetryService';

export interface HistoricalTripReplayProps {
  initialVehicleId?: string;
  vehicleList?: Array<{ id: string; name: string }>;
  onVehicleChange?: (vehicleId: string) => void;
}

export const HistoricalTripReplay: React.FC<HistoricalTripReplayProps> = ({
  initialVehicleId,
  vehicleList: propVehicleList,
  onVehicleChange,
}) => {
  const [fetchedVehicles, setFetchedVehicles] = useState<Array<{ id: string; name: string }>>([]);

  useEffect(() => {
    if (!propVehicleList || propVehicleList.length === 0) {
      fetchHistoricalVehicles().then((list) => {
        if (list && list.length > 0) {
          setFetchedVehicles(list);
        }
      });
    }
  }, [propVehicleList]);

  const vehicleList = useMemo(() => {
    if (propVehicleList && propVehicleList.length > 0) {
      return propVehicleList;
    }
    return fetchedVehicles;
  }, [propVehicleList, fetchedVehicles]);

  const [selectedDate, setSelectedDate] = useState<string>(getBangkokDate());
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>(
    initialVehicleId || vehicleList[0]?.id || ''
  );
  const [isMapFullscreen, setIsMapFullscreen] = useState(false);
  const [isVehicleMenuOpen, setIsVehicleMenuOpen] = useState(false);
  const vehicleMenuRef = useRef<HTMLDivElement>(null);
  const lastInitialVehicleIdRef = useRef<string | undefined>(initialVehicleId);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (vehicleMenuRef.current && !vehicleMenuRef.current.contains(e.target as Node)) {
        setIsVehicleMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isMapFullscreen) {
        setIsMapFullscreen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isMapFullscreen]);

  // Adopt new initialVehicleId only when the prop explicitly changes to a different vehicle
  useEffect(() => {
    if (initialVehicleId && initialVehicleId !== lastInitialVehicleIdRef.current) {
      lastInitialVehicleIdRef.current = initialVehicleId;
      setSelectedVehicleId(initialVehicleId);
    }
  }, [initialVehicleId]);

  // If no vehicle was selected initially (e.g. list was loading), initialize with the first vehicle
  useEffect(() => {
    if (!selectedVehicleId && vehicleList.length > 0) {
      const fallback = initialVehicleId || vehicleList[0].id;
      setSelectedVehicleId(fallback);
      lastInitialVehicleIdRef.current = fallback;
    }
  }, [vehicleList, selectedVehicleId, initialVehicleId]);

  const handleVehicleChange = (id: string) => {
    setSelectedVehicleId(id);
    lastInitialVehicleIdRef.current = id;
    onVehicleChange?.(id);
  };

  const { points, summary, isLoading, refetch } = useHistoricalTrip(
    selectedVehicleId,
    selectedDate
  );

  const {
    currentIndex,
    currentPoint,
    isPlaying,
    speedMultiplier,
    traversedPoints,
    togglePlay,
    reset,
    seekToIndex,
    setSpeedMultiplier,
  } = useTripPlayback(points);

  // Calculate distance covered up to current scrubber point
  const distanceCoveredKm = useMemo(() => {
    if (traversedPoints.length <= 1) return 0;
    let dist = 0;
    for (let i = 1; i < traversedPoints.length; i++) {
      dist += haversineDistance(
        traversedPoints[i - 1].lat,
        traversedPoints[i - 1].lng,
        traversedPoints[i].lat,
        traversedPoints[i].lng
      );
    }
    return Math.round(dist * 10) / 10;
  }, [traversedPoints]);

  const effectiveVehicleList = useMemo(() => {
    const list = [...vehicleList];
    if (selectedVehicleId && !list.some((v) => v.id === selectedVehicleId)) {
      list.unshift({ id: selectedVehicleId, name: selectedVehicleId });
    }
    return list;
  }, [vehicleList, selectedVehicleId]);

  const minDate = getBangkokMinRetentionDate(14);
  const maxDate = getBangkokDate();

  if (isMapFullscreen) {
    return (
      <div className="fixed inset-0 z-[1500] w-screen h-screen bg-slate-950 flex flex-col select-none overflow-hidden">
        {/* Floating Top Controls */}
        <div className="absolute top-2 left-2 right-2 sm:top-4 sm:left-4 sm:right-4 z-[1100] flex flex-wrap items-center justify-between pointer-events-none gap-2">
          {/* Left / Center: Compact Date & Vehicle Selectors */}
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 pointer-events-auto">
            {/* Branding / Title Badge (compact) */}
            <div className="flex items-center gap-1.5 sm:gap-2 bg-white/95 dark:bg-slate-900/90 backdrop-blur-md border border-slate-200 dark:border-slate-800 px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-2xl shadow-md shrink-0">
              <div className="p-1 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 rounded-lg">
                <Bus className="w-3.5 h-3.5" />
              </div>
              <span className="text-xs sm:text-sm font-bold tracking-tight text-slate-900 dark:text-white hidden md:inline">
                Trip History
              </span>
            </div>

            {/* Custom Vehicle Selector matching DailyDistanceTable */}
            <div ref={vehicleMenuRef} className="relative flex items-center shrink-0 z-50">
              <label htmlFor="fullscreen-vehicle-select" className="sr-only">Select Vehicle</label>
              <select
                id="fullscreen-vehicle-select"
                aria-label="Fullscreen Select Vehicle"
                value={selectedVehicleId}
                onChange={(e) => handleVehicleChange(e.target.value)}
                className="sr-only"
                tabIndex={-1}
              >
                {effectiveVehicleList.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setIsVehicleMenuOpen(!isVehicleMenuOpen)}
                aria-expanded={isVehicleMenuOpen}
                className="flex items-center gap-2 bg-white/95 dark:bg-slate-900/90 backdrop-blur-md border border-slate-200/90 dark:border-slate-700/80 px-3 py-1.5 sm:py-2 rounded-2xl shadow-md shrink-0 hover:border-slate-300 dark:hover:border-slate-600 transition-colors text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
              >
                <Bus className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>
                  {effectiveVehicleList.find((v) => v.id === selectedVehicleId)?.name || selectedVehicleId || 'Select Vehicle'}
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 shrink-0 ${
                    isVehicleMenuOpen ? 'rotate-180 text-emerald-500' : ''
                  }`}
                />
              </button>

              {isVehicleMenuOpen && (
                <div className="absolute left-0 top-full mt-2 w-56 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-1.5 z-[1200] animate-in fade-in zoom-in-95 duration-100 max-h-72 overflow-y-auto">
                  <div className="px-2.5 py-1 text-[11px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-0.5">
                    Select Vehicle
                  </div>
                  {effectiveVehicleList.map((v) => {
                    const isSelected = selectedVehicleId === v.id;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => {
                          handleVehicleChange(v.id);
                          setIsVehicleMenuOpen(false);
                        }}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium text-left transition-colors min-h-[36px] cursor-pointer ${
                          isSelected
                            ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 font-semibold border border-emerald-200/60 dark:border-emerald-800/50'
                            : 'text-slate-700 hover:bg-slate-100/80 dark:text-slate-300 dark:hover:bg-slate-800/80'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <Bus className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          <span>{v.name}</span>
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

            {/* Date Selector with Steppers (Compact) */}
            <div className="flex items-center gap-1 bg-white/95 dark:bg-slate-900/90 backdrop-blur-md border border-slate-200 dark:border-slate-800 p-1 sm:px-2 rounded-2xl shadow-md shrink-0">
              <button
                type="button"
                aria-label="Previous day (fullscreen)"
                title="Previous day"
                disabled={selectedDate <= minDate}
                onClick={() => setSelectedDate(shiftBangkokDate(selectedDate, -1, minDate, maxDate))}
                className="p-1 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>

              <div className="flex items-center gap-1 px-1">
                <Calendar className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <label htmlFor="fullscreen-date-input" className="sr-only">Select Date</label>
                <input
                  id="fullscreen-date-input"
                  aria-label="Fullscreen Select Date"
                  type="date"
                  value={selectedDate}
                  min={minDate}
                  max={maxDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="bg-transparent text-xs font-mono font-medium text-slate-800 dark:text-slate-100 outline-none cursor-pointer"
                />
              </div>

              <button
                type="button"
                aria-label="Next day (fullscreen)"
                title="Next day"
                disabled={selectedDate >= maxDate}
                onClick={() => setSelectedDate(shiftBangkokDate(selectedDate, 1, minDate, maxDate))}
                className="p-1 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Right: Exit Fullscreen button */}
          <div className="flex items-center gap-1.5 sm:gap-2 pointer-events-auto shrink-0">
            <button
              onClick={() => setIsMapFullscreen(false)}
              aria-label="Exit full screen"
              title="Exit fullscreen (Esc)"
              data-testid="minimize-replay-map-button"
              className="flex items-center gap-1.5 px-2.5 py-1.5 sm:px-3.5 sm:py-2 rounded-2xl bg-white/95 hover:bg-slate-100 dark:bg-slate-900/90 dark:hover:bg-slate-800 text-slate-800 dark:text-white border border-slate-200 dark:border-slate-800 shadow-md backdrop-blur-md transition-colors text-xs font-semibold min-h-[36px] cursor-pointer"
            >
              <Minimize2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span className="hidden sm:inline">Exit Fullscreen</span>
              <kbd className="hidden md:inline-block ml-1 px-1.5 py-0.5 text-[10px] font-mono bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-slate-500 dark:text-slate-400">Esc</kbd>
            </button>
          </div>
        </div>

        {/* Fullscreen Map Viewport */}
        <div className="w-full h-full relative flex-1">
          <ReplayMap
            points={points}
            traversedPoints={traversedPoints}
            currentPoint={currentPoint}
            isLoading={isLoading}
            vehicleLabel={effectiveVehicleList.find((v) => v.id === selectedVehicleId)?.name || selectedVehicleId}
          />
          <ReplayPlayerBar
            variant="floating"
            className="absolute bottom-3 sm:bottom-6 left-2 right-2 sm:left-1/2 sm:-translate-x-1/2 z-[1000] w-auto sm:w-[92vw] sm:max-w-xl md:max-w-3xl pb-[env(safe-area-inset-bottom)]"
            currentIndex={currentIndex}
            totalPoints={points.length}
            isPlaying={isPlaying}
            speedMultiplier={speedMultiplier}
            currentPoint={currentPoint}
            startTimeStr={summary.start_time}
            endTimeStr={summary.end_time}
            totalDistanceKm={summary.total_distance_km}
            distanceCoveredKm={distanceCoveredKm}
            onTogglePlay={togglePlay}
            onReset={reset}
            onSeek={seekToIndex}
            onSpeedChange={setSpeedMultiplier}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="w-full px-3 sm:px-4 md:px-6 lg:px-8 py-4 sm:py-6 flex flex-col gap-4 sm:gap-6 bg-slate-100 dark:bg-slate-900 min-h-screen">
      {/* Top Toolbar */}
      <ReplayToolbar
        selectedDate={selectedDate}
        onDateChange={setSelectedDate}
        selectedVehicleId={selectedVehicleId}
        onVehicleChange={handleVehicleChange}
        vehicleList={effectiveVehicleList}
        summary={summary}
        isLoading={isLoading}
        onRefresh={refetch}
      />

      {/* Unified Map & Console Card (matching Live Map card framing) */}
      <div
        data-testid="historical-map-card"
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 sm:p-4 lg:p-5 shadow-sm dark:shadow-xl flex flex-col gap-3 lg:gap-4 relative z-10"
      >
        {/* Card Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 lg:gap-3">
          <h2 className="order-1 text-sm lg:text-base font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap flex items-center gap-1.5">
            <span>Historical Trip Map</span>
          </h2>

          <div className="order-3 sm:order-2 w-full sm:w-auto sm:mr-auto flex flex-wrap items-center gap-1.5 sm:gap-2">
            {selectedVehicleId && (
              <span className="px-2 lg:px-2.5 py-0.5 lg:py-1 rounded-md text-xs lg:text-sm font-mono font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-700/60 whitespace-nowrap shrink-0">
                {effectiveVehicleList.find((v) => v.id === selectedVehicleId)?.name || selectedVehicleId}
              </span>
            )}
            {selectedDate && (
              <span className="px-2 lg:px-2.5 py-0.5 lg:py-1 rounded-md text-xs lg:text-sm font-mono tabular-nums font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 whitespace-nowrap shrink-0">
                {selectedDate}
              </span>
            )}
          </div>

          <div className="order-2 sm:order-3 flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              onClick={() => setIsMapFullscreen(true)}
              aria-label="Expand replay map to full screen"
              title="Expand map to fullscreen"
              data-testid="maximize-replay-map-button"
              className="flex items-center gap-1.5 px-2.5 sm:px-3 lg:px-3.5 py-1.5 lg:py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 hover:text-slate-900 border border-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-300 dark:hover:text-white dark:border-slate-700/70 text-xs lg:text-sm font-medium transition-colors min-h-[36px] lg:min-h-[40px] cursor-pointer whitespace-nowrap shrink-0"
            >
              <Maximize2 className="w-3.5 h-3.5 lg:w-4 lg:h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="hidden sm:inline">Fullscreen</span>
            </button>
          </div>
        </div>

        {/* Unified Map & Docked Console Deck */}
        <div className="w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl flex flex-col">
          {/* Map Viewport - Clean & Unobstructed */}
          <div className="h-[380px] sm:h-[480px] md:h-[540px] lg:h-[580px] xl:h-[620px] w-full relative rounded-t-2xl overflow-hidden bg-slate-950">
            <ReplayMap
              points={points}
              traversedPoints={traversedPoints}
              currentPoint={currentPoint}
              isLoading={isLoading}
              vehicleLabel={effectiveVehicleList.find((v) => v.id === selectedVehicleId)?.name || selectedVehicleId}
            />
          </div>

          {/* Docked Player Bar Deck */}
          <ReplayPlayerBar
            variant="docked"
            currentIndex={currentIndex}
            totalPoints={points.length}
            isPlaying={isPlaying}
            speedMultiplier={speedMultiplier}
            currentPoint={currentPoint}
            startTimeStr={summary.start_time}
            endTimeStr={summary.end_time}
            totalDistanceKm={summary.total_distance_km}
            distanceCoveredKm={distanceCoveredKm}
            onTogglePlay={togglePlay}
            onReset={reset}
            onSeek={seekToIndex}
            onSpeedChange={setSpeedMultiplier}
          />
        </div>
      </div>
    </div>
  );
};

export default HistoricalTripReplay;
