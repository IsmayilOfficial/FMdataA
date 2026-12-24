import { CellValue, DataRow, RelativeDatePreset } from '../types/bi';
import { detectDateOrderForValues, parseDateValue } from './dataParser';

export interface RelativeDatePresetOption {
  id: RelativeDatePreset;
  label: string;
  shortLabel: string;
  description: string;
}

export const RELATIVE_DATE_PRESETS: RelativeDatePresetOption[] = [
  {
    id: 'last_7_days',
    label: 'Last 7 days',
    shortLabel: 'Last 7d',
    description: 'Rolling 7-day window through the anchor date',
  },
  {
    id: 'last_30_days',
    label: 'Last 30 days',
    shortLabel: 'Last 30d',
    description: 'Rolling 30-day window through the anchor date',
  },
  {
    id: 'this_month',
    label: 'This month',
    shortLabel: 'This month',
    description: 'From the 1st of the anchor month through the anchor date',
  },
  {
    id: 'this_quarter',
    label: 'This quarter',
    shortLabel: 'This Qtr',
    description: 'From the 1st of the anchor quarter through the anchor date',
  },
  {
    id: 'ytd',
    label: 'Year to date (YTD)',
    shortLabel: 'YTD',
    description: 'From January 1 of the anchor year through the anchor date',
  },
];

export function getRelativeDatePresetLabel(preset: RelativeDatePreset): string {
  return RELATIVE_DATE_PRESETS.find((p) => p.id === preset)?.label ?? preset;
}

export function formatIsoDateLocal(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function parseAnchorDate(anchorDateStr?: string): Date {
  if (anchorDateStr && /^\d{4}-\d{2}-\d{2}$/.test(anchorDateStr.trim())) {
    const [y, m, d] = anchorDateStr.trim().split('-').map(Number);
    return new Date(y, m - 1, d, 0, 0, 0, 0);
  }
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
}

export function resolveRelativeDateRange(
  preset: RelativeDatePreset,
  anchorDateStr?: string
): { start: Date; end: Date; startIso: string; endIso: string } {
  const anchor = parseAnchorDate(anchorDateStr);
  const y = anchor.getFullYear();
  const m = anchor.getMonth();
  const d = anchor.getDate();

  let start: Date;
  switch (preset) {
    case 'last_7_days':
      start = new Date(y, m, d - 6, 0, 0, 0, 0);
      break;
    case 'last_30_days':
      start = new Date(y, m, d - 29, 0, 0, 0, 0);
      break;
    case 'this_month':
      start = new Date(y, m, 1, 0, 0, 0, 0);
      break;
    case 'this_quarter':
      start = new Date(y, Math.floor(m / 3) * 3, 1, 0, 0, 0, 0);
      break;
    case 'ytd':
      start = new Date(y, 0, 1, 0, 0, 0, 0);
      break;
  }

  const end = new Date(y, m, d, 23, 59, 59, 999);
  return {
    start,
    end,
    startIso: formatIsoDateLocal(start),
    endIso: formatIsoDateLocal(anchor),
  };
}

export function resolveCustomDateRange(
  startIso?: string,
  endIso?: string
): { start: Date; end: Date; startIso: string; endIso: string } | null {
  const validStart = Boolean(startIso && /^\d{4}-\d{2}-\d{2}$/.test(startIso.trim()));
  const validEnd = Boolean(endIso && /^\d{4}-\d{2}-\d{2}$/.test(endIso.trim()));
  if (!validStart && !validEnd) return null;

  const rawStart = validStart ? parseAnchorDate(startIso) : new Date(1900, 0, 1, 0, 0, 0, 0);
  const rawEndDay = validEnd ? parseAnchorDate(endIso) : new Date(2200, 11, 31, 0, 0, 0, 0);

  const [startDate, endDay] =
    rawStart.getTime() <= rawEndDay.getTime()
      ? [rawStart, rawEndDay]
      : [rawEndDay, rawStart];

  const end = new Date(
    endDay.getFullYear(),
    endDay.getMonth(),
    endDay.getDate(),
    23,
    59,
    59,
    999
  );
  return {
    start: startDate,
    end,
    startIso: formatIsoDateLocal(startDate),
    endIso: formatIsoDateLocal(endDay),
  };
}

export function isDateValueWithinRange(
  val: CellValue,
  start: Date,
  end: Date,
  dayFirst = false
): boolean {
  const parsed = parseDateValue(val, dayFirst);
  if (!parsed) return false;
  const normalized = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate(), 12, 0, 0, 0);
  return normalized.getTime() >= start.getTime() && normalized.getTime() <= end.getTime();
}

export function findDateBoundsIso(
  rows: DataRow[],
  fieldName: string
): { minIso: string; maxIso: string } | null {
  if (rows.length === 0 || !fieldName) return null;
  const samples = rows.slice(0, 250).map((r) => r[fieldName]);
  const dayFirst = detectDateOrderForValues(samples);
  let minTime = Infinity;
  let maxTime = -Infinity;
  let minDate: Date | null = null;
  let maxDate: Date | null = null;
  for (let i = 0; i < rows.length; i++) {
    const parsed = parseDateValue(rows[i][fieldName], dayFirst);
    if (!parsed) continue;
    const t = parsed.getTime();
    if (t < minTime) {
      minTime = t;
      minDate = parsed;
    }
    if (t > maxTime) {
      maxTime = t;
      maxDate = parsed;
    }
  }
  if (!minDate || !maxDate) return null;
  return {
    minIso: formatIsoDateLocal(minDate),
    maxIso: formatIsoDateLocal(maxDate),
  };
}

export function findLatestDatasetDateIso(rows: DataRow[], fieldName: string): string | null {
  return findDateBoundsIso(rows, fieldName)?.maxIso ?? null;
}
