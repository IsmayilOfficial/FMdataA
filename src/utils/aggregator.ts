import {
  ActiveFilter,
  AggregatedDatum,
  AggregationType,
  CellValue,
  ColumnNumberFormat,
  ColumnSchema,
  ComboDatum,
  CorrelationMatrixData,
  DataRow,
  DateGranularity,
  HeatmapAxisItem,
  HeatmapCellDatum,
  HeatmapMatrixData,
  MeasureDef,
  ScatterPointDatum,
  SortMode,
  StackedSeriesDatum,
  ValueTransformMode,
  VisualConfig,
  WaterfallDatum,
  isNumericColumnType,
} from '../types/bi';
import {
  computeCorrelationMatrix,
  filterRowsByDrillPath,
  resolveEffectiveDrillGranularity,
} from './analyticsMath';
import {
  detectDateOrderForValues,
  parseDateValue,
  parseNumericValue,
} from './dataParser';
import {
  ExprNode,
  evaluateMeasureNode,
  validateExpression,
} from './expressionParser';
import {
  isDateValueWithinRange,
  resolveCustomDateRange,
  resolveRelativeDateRange,
} from './relativeDates';

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export interface CrossHighlightedDatum extends AggregatedDatum {
  baselineValue: number;
  baselineCount: number;
  remainderValue: number;
  filteredCount: number;
  isHighlighted: boolean;
}

export interface VisualAggregationResult {
  baselineRowCount: number;
  filteredRowCount: number;
  baselineKpiResult: { value: number; count: number };
  kpiResult: { value: number; count: number };
  chartData: CrossHighlightedDatum[];
  heatmapData?: HeatmapMatrixData;
  correlationData?: CorrelationMatrixData;
  stackedData?: StackedSeriesDatum[];
  stackedSeriesKeys?: string[];
  comboData?: ComboDatum[];
  scatterData?: ScatterPointDatum[];
  waterfallData?: WaterfallDatum[];
  sparklineField?: string;
  effectiveDateGranularity?: DateGranularity;
  effectiveCategoryField?: string;
  effectiveSecondaryField?: string;
  effectiveValueField?: string;
  effectiveSecondaryValueField?: string;
}

export function getDateBucket(
  val: CellValue,
  granularity: DateGranularity,
  dayFirst = false
): { key: string; label: string; sortOrder: string } {
  const date = parseDateValue(val, dayFirst);
  if (!date) {
    const fallback =
      val === null || val === undefined || String(val).trim() === '' ? '(Blank)' : String(val);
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
  granularity: DateGranularity,
  dayFirst = false
): { key: string; label: string; sortOrder: string } {
  if (columnType === 'date') {
    return getDateBucket(val, granularity, dayFirst);
  }
  const str =
    val === null || val === undefined || String(val).trim() === '' ? '(Blank)' : String(val).trim();
  return { key: str, label: str, sortOrder: str.toLowerCase() };
}

function inferColumnDayFirst(rows: DataRow[], fieldName: string): boolean {
  const samples: CellValue[] = [];
  const step = rows.length > 500 ? Math.max(1, Math.floor(rows.length / 250)) : 1;
  for (let i = 0; i < rows.length && samples.length < 250; i += step) {
    const v = rows[i][fieldName];
    if (v !== null && v !== undefined && String(v).trim() !== '') {
      samples.push(v);
    }
  }
  return detectDateOrderForValues(samples);
}

export function isFilterConfigActive(filter: ActiveFilter): boolean {
  return (
    filter.values.length > 0 ||
    Boolean(filter.relativePreset) ||
    Boolean(filter.numericRange) ||
    Boolean(filter.dateRange)
  );
}

export function filterCompatibleVisualFilters(
  filters: ActiveFilter[],
  columns: ColumnSchema[],
  pageId?: string
): ActiveFilter[] {
  if (filters.length === 0 || columns.length === 0) return [];
  const colNameSet = new Set(columns.map((c) => c.name));
  return filters.filter((f) => {
    if (!isFilterConfigActive(f)) return false;
    if (!colNameSet.has(f.field)) return false;
    if (pageId && f.pageId && !f.isGlobal && f.pageId !== pageId) return false;
    return true;
  });
}

export function isVisualHighlightSource(
  visual: VisualConfig,
  columns: ColumnSchema[]
): boolean {
  if (visual.highlightOnClick === false) return false;
  if (
    visual.type === 'kpi' ||
    visual.type === 'gauge' ||
    visual.type === 'slicer' ||
    (visual.type === 'heatmap' && visual.heatmapMode === 'correlation')
  ) {
    return false;
  }
  const categoryField = visual.categoryField || columns[0]?.name || '';
  return Boolean(categoryField && columns.some((c) => c.name === categoryField));
}

export function areVisualsCompatibleForHighlight(
  sourceVisual: VisualConfig,
  targetVisual: VisualConfig,
  sourceColumns: ColumnSchema[],
  targetColumns: ColumnSchema[],
  sourcePageId?: string,
  targetPageId?: string
): boolean {
  if (sourceVisual.id === targetVisual.id) return false;
  if (sourcePageId && targetPageId && sourcePageId !== targetPageId) return false;
  if (!isVisualHighlightSource(sourceVisual, sourceColumns)) return false;
  const sourceField = sourceVisual.categoryField || sourceColumns[0]?.name || '';
  if (!sourceField) return false;
  return targetColumns.some((c) => c.name === sourceField);
}

export function filterRows(
  rows: DataRow[],
  columns: ColumnSchema[],
  filters: ActiveFilter[],
  excludeVisualId?: string
): DataRow[] {
  const colTypeMap = new Map(columns.map((c) => [c.name, c.type]));
  const isFilterActive = (f: ActiveFilter) =>
    isFilterConfigActive(f) && colTypeMap.has(f.field);

  const applicable = excludeVisualId
    ? filters.filter((f) => f.sourceVisualId !== excludeVisualId && isFilterActive(f))
    : filters.filter(isFilterActive);

  if (applicable.length === 0) return rows;

  const prepared = applicable.map((filter) => {
    const colType = colTypeMap.get(filter.field) ?? 'text';
    const dayFirst = colType === 'date' ? inferColumnDayFirst(rows, filter.field) : false;
    const relativeBounds = filter.relativePreset
      ? resolveRelativeDateRange(filter.relativePreset, filter.anchorDate)
      : filter.dateRange
        ? resolveCustomDateRange(filter.dateRange.start, filter.dateRange.end)
        : null;
    const numericBounds = filter.numericRange
      ? {
          min: Math.min(filter.numericRange.min, filter.numericRange.max),
          max: Math.max(filter.numericRange.min, filter.numericRange.max),
        }
      : null;
    return {
      field: filter.field,
      colType,
      granularity: filter.granularity,
      dayFirst,
      valueSet: new Set(filter.values),
      exclude: Boolean(filter.exclude),
      relativeBounds,
      numericBounds,
    };
  });

  const out: DataRow[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    let matchesAll = true;
    for (let j = 0; j < prepared.length; j++) {
      const f = prepared[j];
      let matched = false;
      if (f.relativeBounds) {
        matched = isDateValueWithinRange(
          row[f.field],
          f.relativeBounds.start,
          f.relativeBounds.end,
          f.dayFirst
        );
      } else if (f.numericBounds) {
        const parsedNum = parseNumericValue(row[f.field]);
        matched =
          parsedNum !== null &&
          Number.isFinite(parsedNum) &&
          parsedNum >= f.numericBounds.min - 1e-9 &&
          parsedNum <= f.numericBounds.max + 1e-9;
      } else {
        const bucket = getCategoryBucket(row[f.field], f.colType, f.granularity, f.dayFirst);
        matched = f.valueSet.has(bucket.key);
      }
      if (f.exclude ? matched : !matched) {
        matchesAll = false;
        break;
      }
    }
    if (matchesAll) {
      out.push(row);
    }
  }
  return out;
}

function computeMedian(values: number[]): number {
  const n = values.length;
  if (n === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(n / 2);
  return n % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function normalizeDistinctKey(val: CellValue): string | null {
  if (val === null || val === undefined) return null;
  const str = String(val).trim();
  return str === '' ? null : str;
}

export function computeKpiValue(
  rows: DataRow[],
  valueField: string,
  aggregation: AggregationType
): { value: number; count: number } {
  if (rows.length === 0) return { value: 0, count: 0 };

  if (aggregation === 'count') {
    if (!valueField) return { value: rows.length, count: rows.length };
    let nonBlank = 0;
    for (let i = 0; i < rows.length; i++) {
      const v = rows[i][valueField];
      if (v !== null && v !== undefined && String(v).trim() !== '') {
        nonBlank++;
      }
    }
    return { value: nonBlank, count: nonBlank };
  }

  if (aggregation === 'distinct_count') {
    if (!valueField) return { value: rows.length, count: rows.length };
    const seen = new Set<string>();
    let nonBlank = 0;
    for (let i = 0; i < rows.length; i++) {
      const key = normalizeDistinctKey(rows[i][valueField]);
      if (key !== null) {
        nonBlank++;
        seen.add(key);
      }
    }
    return { value: seen.size, count: nonBlank };
  }

  let sum = 0;
  let count = 0;
  let min = Infinity;
  let max = -Infinity;
  const numericValues: number[] | null = aggregation === 'median' ? [] : null;

  for (let i = 0; i < rows.length; i++) {
    const n = parseNumericValue(rows[i][valueField]);
    if (n !== null) {
      sum += n;
      count++;
      if (n < min) min = n;
      if (n > max) max = n;
      if (numericValues) numericValues.push(n);
    }
  }

  if (count === 0) return { value: 0, count: 0 };

  switch (aggregation) {
    case 'sum':
      return { value: sum, count };
    case 'average':
      return { value: sum / count, count };
    case 'median':
      return { value: computeMedian(numericValues ?? []), count };
    case 'min':
      return { value: min, count };
    case 'max':
      return { value: max, count };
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
  const dayFirst = categoryType === 'date' ? inferColumnDayFirst(rows, categoryField) : false;

  interface BucketAccumulator {
    key: string;
    label: string;
    sortOrder: string;
    sum: number;
    numCount: number;
    min: number;
    max: number;
    rowCount: number;
    nonBlankCount: number;
    numericValues?: number[];
    distinctSet?: Set<string>;
  }

  const isDistinctAgg = aggregation === 'distinct_count';
  const isMedianAgg = aggregation === 'median';
  const isCountLikeAgg = aggregation === 'count' || isDistinctAgg;
  const map = new Map<string, BucketAccumulator>();

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const bucket = getCategoryBucket(row[categoryField], categoryType, granularity, dayFirst);
    let acc = map.get(bucket.key);
    if (!acc) {
      acc = {
        key: bucket.key,
        label: bucket.label,
        sortOrder: bucket.sortOrder,
        sum: 0,
        numCount: 0,
        min: Infinity,
        max: -Infinity,
        rowCount: 0,
        nonBlankCount: 0,
        numericValues: isMedianAgg ? [] : undefined,
        distinctSet: isDistinctAgg ? new Set<string>() : undefined,
      };
      map.set(bucket.key, acc);
    }

    acc.rowCount++;
    const rawVal = valueField ? row[valueField] : null;
    if (rawVal !== null && rawVal !== undefined && String(rawVal).trim() !== '') {
      acc.nonBlankCount++;
      if (isDistinctAgg && acc.distinctSet) {
        acc.distinctSet.add(String(rawVal).trim());
      }
    }
    if (!isCountLikeAgg && valueField) {
      const n = parseNumericValue(rawVal);
      if (n !== null) {
        acc.sum += n;
        acc.numCount++;
        if (n < acc.min) acc.min = n;
        if (n > acc.max) acc.max = n;
        if (acc.numericValues) acc.numericValues.push(n);
      }
    }
  }

  const results: AggregatedDatum[] = [];
  for (const acc of map.values()) {
    let value = 0;
    if (aggregation === 'count') {
      value = valueField ? acc.nonBlankCount : acc.rowCount;
    } else if (isDistinctAgg) {
      value = valueField ? (acc.distinctSet?.size ?? 0) : acc.rowCount;
    } else if (acc.numCount > 0) {
      if (aggregation === 'sum') value = acc.sum;
      else if (aggregation === 'average') value = acc.sum / acc.numCount;
      else if (aggregation === 'median') value = computeMedian(acc.numericValues ?? []);
      else if (aggregation === 'min') value = acc.min;
      else if (aggregation === 'max') value = acc.max;
    }

    results.push({
      key: acc.key,
      label: acc.label,
      sortOrder: acc.sortOrder,
      value,
      count: acc.rowCount,
    });
  }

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

const MAX_HEATMAP_ROWS = 20;
const MAX_HEATMAP_COLS = 16;

interface HeatmapAccumulator {
  sum: number;
  numCount: number;
  min: number;
  max: number;
  rowCount: number;
  nonBlankCount: number;
  numericValues?: number[];
  distinctSet?: Set<string>;
}

function finalizeAccumulatorValue(
  acc: HeatmapAccumulator | undefined,
  aggregation: AggregationType,
  valueField: string
): number {
  if (!acc) return 0;
  if (aggregation === 'count') {
    return valueField ? acc.nonBlankCount : acc.rowCount;
  }
  if (aggregation === 'distinct_count') {
    return valueField ? (acc.distinctSet?.size ?? 0) : acc.rowCount;
  }
  if (acc.numCount === 0) return 0;
  switch (aggregation) {
    case 'sum':
      return acc.sum;
    case 'average':
      return acc.sum / acc.numCount;
    case 'median':
      return computeMedian(acc.numericValues ?? []);
    case 'min':
      return acc.min;
    case 'max':
      return acc.max;
  }
}

export function aggregateHeatmapData(
  baselineRows: DataRow[],
  crossFilteredRows: DataRow[],
  columns: ColumnSchema[],
  rowField: string,
  colField: string,
  valueField: string,
  aggregation: AggregationType,
  granularity: DateGranularity,
  sortMode: SortMode,
  hasCrossHighlight: boolean,
  hasOwnSelection: boolean,
  selectedRowKeys: Set<string>
): HeatmapMatrixData {
  if (!rowField || !colField) {
    return {
      rowField,
      colField,
      rowItems: [],
      colItems: [],
      cells: [],
      minValue: 0,
      maxValue: 0,
    };
  }

  const rowColType = columns.find((c) => c.name === rowField)?.type ?? 'text';
  const colColType = columns.find((c) => c.name === colField)?.type ?? 'text';
  const rowDayFirst = rowColType === 'date' ? inferColumnDayFirst(baselineRows, rowField) : false;
  const colDayFirst = colColType === 'date' ? inferColumnDayFirst(baselineRows, colField) : false;

  const rowAxisMap = new Map<string, { item: HeatmapAxisItem; total: number }>();
  const colAxisMap = new Map<string, { item: HeatmapAxisItem; total: number }>();

  const collectMatrix = (sourceRows: DataRow[], buildAxes: boolean): Map<string, HeatmapAccumulator> => {
    const cellMap = new Map<string, HeatmapAccumulator>();

    for (let i = 0; i < sourceRows.length; i++) {
      const row = sourceRows[i];
      const rBucket = getCategoryBucket(row[rowField], rowColType, granularity, rowDayFirst);
      const cBucket = getCategoryBucket(row[colField], colColType, granularity, colDayFirst);
      const cellKey = `${rBucket.key}\u0000${cBucket.key}`;

      let acc = cellMap.get(cellKey);
      if (!acc) {
        acc = {
          sum: 0,
          numCount: 0,
          min: Infinity,
          max: -Infinity,
          rowCount: 0,
          nonBlankCount: 0,
          numericValues: aggregation === 'median' ? [] : undefined,
          distinctSet: aggregation === 'distinct_count' ? new Set<string>() : undefined,
        };
        cellMap.set(cellKey, acc);
      }

      acc.rowCount++;
      const rawVal = valueField ? row[valueField] : null;
      if (rawVal !== null && rawVal !== undefined && String(rawVal).trim() !== '') {
        acc.nonBlankCount++;
        if (aggregation === 'distinct_count' && acc.distinctSet) {
          acc.distinctSet.add(String(rawVal).trim());
        }
      }

      const isCountLike = aggregation === 'count' || aggregation === 'distinct_count';
      let numericVal: number | null = null;
      if (!isCountLike && valueField) {
        numericVal = parseNumericValue(rawVal);
        if (numericVal !== null) {
          acc.sum += numericVal;
          acc.numCount++;
          if (numericVal < acc.min) acc.min = numericVal;
          if (numericVal > acc.max) acc.max = numericVal;
          if (acc.numericValues) acc.numericValues.push(numericVal);
        }
      }

      if (buildAxes) {
        const contribution = isCountLike ? 1 : numericVal !== null ? Math.abs(numericVal) : 0;
        const rAxis = rowAxisMap.get(rBucket.key);
        if (rAxis) {
          rAxis.total += contribution;
        } else {
          rowAxisMap.set(rBucket.key, {
            item: { key: rBucket.key, label: rBucket.label, sortOrder: rBucket.sortOrder },
            total: contribution,
          });
        }

        const cAxis = colAxisMap.get(cBucket.key);
        if (cAxis) {
          cAxis.total += contribution;
        } else {
          colAxisMap.set(cBucket.key, {
            item: { key: cBucket.key, label: cBucket.label, sortOrder: cBucket.sortOrder },
            total: contribution,
          });
        }
      }
    }

    return cellMap;
  };

  const baselineCells = collectMatrix(baselineRows, true);
  const filteredCells = hasCrossHighlight ? collectMatrix(crossFilteredRows, false) : baselineCells;

  const sortAxisEntries = (
    entries: Array<{ item: HeatmapAxisItem; total: number }>,
    axisType: ColumnSchema['type'],
    limit: number
  ): HeatmapAxisItem[] => {
    entries.sort((a, b) => {
      if (axisType === 'date' || sortMode === 'label-asc') {
        return String(a.item.sortOrder).localeCompare(String(b.item.sortOrder), undefined, {
          numeric: true,
        });
      }
      if (sortMode === 'value-asc') {
        return a.total - b.total || String(a.item.sortOrder).localeCompare(String(b.item.sortOrder));
      }
      return b.total - a.total || String(a.item.sortOrder).localeCompare(String(b.item.sortOrder));
    });
    return entries.slice(0, limit).map((e) => e.item);
  };

  const rowItems = sortAxisEntries(Array.from(rowAxisMap.values()), rowColType, MAX_HEATMAP_ROWS);
  const colItems = sortAxisEntries(Array.from(colAxisMap.values()), colColType, MAX_HEATMAP_COLS);

  const cells: HeatmapCellDatum[] = [];
  let minValue = Infinity;
  let maxValue = -Infinity;

  for (let r = 0; r < rowItems.length; r++) {
    const rowItem = rowItems[r];
    for (let c = 0; c < colItems.length; c++) {
      const colItem = colItems[c];
      const cellKey = `${rowItem.key}\u0000${colItem.key}`;
      const baseAcc = baselineCells.get(cellKey);
      const filtAcc = filteredCells.get(cellKey);

      const baselineValue = finalizeAccumulatorValue(baseAcc, aggregation, valueField);
      const filteredValue = finalizeAccumulatorValue(filtAcc, aggregation, valueField);
      const baselineCount = baseAcc?.rowCount ?? 0;
      const filteredCount = filtAcc?.rowCount ?? 0;
      const hasData = hasCrossHighlight ? filteredCount > 0 : baselineCount > 0;
      const matchesOwn = !hasOwnSelection || selectedRowKeys.has(rowItem.key);
      const isHighlighted = hasData && matchesOwn;

      if (hasData) {
        if (filteredValue < minValue) minValue = filteredValue;
        if (filteredValue > maxValue) maxValue = filteredValue;
      }

      cells.push({
        rowKey: rowItem.key,
        colKey: colItem.key,
        value: filteredValue,
        baselineValue,
        count: filteredCount,
        baselineCount,
        hasData,
        isHighlighted,
      });
    }
  }

  if (!Number.isFinite(minValue) || !Number.isFinite(maxValue)) {
    minValue = 0;
    maxValue = 0;
  }

  return {
    rowField,
    colField,
    rowItems,
    colItems,
    cells,
    minValue,
    maxValue,
  };
}

function toFiniteMeasureNumber(val: CellValue): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  const parsed = parseNumericValue(val);
  return parsed !== null && Number.isFinite(parsed) ? parsed : 0;
}

function aggregateByMeasure(
  rows: DataRow[],
  baselineRowsForTime: DataRow[],
  columns: ColumnSchema[],
  categoryField: string,
  granularity: DateGranularity,
  sortMode: SortMode,
  measureAst: ExprNode,
  dateFieldOverride?: string
): AggregatedDatum[] {
  if (!categoryField) return [];
  const categoryCol = columns.find((c) => c.name === categoryField);
  const categoryType = categoryCol?.type ?? 'text';
  const dayFirst = categoryType === 'date' ? inferColumnDayFirst(rows, categoryField) : false;

  const groups = new Map<
    string,
    { key: string; label: string; sortOrder: string; rows: DataRow[] }
  >();

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const bucket = getCategoryBucket(row[categoryField], categoryType, granularity, dayFirst);
    let grp = groups.get(bucket.key);
    if (!grp) {
      grp = { key: bucket.key, label: bucket.label, sortOrder: bucket.sortOrder, rows: [] };
      groups.set(bucket.key, grp);
    }
    grp.rows.push(row);
  }

  const results: AggregatedDatum[] = [];
  for (const grp of groups.values()) {
    const rawVal = evaluateMeasureNode(measureAst, {
      rows: grp.rows,
      baselineRows: baselineRowsForTime,
      columns,
      dateField: categoryType === 'date' ? categoryField : dateFieldOverride,
      dateGranularity: granularity,
      bucketKey: grp.key,
      dayFirst,
    });
    results.push({
      key: grp.key,
      label: grp.label,
      sortOrder: grp.sortOrder,
      value: toFiniteMeasureNumber(rawVal),
      count: grp.rows.length,
    });
  }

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

function aggregateHeatmapByMeasure(
  baselineRows: DataRow[],
  crossFilteredRows: DataRow[],
  allNonDateRows: DataRow[],
  columns: ColumnSchema[],
  rowField: string,
  colField: string,
  granularity: DateGranularity,
  sortMode: SortMode,
  hasCrossHighlight: boolean,
  hasOwnSelection: boolean,
  selectedRowKeys: Set<string>,
  measureAst: ExprNode
): HeatmapMatrixData {
  if (!rowField || !colField) {
    return {
      rowField,
      colField,
      rowItems: [],
      colItems: [],
      cells: [],
      minValue: 0,
      maxValue: 0,
    };
  }

  const rowColType = columns.find((c) => c.name === rowField)?.type ?? 'text';
  const colColType = columns.find((c) => c.name === colField)?.type ?? 'text';
  const rowDayFirst = rowColType === 'date' ? inferColumnDayFirst(baselineRows, rowField) : false;
  const colDayFirst = colColType === 'date' ? inferColumnDayFirst(baselineRows, colField) : false;

  const rowAxisMap = new Map<string, { item: HeatmapAxisItem; rows: DataRow[] }>();
  const colAxisMap = new Map<string, { item: HeatmapAxisItem; rows: DataRow[] }>();

  const collectBuckets = (sourceRows: DataRow[], buildAxes: boolean): Map<string, DataRow[]> => {
    const cellRows = new Map<string, DataRow[]>();
    for (let i = 0; i < sourceRows.length; i++) {
      const row = sourceRows[i];
      const rBucket = getCategoryBucket(row[rowField], rowColType, granularity, rowDayFirst);
      const cBucket = getCategoryBucket(row[colField], colColType, granularity, colDayFirst);
      const cellKey = `${rBucket.key}\u0000${cBucket.key}`;
      const list = cellRows.get(cellKey);
      if (list) list.push(row);
      else cellRows.set(cellKey, [row]);

      if (buildAxes) {
        const rAxis = rowAxisMap.get(rBucket.key);
        if (rAxis) rAxis.rows.push(row);
        else {
          rowAxisMap.set(rBucket.key, {
            item: { key: rBucket.key, label: rBucket.label, sortOrder: rBucket.sortOrder },
            rows: [row],
          });
        }

        const cAxis = colAxisMap.get(cBucket.key);
        if (cAxis) cAxis.rows.push(row);
        else {
          colAxisMap.set(cBucket.key, {
            item: { key: cBucket.key, label: cBucket.label, sortOrder: cBucket.sortOrder },
            rows: [row],
          });
        }
      }
    }
    return cellRows;
  };

  const baseCellRows = collectBuckets(baselineRows, true);
  const filtCellRows = hasCrossHighlight ? collectBuckets(crossFilteredRows, false) : baseCellRows;

  const sortAxis = (
    entries: Array<{ item: HeatmapAxisItem; rows: DataRow[] }>,
    axisType: ColumnSchema['type'],
    limit: number
  ): HeatmapAxisItem[] => {
    const scored = entries.map((e) => ({
      item: e.item,
      total: toFiniteMeasureNumber(
        evaluateMeasureNode(measureAst, {
          rows: e.rows,
          baselineRows: allNonDateRows,
          columns,
          dateGranularity: granularity,
        })
      ),
    }));
    scored.sort((a, b) => {
      if (axisType === 'date' || sortMode === 'label-asc') {
        return String(a.item.sortOrder).localeCompare(String(b.item.sortOrder), undefined, {
          numeric: true,
        });
      }
      if (sortMode === 'value-asc') {
        return a.total - b.total || String(a.item.sortOrder).localeCompare(String(b.item.sortOrder));
      }
      return b.total - a.total || String(a.item.sortOrder).localeCompare(String(b.item.sortOrder));
    });
    return scored.slice(0, limit).map((s) => s.item);
  };

  const rowItems = sortAxis(Array.from(rowAxisMap.values()), rowColType, MAX_HEATMAP_ROWS);
  const colItems = sortAxis(Array.from(colAxisMap.values()), colColType, MAX_HEATMAP_COLS);

  const cells: HeatmapCellDatum[] = [];
  let minValue = Infinity;
  let maxValue = -Infinity;

  for (let r = 0; r < rowItems.length; r++) {
    const rowItem = rowItems[r];
    for (let c = 0; c < colItems.length; c++) {
      const colItem = colItems[c];
      const cellKey = `${rowItem.key}\u0000${colItem.key}`;
      const baseList = baseCellRows.get(cellKey) ?? [];
      const filtList = filtCellRows.get(cellKey) ?? [];
      const baselineCount = baseList.length;
      const filteredCount = filtList.length;
      const hasData = hasCrossHighlight ? filteredCount > 0 : baselineCount > 0;
      const matchesOwn = !hasOwnSelection || selectedRowKeys.has(rowItem.key);
      const isHighlighted = hasData && matchesOwn;

      const baselineValue =
        baselineCount > 0
          ? toFiniteMeasureNumber(
              evaluateMeasureNode(measureAst, {
                rows: baseList,
                baselineRows: allNonDateRows,
                columns,
                dateGranularity: granularity,
              })
            )
          : 0;
      const filteredValue =
        filteredCount > 0
          ? toFiniteMeasureNumber(
              evaluateMeasureNode(measureAst, {
                rows: filtList,
                baselineRows: allNonDateRows,
                columns,
                dateGranularity: granularity,
              })
            )
          : 0;

      if (hasData) {
        if (filteredValue < minValue) minValue = filteredValue;
        if (filteredValue > maxValue) maxValue = filteredValue;
      }

      cells.push({
        rowKey: rowItem.key,
        colKey: colItem.key,
        value: filteredValue,
        baselineValue,
        count: filteredCount,
        baselineCount,
        hasData,
        isHighlighted,
      });
    }
  }

  if (!Number.isFinite(minValue) || !Number.isFinite(maxValue)) {
    minValue = 0;
    maxValue = 0;
  }

  return {
    rowField,
    colField,
    rowItems,
    colItems,
    cells,
    minValue,
    maxValue,
  };
}

function resolveMeasureAst(
  measures: MeasureDef[],
  fieldName: string,
  columns: ColumnSchema[]
): { measure: MeasureDef | undefined; ast: ExprNode | null } {
  const measure = measures.find((m) => m.name === fieldName);
  if (!measure) return { measure: undefined, ast: null };
  const validated = validateExpression(measure.expression, { mode: 'measure', columns });
  return {
    measure,
    ast: validated.valid && validated.ast ? validated.ast : null,
  };
}

function resolveSecondaryCategoricalField(
  columns: ColumnSchema[],
  primaryField: string,
  requestedSecondary?: string
): string {
  const match = columns.find((c) => c.name === requestedSecondary);
  if (match) return match.name;
  return (
    columns.find(
      (c) => c.name !== primaryField && !isNumericColumnType(c.type) && c.type !== 'id'
    )?.name ??
    columns.find((c) => c.name !== primaryField)?.name ??
    columns[0]?.name ??
    ''
  );
}

function resolveSecondaryValueField(
  columns: ColumnSchema[],
  measures: MeasureDef[],
  primaryValueField: string,
  requestedSecondaryValue?: string
): string {
  if (requestedSecondaryValue) {
    if (measures.some((m) => m.name === requestedSecondaryValue)) return requestedSecondaryValue;
    const match = columns.find((c) => c.name === requestedSecondaryValue);
    if (match) return match.name;
  }
  const secondNum = columns.find(
    (c) => isNumericColumnType(c.type) && c.name !== primaryValueField
  );
  if (secondNum) return secondNum.name;
  const secondMeasure = measures.find((m) => m.name !== primaryValueField);
  if (secondMeasure) return secondMeasure.name;
  return primaryValueField;
}

function aggregateStackedColumns(
  baselineRows: DataRow[],
  crossFilteredRows: DataRow[],
  columns: ColumnSchema[],
  categoryField: string,
  seriesField: string,
  valueField: string,
  aggregation: AggregationType,
  granularity: DateGranularity,
  sortMode: SortMode,
  hasCrossHighlight: boolean,
  hasOwnSelection: boolean,
  selectedKeys: Set<string>,
  measureAst: ExprNode | null,
  nonDateTimeRows: DataRow[]
): { stackedData: StackedSeriesDatum[]; seriesKeys: string[] } {
  if (!categoryField || !seriesField) {
    return { stackedData: [], seriesKeys: [] };
  }
  const catType = columns.find((c) => c.name === categoryField)?.type ?? 'text';
  const serType = columns.find((c) => c.name === seriesField)?.type ?? 'text';
  const catDayFirst = catType === 'date' ? inferColumnDayFirst(baselineRows, categoryField) : false;
  const serDayFirst = serType === 'date' ? inferColumnDayFirst(baselineRows, seriesField) : false;

  const seriesTotals = new Map<string, number>();
  const sourceRows = hasCrossHighlight ? crossFilteredRows : baselineRows;

  // Group baseline categories so X axis preserves full set under cross-highlighting
  const baseCats = new Map<string, { label: string; sortOrder: string; count: number }>();
  for (let i = 0; i < baselineRows.length; i++) {
    const r = baselineRows[i];
    const cBucket = getCategoryBucket(r[categoryField], catType, granularity, catDayFirst);
    const existing = baseCats.get(cBucket.key);
    if (existing) {
      existing.count++;
    } else {
      baseCats.set(cBucket.key, {
        label: cBucket.label,
        sortOrder: cBucket.sortOrder,
        count: 1,
      });
    }
  }

  // Group active rows into category -> series -> rows/accumulators
  const catMap = new Map<
    string,
    {
      count: number;
      seriesMap: Map<string, DataRow[]>;
    }
  >();

  for (let i = 0; i < sourceRows.length; i++) {
    const r = sourceRows[i];
    const cBucket = getCategoryBucket(r[categoryField], catType, granularity, catDayFirst);
    const sBucket = getCategoryBucket(r[seriesField], serType, granularity, serDayFirst);

    let catEntry = catMap.get(cBucket.key);
    if (!catEntry) {
      catEntry = { count: 0, seriesMap: new Map() };
      catMap.set(cBucket.key, catEntry);
    }
    catEntry.count++;
    const sRows = catEntry.seriesMap.get(sBucket.key);
    if (sRows) sRows.push(r);
    else catEntry.seriesMap.set(sBucket.key, [r]);

    const valContrib =
      aggregation === 'count' || aggregation === 'distinct_count'
        ? 1
        : Math.abs(parseNumericValue(r[valueField]) ?? 0);
    seriesTotals.set(sBucket.key, (seriesTotals.get(sBucket.key) ?? 0) + valContrib);
  }

  // Keep up to top 8 series keys; fold excess into 'Other'
  const sortedSeries = Array.from(seriesTotals.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([k]) => k);
  const topSeries = sortedSeries.slice(0, 8);
  const topSet = new Set(topSeries);
  const hasOther = sortedSeries.length > 8;
  const seriesKeys = hasOther ? [...topSeries, 'Other'] : topSeries;

  const evalRowsValue = (bucketRows: DataRow[]): number => {
    if (bucketRows.length === 0) return 0;
    if (measureAst) {
      return toFiniteMeasureNumber(
        evaluateMeasureNode(measureAst, {
          rows: bucketRows,
          baselineRows: nonDateTimeRows,
          columns,
          dateGranularity: granularity,
        })
      );
    }
    return computeKpiValue(bucketRows, valueField, aggregation).value;
  };

  const stackedData: StackedSeriesDatum[] = [];
  for (const [catKey, baseInfo] of baseCats.entries()) {
    const activeCat = catMap.get(catKey);
    const values: Record<string, number> = {};
    for (const sk of seriesKeys) {
      values[sk] = 0;
    }

    let total = 0;
    if (activeCat) {
      const otherRows: DataRow[] = [];
      for (const [sKey, sRows] of activeCat.seriesMap.entries()) {
        if (topSet.has(sKey)) {
          const v = evalRowsValue(sRows);
          values[sKey] = v;
          total += v;
        } else {
          for (let j = 0; j < sRows.length; j++) otherRows.push(sRows[j]);
        }
      }
      if (hasOther && otherRows.length > 0) {
        const otherVal = evalRowsValue(otherRows);
        values['Other'] = otherVal;
        total += otherVal;
      }
    }

    const filteredCount = activeCat?.count ?? 0;
    const matchesOwn = !hasOwnSelection || selectedKeys.has(catKey);
    stackedData.push({
      key: catKey,
      label: baseInfo.label,
      sortOrder: baseInfo.sortOrder,
      total,
      count: filteredCount,
      isHighlighted: (!hasCrossHighlight || filteredCount > 0) && matchesOwn,
      values,
    });
  }

  stackedData.sort((a, b) => {
    if (sortMode === 'value-desc') {
      return b.total - a.total || String(a.sortOrder).localeCompare(String(b.sortOrder));
    }
    if (sortMode === 'value-asc') {
      return a.total - b.total || String(a.sortOrder).localeCompare(String(b.sortOrder));
    }
    return String(a.sortOrder).localeCompare(String(b.sortOrder), undefined, { numeric: true });
  });

  return { stackedData, seriesKeys };
}

function aggregateScatterPoints(
  baselineRows: DataRow[],
  crossFilteredRows: DataRow[],
  columns: ColumnSchema[],
  categoryField: string,
  xField: string,
  yField: string,
  xAgg: AggregationType,
  yAgg: AggregationType,
  granularity: DateGranularity,
  hasCrossHighlight: boolean,
  hasOwnSelection: boolean,
  selectedKeys: Set<string>,
  xMeasureAst: ExprNode | null,
  yMeasureAst: ExprNode | null,
  nonDateTimeRows: DataRow[]
): ScatterPointDatum[] {
  const catCol = columns.find((c) => c.name === categoryField);
  const catType = catCol?.type ?? 'text';
  const dayFirst = catType === 'date' ? inferColumnDayFirst(baselineRows, categoryField) : false;

  const sourceRows = hasCrossHighlight ? crossFilteredRows : baselineRows;
  if (sourceRows.length === 0) return [];

  // Count distinct categories in baselineRows
  const distinctKeys = new Set<string>();
  for (let i = 0; i < baselineRows.length && distinctKeys.size <= 125; i++) {
    const b = getCategoryBucket(baselineRows[i][categoryField], catType, granularity, dayFirst);
    distinctKeys.add(b.key);
  }

  // Group by category when a meaningful non-ID category with <= 120 distinct values exists
  if (catCol && catCol.type !== 'id' && distinctKeys.size >= 2 && distinctKeys.size <= 120) {
    const groups = new Map<string, { label: string; rows: DataRow[] }>();
    for (let i = 0; i < sourceRows.length; i++) {
      const row = sourceRows[i];
      const b = getCategoryBucket(row[categoryField], catType, granularity, dayFirst);
      let g = groups.get(b.key);
      if (!g) {
        g = { label: b.label, rows: [] };
        groups.set(b.key, g);
      }
      g.rows.push(row);
    }

    const points: ScatterPointDatum[] = [];
    for (const [key, g] of groups.entries()) {
      const xVal = xMeasureAst
        ? toFiniteMeasureNumber(
            evaluateMeasureNode(xMeasureAst, {
              rows: g.rows,
              baselineRows: nonDateTimeRows,
              columns,
              dateGranularity: granularity,
            })
          )
        : computeKpiValue(g.rows, xField, xAgg).value;
      const yVal = yMeasureAst
        ? toFiniteMeasureNumber(
            evaluateMeasureNode(yMeasureAst, {
              rows: g.rows,
              baselineRows: nonDateTimeRows,
              columns,
              dateGranularity: granularity,
            })
          )
        : computeKpiValue(g.rows, yField, yAgg).value;
      if (!Number.isFinite(xVal) || !Number.isFinite(yVal)) continue;
      points.push({
        id: `cat_${key}`,
        key,
        label: g.label,
        x: xVal,
        y: yVal,
        count: g.rows.length,
        isHighlighted: !hasOwnSelection || selectedKeys.has(key),
      });
    }
    return points;
  }

  // Raw point scatter (deterministic stride sampling up to 300 points)
  const maxPoints = 300;
  const step = sourceRows.length > maxPoints ? sourceRows.length / maxPoints : 1;
  const points: ScatterPointDatum[] = [];
  for (let idx = 0; idx < sourceRows.length && points.length < maxPoints; idx += step) {
    const rowIdx = Math.floor(idx);
    const row = sourceRows[rowIdx];
    const xVal = parseNumericValue(row[xField]);
    const yVal = parseNumericValue(row[yField]);
    if (xVal === null || yVal === null) continue;
    const b = getCategoryBucket(row[categoryField], catType, granularity, dayFirst);
    points.push({
      id: `row_${rowIdx}`,
      key: b.key,
      label: b.label !== '(Blank)' ? b.label : `Row ${rowIdx + 1}`,
      x: xVal,
      y: yVal,
      count: 1,
      isHighlighted: !hasOwnSelection || selectedKeys.has(b.key),
    });
  }
  return points;
}

export function computeVisualAggregation(
  rows: DataRow[],
  columns: ColumnSchema[],
  visual: VisualConfig,
  filters: ActiveFilter[],
  slicerVisualIds: string[],
  measures: MeasureDef[] = []
): VisualAggregationResult {
  const slicerIdSet = new Set(slicerVisualIds);
  const compatibleFilters = filterCompatibleVisualFilters(filters, columns);
  const externalFilters = compatibleFilters.filter((f) => f.sourceVisualId !== visual.id);
  const externalSlicerFilters = externalFilters.filter((f) => slicerIdSet.has(f.sourceVisualId));
  const externalHighlightFilters = externalFilters.filter((f) => !slicerIdSet.has(f.sourceVisualId));
  const hasCrossHighlight = externalHighlightFilters.length > 0;

  const categoryCol = columns.find((c) => c.name === visual.categoryField);
  const effectiveCategoryField = categoryCol?.name ?? columns[0]?.name ?? '';

  const canDrill =
    Boolean(visual.enableDrillDown) &&
    categoryCol?.type === 'date' &&
    visual.type !== 'kpi' &&
    visual.type !== 'gauge' &&
    visual.type !== 'slicer' &&
    visual.type !== 'scatter' &&
    !(visual.type === 'heatmap' && visual.heatmapMode === 'correlation');

  const effectiveDateGranularity = resolveEffectiveDrillGranularity(
    visual.dateGranularity,
    visual.drillPath,
    canDrill
  );

  const rawBaselineRows = filterRows(rows, columns, externalSlicerFilters, visual.id);
  const rawCrossFilteredRows = filterRows(rows, columns, compatibleFilters, visual.id);

  const baselineRows =
    canDrill && visual.drillPath
      ? filterRowsByDrillPath(rawBaselineRows, columns, effectiveCategoryField, visual.drillPath)
      : rawBaselineRows;
  const crossFilteredRows =
    canDrill && visual.drillPath
      ? filterRowsByDrillPath(rawCrossFilteredRows, columns, effectiveCategoryField, visual.drillPath)
      : rawCrossFilteredRows;

  const ownFilter = compatibleFilters.find((f) => f.sourceVisualId === visual.id);
  const selectedKeys = new Set(ownFilter?.values ?? []);
  const hasOwnSelection = selectedKeys.size > 0;

  const { measure: activeMeasure, ast: measureAst } = resolveMeasureAst(
    measures,
    visual.valueField,
    columns
  );

  const effectiveValueField = activeMeasure
    ? activeMeasure.name
    : columns.find((c) => c.name === visual.valueField)?.name ??
      columns.find((c) => isNumericColumnType(c.type))?.name ??
      columns[0]?.name ??
      '';

  const dateColNames = new Set(columns.filter((c) => c.type === 'date').map((c) => c.name));
  const nonDateTimeRows = filterRows(
    rows,
    columns,
    filters.filter((f) => !dateColNames.has(f.field)),
    visual.id
  );
  const sparklineDateCol =
    categoryCol?.type === 'date'
      ? categoryCol
      : columns.find((c) => c.type === 'date');

  const baselineKpiResult = measureAst
    ? {
        value: toFiniteMeasureNumber(
          evaluateMeasureNode(measureAst, {
            rows: baselineRows,
            baselineRows: nonDateTimeRows,
            columns,
            dateField: sparklineDateCol?.name,
            dateGranularity: effectiveDateGranularity,
          })
        ),
        count: baselineRows.length,
      }
    : computeKpiValue(baselineRows, effectiveValueField, visual.aggregation);

  const kpiResult = measureAst
    ? {
        value: toFiniteMeasureNumber(
          evaluateMeasureNode(measureAst, {
            rows: crossFilteredRows,
            baselineRows: nonDateTimeRows,
            columns,
            dateField: sparklineDateCol?.name,
            dateGranularity: effectiveDateGranularity,
          })
        ),
        count: crossFilteredRows.length,
      }
    : computeKpiValue(crossFilteredRows, effectiveValueField, visual.aggregation);

  if (visual.type === 'kpi' || visual.type === 'gauge') {
    let sparklineData: CrossHighlightedDatum[] = [];
    if (visual.type === 'kpi' && sparklineDateCol && crossFilteredRows.length > 0) {
      const sparkAgg = measureAst
        ? aggregateByMeasure(
            crossFilteredRows,
            nonDateTimeRows,
            columns,
            sparklineDateCol.name,
            effectiveDateGranularity,
            'label-asc',
            measureAst,
            sparklineDateCol.name
          )
        : aggregateData(
            crossFilteredRows,
            columns,
            sparklineDateCol.name,
            effectiveValueField,
            visual.aggregation,
            effectiveDateGranularity,
            'label-asc'
          );
      sparklineData = sparkAgg.map((item) => ({
        ...item,
        baselineValue: item.value,
        baselineCount: item.count,
        remainderValue: 0,
        filteredCount: item.count,
        isHighlighted: true,
      }));
    }

    return {
      baselineRowCount: baselineRows.length,
      filteredRowCount: crossFilteredRows.length,
      baselineKpiResult,
      kpiResult,
      chartData: sparklineData,
      sparklineField: sparklineDateCol?.name,
      effectiveDateGranularity,
      effectiveCategoryField,
      effectiveValueField,
    };
  }

  const sortMode =
    visual.sortMode ??
    (categoryCol?.type === 'date' || visual.type === 'waterfall' ? 'label-asc' : 'value-desc');

  if (visual.type === 'heatmap') {
    if (visual.heatmapMode === 'correlation') {
      const correlationData = computeCorrelationMatrix(crossFilteredRows, columns);
      return {
        baselineRowCount: baselineRows.length,
        filteredRowCount: crossFilteredRows.length,
        baselineKpiResult,
        kpiResult,
        chartData: [],
        correlationData,
        effectiveDateGranularity,
        effectiveCategoryField,
        effectiveValueField,
      };
    }

    const effectiveSecondaryField = resolveSecondaryCategoricalField(
      columns,
      effectiveCategoryField,
      visual.secondaryCategoryField
    );

    const heatmapData = measureAst
      ? aggregateHeatmapByMeasure(
          baselineRows,
          crossFilteredRows,
          nonDateTimeRows,
          columns,
          effectiveCategoryField,
          effectiveSecondaryField,
          effectiveDateGranularity,
          sortMode,
          hasCrossHighlight,
          hasOwnSelection,
          selectedKeys,
          measureAst
        )
      : aggregateHeatmapData(
          baselineRows,
          crossFilteredRows,
          columns,
          effectiveCategoryField,
          effectiveSecondaryField,
          effectiveValueField,
          visual.aggregation,
          effectiveDateGranularity,
          sortMode,
          hasCrossHighlight,
          hasOwnSelection,
          selectedKeys
        );

    return {
      baselineRowCount: baselineRows.length,
      filteredRowCount: crossFilteredRows.length,
      baselineKpiResult,
      kpiResult,
      chartData: [],
      heatmapData,
      effectiveDateGranularity,
      effectiveCategoryField,
      effectiveSecondaryField,
      effectiveValueField,
    };
  }

  if (visual.type === 'stacked_column') {
    const effectiveSecondaryField = resolveSecondaryCategoricalField(
      columns,
      effectiveCategoryField,
      visual.secondaryCategoryField
    );
    const { stackedData, seriesKeys } = aggregateStackedColumns(
      baselineRows,
      crossFilteredRows,
      columns,
      effectiveCategoryField,
      effectiveSecondaryField,
      effectiveValueField,
      visual.aggregation,
      effectiveDateGranularity,
      sortMode,
      hasCrossHighlight,
      hasOwnSelection,
      selectedKeys,
      measureAst,
      nonDateTimeRows
    );
    return {
      baselineRowCount: baselineRows.length,
      filteredRowCount: crossFilteredRows.length,
      baselineKpiResult,
      kpiResult,
      chartData: [],
      stackedData,
      stackedSeriesKeys: seriesKeys,
      effectiveDateGranularity,
      effectiveCategoryField,
      effectiveSecondaryField,
      effectiveValueField,
    };
  }

  if (visual.type === 'combo') {
    const effectiveSecondaryValueField = resolveSecondaryValueField(
      columns,
      measures,
      effectiveValueField,
      visual.secondaryValueField
    );
    const secondaryAgg: AggregationType =
      visual.secondaryAggregation ??
      (effectiveSecondaryValueField === effectiveValueField ? 'count' : visual.aggregation);
    const { ast: secMeasureAst } = resolveMeasureAst(
      measures,
      effectiveSecondaryValueField,
      columns
    );

    const baseBar = measureAst
      ? aggregateByMeasure(
          baselineRows,
          nonDateTimeRows,
          columns,
          effectiveCategoryField,
          effectiveDateGranularity,
          sortMode,
          measureAst,
          sparklineDateCol?.name
        )
      : aggregateData(
          baselineRows,
          columns,
          effectiveCategoryField,
          effectiveValueField,
          visual.aggregation,
          effectiveDateGranularity,
          sortMode
        );
    const baseLine = secMeasureAst
      ? aggregateByMeasure(
          baselineRows,
          nonDateTimeRows,
          columns,
          effectiveCategoryField,
          effectiveDateGranularity,
          sortMode,
          secMeasureAst,
          sparklineDateCol?.name
        )
      : aggregateData(
          baselineRows,
          columns,
          effectiveCategoryField,
          effectiveSecondaryValueField,
          secondaryAgg,
          effectiveDateGranularity,
          sortMode
        );
    const filtBar = hasCrossHighlight
      ? measureAst
        ? aggregateByMeasure(
            crossFilteredRows,
            nonDateTimeRows,
            columns,
            effectiveCategoryField,
            effectiveDateGranularity,
            sortMode,
            measureAst,
            sparklineDateCol?.name
          )
        : aggregateData(
            crossFilteredRows,
            columns,
            effectiveCategoryField,
            effectiveValueField,
            visual.aggregation,
            effectiveDateGranularity,
            sortMode
          )
      : baseBar;
    const filtLine = hasCrossHighlight
      ? secMeasureAst
        ? aggregateByMeasure(
            crossFilteredRows,
            nonDateTimeRows,
            columns,
            effectiveCategoryField,
            effectiveDateGranularity,
            sortMode,
            secMeasureAst,
            sparklineDateCol?.name
          )
        : aggregateData(
            crossFilteredRows,
            columns,
            effectiveCategoryField,
            effectiveSecondaryValueField,
            secondaryAgg,
            effectiveDateGranularity,
            sortMode
          )
      : baseLine;

    const baseLineMap = new Map(baseLine.map((d) => [d.key, d.value]));
    const filtBarMap = new Map(filtBar.map((d) => [d.key, d]));
    const filtLineMap = new Map(filtLine.map((d) => [d.key, d.value]));

    const rawComboData: ComboDatum[] = baseBar.map((b) => {
      const fBar = filtBarMap.get(b.key);
      const filteredCount = fBar?.count ?? 0;
      const matchesOwn = !hasOwnSelection || selectedKeys.has(b.key);
      return {
        key: b.key,
        label: b.label,
        sortOrder: b.sortOrder,
        barValue: fBar ? fBar.value : 0,
        lineValue: filtLineMap.get(b.key) ?? 0,
        baselineBarValue: b.value,
        baselineLineValue: baseLineMap.get(b.key) ?? 0,
        count: filteredCount,
        isHighlighted: (!hasCrossHighlight || filteredCount > 0) && matchesOwn,
      };
    });

    const comboTransform = visual.valueTransform ?? 'none';
    const comboData: ComboDatum[] =
      comboTransform === 'percent_of_total' && rawComboData.length > 0
        ? (() => {
            const totalBar = rawComboData.reduce((s, d) => s + d.baselineBarValue, 0);
            const totalLine = rawComboData.reduce((s, d) => s + d.baselineLineValue, 0);
            return rawComboData.map((d) => ({
              ...d,
              barValue: Math.abs(totalBar) > 1e-12 ? (d.barValue / totalBar) * 100 : 0,
              baselineBarValue:
                Math.abs(totalBar) > 1e-12 ? (d.baselineBarValue / totalBar) * 100 : 0,
              lineValue: Math.abs(totalLine) > 1e-12 ? (d.lineValue / totalLine) * 100 : 0,
              baselineLineValue:
                Math.abs(totalLine) > 1e-12 ? (d.baselineLineValue / totalLine) * 100 : 0,
            }));
          })()
        : comboTransform === 'running_total' && rawComboData.length > 0
          ? (() => {
              let runBar = 0;
              let runBaseBar = 0;
              let runLine = 0;
              let runBaseLine = 0;
              return rawComboData.map((d) => {
                runBar += d.barValue;
                runBaseBar += d.baselineBarValue;
                runLine += d.lineValue;
                runBaseLine += d.baselineLineValue;
                return {
                  ...d,
                  barValue: runBar,
                  baselineBarValue: runBaseBar,
                  lineValue: runLine,
                  baselineLineValue: runBaseLine,
                };
              });
            })()
          : rawComboData;

    return {
      baselineRowCount: baselineRows.length,
      filteredRowCount: crossFilteredRows.length,
      baselineKpiResult,
      kpiResult,
      chartData: [],
      comboData,
      effectiveDateGranularity,
      effectiveCategoryField,
      effectiveValueField,
      effectiveSecondaryValueField,
    };
  }

  if (visual.type === 'scatter') {
    const effectiveSecondaryValueField = resolveSecondaryValueField(
      columns,
      measures,
      effectiveValueField,
      visual.secondaryValueField
    );
    const secondaryAgg: AggregationType = visual.secondaryAggregation ?? visual.aggregation;
    const { ast: secMeasureAst } = resolveMeasureAst(
      measures,
      effectiveSecondaryValueField,
      columns
    );
    const scatterData = aggregateScatterPoints(
      baselineRows,
      crossFilteredRows,
      columns,
      effectiveCategoryField,
      effectiveValueField,
      effectiveSecondaryValueField,
      visual.aggregation,
      secondaryAgg,
      effectiveDateGranularity,
      hasCrossHighlight,
      hasOwnSelection,
      selectedKeys,
      measureAst,
      secMeasureAst,
      nonDateTimeRows
    );
    return {
      baselineRowCount: baselineRows.length,
      filteredRowCount: crossFilteredRows.length,
      baselineKpiResult,
      kpiResult,
      chartData: [],
      scatterData,
      effectiveDateGranularity,
      effectiveCategoryField,
      effectiveValueField,
      effectiveSecondaryValueField,
    };
  }

  const baselineAgg = measureAst
    ? aggregateByMeasure(
        baselineRows,
        nonDateTimeRows,
        columns,
        effectiveCategoryField,
        effectiveDateGranularity,
        sortMode,
        measureAst,
        sparklineDateCol?.name
      )
    : aggregateData(
        baselineRows,
        columns,
        effectiveCategoryField,
        effectiveValueField,
        visual.aggregation,
        effectiveDateGranularity,
        sortMode
      );

  let chartData: CrossHighlightedDatum[];
  if (!hasCrossHighlight) {
    chartData = baselineAgg.map((item) => ({
      ...item,
      baselineValue: item.value,
      baselineCount: item.count,
      remainderValue: 0,
      filteredCount: item.count,
      isHighlighted: !hasOwnSelection || selectedKeys.has(item.key),
    }));
  } else {
    const filteredAgg = measureAst
      ? aggregateByMeasure(
          crossFilteredRows,
          nonDateTimeRows,
          columns,
          effectiveCategoryField,
          effectiveDateGranularity,
          sortMode,
          measureAst,
          sparklineDateCol?.name
        )
      : aggregateData(
          crossFilteredRows,
          columns,
          effectiveCategoryField,
          effectiveValueField,
          visual.aggregation,
          effectiveDateGranularity,
          sortMode
        );
    const filteredMap = new Map(filteredAgg.map((d) => [d.key, d]));
    const supportsStackedRemainder =
      visual.aggregation === 'sum' || visual.aggregation === 'count';

    chartData = baselineAgg.map((base) => {
      const match = filteredMap.get(base.key);
      const filteredVal = match ? match.value : 0;
      const filteredCount = match ? match.count : 0;
      const matchesOwn = !hasOwnSelection || selectedKeys.has(base.key);
      const isHighlighted = filteredCount > 0 && matchesOwn;
      const remainderValue =
        supportsStackedRemainder &&
        base.value >= 0 &&
        filteredVal >= 0 &&
        filteredVal <= base.value
          ? base.value - filteredVal
          : 0;

      return {
        ...base,
        value: filteredVal,
        count: filteredCount,
        baselineValue: base.value,
        baselineCount: base.count,
        remainderValue,
        filteredCount,
        isHighlighted,
      };
    });
  }

  if (visual.type === 'waterfall') {
    const stepItems = chartData.slice(0, 14);
    const waterfallData: WaterfallDatum[] = [];
    let running = 0;
    for (const item of stepItems) {
      const start = running;
      const delta = item.value;
      const end = start + delta;
      running = end;
      waterfallData.push({
        key: item.key,
        label: item.label,
        sortOrder: item.sortOrder,
        value: delta,
        base: start,
        delta,
        runningTotal: end,
        range: [Math.min(start, end), Math.max(start, end)],
        count: item.filteredCount,
        isHighlighted: item.isHighlighted,
      });
    }
    if (waterfallData.length > 0) {
      waterfallData.push({
        key: '__total__',
        label: 'Total',
        sortOrder: 'zzz_total',
        value: running,
        base: 0,
        delta: running,
        runningTotal: running,
        range: [Math.min(0, running), Math.max(0, running)],
        isTotal: true,
        count: crossFilteredRows.length,
        isHighlighted: true,
      });
    }
    return {
      baselineRowCount: baselineRows.length,
      filteredRowCount: crossFilteredRows.length,
      baselineKpiResult,
      kpiResult,
      chartData,
      waterfallData,
      effectiveDateGranularity,
      effectiveCategoryField,
      effectiveValueField,
    };
  }

  const supportsTopN =
    visual.type === 'bar' ||
    visual.type === 'column' ||
    visual.type === 'pie' ||
    visual.type === 'treemap' ||
    visual.type === 'funnel' ||
    visual.type === 'table';

  const supportsValueTransform =
    visual.type === 'bar' ||
    visual.type === 'column' ||
    visual.type === 'line' ||
    visual.type === 'pie' ||
    visual.type === 'treemap' ||
    visual.type === 'funnel' ||
    visual.type === 'table';

  const activeTransform: ValueTransformMode = supportsValueTransform
    ? (visual.valueTransform ?? 'none')
    : 'none';

  // Apply % of total before Top N so "Other" sums the remaining share to 100%
  const preTopNData =
    activeTransform === 'percent_of_total'
      ? applyValueTransform(chartData, 'percent_of_total')
      : chartData;

  const afterTopNData =
    supportsTopN && visual.topNLimit && visual.topNLimit > 0
      ? applyTopNLimit(
          preTopNData,
          visual.topNLimit,
          visual.groupOtherBucket ?? true,
          activeTransform === 'percent_of_total' ? 'sum' : visual.aggregation
        )
      : preTopNData;

  // Apply running total after Top N so the cumulative curve matches visible items
  const finalChartData =
    activeTransform === 'running_total'
      ? applyValueTransform(afterTopNData, 'running_total')
      : afterTopNData;

  return {
    baselineRowCount: baselineRows.length,
    filteredRowCount: crossFilteredRows.length,
    baselineKpiResult,
    kpiResult,
    chartData: finalChartData,
    effectiveDateGranularity,
    effectiveCategoryField,
    effectiveValueField,
  };
}

export function applyValueTransform(
  data: CrossHighlightedDatum[],
  transform: ValueTransformMode
): CrossHighlightedDatum[] {
  if (!transform || transform === 'none' || data.length === 0) {
    return data;
  }

  if (transform === 'percent_of_total') {
    const denom = data.reduce((sum, item) => sum + item.baselineValue, 0);
    if (!Number.isFinite(denom) || Math.abs(denom) <= 1e-12) {
      return data.map((item) => ({
        ...item,
        value: 0,
        baselineValue: 0,
        remainderValue: 0,
      }));
    }
    return data.map((item) => ({
      ...item,
      value: (item.value / denom) * 100,
      baselineValue: (item.baselineValue / denom) * 100,
      remainderValue: item.remainderValue > 0 ? (item.remainderValue / denom) * 100 : 0,
    }));
  }

  if (transform === 'running_total') {
    const hasRemainder = data.some((item) => item.remainderValue > 0);
    let cumValue = 0;
    let cumBaseline = 0;
    return data.map((item) => {
      cumValue += item.value;
      cumBaseline += item.baselineValue;
      return {
        ...item,
        value: cumValue,
        baselineValue: cumBaseline,
        remainderValue: hasRemainder ? Math.max(0, cumBaseline - cumValue) : 0,
      };
    });
  }

  return data;
}

export function applyTopNLimit(
  data: CrossHighlightedDatum[],
  topN: number,
  includeOther: boolean,
  aggregation: AggregationType
): CrossHighlightedDatum[] {
  if (!Number.isFinite(topN) || topN <= 0 || data.length <= topN) {
    return data;
  }

  const limit = Math.max(1, Math.floor(topN));
  const ranked = [...data].sort(
    (a, b) => b.baselineValue - a.baselineValue || a.label.localeCompare(b.label)
  );
  const keptKeys = new Set(ranked.slice(0, limit).map((item) => item.key));

  const kept: CrossHighlightedDatum[] = [];
  const rest: CrossHighlightedDatum[] = [];
  for (let i = 0; i < data.length; i++) {
    const item = data[i];
    if (keptKeys.has(item.key)) {
      kept.push(item);
    } else {
      rest.push(item);
    }
  }

  if (!includeOther || rest.length === 0) {
    return kept;
  }

  let value = 0;
  let baselineValue = 0;
  let count = 0;
  let baselineCount = 0;
  let filteredCount = 0;
  let remainderValue = 0;
  let isHighlighted = false;

  if (aggregation === 'average') {
    let weightedSum = 0;
    let baseWeightedSum = 0;
    for (const item of rest) {
      weightedSum += item.value * item.filteredCount;
      baseWeightedSum += item.baselineValue * item.baselineCount;
      count += item.count;
      baselineCount += item.baselineCount;
      filteredCount += item.filteredCount;
      if (item.isHighlighted) isHighlighted = true;
    }
    value = filteredCount > 0 ? weightedSum / filteredCount : 0;
    baselineValue = baselineCount > 0 ? baseWeightedSum / baselineCount : 0;
  } else if (aggregation === 'median') {
    const vals: number[] = [];
    const baseVals: number[] = [];
    for (const item of rest) {
      if (item.filteredCount > 0) vals.push(item.value);
      if (item.baselineCount > 0) baseVals.push(item.baselineValue);
      count += item.count;
      baselineCount += item.baselineCount;
      filteredCount += item.filteredCount;
      if (item.isHighlighted) isHighlighted = true;
    }
    value = computeMedian(vals);
    baselineValue = computeMedian(baseVals);
  } else if (aggregation === 'min') {
    let minVal = Infinity;
    let minBase = Infinity;
    for (const item of rest) {
      if (item.filteredCount > 0 && item.value < minVal) minVal = item.value;
      if (item.baselineCount > 0 && item.baselineValue < minBase) minBase = item.baselineValue;
      count += item.count;
      baselineCount += item.baselineCount;
      filteredCount += item.filteredCount;
      if (item.isHighlighted) isHighlighted = true;
    }
    value = Number.isFinite(minVal) ? minVal : 0;
    baselineValue = Number.isFinite(minBase) ? minBase : 0;
  } else if (aggregation === 'max') {
    let maxVal = -Infinity;
    let maxBase = -Infinity;
    for (const item of rest) {
      if (item.filteredCount > 0 && item.value > maxVal) maxVal = item.value;
      if (item.baselineCount > 0 && item.baselineValue > maxBase) maxBase = item.baselineValue;
      count += item.count;
      baselineCount += item.baselineCount;
      filteredCount += item.filteredCount;
      if (item.isHighlighted) isHighlighted = true;
    }
    value = Number.isFinite(maxVal) ? maxVal : 0;
    baselineValue = Number.isFinite(maxBase) ? maxBase : 0;
  } else {
    for (const item of rest) {
      value += item.value;
      baselineValue += item.baselineValue;
      remainderValue += item.remainderValue;
      count += item.count;
      baselineCount += item.baselineCount;
      filteredCount += item.filteredCount;
      if (item.isHighlighted) isHighlighted = true;
    }
  }

  return [
    ...kept,
    {
      key: '__other__',
      label: `Other (${rest.length})`,
      sortOrder: 'zzz___other__',
      value,
      count,
      baselineValue,
      baselineCount,
      remainderValue,
      filteredCount,
      isHighlighted,
    },
  ];
}

export function formatMetricValue(
  val: number,
  aggregation: AggregationType,
  compact = false,
  columnFormat?: ColumnNumberFormat
): string {
  if (!Number.isFinite(val)) return '0';

  const normalizedVal = Math.abs(val) < 1e-12 ? 0 : val;
  const isNegative = normalizedVal < 0;
  const absVal = Math.abs(normalizedVal);

  const prefix = columnFormat?.prefix ?? '';
  const suffix = columnFormat?.suffix ?? '';
  const hasExplicitDecimals =
    typeof columnFormat?.decimals === 'number' && Number.isFinite(columnFormat.decimals);
  const fixedDecimals = hasExplicitDecimals
    ? Math.max(0, Math.min(6, Math.round(columnFormat!.decimals!)))
    : null;
  const useCompact = Boolean(compact || columnFormat?.compact);

  let numberStr: string;

  if (useCompact && absVal >= 1_000_000_000) {
    const dec = fixedDecimals !== null ? Math.min(fixedDecimals, 2) : 2;
    numberStr = `${(absVal / 1_000_000_000).toFixed(dec)}B`;
  } else if (useCompact && absVal >= 1_000_000) {
    const dec = fixedDecimals !== null ? Math.min(fixedDecimals, 2) : 2;
    numberStr = `${(absVal / 1_000_000).toFixed(dec)}M`;
  } else if (
    useCompact &&
    ((columnFormat?.compact && absVal >= 1_000) || absVal >= 100_000)
  ) {
    const dec = fixedDecimals !== null ? Math.min(fixedDecimals, 2) : 1;
    numberStr = `${(absVal / 1_000).toFixed(dec)}K`;
  } else if (fixedDecimals !== null) {
    numberStr = absVal.toLocaleString(undefined, {
      minimumFractionDigits: fixedDecimals,
      maximumFractionDigits: fixedDecimals,
    });
  } else {
    const isInteger = Math.abs(absVal - Math.round(absVal)) < 1e-6;
    if ((aggregation === 'average' || aggregation === 'median') && !isInteger) {
      numberStr = absVal.toLocaleString(undefined, {
        minimumFractionDigits: 1,
        maximumFractionDigits: 2,
      });
    } else {
      numberStr = absVal.toLocaleString(undefined, {
        maximumFractionDigits: isInteger ? 0 : 2,
      });
    }
  }

  const sign = isNegative && /[1-9]/.test(numberStr) ? '-' : '';
  return `${sign}${prefix}${numberStr}${suffix}`;
}

export interface CategoricalValueCount {
  key: string;
  label: string;
  count: number;
}

export function extractCategoricalValueCounts(
  rows: DataRow[],
  columns: ColumnSchema[],
  field: string,
  granularity: DateGranularity = 'full'
): CategoricalValueCount[] {
  if (!field || rows.length === 0) return [];
  const colType = columns.find((c) => c.name === field)?.type ?? 'text';
  const dayFirst = colType === 'date' ? inferColumnDayFirst(rows, field) : false;
  const counts = new Map<string, CategoricalValueCount>();

  for (let i = 0; i < rows.length; i++) {
    const bucket = getCategoryBucket(rows[i][field], colType, granularity, dayFirst);
    const existing = counts.get(bucket.key);
    if (existing) {
      existing.count++;
    } else {
      counts.set(bucket.key, {
        key: bucket.key,
        label: bucket.label,
        count: 1,
      });
    }
  }

  return Array.from(counts.values()).sort(
    (a, b) => b.count - a.count || a.label.localeCompare(b.label, undefined, { numeric: true })
  );
}

export interface NumericColumnRange {
  min: number;
  max: number;
  count: number;
  step: number;
}

export function computeNumericColumnRange(
  rows: DataRow[],
  field: string
): NumericColumnRange | null {
  if (!field || rows.length === 0) return null;
  let min = Infinity;
  let max = -Infinity;
  let count = 0;
  let hasFractions = false;

  for (let i = 0; i < rows.length; i++) {
    const parsed = parseNumericValue(rows[i][field]);
    if (parsed === null || !Number.isFinite(parsed)) continue;
    if (parsed < min) min = parsed;
    if (parsed > max) max = parsed;
    if (Math.abs(parsed - Math.round(parsed)) > 1e-6) {
      hasFractions = true;
    }
    count++;
  }

  if (count === 0 || !Number.isFinite(min) || !Number.isFinite(max)) return null;
  const span = max - min;
  let step = 1;
  if (span <= 0) {
    step = 1;
  } else if (hasFractions && span <= 2) {
    step = 0.01;
  } else if (hasFractions && span <= 20) {
    step = 0.1;
  } else {
    step = Math.max(hasFractions ? 0.01 : 1, Number((span / 100).toPrecision(2)));
    if (!hasFractions && step >= 1) {
      step = Math.round(step);
    }
  }
  return { min, max, count, step };
}

