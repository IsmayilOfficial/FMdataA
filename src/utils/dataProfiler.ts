import type { ColumnSchema, DataRow } from '../types/bi';
import { isNumericColumnType } from '../types/bi';
import { detectDateOrderForValues, parseDateValue, parseNumericValue } from './dataParser';
import { formatIsoDateLocal } from './relativeDates';

export interface DistributionBin {
  label: string;
  count: number;
  ratio: number; // 0..1 relative to max bin count
}

export interface ColumnDistributionProfile {
  columnName: string;
  kind: 'numeric' | 'date' | 'categorical';
  totalRows: number;
  nonNullCount: number;
  missingCount: number;
  uniqueCount: number;
  bins: DistributionBin[];
  leftLabel: string;
  rightLabel: string;
}

function formatCompactBound(n: number): string {
  if (!Number.isFinite(n)) return '0';
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (abs >= 10_000) return `${(n / 1_000).toFixed(1)}K`;
  if (Math.abs(n - Math.round(n)) < 1e-6) return Math.round(n).toLocaleString();
  return n.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

export function computeColumnDistributionProfile(
  col: ColumnSchema,
  rows: DataRow[]
): ColumnDistributionProfile {
  const totalRows = rows.length;
  let missingCount = 0;
  const uniqueValues = new Set<string>();

  if (totalRows === 0) {
    return {
      columnName: col.name,
      kind: isNumericColumnType(col.type)
        ? 'numeric'
        : col.type === 'date'
          ? 'date'
          : 'categorical',
      totalRows: 0,
      nonNullCount: 0,
      missingCount: 0,
      uniqueCount: 0,
      bins: [],
      leftLabel: '—',
      rightLabel: '—',
    };
  }

  if (isNumericColumnType(col.type)) {
    const nums: number[] = [];
    let min = Infinity;
    let max = -Infinity;

    for (let i = 0; i < totalRows; i++) {
      const raw = rows[i][col.name];
      if (raw === null || raw === undefined || String(raw).trim() === '') {
        missingCount++;
        continue;
      }
      const val = parseNumericValue(raw);
      if (val === null || !Number.isFinite(val)) {
        missingCount++;
        continue;
      }
      nums.push(val);
      uniqueValues.add(String(val));
      if (val < min) min = val;
      if (val > max) max = val;
    }

    const nonNullCount = nums.length;
    if (nonNullCount === 0) {
      return {
        columnName: col.name,
        kind: 'numeric',
        totalRows,
        nonNullCount: 0,
        missingCount,
        uniqueCount: 0,
        bins: [],
        leftLabel: 'No numbers',
        rightLabel: '',
      };
    }

    if (Math.abs(max - min) < 1e-9) {
      return {
        columnName: col.name,
        kind: 'numeric',
        totalRows,
        nonNullCount,
        missingCount,
        uniqueCount: uniqueValues.size,
        bins: [{ label: formatCompactBound(min), count: nonNullCount, ratio: 1 }],
        leftLabel: formatCompactBound(min),
        rightLabel: 'constant',
      };
    }

    const binCount = 8;
    const counts = new Array<number>(binCount).fill(0);
    const span = max - min;
    for (let i = 0; i < nums.length; i++) {
      const rawIdx = Math.floor(((nums[i] - min) / span) * binCount);
      const idx = Math.max(0, Math.min(binCount - 1, rawIdx));
      counts[idx]++;
    }
    const maxCount = Math.max(...counts, 1);
    const step = span / binCount;
    const bins: DistributionBin[] = counts.map((count, i) => {
      const bStart = min + i * step;
      const bEnd = i === binCount - 1 ? max : min + (i + 1) * step;
      return {
        label: `${formatCompactBound(bStart)} – ${formatCompactBound(bEnd)}`,
        count,
        ratio: count / maxCount,
      };
    });

    return {
      columnName: col.name,
      kind: 'numeric',
      totalRows,
      nonNullCount,
      missingCount,
      uniqueCount: uniqueValues.size,
      bins,
      leftLabel: formatCompactBound(min),
      rightLabel: formatCompactBound(max),
    };
  }

  if (col.type === 'date') {
    const samples = rows.slice(0, 250).map((r) => r[col.name]);
    const dayFirst = detectDateOrderForValues(samples);
    const times: number[] = [];
    let minTime = Infinity;
    let maxTime = -Infinity;

    for (let i = 0; i < totalRows; i++) {
      const raw = rows[i][col.name];
      if (raw === null || raw === undefined || String(raw).trim() === '') {
        missingCount++;
        continue;
      }
      const parsed = parseDateValue(raw, dayFirst);
      if (!parsed) {
        missingCount++;
        continue;
      }
      const t = parsed.getTime();
      times.push(t);
      uniqueValues.add(formatIsoDateLocal(parsed));
      if (t < minTime) minTime = t;
      if (t > maxTime) maxTime = t;
    }

    const nonNullCount = times.length;
    if (nonNullCount === 0) {
      return {
        columnName: col.name,
        kind: 'date',
        totalRows,
        nonNullCount: 0,
        missingCount,
        uniqueCount: 0,
        bins: [],
        leftLabel: 'No dates',
        rightLabel: '',
      };
    }

    const minIso = formatIsoDateLocal(new Date(minTime));
    const maxIso = formatIsoDateLocal(new Date(maxTime));

    if (maxTime - minTime <= 0) {
      return {
        columnName: col.name,
        kind: 'date',
        totalRows,
        nonNullCount,
        missingCount,
        uniqueCount: uniqueValues.size,
        bins: [{ label: minIso, count: nonNullCount, ratio: 1 }],
        leftLabel: minIso,
        rightLabel: minIso,
      };
    }

    const binCount = 8;
    const counts = new Array<number>(binCount).fill(0);
    const span = maxTime - minTime;
    for (let i = 0; i < times.length; i++) {
      const rawIdx = Math.floor(((times[i] - minTime) / span) * binCount);
      const idx = Math.max(0, Math.min(binCount - 1, rawIdx));
      counts[idx]++;
    }
    const maxCount = Math.max(...counts, 1);
    const step = span / binCount;
    const bins: DistributionBin[] = counts.map((count, i) => {
      const sIso = formatIsoDateLocal(new Date(minTime + i * step));
      const eIso =
        i === binCount - 1 ? maxIso : formatIsoDateLocal(new Date(minTime + (i + 1) * step));
      return {
        label: `${sIso} → ${eIso}`,
        count,
        ratio: count / maxCount,
      };
    });

    return {
      columnName: col.name,
      kind: 'date',
      totalRows,
      nonNullCount,
      missingCount,
      uniqueCount: uniqueValues.size,
      bins,
      leftLabel: minIso.slice(0, 7),
      rightLabel: maxIso.slice(0, 7),
    };
  }

  // Categorical / text / boolean / id
  const freq = new Map<string, number>();
  let nonNullCount = 0;
  for (let i = 0; i < totalRows; i++) {
    const raw = rows[i][col.name];
    if (raw === null || raw === undefined || String(raw).trim() === '') {
      missingCount++;
      continue;
    }
    const str = String(raw).trim();
    nonNullCount++;
    uniqueValues.add(str);
    freq.set(str, (freq.get(str) ?? 0) + 1);
  }

  const sorted = Array.from(freq.entries()).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const maxCount = sorted[0]?.[1] ?? 1;
  const bins: DistributionBin[] = sorted.map(([label, count]) => ({
    label,
    count,
    ratio: count / maxCount,
  }));

  const topLabel = sorted[0]?.[0] ?? '—';
  return {
    columnName: col.name,
    kind: 'categorical',
    totalRows,
    nonNullCount,
    missingCount,
    uniqueCount: uniqueValues.size,
    bins,
    leftLabel: topLabel.length > 10 ? `${topLabel.slice(0, 9)}…` : topLabel,
    rightLabel: `${uniqueValues.size.toLocaleString()} uniq`,
  };
}

export function filterDataGridRows(
  rows: DataRow[],
  columns: ColumnSchema[],
  query: string,
  columnFilter: string
): DataRow[] {
  const q = query.trim().toLowerCase();
  if (!q) return rows;

  const targetCols =
    columnFilter && columnFilter !== '__all__' && columns.some((c) => c.name === columnFilter)
      ? [columnFilter]
      : columns.map((c) => c.name);

  if (targetCols.length === 0) return rows;

  const out: DataRow[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    let matched = false;
    for (let j = 0; j < targetCols.length; j++) {
      const val = row[targetCols[j]];
      if (val !== null && val !== undefined && String(val).toLowerCase().includes(q)) {
        matched = true;
        break;
      }
    }
    if (matched) out.push(row);
  }
  return out;
}
