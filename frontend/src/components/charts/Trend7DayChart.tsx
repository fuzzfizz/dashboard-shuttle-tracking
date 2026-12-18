import React from 'react';
import { distancePaths } from './distancePaths';
import { TrendDayPoint, AnalyticsTimeframe } from '../../services/analyticsCalculator';

export interface Trend7DayChartProps {
  points: TrendDayPoint[];
  selectedVehicleId?: string;
  vehicleLabel?: string;
  timeframe?: AnalyticsTimeframe;
  pending?: boolean;
}

export const Trend7DayChart: React.FC<Trend7DayChartProps> = ({
  points,
  selectedVehicleId,
  vehicleLabel,
  timeframe,
  pending,
}) => {
  const [hoveredIdx, setHoveredIdx] = React.useState<number | null>(null);
  const svgRef = React.useRef<SVGSVGElement | null>(null);

  const isVehicleSpecific = Boolean(selectedVehicleId && selectedVehicleId !== 'all');
  const targetPrefix = isVehicleSpecific
    ? `Total Distance for ${vehicleLabel || selectedVehicleId}`
    : 'Total Fleet Distance';

  let unitSuffix = '(km/day)';
  if (timeframe === 'week') {
    unitSuffix = '(km/day, last 7 days)';
  } else if (timeframe === 'month') {
    unitSuffix = '(km/day, last 30 days)';
  } else if (timeframe === 'year') {
    unitSuffix = '(km/month, last 12 months)';
  }

  const headerLabel = `${targetPrefix} ${unitSuffix}`;

  if (pending || !points.some((point) => point.totalDistanceKm !== null)) {
    return (
      <div>
        <p className="px-1 text-xs font-medium text-slate-500 dark:text-slate-400">{headerLabel}</p>
        <p className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
          {pending ? 'กำลังโหลดข้อมูลย้อนหลัง' : 'ไม่มีข้อมูลระยะทางในช่วงที่เลือก'}
        </p>
      </div>
    );
  }

  const actualMax = Math.max(0, ...points.map((p) => p.totalDistanceKm ?? 0));
  const maxVal = Math.max(1, actualMax);
  const chartWidth = 500;
  const chartHeight = 180;
  const paddingX = 40;
  const paddingTop = 25;
  const paddingBottom = 30;

  const innerWidth = chartWidth - paddingX * 2;
  const innerHeight = chartHeight - paddingTop - paddingBottom;

  const coords = points.map((p, idx) => {
    const x = paddingX + (idx / Math.max(points.length - 1, 1)) * innerWidth;
    const y = p.totalDistanceKm === null ? null : paddingTop + innerHeight - (p.totalDistanceKm / maxVal) * innerHeight;
    return { x, y, p };
  });

  // Construct SVG Area and Line path
  const { linePath, areaPath } = distancePaths(coords, paddingTop + innerHeight);

  const isMultiPoint = points.length > 14;

  const handlePointerMove = (
    e: React.PointerEvent<SVGSVGElement> | React.TouchEvent<SVGSVGElement>
  ) => {
    if (!svgRef.current || coords.length === 0) return;
    const rect = svgRef.current.getBoundingClientRect();
    const native = (e as any).nativeEvent || e;
    const rawX =
      typeof (e as any).clientX === 'number'
        ? (e as any).clientX
        : typeof native.clientX === 'number'
        ? native.clientX
        : (e as any).touches?.[0]?.clientX ?? 0;
    const clientX = rawX;
    const width = rect.width > 0 ? rect.width : chartWidth;
    const left = rect.width > 0 ? rect.left : 0;
    const svgX = ((clientX - left) / width) * chartWidth;

    let closest = 0;
    let minDist = Infinity;
    coords.forEach((c, idx) => {
      const d = Math.abs(c.x - svgX);
      if (d < minDist) {
        minDist = d;
        closest = idx;
      }
    });
    setHoveredIdx(closest);
  };

  const handlePointerLeave = () => {
    setHoveredIdx(null);
  };

  const activeCoord =
    hoveredIdx !== null && hoveredIdx >= 0 && hoveredIdx < coords.length
      ? coords[hoveredIdx]
      : null;

  const shouldShowLabel = (idx: number): boolean => {
    if (!isMultiPoint) return true;
    if (idx === points.length - 1) return true;
    return idx % 6 === 0 && points.length - 1 - idx >= 3;
  };

  const shouldShowValue = (idx: number, isToday: boolean): boolean => {
    if (!isMultiPoint) return true;
    return shouldShowLabel(idx) || isToday;
  };

  return (
    <div className="w-full overflow-hidden py-1">
      <div className="flex items-center justify-between text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-400 px-1 mb-2 font-sans">
        <span>{headerLabel}</span>
        <span className="font-mono text-emerald-600 dark:text-emerald-400 font-semibold">
          Max: {actualMax.toFixed(1)} km
        </span>
      </div>

      <div className="w-full relative">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          className="w-full h-auto overflow-visible select-none cursor-crosshair touch-none"
          onPointerMove={handlePointerMove}
          onPointerLeave={handlePointerLeave}
          onTouchMove={handlePointerMove}
          onTouchEnd={handlePointerLeave}
          onTouchCancel={handlePointerLeave}
        >
          <defs>
            <linearGradient id="areaGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#10b981" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#10b981" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {/* Gridlines */}
          {[0, 0.5, 1].map((pct, idx) => {
            const y = paddingTop + innerHeight * (1 - pct);
            return (
              <g key={idx}>
                <line
                  x1={paddingX}
                  y1={y}
                  x2={chartWidth - paddingX}
                  y2={y}
                  stroke="currentColor"
                  strokeDasharray="4 4"
                  className="text-slate-200 dark:text-slate-800"
                  strokeWidth="1"
                />
                <text
                  x={paddingX - 8}
                  y={y + 3}
                  textAnchor="end"
                  className="text-[11px] font-mono fill-slate-400 dark:fill-slate-500"
                >
                  {(maxVal * pct).toLocaleString('en', { maximumFractionDigits: 1 })}
                </text>
              </g>
            );
          })}

          {/* Area fill */}
          <path d={areaPath} fill="url(#areaGradient)" />

          {/* Line stroke */}
          <path
            d={linePath}
            fill="none"
            stroke="#10b981"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Data Points */}
          {coords.map(({ x, y, p }, idx) => {
            const circleRadius = p.isToday ? (isMultiPoint ? 4.5 : 5) : isMultiPoint ? 2.5 : 3.5;
            return (
              <g key={p.date} className="group" tabIndex={0} onFocus={() => setHoveredIdx(idx)} onBlur={handlePointerLeave}>
                {y === null ? (
                  <text x={x} y={chartHeight - 20} textAnchor="middle" className="fill-slate-500" aria-label={`${p.dayLabel}: ไม่มีข้อมูล`}>–</text>
                ) : (
                <circle
                  cx={x}
                  cy={y}
                  r={circleRadius}
                  aria-label={`${p.dayLabel}: ${p.totalDistanceKm?.toFixed(1)} km`}
                  className={
                    p.isToday
                      ? 'fill-emerald-500 stroke-white dark:stroke-slate-900 stroke-2'
                      : 'fill-white dark:fill-slate-900 stroke-emerald-500 stroke-2'
                  }
                />
                )}
                {y !== null && p.totalDistanceKm !== null && shouldShowValue(idx, p.isToday) && (
                  <text
                    x={x}
                    y={y - 8}
                    textAnchor="middle"
                    className="text-[11px] font-mono font-bold fill-slate-700 dark:fill-slate-200"
                  >
                    {p.totalDistanceKm.toFixed(0)}
                  </text>
                )}
                {shouldShowLabel(idx) && (
                  <text
                    x={x}
                    y={chartHeight - 8}
                    textAnchor="middle"
                    className={`text-[11px] font-mono ${
                      p.isToday
                        ? 'font-bold fill-emerald-600 dark:fill-emerald-400'
                        : 'fill-slate-500 dark:fill-slate-400'
                    }`}
                  >
                    {p.dayLabel}
                  </text>
                )}
              </g>
            );
          })}

          {/* Guideline when hovering */}
          {activeCoord && (
            <line
              data-testid="trend-guideline"
              x1={activeCoord.x}
              y1={paddingTop - 4}
              x2={activeCoord.x}
              y2={paddingTop + innerHeight}
              stroke="currentColor"
              strokeDasharray="3 3"
              className="text-slate-400 dark:text-slate-500 pointer-events-none"
              strokeWidth="1.5"
              aria-hidden="true"
            />
          )}

          {/* Active Point Halo */}
          {activeCoord && activeCoord.y !== null && (
            <g className="pointer-events-none" aria-hidden="true">
              <circle
                cx={activeCoord.x}
                cy={activeCoord.y}
                r={9}
                className="fill-emerald-500/20 stroke-emerald-500/40"
                strokeWidth="1.5"
              />
              <circle
                cx={activeCoord.x}
                cy={activeCoord.y}
                r={6}
                className="fill-emerald-500 stroke-white dark:stroke-slate-900 stroke-2"
              />
            </g>
          )}
        </svg>

        {/* Floating Tooltip Card */}
        {activeCoord && (
          <div
            data-testid="trend-tooltip"
            role="tooltip"
            style={{
              left: `${(activeCoord.x / chartWidth) * 100}%`,
              top: `${Math.max(10, ((activeCoord.y ?? paddingTop + innerHeight) / chartHeight) * 100 - 18)}%`,
              transform: 'translate(-50%, -100%)',
            }}
            className="absolute pointer-events-none z-30 flex flex-col items-center bg-slate-900/95 dark:bg-slate-950/95 text-white border border-slate-700/60 rounded-xl px-3 py-1.5 shadow-xl transition-transform duration-75 backdrop-blur-xs min-w-[95px]"
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-300 font-sans">
              <span>📅</span>
              <span>
                {timeframe === 'year'
                  ? `Month: ${activeCoord.p.dayLabel}`
                  : activeCoord.p.dayLabel}
              </span>
            </div>
            <div className="text-sm font-bold font-mono text-emerald-400 mt-0.5">
              {activeCoord.p.totalDistanceKm === null ? 'ไม่มีข้อมูล' : activeCoord.p.totalDistanceKm.toFixed(1) + ' km'}
            </div>
            {timeframe === 'year' && activeCoord.p.elapsedDays !== undefined && (
              <span className="text-xs text-slate-300">มีบันทึก {activeCoord.p.recordedDays}/{activeCoord.p.elapsedDays} วัน</span>
            )}
            {activeCoord.p.isToday && (
              <span className="mt-1 px-1.5 py-0.5 rounded text-xs font-semibold bg-emerald-500/25 text-emerald-300 border border-emerald-400/30 whitespace-nowrap">
                {timeframe === 'year' ? 'This Month' : 'Today'}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
