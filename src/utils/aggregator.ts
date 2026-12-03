import {
  ActiveFilter,
  AggregatedDatum,
  AggregationType,
  CellValue,
  ColumnSchema,
  DataRow,
  DateGranularity,
  SortMode,
} from '../types/bi';
import { parseDateValue, parseNumericValue } from './dataParser';

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function getDateBucket(
  val: CellValue,
  granularity: DateGranularity
): { key: string; label: string; sortOrder: string } {
  const date = parseDateValue(val);
  if (!date) {
    const fallback = val === null || val === undefined || String(val).trim() === '' ? '(Blank)' : String(val);
    return { key: fallback, label: fallback, sortOrder: `zzz_${fallback}` };
  }

  const year = date.getFullYear();
  const month = date.getMonth(); // 0..11
  const day = date.getDate();

  if (granularity === 'year') {
    const str = String(year);
    return { key: str, label: str, sortOrder: str };
  }

  if (granularity === 'quarter') {
    const q = Math.floor(month / 3) + 1;
    const key = `${year}-Q${q}`;
    return { key, label: `${year} Q${q}`, sortOrder: key };
  }

  if (granularity === 'month') {
    const mm = String(month + 1).padStart(2, '0');
    const key = `${year}-${mm}`;
    return { key, label: `${MONTH_NAMES[month]} ${year}`, sortOrder: key };
  }

  const mm = String(month + 1).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  const key = `${year}-${mm}-${dd}`;
  return { key, label: key, sortOrder: key };
}

export function getCategoryBucket(
  val: CellValue,
  columnType: ColumnSchema['type'],
  granularity: DateGranularity
): { key: string; label: string; sortOrder: string } {
  if (columnType === 'date') {
    return getDateBucket(val, granularity);
  }
  const str = val === null || val === undefined || String(val).trim() === '' ? '(Blank)' : String(val).trim();
  return { key: str, label: str, sortOrder: str.toLowerCase() };
}

export function filterRows(
  rows: DataRow[],
  columns: ColumnSchema[],
  filters: ActiveFilter[],
  excludeVisualId?: string
): DataRow[] {
  const applicable = excludeVisualId
    ? filters.filter((f) => f.sourceVisualId !== excludeVisualId && f.values.length > 0)
    : filters.filter((f) => f.values.length > 0);

  if (applicable.length === 0) return rows;

  const colTypeMap = new Map(columns.map((c) => [c.name, c.type]));

  return rows.filter((row) =>
    applicable.every((filter) => {
      const colType = colTypeMap.get(filter.field) ?? 'text';
      const bucket = getCategoryBucket(row[filter.field], colType, filter.granularity);
      return filter.values.includes(bucket.key);
    })
  );
}

export function computeKpiValue(
  rows: DataRow[],
  valueField: string,
  aggregation: AggregationType
): { value: number; count: number } {
  if (rows.length === 0) return { value: 0, count: 0 };

  if (aggregation === 'count') {
    if (!valueField) return { value: rows.length, count: rows.length };
    const nonBlank = rows.filter((r) => {
      const v = r[valueField];
      return v !== null && v !== undefined && String(v).trim() !== '';
    }).length;
    return { value: nonBlank, count: nonBlank };
  }

  const nums: number[] = [];
  for (const row of rows) {
    const n = parseNumericValue(row[valueField]);
    if (n !== null) nums.push(n);
  }

  if (nums.length === 0) return { value: 0, count: 0 };

  switch (aggregation) {
    case 'sum':
      return { value: nums.reduce((a, b) => a + b, 0), count: nums.length };
    case 'average':
      return { value: nums.reduce((a, b) => a + b, 0) / nums.length, count: nums.length };
    case 'min':
      return { value: Math.min(...nums), count: nums.length };
    case 'max':
      return { value: Math.max(...nums), count: nums.length };
  }
}

export function aggregateData(
  rows: DataRow[],
  columns: ColumnSchema[],
  categoryField: string,
  valueField: string,
  aggregation: AggregationType,
  granularity: DateGranularity,
  sortMode: SortMode = 'value-desc'
): AggregatedDatum[] {
  if (!categoryField) return [];

  const categoryCol = columns.find((c) => c.name === categoryField);
  const categoryType = categoryCol?.type ?? 'text';

  interface BucketAccumulator {
    key: string;
    label: string;
    sortOrder: string;
    nums: number[];
    rowCount: number;
    nonBlankCount: number;
  }

  const map = new Map<string, BucketAccumulator>();

  for (const row of rows) {
    const bucket = getCategoryBucket(row[categoryField], categoryType, granularity);
    let acc = map.get(bucket.key);
    if (!acc) {
      acc = {
        key: bucket.key,
        label: bucket.label,
        sortOrder: bucket.sortOrder,
        nums: [],
        rowCount: 0,
        nonBlankCount: 0,
      };
      map.set(bucket.key, acc);
    }

    acc.rowCount++;
    const rawVal = valueField ? row[valueField] : null;
    if (rawVal !== null && rawVal !== undefined && String(rawVal).trim() !== '') {
      acc.nonBlankCount++;
    }
    if (aggregation !== 'count' && valueField) {
      const n = parseNumericValue(rawVal);
      if (n !== null) acc.nums.push(n);
    }
  }

  const results: AggregatedDatum[] = [];
  for (const acc of map.values()) {
    let value = 0;
    if (aggregation === 'count') {
      value = valueField ? acc.nonBlankCount : acc.rowCount;
    } else if (acc.nums.length > 0) {
      if (aggregation === 'sum') value = acc.nums.reduce((a, b) => a + b, 0);
      else if (aggregation === 'average') value = acc.nums.reduce((a, b) => a + b, 0) / acc.nums.length;
      else if (aggregation === 'min') value = Math.min(...acc.nums);
      else if (aggregation === 'max') value = Math.max(...acc.nums);
    }

    results.push({
      key: acc.key,
      label: acc.label,
      sortOrder: acc.sortOrder,
      value,
      count: acc.rowCount,
    });
  }

  // Chronological order automatically if date and label-asc, or user-chosen sortMode
  results.sort((a, b) => {
    if (sortMode === 'value-desc') {
      return b.value - a.value || String(a.sortOrder).localeCompare(String(b.sortOrder));
    }
    if (sortMode === 'value-asc') {
      return a.value - b.value || String(a.sortOrder).localeCompare(String(b.sortOrder));
    }
    return String(a.sortOrder).localeCompare(String(b.sortOrder), undefined, { numeric: true });
  });

  return results;
}

export function formatMetricValue(val: number, aggregation: AggregationType, compact = false): string {
  if (!Number.isFinite(val)) return '0';
  const isInteger = Math.abs(val - Math.round(val)) < 1e-6;
  if (compact && Math.abs(val) >= 1_000_000) {
    return `${(val / 1_000_000).toFixed(2)}M`;
  }
  if (compact && Math.abs(val) >= 100_000) {
    return `${(val / 1_000).toFixed(1)}K`;
  }

  if (aggregation === 'average' && !isInteger) {
    return val.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 2 });
  }
  return val.toLocaleString(undefined, {
    maximumFractionDigits: isInteger ? 0 : 2,
  });
}
