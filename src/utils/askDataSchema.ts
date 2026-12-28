import {
  type AggregationType,
  type ColumnSchema,
  type ColumnType,
  type DateGranularity,
  type MeasureDef,
  type SortMode,
  type VisualConfig,
  type VisualType,
  isNumericColumnType,
} from '../types/bi.ts';
import { type AnomalyMethod } from './analyticsMath.ts';

export const ALLOWED_VISUAL_TYPES: readonly VisualType[] = [
  'kpi',
  'bar',
  'column',
  'stacked_column',
  'line',
  'combo',
  'scatter',
  'pie',
  'heatmap',
  'treemap',
  'waterfall',
  'funnel',
  'gauge',
  'table',
  'slicer',
];

export const ALLOWED_AGGREGATIONS: readonly AggregationType[] = [
  'sum',
  'average',
  'median',
  'count',
  'distinct_count',
  'min',
  'max',
];

export const ALLOWED_GRANULARITIES: readonly DateGranularity[] = [
  'full',
  'year',
  'quarter',
  'month',
];

export const ALLOWED_SORT_MODES: readonly SortMode[] = [
  'value-desc',
  'value-asc',
  'label-asc',
];

export const ALLOWED_ANOMALY_METHODS: readonly AnomalyMethod[] = ['none', 'zscore', 'iqr'];

const ALLOWED_COLUMN_TYPES: readonly ColumnType[] = [
  'number',
  'currency',
  'percentage',
  'date',
  'boolean',
  'id',
  'text',
];

const UNSAFE_CODE_PATTERNS = [
  /<\s*script\b/i,
  /javascript\s*:/i,
  /\beval\s*\(/i,
  /\bnew\s+Function\b/i,
  /\bFunction\s*\(/i,
  /\brequire\s*\(/i,
  /\bimport\s*\(/i,
  /\bprocess\.env\b/i,
  /\bwindow\./i,
  /\bdocument\./i,
  /=>/,
];

export function containsUnsafeCodePattern(value: string): boolean {
  return UNSAFE_CODE_PATTERNS.some((re) => re.test(value));
}

function sanitizePlainText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

const RAW_ROW_FORBIDDEN_KEYS = new Set(['sampleRows', 'rows', 'rawRows', 'recordsData']);

export function hasForbiddenRawRowsField(body: unknown): string | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const obj = body as Record<string, unknown>;
  for (const key of RAW_ROW_FORBIDDEN_KEYS) {
    if (key in obj && obj[key] !== undefined && obj[key] !== null) {
      return key;
    }
  }
  return null;
}

export interface SafeColumnDescriptor {
  name: string;
  type: ColumnType;
}

export interface SafeNumericSummaryItem {
  column: string;
  sum: number;
  average: number;
  min: number;
  max: number;
  records: number;
}

export interface SafeCategoryBreakdownItem {
  column: string;
  metric: string;
  topValues: Array<{ label: string; value: number; count: number }>;
}

export interface SafeTimeSeriesPoint {
  period: string;
  value: number;
  count: number;
}

export interface SafeActiveFilterSummary {
  field: string;
  values: string[];
}

export interface ValidatedTrendAnalysisPayload {
  datasetName: string;
  filteredRowCount: number;
  totalRowCount: number;
  seasonalityDetection: boolean;
  activeFilters: SafeActiveFilterSummary[];
  columns: SafeColumnDescriptor[];
  numericSummary: SafeNumericSummaryItem[];
  categoryBreakdowns: SafeCategoryBreakdownItem[];
  timeSeries: SafeTimeSeriesPoint[];
}

export interface ValidatedAskDataPayload extends ValidatedTrendAnalysisPayload {
  question: string;
  measures: Array<{ name: string; expression: string }>;
}

export type PayloadValidationResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; error: string };

function sanitizeColumnsList(rawCols: unknown): SafeColumnDescriptor[] | null {
  if (!Array.isArray(rawCols) || rawCols.length > 60) return null;
  const result: SafeColumnDescriptor[] = [];
  for (const item of rawCols) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
    const rec = item as Record<string, unknown>;
    const name = sanitizePlainText(rec.name, 80);
    const type = rec.type;
    if (!name || typeof type !== 'string' || !ALLOWED_COLUMN_TYPES.includes(type as ColumnType)) {
      return null;
    }
    result.push({ name, type: type as ColumnType });
  }
  return result;
}

function sanitizeNumericSummary(raw: unknown): SafeNumericSummaryItem[] {
  if (!Array.isArray(raw)) return [];
  const out: SafeNumericSummaryItem[] = [];
  for (const item of raw.slice(0, 20)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const column = sanitizePlainText(rec.column, 80);
    if (!column) continue;
    const sum = typeof rec.sum === 'number' && Number.isFinite(rec.sum) ? rec.sum : 0;
    const average =
      typeof rec.average === 'number' && Number.isFinite(rec.average) ? rec.average : 0;
    const min = typeof rec.min === 'number' && Number.isFinite(rec.min) ? rec.min : 0;
    const max = typeof rec.max === 'number' && Number.isFinite(rec.max) ? rec.max : 0;
    const records =
      typeof rec.records === 'number' && Number.isFinite(rec.records)
        ? Math.max(0, Math.round(rec.records))
        : 0;
    out.push({ column, sum, average, min, max, records });
  }
  return out;
}

function sanitizeCategoryBreakdowns(raw: unknown): SafeCategoryBreakdownItem[] {
  if (!Array.isArray(raw)) return [];
  const out: SafeCategoryBreakdownItem[] = [];
  for (const item of raw.slice(0, 8)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const column = sanitizePlainText(rec.column, 80);
    const metric = sanitizePlainText(rec.metric, 80) || 'count';
    if (!column || !Array.isArray(rec.topValues)) continue;
    const topValues: SafeCategoryBreakdownItem['topValues'] = [];
    for (const tv of rec.topValues.slice(0, 15)) {
      if (!tv || typeof tv !== 'object' || Array.isArray(tv)) continue;
      const t = tv as Record<string, unknown>;
      const label = sanitizePlainText(t.label, 80);
      const value = typeof t.value === 'number' && Number.isFinite(t.value) ? t.value : 0;
      const count =
        typeof t.count === 'number' && Number.isFinite(t.count)
          ? Math.max(0, Math.round(t.count))
          : 0;
      if (label) topValues.push({ label, value, count });
    }
    out.push({ column, metric, topValues });
  }
  return out;
}

function sanitizeTimeSeries(raw: unknown): SafeTimeSeriesPoint[] {
  if (!Array.isArray(raw)) return [];
  const out: SafeTimeSeriesPoint[] = [];
  for (const item of raw.slice(0, 36)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const period = sanitizePlainText(rec.period, 40);
    if (!period) continue;
    const value = typeof rec.value === 'number' && Number.isFinite(rec.value) ? rec.value : 0;
    const count =
      typeof rec.count === 'number' && Number.isFinite(rec.count)
        ? Math.max(0, Math.round(rec.count))
        : 0;
    out.push({ period, value, count });
  }
  return out;
}

function sanitizeActiveFilters(raw: unknown): SafeActiveFilterSummary[] {
  if (!Array.isArray(raw)) return [];
  const out: SafeActiveFilterSummary[] = [];
  for (const item of raw.slice(0, 20)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const field = sanitizePlainText(rec.field, 80);
    if (!field || !Array.isArray(rec.values)) continue;
    const values = rec.values
      .slice(0, 25)
      .map((v) => sanitizePlainText(v, 80))
      .filter(Boolean);
    if (values.length > 0) out.push({ field, values });
  }
  return out;
}

export function validateTrendAnalysisRequest(
  body: unknown
): PayloadValidationResult<ValidatedTrendAnalysisPayload> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, status: 400, error: 'Request body must be a JSON object.' };
  }

  const forbiddenKey = hasForbiddenRawRowsField(body);
  if (forbiddenKey) {
    return {
      ok: false,
      status: 400,
      error: `Raw row payloads ("${forbiddenKey}") are not permitted. Send aggregated summaries only.`,
    };
  }

  const rec = body as Record<string, unknown>;
  const datasetName = sanitizePlainText(rec.datasetName, 120) || 'Current dataset';
  const filteredRowCount =
    typeof rec.filteredRowCount === 'number' && Number.isFinite(rec.filteredRowCount)
      ? Math.round(rec.filteredRowCount)
      : 0;
  const totalRowCount =
    typeof rec.totalRowCount === 'number' && Number.isFinite(rec.totalRowCount)
      ? Math.max(filteredRowCount, Math.round(rec.totalRowCount))
      : filteredRowCount;

  if (filteredRowCount <= 0) {
    return {
      ok: false,
      status: 400,
      error: 'There are no rows in the current filtered dataset to analyze.',
    };
  }

  const columns =
    rec.columns === undefined ? [] : sanitizeColumnsList(rec.columns);
  if (columns === null) {
    return {
      ok: false,
      status: 400,
      error: 'Invalid "columns" schema in request payload.',
    };
  }

  if (rec.seasonalityDetection !== undefined && typeof rec.seasonalityDetection !== 'boolean') {
    return {
      ok: false,
      status: 400,
      error: '"seasonalityDetection" must be a boolean.',
    };
  }

  return {
    ok: true,
    data: {
      datasetName,
      filteredRowCount,
      totalRowCount,
      seasonalityDetection: Boolean(rec.seasonalityDetection),
      activeFilters: sanitizeActiveFilters(rec.activeFilters),
      columns,
      numericSummary: sanitizeNumericSummary(rec.numericSummary),
      categoryBreakdowns: sanitizeCategoryBreakdowns(rec.categoryBreakdowns),
      timeSeries: sanitizeTimeSeries(rec.timeSeries),
    },
  };
}

export function validateAskDataRequest(
  body: unknown
): PayloadValidationResult<ValidatedAskDataPayload> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, status: 400, error: 'Request body must be a JSON object.' };
  }

  const forbiddenKey = hasForbiddenRawRowsField(body);
  if (forbiddenKey) {
    return {
      ok: false,
      status: 400,
      error: `Raw row payloads ("${forbiddenKey}") are not permitted. Send aggregated summaries only.`,
    };
  }

  const rec = body as Record<string, unknown>;
  const question = sanitizePlainText(rec.question, 400);
  if (question.length < 2) {
    return {
      ok: false,
      status: 400,
      error: 'Please enter a question about your dataset (2–400 characters).',
    };
  }
  if (containsUnsafeCodePattern(question)) {
    return {
      ok: false,
      status: 400,
      error: 'Question contains disallowed script or code syntax.',
    };
  }

  const columns = sanitizeColumnsList(rec.columns);
  if (columns === null || columns.length === 0) {
    return {
      ok: false,
      status: 400,
      error: 'Dataset schema "columns" must be a non-empty array of valid column descriptors.',
    };
  }

  const baseCheck = validateTrendAnalysisRequest({
    ...rec,
    columns,
  });
  if (!baseCheck.ok) {
    return baseCheck;
  }

  const measures: Array<{ name: string; expression: string }> = [];
  if (Array.isArray(rec.measures)) {
    for (const m of rec.measures.slice(0, 30)) {
      if (!m || typeof m !== 'object' || Array.isArray(m)) continue;
      const mRec = m as Record<string, unknown>;
      const name = sanitizePlainText(mRec.name, 80);
      const expression = sanitizePlainText(mRec.expression, 240);
      if (name && expression) {
        measures.push({ name, expression });
      }
    }
  }

  return {
    ok: true,
    data: {
      ...baseCheck.data,
      question,
      measures,
    },
  };
}

export interface AskDataFilterOutput {
  field: string;
  values: string[];
  granularity: DateGranularity;
}

export interface AskDataVisualProposal {
  type: VisualType;
  title: string;
  categoryField: string;
  secondaryCategoryField?: string;
  valueField: string;
  secondaryValueField?: string;
  aggregation: AggregationType;
  dateGranularity: DateGranularity;
  sortMode?: SortMode;
  showTrendLine?: boolean;
  showForecast?: boolean;
  showConfidenceBand?: boolean;
  anomalyMethod?: AnomalyMethod;
  heatmapMode?: 'matrix' | 'correlation';
  gaugeTarget?: number;
  enableDrillDown?: boolean;
  tableConditionalFormatting?: boolean;
}

export interface ValidatedAskDataResponse {
  visual: AskDataVisualProposal;
  filters: AskDataFilterOutput[];
  explanation: string;
}

function resolveFieldCaseInsensitive(
  candidate: unknown,
  allowedNames: string[]
): string | null {
  if (typeof candidate !== 'string') return null;
  const trimmed = candidate.trim();
  if (!trimmed) return null;
  const exact = allowedNames.find((n) => n === trimmed);
  if (exact) return exact;
  const lower = trimmed.toLowerCase();
  return allowedNames.find((n) => n.toLowerCase() === lower) ?? null;
}

export function validateAndResolveAskDataResponse(
  rawCandidate: unknown,
  columns: Array<Pick<ColumnSchema, 'name' | 'type'>>,
  measures: Array<Pick<MeasureDef, 'name'>> = []
): { ok: true; result: ValidatedAskDataResponse } | { ok: false; error: string } {
  if (!rawCandidate || typeof rawCandidate !== 'object' || Array.isArray(rawCandidate)) {
    return { ok: false, error: 'Model output must be a JSON object.' };
  }
  if (columns.length === 0) {
    return { ok: false, error: 'Dataset has no columns to validate against.' };
  }

  const root = rawCandidate as Record<string, unknown>;
  const rawVisual = root.visual;
  if (!rawVisual || typeof rawVisual !== 'object' || Array.isArray(rawVisual)) {
    return { ok: false, error: 'Model output is missing a valid "visual" object.' };
  }
  const vis = rawVisual as Record<string, unknown>;

  if (typeof vis.type !== 'string' || !ALLOWED_VISUAL_TYPES.includes(vis.type as VisualType)) {
    return { ok: false, error: `Unsupported visual type "${String(vis.type)}".` };
  }
  const type = vis.type as VisualType;

  if (
    typeof vis.aggregation !== 'string' ||
    !ALLOWED_AGGREGATIONS.includes(vis.aggregation as AggregationType)
  ) {
    return { ok: false, error: `Unsupported aggregation "${String(vis.aggregation)}".` };
  }
  const aggregation = vis.aggregation as AggregationType;

  const granularity: DateGranularity =
    typeof vis.dateGranularity === 'string' &&
    ALLOWED_GRANULARITIES.includes(vis.dateGranularity as DateGranularity)
      ? (vis.dateGranularity as DateGranularity)
      : 'month';

  const title = sanitizePlainText(vis.title, 120);
  if (!title || containsUnsafeCodePattern(title)) {
    return { ok: false, error: 'Visual title is empty or contains unsafe content.' };
  }

  const columnNames = columns.map((c) => c.name);
  const numericNames = columns.filter((c) => isNumericColumnType(c.type)).map((c) => c.name);
  const measureNames = measures.map((m) => m.name);
  const valueWhitelists = [...columnNames, ...measureNames];

  const isCorrelationHeatmap =
    type === 'heatmap' && vis.heatmapMode === 'correlation';

  let categoryField = resolveFieldCaseInsensitive(vis.categoryField, columnNames);
  if (!categoryField) {
    if (type === 'kpi' || type === 'gauge' || isCorrelationHeatmap) {
      categoryField =
        columns.find((c) => !isNumericColumnType(c.type))?.name ?? columns[0].name;
    } else {
      return {
        ok: false,
        error: `Unknown categoryField "${String(vis.categoryField)}".`,
      };
    }
  }

  let valueField = resolveFieldCaseInsensitive(vis.valueField, valueWhitelists);
  if (!valueField) {
    if (
      aggregation === 'count' ||
      aggregation === 'distinct_count' ||
      type === 'slicer' ||
      isCorrelationHeatmap
    ) {
      valueField = numericNames[0] ?? columnNames[0];
    } else {
      return {
        ok: false,
        error: `Unknown valueField "${String(vis.valueField)}".`,
      };
    }
  }

  let secondaryCategoryField: string | undefined;
  if (vis.secondaryCategoryField !== undefined && vis.secondaryCategoryField !== null && vis.secondaryCategoryField !== '') {
    const resolvedSec = resolveFieldCaseInsensitive(vis.secondaryCategoryField, columnNames);
    if (!resolvedSec) {
      return {
        ok: false,
        error: `Unknown secondaryCategoryField "${String(vis.secondaryCategoryField)}".`,
      };
    }
    secondaryCategoryField = resolvedSec;
  }

  let secondaryValueField: string | undefined;
  if (vis.secondaryValueField !== undefined && vis.secondaryValueField !== null && vis.secondaryValueField !== '') {
    const resolvedSecVal = resolveFieldCaseInsensitive(vis.secondaryValueField, valueWhitelists);
    if (!resolvedSecVal) {
      return {
        ok: false,
        error: `Unknown secondaryValueField "${String(vis.secondaryValueField)}".`,
      };
    }
    secondaryValueField = resolvedSecVal;
  }

  const sortMode: SortMode | undefined =
    typeof vis.sortMode === 'string' && ALLOWED_SORT_MODES.includes(vis.sortMode as SortMode)
      ? (vis.sortMode as SortMode)
      : undefined;

  const anomalyMethod: AnomalyMethod | undefined =
    typeof vis.anomalyMethod === 'string' &&
    ALLOWED_ANOMALY_METHODS.includes(vis.anomalyMethod as AnomalyMethod)
      ? (vis.anomalyMethod as AnomalyMethod)
      : undefined;

  const heatmapMode =
    vis.heatmapMode === 'correlation' || vis.heatmapMode === 'matrix'
      ? vis.heatmapMode
      : undefined;

  const gaugeTarget =
    typeof vis.gaugeTarget === 'number' &&
    Number.isFinite(vis.gaugeTarget) &&
    vis.gaugeTarget > 0
      ? vis.gaugeTarget
      : undefined;

  // Validate filters strictly against real columns
  const filters: AskDataFilterOutput[] = [];
  if (root.filters !== undefined) {
    if (!Array.isArray(root.filters)) {
      return { ok: false, error: '"filters" must be an array.' };
    }
    for (const rawF of root.filters.slice(0, 5)) {
      if (!rawF || typeof rawF !== 'object' || Array.isArray(rawF)) {
        return { ok: false, error: 'Each filter entry must be an object.' };
      }
      const f = rawF as Record<string, unknown>;
      const resolvedField = resolveFieldCaseInsensitive(f.field, columnNames);
      if (!resolvedField) {
        return { ok: false, error: `Unknown filter field "${String(f.field)}".` };
      }
      if (!Array.isArray(f.values) || f.values.length === 0) {
        continue;
      }
      const cleanValues: string[] = [];
      for (const rawV of f.values.slice(0, 20)) {
        const cleaned = sanitizePlainText(rawV, 80);
        if (!cleaned || containsUnsafeCodePattern(cleaned)) {
          return { ok: false, error: 'Filter value contains unsafe or invalid text.' };
        }
        cleanValues.push(cleaned);
      }
      const fGranularity: DateGranularity =
        typeof f.granularity === 'string' &&
        ALLOWED_GRANULARITIES.includes(f.granularity as DateGranularity)
          ? (f.granularity as DateGranularity)
          : 'full';
      if (cleanValues.length > 0) {
        filters.push({
          field: resolvedField,
          values: cleanValues,
          granularity: fGranularity,
        });
      }
    }
  }

  const explanation =
    sanitizePlainText(root.explanation, 400) ||
    `Generated ${type} visual showing ${valueField} by ${categoryField}.`;
  if (containsUnsafeCodePattern(explanation)) {
    return { ok: false, error: 'Explanation text failed safety validation.' };
  }

  return {
    ok: true,
    result: {
      visual: {
        type,
        title,
        categoryField,
        ...(secondaryCategoryField ? { secondaryCategoryField } : {}),
        valueField,
        ...(secondaryValueField ? { secondaryValueField } : {}),
        aggregation,
        dateGranularity: granularity,
        ...(sortMode ? { sortMode } : {}),
        ...(typeof vis.showTrendLine === 'boolean' ? { showTrendLine: vis.showTrendLine } : {}),
        ...(typeof vis.showForecast === 'boolean' ? { showForecast: vis.showForecast } : {}),
        ...(typeof vis.showConfidenceBand === 'boolean'
          ? { showConfidenceBand: vis.showConfidenceBand }
          : {}),
        ...(anomalyMethod ? { anomalyMethod } : {}),
        ...(heatmapMode ? { heatmapMode } : {}),
        ...(gaugeTarget !== undefined ? { gaugeTarget } : {}),
        ...(typeof vis.enableDrillDown === 'boolean'
          ? { enableDrillDown: vis.enableDrillDown }
          : {}),
        ...(typeof vis.tableConditionalFormatting === 'boolean'
          ? { tableConditionalFormatting: vis.tableConditionalFormatting }
          : {}),
      },
      filters,
      explanation,
    },
  };
}

export function buildDefaultVisualLayoutForType(
  type: VisualType
): Pick<VisualConfig, 'colSpan' | 'height'> {
  if (type === 'kpi' || type === 'gauge') return { colSpan: 3, height: 200 };
  if (type === 'slicer') return { colSpan: 4, height: 320 };
  if (type === 'heatmap' || type === 'combo' || type === 'treemap') {
    return { colSpan: 8, height: 340 };
  }
  return { colSpan: 6, height: 320 };
}
