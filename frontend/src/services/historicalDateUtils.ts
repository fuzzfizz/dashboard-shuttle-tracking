export function getBangkokStartOfDayUtc(dateStr: string): string {
  // Input: 'YYYY-MM-DD'
  // Bangkok is UTC+7 -> local 00:00:00+07:00 = previous day 17:00:00 UTC
  const [year, month, day] = dateStr.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0));
  // Subtract 7 hours to get UTC equivalent of 00:00:00 UTC+7
  date.setUTCHours(date.getUTCHours() - 7);
  return date.toISOString();
}

export function getBangkokEndOfDayUtc(dateStr: string): string {
  const [year, month, day] = dateStr.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day, 23, 59, 59, 999));
  // Subtract 7 hours
  date.setUTCHours(date.getUTCHours() - 7);
  return date.toISOString();
}

export function formatTimeHHmmss(isoStr: string): string {
  if (!isoStr) return '--:--:--';
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return '--:--:--';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Bangkok',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(d);
}

export function formatDateDisplay(dateStr: string): string {
  if (!dateStr || !dateStr.includes('-')) return dateStr;
  const [year, month, day] = dateStr.split('-');
  return `${day}/${month}/${year}`;
}

export function getBangkokDate(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function getBangkokHour(isoStr: string | Date): number {
  const d = typeof isoStr === 'string' ? new Date(isoStr) : isoStr;
  if (isNaN(d.getTime())) return 0;
  return (d.getUTCHours() + 7) % 24;
}

export interface LastSeenFormatted {
  mainText: string;
  subText: string;
  isToday: boolean;
}

const EN_MONTHS_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const BANGKOK_TIME_FORMATTER = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Bangkok',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

export function formatLastSeen(
  lastSeenMs: number,
  nowMs: number = Date.now()
): LastSeenFormatted {
  if (!lastSeenMs || lastSeenMs <= 0 || isNaN(lastSeenMs)) {
    return {
      mainText: 'No trips today',
      subText: 'No signal history',
      isToday: false,
    };
  }

  const safeNowMs = !nowMs || isNaN(nowMs) ? Date.now() : nowMs;
  const lastSeenDate = new Date(lastSeenMs);
  const nowDate = new Date(safeNowMs);

  const lastSeenDateStr = getBangkokDate(lastSeenDate);
  const nowDateStr = getBangkokDate(nowDate);

  // Time in Bangkok (24h)
  const timeStr = BANGKOK_TIME_FORMATTER.format(lastSeenDate);

  if (lastSeenDateStr === nowDateStr) {
    const diffSec = Math.max(0, Math.floor((safeNowMs - lastSeenMs) / 1000));
    let subText: string;
    if (diffSec < 60) {
      subText = 'Just now';
    } else if (diffSec < 3600) {
      subText = `${Math.floor(diffSec / 60)}m ago`;
    } else {
      subText = `${Math.floor(diffSec / 3600)}h ago`;
    }

    return {
      mainText: timeStr,
      subText,
      isToday: true,
    };
  }

  // Cross-day calculation
  const [nowY, nowM, nowD] = nowDateStr.split('-').map(Number);
  const [lsY, lsM, lsD] = lastSeenDateStr.split('-').map(Number);

  const nowMidnightUtc = Date.UTC(nowY, nowM - 1, nowD);
  const lsMidnightUtc = Date.UTC(lsY, lsM - 1, lsD);
  const diffDays = Math.round((nowMidnightUtc - lsMidnightUtc) / (24 * 3600 * 1000));

  let subText: string;
  if (diffDays === 1) {
    subText = `Last seen: Yesterday ${timeStr}`;
  } else {
    const yearSuffix = nowY !== lsY ? ` ${lsY}` : '';
    subText = `Last seen: ${lsD} ${EN_MONTHS_SHORT[lsM - 1]}${yearSuffix} ${timeStr}`;
  }

  return {
    mainText: 'No trips today',
    subText,
    isToday: false,
  };
}

export function getBangkokMinRetentionDate(retentionDays: number = 14, now?: Date | number): string {
  const baseDate = now ? (typeof now === 'number' ? new Date(now) : now) : new Date();
  const target = new Date(baseDate.getTime() - retentionDays * 24 * 60 * 60 * 1000);
  return getBangkokDate(target);
}

export function shiftBangkokDate(
  dateStr: string,
  deltaDays: number,
  minDate?: string,
  maxDate?: string
): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dateObj = new Date(Date.UTC(y, m - 1, d));
  dateObj.setUTCDate(dateObj.getUTCDate() + deltaDays);

  const shiftedY = dateObj.getUTCFullYear();
  const shiftedM = String(dateObj.getUTCMonth() + 1).padStart(2, '0');
  const shiftedD = String(dateObj.getUTCDate()).padStart(2, '0');
  let result = `${shiftedY}-${shiftedM}-${shiftedD}`;

  if (minDate && result < minDate) {
    result = minDate;
  }
  if (maxDate && result > maxDate) {
    result = maxDate;
  }
  return result;
}

export function getAnalyticsDateRange(timeframe: 'today' | 'week' | 'month' | 'year', referenceDate: Date) {
  const end = getBangkokDate(referenceDate);
  if (timeframe === 'year') {
    const [year, month] = end.split('-').map(Number);
    return { start: new Date(Date.UTC(year, month - 12, 1)).toISOString().slice(0, 10), end };
  }
  const daysBack = timeframe === 'week' ? 6 : timeframe === 'month' ? 29 : 0;
  return { start: shiftBangkokDate(end, -daysBack), end };
}


