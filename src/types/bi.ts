export type ColumnType =
  | 'number'
  | 'currency'
  | 'percentage'
  | 'date'
  | 'boolean'
  | 'id'
  | 'text';

export function isNumericColumnType(type: ColumnType): boolean {
  return type === 'number' || type === 'currency' || type === 'percentage';
}

export function isCategoricalColumnType(type: ColumnType): boolean {
  return type === 'text' || type === 'boolean' || type === 'id';
}

export interface ColumnSchema {
  id: string;
  name: string;
  type: ColumnType;
  isCalculated?: boolean;
  expression?: string;
  description?: string;
}

export type CellValue = string | number | boolean | null | undefined;
export type DataRow = Record<string, CellValue>;

export type VisualType =
  | 'kpi'
  | 'bar'
  | 'column'
  | 'stacked_column'
  | 'line'
  | 'combo'
  | 'scatter'
  | 'pie'
  | 'heatmap'
  | 'treemap'
  | 'waterfall'
  | 'funnel'
  | 'gauge'
  | 'table'
  | 'slicer';

export type AggregationType =
  | 'sum'
  | 'average'
  | 'median'
  | 'count'
  | 'distinct_count'
  | 'min'
  | 'max';

export type DateGranularity = 'full' | 'year' | 'quarter' | 'month';

export type SortMode = 'value-desc' | 'value-asc' | 'label-asc';

export type YAxisNumberFormat = 'none' | 'currency' | 'percentage' | 'compact';

export type TrendLineType = 'linear' | 'exponential' | 'polynomial';

export type ValueTransformMode = 'none' | 'percent_of_total' | 'running_total';

export type StackedDisplayMode = 'stacked' | 'percent' | 'grouped';

export type SlicerDisplayMode = 'list' | 'chips' | 'dropdown';

export type LineCurveType = 'monotone' | 'linear' | 'stepAfter';

export type LineStrokeWeight = 'thin' | 'medium' | 'bold';

export type BarCornerStyle = 'rounded' | 'square';

export type TableDensity = 'comfortable' | 'compact';

export type ScatterDotSize = 'small' | 'medium' | 'large';

export type DonutThickness = 'thin' | 'standard' | 'bold';

export type KpiAlignment = 'left' | 'center';

export type CardSurfaceStyle = 'flat' | 'elevated' | 'glass';

export type ChartGridlineStyle = 'dashed' | 'dotted' | 'solid' | 'none';

export type AnnotationPinColor = 'indigo' | 'amber' | 'emerald' | 'rose' | 'sky' | 'violet';

export interface VisualAnnotation {
  id: string;
  dataPointKey: string;
  title?: string;
  text: string;
  color?: AnnotationPinColor;
  createdAt?: string;
}

export interface VisualDrillPath {
  year?: string;
  quarter?: string;
}

export type KpiAlertHighlightMode = 'card' | 'accent' | 'badge';

export interface KpiThresholdsConfig {
  goodAbove?: number;
  warnAbove?: number;
  invertDirection?: boolean;
  highlightMode?: KpiAlertHighlightMode;
  alertMessage?: string;
}

export interface VisualConfig {
  id: string;
  type: VisualType;
  title: string;
  subtitle?: string;
  categoryField: string;
  secondaryCategoryField?: string;
  valueField: string;
  secondaryValueField?: string;
  secondaryAggregation?: AggregationType;
  aggregation: AggregationType;
  dateGranularity: DateGranularity;
  colorPalette: string;
  donut?: boolean;
  donutThickness?: DonutThickness;
  showDonutCenterTotal?: boolean;
  showPieLegend?: boolean;
  showTrendLine?: boolean;
  trendLineType?: TrendLineType;
  trendLineColor?: string;
  showTrendLineLabel?: boolean;
  trendLineLabel?: string;
  showTrendLineSlopeInTooltip?: boolean;
  highlightTrendlineIntersections?: boolean;
  showForecast?: boolean;
  forecastSteps?: number;
  showConfidenceBand?: boolean;
  showTrendConfidenceBand?: boolean;
  showRegressionStats?: boolean;
  showTrendR2?: boolean;
  showTrendEquation?: boolean;
  anomalyDetection?: 'none' | 'zscore' | 'iqr';
  anomalyThreshold?: number;
  autoDetectOutliers?: boolean;
  heatmapMode?: 'matrix' | 'correlation';
  showHeatmapLabels?: boolean;
  gaugeTarget?: number;
  gaugeMin?: number;
  gaugeMax?: number;
  enableDrillDown?: boolean;
  drillPath?: VisualDrillPath;
  tableConditionalFormatting?: boolean;
  showTableTotals?: boolean;
  showTableSearch?: boolean;
  showTableRank?: boolean;
  showTableShare?: boolean;
  showTableDataBars?: boolean;
  showTableZebra?: boolean;
  tableDensity?: TableDensity;
  showTreemapPercent?: boolean;
  showAreaFill?: boolean;
  useGradientFill?: boolean;
  lineCurveType?: LineCurveType;
  lineStrokeWidth?: LineStrokeWeight;
  barCornerStyle?: BarCornerStyle;
  stackedDisplayMode?: StackedDisplayMode;
  showStackedTotals?: boolean;
  slicerDisplayMode?: SlicerDisplayMode;
  showXAxis?: boolean;
  showYAxis?: boolean;
  yAxisFormat?: YAxisNumberFormat;
  showLegend?: boolean;
  showGridLines?: boolean;
  showDots?: boolean;
  showTooltip?: boolean;
  showDataLabels?: boolean;
  showParetoLine?: boolean;
  showPiePercentLabels?: boolean;
  hideZeroValues?: boolean;
  showWaterfallTotal?: boolean;
  showScatterQuadrants?: boolean;
  showScatterLabels?: boolean;
  scatterDotSize?: ScatterDotSize;
  showFunnelConversion?: boolean;
  showKpiPeriodComparison?: boolean;
  showKpiSparkline?: boolean;
  kpiAlignment?: KpiAlignment;
  kpiThresholds?: KpiThresholdsConfig;
  numberFormatOverride?: ColumnNumberFormat;
  targetLineValue?: number;
  targetLineLabel?: string;
  showAverageLine?: boolean;
  showMedianLine?: boolean;
  movingAverageWindow?: number;
  topNLimit?: number;
  groupOtherBucket?: boolean;
  valueTransform?: ValueTransformMode;
  note?: string;
  noteCollapsed?: boolean;
  seasonalityDetection?: boolean;
  sortMode?: SortMode;
  colSpan: number; // 3, 4, 6, 8, 9, 12 out of 12
  colStart?: number; // 1..12 snapped starting column on desktop grid
  height: number; // px (220 - 560)
  backgroundOpacity?: number; // 0 - 100%
  showCardAccent?: boolean;
  cardSurfaceStyle?: CardSurfaceStyle;
  gridlineStyle?: ChartGridlineStyle;
  annotations?: VisualAnnotation[];
  showAnnotations?: boolean;
  highlightOnClick?: boolean; // default true
}

export interface HeatmapAxisItem {
  key: string;
  label: string;
  sortOrder: string;
}

export interface HeatmapCellDatum {
  rowKey: string;
  colKey: string;
  value: number;
  baselineValue: number;
  count: number;
  baselineCount: number;
  hasData: boolean;
  isHighlighted: boolean;
}

export interface HeatmapMatrixData {
  rowField: string;
  colField: string;
  rowItems: HeatmapAxisItem[];
  colItems: HeatmapAxisItem[];
  cells: HeatmapCellDatum[];
  minValue: number;
  maxValue: number;
}

export interface CorrelationMatrixCell {
  rowField: string;
  colField: string;
  r: number | null;
  pairCount: number;
}

export interface CorrelationMatrixData {
  fields: string[];
  cells: CorrelationMatrixCell[];
}

export interface StackedSeriesDatum {
  key: string;
  label: string;
  sortOrder: string | number;
  total: number;
  count: number;
  isHighlighted: boolean;
  values: Record<string, number>;
}

export interface ComboDatum {
  key: string;
  label: string;
  sortOrder: string | number;
  barValue: number;
  lineValue: number;
  baselineBarValue: number;
  baselineLineValue: number;
  count: number;
  isHighlighted: boolean;
}

export interface ScatterPointDatum {
  id: string;
  key: string;
  label: string;
  x: number;
  y: number;
  count: number;
  isHighlighted: boolean;
}

export interface WaterfallDatum {
  key: string;
  label: string;
  sortOrder: string | number;
  value: number;
  base: number;
  delta: number;
  runningTotal: number;
  range: [number, number];
  isTotal?: boolean;
  count: number;
  isHighlighted: boolean;
}

export type RelativeDatePreset =
  | 'last_7_days'
  | 'last_30_days'
  | 'this_month'
  | 'this_quarter'
  | 'ytd';

export interface ActiveFilter {
  id: string;
  sourceVisualId: string;
  pageId?: string;
  isGlobal?: boolean;
  field: string;
  granularity: DateGranularity;
  values: string[];
  exclude?: boolean;
  relativePreset?: RelativeDatePreset;
  anchorDate?: string; // YYYY-MM-DD
  numericRange?: { min: number; max: number };
  dateRange?: { start: string; end: string };
}

export type SnapshotCadence = 'manual' | 'daily' | 'weekly' | 'monthly';

export interface FilterSnapshotBookmark {
  id: string;
  name: string;
  pageId: string;
  filters: ActiveFilter[];
  cadence: SnapshotCadence;
  scheduleLabel?: string;
  createdAt: string;
  lastRunAt?: string;
  rowCountAtCapture?: number;
  metricPreview?: string;
}

export type RelationshipCardinality = 'one-to-many';

export interface DatasetRelationship {
  id: string;
  fromPageId: string; // "one" side
  fromColumn: string;
  toPageId: string; // "many" side
  toColumn: string;
  cardinality: RelationshipCardinality;
}

export type JoinType = 'inner' | 'left' | 'append';

export type MissingFillStrategy = 'custom' | 'forward_fill' | 'mean_or_zero';

export type CleaningStep =
  | {
      id: string;
      type: 'remove_duplicates';
      columnName?: string; // undefined = all columns
    }
  | {
      id: string;
      type: 'fill_missing';
      columnName: string;
      strategy: MissingFillStrategy;
      fillValue?: string;
    }
  | {
      id: string;
      type: 'drop_missing';
      columnName?: string; // undefined = any column
    }
  | {
      id: string;
      type: 'find_replace';
      columnName: string;
      findText: string;
      replaceText: string;
      exactMatch: boolean;
    }
  | {
      id: string;
      type: 'split_column';
      columnName: string;
      delimiter: string;
      removeOriginal?: boolean;
    }
  | {
      id: string;
      type: 'change_type';
      columnName: string;
      newType: ColumnType;
    }
  | {
      id: string;
      type: 'trim_whitespace';
      columnName?: string; // undefined = all text columns
    }
  | {
      id: string;
      type: 'rename_column';
      oldName: string;
      newName: string;
    }
  | {
      id: string;
      type: 'remove_column';
      columnName: string;
    };

export interface CalculatedColumnDef {
  id: string;
  name: string;
  expression: string;
  type: ColumnType;
}

export interface MeasureDef {
  id: string;
  name: string;
  expression: string;
  description?: string;
}

export interface ReportPage {
  id: string;
  name: string;
  visuals: VisualConfig[];
  datasetName?: string;
  columns?: ColumnSchema[];
  rows?: DataRow[];
  rawColumns?: ColumnSchema[];
  rawRows?: DataRow[];
  cleaningSteps?: CleaningStep[];
  calculatedColumns?: CalculatedColumnDef[];
  measures?: MeasureDef[];
  speakerNotes?: string;
}

export interface ColumnNumberFormat {
  decimals?: number;
  prefix?: string;
  suffix?: string;
  compact?: boolean;
}

export type MetricGoalCategory =
  | 'revenue'
  | 'profit'
  | 'growth'
  | 'budget'
  | 'inventory'
  | 'customer'
  | 'custom';

export type MetricGoalDirection = 'higher_is_better' | 'lower_is_better';

export type MetricGoalPeriod = 'all' | 'month' | 'quarter' | 'year';

export interface MetricGoalDef {
  id: string;
  name: string;
  category: MetricGoalCategory;
  metricField: string;
  aggregation: AggregationType;
  targetValue: number;
  direction: MetricGoalDirection;
  period: MetricGoalPeriod;
  dateField?: string;
  unit?: 'currency' | 'percentage' | 'number';
  prefix?: string;
  suffix?: string;
  description?: string;
  createdAt: string;
}

export interface AnalystHistoryTurn {
  id: string;
  role: 'user' | 'assistant';
  question?: string;
  response?: {
    answer: string;
    evidence: Array<{
      label: string;
      value: string;
      detail: string;
      source: 'verified_calculation' | 'estimate';
    }>;
    drivers?: Array<{
      label: string;
      impact: string;
      direction: 'positive' | 'negative' | 'neutral';
    }>;
    correlations?: Array<{
      pair: string;
      r: string;
      interpretation: string;
    }>;
    calculationNote: string;
    recommendations: string[];
    followUpQuestions: string[];
    insufficientData: boolean;
    visualPlan?: {
      visualConfig: Omit<VisualConfig, 'id'>;
      explanation: string;
    };
  };
  error?: string;
  timestamp: string;
}

export interface ReportDocument {
  version: number;
  datasetName: string;
  reportTitle?: string;
  reportSubtitle?: string;
  columns: ColumnSchema[];
  rows: DataRow[];
  rawColumns?: ColumnSchema[];
  rawRows?: DataRow[];
  cleaningSteps?: CleaningStep[];
  calculatedColumns?: CalculatedColumnDef[];
  measures?: MeasureDef[];
  relationships?: DatasetRelationship[];
  pages: ReportPage[];
  activePageId: string;
  filters: ActiveFilter[];
  snapshots?: FilterSnapshotBookmark[];
  columnFormats?: Record<string, ColumnNumberFormat>;
  columnDescriptions?: Record<string, string>;
  metricGoals?: MetricGoalDef[];
  analystHistory?: AnalystHistoryTurn[];
  highlightOnClick?: boolean;
}

export interface AggregatedDatum {
  key: string;
  label: string;
  sortOrder: string | number;
  value: number;
  count: number;
}

export type ParsePhase = 'reading' | 'parsing' | 'inferring' | 'complete';

export interface ParseProgress {
  phase: ParsePhase;
  percent: number;
  rowsProcessed?: number;
  message?: string;
}
