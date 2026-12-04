export type ColumnType = 'number' | 'date' | 'text';

export interface ColumnSchema {
  id: string;
  name: string;
  type: ColumnType;
}

export type CellValue = string | number | boolean | null | undefined;
export type DataRow = Record<string, CellValue>;

export type VisualType = 'kpi' | 'bar' | 'column' | 'line' | 'pie' | 'table' | 'slicer';

export type AggregationType = 'sum' | 'average' | 'count' | 'min' | 'max';

export type DateGranularity = 'full' | 'year' | 'quarter' | 'month';

export type SortMode = 'value-desc' | 'value-asc' | 'label-asc';

export type YAxisNumberFormat = 'none' | 'currency' | 'percentage' | 'compact';

export type TrendLineType = 'linear' | 'exponential' | 'polynomial';

export interface VisualConfig {
  id: string;
  type: VisualType;
  title: string;
  categoryField: string;
  valueField: string;
  aggregation: AggregationType;
  dateGranularity: DateGranularity;
  colorPalette: string;
  donut?: boolean;
  showTrendLine?: boolean;
  trendLineType?: TrendLineType;
  showTrendLineLabel?: boolean;
  trendLineLabel?: string;
  showXAxis?: boolean;
  showYAxis?: boolean;
  yAxisFormat?: YAxisNumberFormat;
  showLegend?: boolean;
  showGridLines?: boolean;
  showDots?: boolean;
  showTooltip?: boolean;
  seasonalityDetection?: boolean;
  sortMode?: SortMode;
  colSpan: number; // 3, 4, 6, 8, 9, 12 out of 12
  colStart?: number; // 1..12 snapped starting column on desktop grid
  height: number; // px (220 - 560)
  backgroundOpacity?: number; // 0 - 100%
}

export interface ActiveFilter {
  id: string;
  sourceVisualId: string;
  pageId?: string;
  isGlobal?: boolean;
  field: string;
  granularity: DateGranularity;
  values: string[];
}

export interface ReportPage {
  id: string;
  name: string;
  visuals: VisualConfig[];
  datasetName?: string;
  columns?: ColumnSchema[];
  rows?: DataRow[];
}

export interface ReportDocument {
  version: number;
  datasetName: string;
  columns: ColumnSchema[];
  rows: DataRow[];
  pages: ReportPage[];
  activePageId: string;
  filters: ActiveFilter[];
}

export interface AggregatedDatum {
  key: string;
  label: string;
  sortOrder: string | number;
  value: number;
  count: number;
}
