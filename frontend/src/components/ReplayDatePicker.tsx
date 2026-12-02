import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Calendar, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { getBangkokDate } from '../services/historicalDateUtils';

export interface ReplayDatePickerProps {
  selectedDate: string;
  minDate: string;
  maxDate: string;
  onDateChange: (dateStr: string) => void;
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const MONTH_NAMES_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const WEEKDAY_LABELS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

interface YearMonth {
  year: number;
  month: number; // 0-indexed (0..11)
}

interface CalendarCell {
  dateStr: string;
  day: number;
  inMonth: boolean;
}

function parseYearMonth(dateStr: string): YearMonth | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const [y, m] = dateStr.split('-').map(Number);
  if (isNaN(y) || isNaN(m) || m < 1 || m > 12) return null;
  return { year: y, month: m - 1 };
}

function formatIsoDate(year: number, month: number, day: number): string {
  const mm = String(month + 1).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
}

export function formatTriggerDate(dateStr: string): string {
  const parsed = parseYearMonth(dateStr);
  if (!parsed) return dateStr;
  const day = Number(dateStr.split('-')[2]);
  return `${day} ${MONTH_NAMES_SHORT[parsed.month]} ${parsed.year}`;
}

function shiftYearMonth(ym: YearMonth, delta: number): YearMonth {
  const totalMonths = ym.year * 12 + ym.month + delta;
  const year = Math.floor(totalMonths / 12);
  const month = ((totalMonths % 12) + 12) % 12;
  return { year, month };
}

function compareYearMonth(a: YearMonth, b: YearMonth): number {
  if (a.year !== b.year) return a.year - b.year;
  return a.month - b.month;
}

function buildCalendarCells(year: number, month: number): CalendarCell[] {
  const firstWeekday = new Date(Date.UTC(year, month, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const prevMonthDays = new Date(Date.UTC(year, month, 0)).getUTCDate();

  const cells: CalendarCell[] = [];
  const prevYm = shiftYearMonth({ year, month }, -1);
  const nextYm = shiftYearMonth({ year, month }, 1);

  for (let i = firstWeekday - 1; i >= 0; i--) {
    const day = prevMonthDays - i;
    cells.push({
      dateStr: formatIsoDate(prevYm.year, prevYm.month, day),
      day,
      inMonth: false,
    });
  }

  for (let day = 1; day <= daysInMonth; day++) {
    cells.push({
      dateStr: formatIsoDate(year, month, day),
      day,
      inMonth: true,
    });
  }

  const remainder = cells.length % 7;
  const trailingCount = remainder === 0 ? 0 : 7 - remainder;
  for (let day = 1; day <= trailingCount; day++) {
    cells.push({
      dateStr: formatIsoDate(nextYm.year, nextYm.month, day),
      day,
      inMonth: false,
    });
  }

  return cells;
}

/**
 * Custom light-surface popover calendar tailored for 14-day History Replay,
 * keeping a visually-hidden native date input for form/test accessibility.
 */
export const ReplayDatePicker: React.FC<ReplayDatePickerProps> = ({
  selectedDate,
  minDate,
  maxDate,
  onDateChange,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const initialYm = useMemo(
    () => parseYearMonth(selectedDate) ?? parseYearMonth(maxDate) ?? { year: 2026, month: 0 },
    [selectedDate, maxDate]
  );
  const [viewYm, setViewYm] = useState<YearMonth>(initialYm);

  // Sync displayed calendar month when selectedDate changes via step buttons
  useEffect(() => {
    const parsed = parseYearMonth(selectedDate);
    if (parsed) {
      setViewYm(parsed);
    }
  }, [selectedDate]);

  useEffect(() => {
    if (!isOpen) return;

    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const minYm = parseYearMonth(minDate);
  const maxYm = parseYearMonth(maxDate);
  const canGoPrevMonth = !minYm || compareYearMonth(viewYm, minYm) > 0;
  const canGoNextMonth = !maxYm || compareYearMonth(viewYm, maxYm) < 0;

  const todayStr = useMemo(() => getBangkokDate(), []);
  const cells = useMemo(() => buildCalendarCells(viewYm.year, viewYm.month), [viewYm.year, viewYm.month]);

  const handleSelectDay = (dateStr: string) => {
    if (dateStr < minDate || dateStr > maxDate) return;
    onDateChange(dateStr);
    setIsOpen(false);
  };

  return (
    <div ref={containerRef} className="relative flex-1 sm:flex-none min-w-0">
      {/* Hidden native input keeps label association, min/max, and test fireEvent compatibility */}
      <input
        type="date"
        value={selectedDate}
        min={minDate}
        max={maxDate}
        onChange={(e) => onDateChange(e.target.value)}
        className="sr-only"
        tabIndex={-1}
        aria-label="Select Date"
      />

      {/* Custom Styled Trigger Button */}
      <button
        type="button"
        data-testid="date-picker-trigger"
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        aria-label={`Choose replay date (${formatTriggerDate(selectedDate)})`}
        onClick={() => setIsOpen((prev) => !prev)}
        className={`w-full sm:w-auto flex items-center justify-between gap-2.5 px-3 py-2 sm:py-1.5 rounded-xl bg-white hover:bg-slate-50 text-slate-800 border transition-all shadow-xs min-h-[42px] sm:min-h-0 cursor-pointer ${
          isOpen
            ? 'border-emerald-500 ring-2 ring-emerald-500/20'
            : 'border-slate-200/90 hover:border-slate-300'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Calendar className="w-4 h-4 text-emerald-600 shrink-0" />
          <span className="font-mono tabular-nums text-xs sm:text-sm font-semibold text-slate-800 whitespace-nowrap">
            {formatTriggerDate(selectedDate)}
          </span>
        </div>
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 shrink-0 ${
            isOpen ? 'rotate-180 text-emerald-600' : ''
          }`}
        />
      </button>

      {/* Custom Popover Calendar */}
      {isOpen && (
        <div
          role="dialog"
          aria-label="Replay Date Calendar"
          data-testid="calendar-popover"
          className="absolute left-1/2 -translate-x-1/2 sm:left-0 sm:translate-x-0 mt-2 w-[292px] sm:w-[304px] max-w-[calc(100vw-2rem)] bg-white border border-slate-200/90 rounded-2xl shadow-2xl p-3.5 z-[1200]"
        >
          {/* Month Header */}
          <div className="flex items-center justify-between gap-2 mb-3">
            <h3 className="text-sm font-bold text-slate-900 tracking-tight pl-1">
              {MONTH_NAMES[viewYm.month]} {viewYm.year}
            </h3>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Previous month"
                title="Previous month"
                disabled={!canGoPrevMonth}
                onClick={() => canGoPrevMonth && setViewYm((prev) => shiftYearMonth(prev, -1))}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-slate-200/80 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Next month"
                title="Next month"
                disabled={!canGoNextMonth}
                onClick={() => canGoNextMonth && setViewYm((prev) => shiftYearMonth(prev, 1))}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-slate-200/80 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Weekday Strip */}
          <div className="grid grid-cols-7 bg-slate-50 border border-slate-100 rounded-xl py-1.5 mb-1.5">
            {WEEKDAY_LABELS.map((day) => (
              <div
                key={day}
                className="text-center text-[11px] font-semibold text-slate-500 select-none"
              >
                {day}
              </div>
            ))}
          </div>

          {/* Calendar Day Cells */}
          <div className="grid grid-cols-7 gap-1">
            {cells.map((cell) => {
              const isOutOfRange = cell.dateStr < minDate || cell.dateStr > maxDate;
              const isSelected = cell.dateStr === selectedDate;
              const isToday = cell.dateStr === todayStr;

              let cellClass = 'text-slate-800 hover:bg-slate-100 font-medium cursor-pointer';
              if (isOutOfRange) {
                cellClass = cell.inMonth
                  ? 'text-slate-300 cursor-not-allowed'
                  : 'text-slate-200 cursor-not-allowed';
              } else if (isSelected) {
                cellClass =
                  'bg-emerald-600 text-white font-bold shadow-sm ring-2 ring-emerald-500/25 hover:bg-emerald-700 cursor-pointer';
              } else if (isToday) {
                cellClass =
                  'bg-emerald-50 text-emerald-700 font-bold ring-1 ring-emerald-400/70 hover:bg-emerald-100 cursor-pointer';
              } else if (!cell.inMonth) {
                cellClass = 'text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer';
              }

              return (
                <button
                  key={cell.dateStr}
                  type="button"
                  data-date={cell.dateStr}
                  disabled={isOutOfRange}
                  aria-label={formatTriggerDate(cell.dateStr)}
                  aria-pressed={isSelected}
                  onClick={() => handleSelectDay(cell.dateStr)}
                  className={`h-9 w-full rounded-xl text-xs font-mono tabular-nums flex items-center justify-center transition-all select-none ${cellClass}`}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>

          {/* Footer Action */}
          <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-slate-400">
              14-day history window
            </span>
            <button
              type="button"
              onClick={() => handleSelectDay(maxDate)}
              disabled={selectedDate === maxDate}
              className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200/70 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              Today
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
