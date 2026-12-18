import React from 'react';
import { Bus } from 'lucide-react';
import { VehicleComparisonItem } from '../../services/analyticsCalculator';
import { VehicleLabelMap } from '../../types/vehicle';
import { getVehicleDisplayName } from '../../services/vehicleRegistryService';

export interface VehicleComparisonChartProps {
  items: VehicleComparisonItem[];
  avgDistanceKm: number | null;
  selectedVehicleId?: string;
  vehicleLabels?: VehicleLabelMap;
  pending?: boolean;
}

export const VehicleComparisonChart: React.FC<VehicleComparisonChartProps> = ({
  items,
  avgDistanceKm,
  selectedVehicleId,
  vehicleLabels,
  pending,
}) => {
  if (pending) {
    return (
      <div>
        <p className="px-1 text-xs font-medium text-slate-500 dark:text-slate-400">Distance per Vehicle (km)</p>
        <p className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">กำลังโหลดข้อมูลย้อนหลัง</p>
      </div>
    );
  }
  if (items.length === 0) {
    return (
      <div className="py-12 text-center text-slate-400 dark:text-slate-500 text-xs font-sans">
        No vehicle distance data available
      </div>
    );
  }

  const maxKm = Math.max(...items.map((i) => i.distanceKm ?? 0), 1);
  const avgPercentage = Math.min(100, ((avgDistanceKm ?? 0) / maxKm) * 100);

  return (
    <div className="space-y-3.5 py-1">
      {/* Benchmark Legend */}
      <div className="flex items-center justify-between text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-400 px-1 font-sans">
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-emerald-500 inline-block" />
          <span>Distance per Vehicle (km)</span>
        </span>
        {avgDistanceKm !== null && <span className="flex items-center gap-1.5 font-medium text-amber-600 dark:text-amber-400" title="เฉลี่ยเฉพาะรถที่มีบันทึกในช่วงที่เลือก">
          <span className="w-3 border-b-2 border-dashed border-amber-500 inline-block" />
          <span>Fleet Avg ({avgDistanceKm.toFixed(1)} km)</span>
        </span>}
      </div>

      {/* Horizontal Bar Chart Container */}
      <div className="relative space-y-3 pt-2">
        {/* Fleet Average Vertical Line Overlay */}
        {avgDistanceKm !== null && avgDistanceKm > 0 && (
          <div
            style={{ left: `calc(72px + (100% - 150px) * ${avgPercentage / 100})` }}
            className="absolute top-0 bottom-0 z-10 pointer-events-none hidden xs:block border-l-2 border-dashed border-amber-400/80 dark:border-amber-400/60"
            title={`Fleet Average: ${avgDistanceKm.toFixed(1)} km`}
          />
        )}

        {items.map((item) => {
          const isSelected = Boolean(
            selectedVehicleId && selectedVehicleId !== 'all' && item.vehicleId === selectedVehicleId
          );

          return (
            <div
              key={item.vehicleId}
              data-selected={isSelected ? 'true' : undefined}
              className={`flex items-center gap-3 group p-1.5 -mx-1.5 rounded-lg transition-all ${
                isSelected
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 ring-1 ring-emerald-500/50 shadow-sm'
                  : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
              }`}
            >
              {/* Vehicle Badge */}
              <div className="w-24 sm:w-28 shrink-0 flex items-center gap-1.5">
                <Bus
                  className={`w-3.5 h-3.5 shrink-0 transition-colors ${
                    isSelected
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-400 group-hover:text-emerald-500'
                  }`}
                />
                <span
                  className={`font-mono font-bold text-xs sm:text-sm truncate ${
                    isSelected
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : 'text-slate-700 dark:text-slate-200'
                  }`}
                  title={getVehicleDisplayName(item.vehicleId, vehicleLabels)}
                >
                  {getVehicleDisplayName(item.vehicleId, vehicleLabels)}
                </span>
              </div>

              {/* Bar Track */}
              <div className="flex-1 bg-slate-100 dark:bg-slate-800 rounded-full h-4 overflow-hidden relative p-0.5">
                {item.distanceKm !== null && <div
                  style={{ width: `${item.percentageOfMax}%` }}
                  className={`h-full rounded-full transition-all duration-500 ${
                    item.distanceKm >= (avgDistanceKm ?? 0)
                      ? 'bg-gradient-to-r from-emerald-500 to-teal-400 shadow-sm'
                      : 'bg-gradient-to-r from-slate-400 to-slate-500 dark:from-slate-600 dark:to-slate-500'
                  }`}
                />}
              </div>

              {/* Value Label */}
              <div className="w-16 sm:w-20 shrink-0 text-right font-mono font-bold text-xs sm:text-sm text-slate-800 dark:text-slate-100">
                {item.distanceKm === null ? 'ไม่มีข้อมูล' : `${item.distanceKm.toFixed(1)} km`}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
