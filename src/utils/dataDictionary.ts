import {
  ColumnNumberFormat,
  ColumnSchema,
  ColumnType,
  DataRow,
  MeasureDef,
  isNumericColumnType,
} from '../types/bi';
import { formatMetricValue } from './aggregator';
import { detectDateOrderForValues, parseDateValue, parseNumericValue } from './dataParser';

export interface ColumnDictionaryEntry {
  id: string;
  name: string;
  type: ColumnType;
  typeLabel: string;
  isCalculated: boolean;
  expression?: string;
  description: string;
  hasCustomDescription: boolean;
  nonNullCount: number;
  missingCount: number;
  completenessPct: number;
  distinctCount: number;
  sampleValues: string[];
  minMaxLabel?: string;
}

export interface MeasureDictionaryEntry {
  id: string;
  name: string;
  expression: string;
  description: string;
  hasCustomDescription: boolean;
}

export interface DataDictionaryResult {
  columns: ColumnDictionaryEntry[];
  measures: MeasureDictionaryEntry[];
  totalRows: number;
  overallCompletenessPct: number;
}

const MAX_PROFILE_ROWS = 10_000;

export function getColumnTypeLabel(type: ColumnType, isCalculated?: boolean): string {
  const baseMap: Record<ColumnType, string> = {
    text: 'Text',
    number: 'Number',
    currency: 'Currency',
    percentage: 'Percentage',
    date: 'Date',
    boolean: 'Boolean',
    id: 'Identifier',
  };
  const label = baseMap[type] ?? type;
  return isCalculated ? `${label} (fx)` : label;
}

function isMissingCell(val: unknown): boolean {
  if (val === null || val === undefined) return true;
  if (typeof val === 'string') return val.trim() === '';
  return false;
}

function formatDateBadge(dt: Date): string {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function inferColumnDescription(
  col: ColumnSchema,
  stats: {
    nonNullCount: number;
    missingCount: number;
    distinctCount: number;
    sampleValues: string[];
    minMaxLabel?: string;
  }
): string {
  if (col.isCalculated && col.expression) {
    return `Calculated ${getColumnTypeLabel(col.type).toLowerCase()} field derived from formula: ${col.expression}`;
  }

  const samplesText =
    stats.sampleValues.length > 0 ? ` (e.g., ${stats.sampleValues.slice(0, 2).join(', ')})` : '';

  switch (col.type) {
    case 'date':
      return stats.minMaxLabel
        ? `Temporal date dimension spanning ${stats.minMaxLabel} across ${stats.distinctCount.toLocaleString()} distinct values.`
        : `Temporal date dimension with ${stats.distinctCount.toLocaleString()} distinct values.`;
    case 'currency':
      return stats.minMaxLabel
        ? `Monetary measure (${stats.minMaxLabel}) for financial aggregation and trend analysis.`
        : `Monetary measure for financial aggregation and trend analysis.`;
    case 'percentage':
      return stats.minMaxLabel
        ? `Ratio or percentage metric (${stats.minMaxLabel}).`
        : `Ratio or percentage metric.`;
    case 'number':
      return stats.minMaxLabel
        ? `Numeric metric (${stats.minMaxLabel}) with ${stats.distinctCount.toLocaleString()} distinct values.`
        : `Numeric metric with ${stats.distinctCount.toLocaleString()} distinct values.`;
    case 'id':
      return `Identifier key with ${stats.distinctCount.toLocaleString()} distinct values${samplesText}.`;
    case 'boolean':
      return `Boolean flag attribute (${stats.sampleValues.join(' / ') || 'true / false'}).`;
    case 'text':
    default:
      return `Categorical attribute with ${stats.distinctCount.toLocaleString()} unique ${
        stats.distinctCount === 1 ? 'value' : 'values'
      }${samplesText}.`;
  }
}

export function buildDataDictionary(
  columns: ColumnSchema[],
  rows: DataRow[],
  measures: MeasureDef[] = [],
  customDescriptions: Record<string, string> = {},
  columnFormats: Record<string, ColumnNumberFormat> = {}
): DataDictionaryResult {
  const sampleLimit = Math.min(rows.length, MAX_PROFILE_ROWS);
  const profiledRows = sampleLimit === rows.length ? rows : rows.slice(0, sampleLimit);

  let totalCells = 0;
  let totalNonNullCells = 0;

  const colEntries: ColumnDictionaryEntry[] = columns.map((col) => {
    let nonNullCount = 0;
    let missingCount = 0;
    const distinct = new Set<string>();
    const samples: string[] = [];
    const seenSamples = new Set<string>();

    let numMin = Infinity;
    let numMax = -Infinity;
    let dateMin = Infinity;
    let dateMax = -Infinity;

    const dayFirst =
      col.type === 'date'
        ? detectDateOrderForValues(profiledRows.slice(0, 250).map((r) => r[col.name]))
        : false;

    for (let i = 0; i < profiledRows.length; i++) {
      const raw = profiledRows[i][col.name];
      if (isMissingCell(raw)) {
        missingCount++;
        continue;
      }

      nonNullCount++;
      const strVal = String(raw).trim();
      distinct.add(strVal);
      if (samples.length < 3 && !seenSamples.has(strVal)) {
        seenSamples.add(strVal);
        samples.push(strVal.length > 24 ? `${strVal.slice(0, 23)}…` : strVal);
      }

      if (isNumericColumnType(col.type)) {
        const parsed = parseNumericValue(raw);
        if (parsed !== null) {
          if (parsed < numMin) numMin = parsed;
          if (parsed > numMax) numMax = parsed;
        }
      } else if (col.type === 'date') {
        const dt = parseDateValue(raw, dayFirst);
        if (dt) {
          const ts = dt.getTime();
          if (ts < dateMin) dateMin = ts;
          if (ts > dateMax) dateMax = ts;
        }
      }
    }

    totalCells += profiledRows.length;
    totalNonNullCells += nonNullCount;

    const completenessPct =
      profiledRows.length > 0 ? Math.round((nonNullCount / profiledRows.length) * 100) : 100;

    let minMaxLabel: string | undefined;
    if (isNumericColumnType(col.type) && Number.isFinite(numMin) && Number.isFinite(numMax)) {
      const fmt = columnFormats[col.name];
      const aggHint = col.type === 'currency' || col.type === 'percentage' ? 'sum' : 'sum';
      const minText = formatMetricValue(numMin, aggHint, true, fmt);
      const maxText = formatMetricValue(numMax, aggHint, true, fmt);
      minMaxLabel = numMin === numMax ? `${minText}` : `${minText} – ${maxText}`;
    } else if (col.type === 'date' && Number.isFinite(dateMin) && Number.isFinite(dateMax)) {
      const start = formatDateBadge(new Date(dateMin));
      const end = formatDateBadge(new Date(dateMax));
      minMaxLabel = start === end ? start : `${start} → ${end}`;
    }

    const customDesc = customDescriptions[col.name]?.trim();
    const schemaDesc = col.description?.trim();
    const description =
      customDesc ||
      schemaDesc ||
      inferColumnDescription(col, {
        nonNullCount,
        missingCount,
        distinctCount: distinct.size,
        sampleValues: samples,
        minMaxLabel,
      });

    return {
      id: col.id,
      name: col.name,
      type: col.type,
      typeLabel: getColumnTypeLabel(col.type, col.isCalculated),
      isCalculated: Boolean(col.isCalculated),
      expression: col.expression,
      description,
      hasCustomDescription: Boolean(customDesc),
      nonNullCount,
      missingCount,
      completenessPct,
      distinctCount: distinct.size,
      sampleValues: samples,
      minMaxLabel,
    };
  });

  const measureEntries: MeasureDictionaryEntry[] = measures.map((m) => {
    const customDesc = customDescriptions[m.name]?.trim();
    const schemaDesc = m.description?.trim();
    return {
      id: m.id,
      name: m.name,
      expression: m.expression,
      description:
        customDesc || schemaDesc || `Dynamic measure evaluated from formula: ${m.expression}`,
      hasCustomDescription: Boolean(customDesc),
    };
  });

  const overallCompletenessPct =
    totalCells > 0 ? Math.round((totalNonNullCells / totalCells) * 100) : 100;

  return {
    columns: colEntries,
    measures: measureEntries,
    totalRows: rows.length,
    overallCompletenessPct,
  };
}
