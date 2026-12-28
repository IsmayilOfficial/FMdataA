import {
  type ColumnSchema,
  type MeasureDef,
  type VisualConfig,
  isCategoricalColumnType,
  isNumericColumnType,
} from '../types/bi.ts';

export type PageLayoutTemplateId =
  | 'blank'
  | 'executive'
  | 'category_dive'
  | 'trend_compare';

export interface PageLayoutTemplateMeta {
  id: PageLayoutTemplateId;
  name: string;
  description: string;
  defaultPageName: string;
}

export const PAGE_LAYOUT_TEMPLATES: PageLayoutTemplateMeta[] = [
  {
    id: 'blank',
    name: 'Blank Page',
    description: 'Start with an empty 12-column canvas',
    defaultPageName: 'Blank Page',
  },
  {
    id: 'executive',
    name: 'Executive Overview',
    description: 'KPI strip, trend area line, category column chart, and totals table',
    defaultPageName: 'Executive Overview',
  },
  {
    id: 'category_dive',
    name: 'Category Deep-Dive',
    description: 'Interactive slicer, top-10 bar ranking, donut share, and summary table',
    defaultPageName: 'Category Deep-Dive',
  },
  {
    id: 'trend_compare',
    name: 'Trend & Comparison',
    description: 'KPI summary, moving-average area trend, and dual-metric comparison',
    defaultPageName: 'Trend & Comparison',
  },
];

function resolveTemplateFields(columns: ColumnSchema[], measures: MeasureDef[]) {
  const numericCols = columns.filter((c) => isNumericColumnType(c.type));
  const dateCol = columns.find((c) => c.type === 'date');
  const categoricalCols = columns.filter(
    (c) => isCategoricalColumnType(c.type) && c.type !== 'id'
  );
  const fallbackCategory =
    categoricalCols[0]?.name ??
    columns.find((c) => !isNumericColumnType(c.type))?.name ??
    columns[0]?.name ??
    '';
  const secondaryCategory =
    categoricalCols[1]?.name ??
    columns.find((c) => c.name !== fallbackCategory)?.name ??
    fallbackCategory;

  const metricFields: string[] = [
    ...measures.map((m) => m.name),
    ...numericCols.map((c) => c.name),
  ];
  const uniqueMetrics = Array.from(new Set(metricFields));
  const primaryValue = uniqueMetrics[0] ?? columns[0]?.name ?? '';
  const secondaryValue = uniqueMetrics[1] ?? primaryValue;
  const thirdValue = uniqueMetrics[2] ?? '';

  return {
    dateField: dateCol?.name ?? fallbackCategory,
    hasDate: Boolean(dateCol),
    primaryCategory: fallbackCategory,
    secondaryCategory,
    primaryValue,
    secondaryValue,
    thirdValue,
    hasNumeric: numericCols.length > 0 || measures.length > 0,
  };
}

export function buildPageVisualsFromTemplate(
  templateId: PageLayoutTemplateId,
  columns: ColumnSchema[],
  measures: MeasureDef[] = [],
  nowMs: number = Date.now()
): VisualConfig[] {
  if (templateId === 'blank' || columns.length === 0) return [];

  const fields = resolveTemplateFields(columns, measures);
  const agg = fields.hasNumeric ? 'sum' : 'count';
  let seq = 0;
  const nextId = () => `vis_${nowMs}_${seq++}_${Math.random().toString(36).slice(2, 5)}`;

  if (templateId === 'executive') {
    const visuals: VisualConfig[] = [
      {
        id: nextId(),
        type: 'kpi',
        title: fields.hasNumeric ? `Total ${fields.primaryValue}` : 'Total Records',
        categoryField: fields.dateField,
        valueField: fields.primaryValue,
        aggregation: agg,
        dateGranularity: 'month',
        colorPalette: 'theme',
        showKpiPeriodComparison: true,
        colSpan: 4,
        height: 170,
      },
      {
        id: nextId(),
        type: 'kpi',
        title:
          fields.secondaryValue && fields.secondaryValue !== fields.primaryValue
            ? `Total ${fields.secondaryValue}`
            : `Average ${fields.primaryValue}`,
        categoryField: fields.dateField,
        valueField: fields.secondaryValue || fields.primaryValue,
        aggregation:
          fields.secondaryValue && fields.secondaryValue !== fields.primaryValue
            ? agg
            : fields.hasNumeric
              ? 'average'
              : 'count',
        dateGranularity: 'month',
        colorPalette: 'theme',
        showKpiPeriodComparison: true,
        colSpan: 4,
        height: 170,
      },
      {
        id: nextId(),
        type: 'kpi',
        title: fields.thirdValue ? `Total ${fields.thirdValue}` : 'Record Count',
        categoryField: fields.dateField,
        valueField: fields.thirdValue || fields.primaryValue,
        aggregation: fields.thirdValue ? agg : 'count',
        dateGranularity: 'month',
        colorPalette: 'theme',
        showKpiPeriodComparison: true,
        colSpan: 4,
        height: 170,
      },
      {
        id: nextId(),
        type: 'line',
        title: `${fields.primaryValue} Over Time`,
        categoryField: fields.dateField,
        valueField: fields.primaryValue,
        aggregation: agg,
        dateGranularity: 'month',
        colorPalette: 'theme',
        showAreaFill: true,
        showTrendLine: false,
        sortMode: fields.hasDate ? 'label-asc' : 'value-desc',
        colSpan: 8,
        height: 320,
      },
      {
        id: nextId(),
        type: 'column',
        title: `${fields.primaryValue} by ${fields.primaryCategory}`,
        categoryField: fields.primaryCategory,
        valueField: fields.primaryValue,
        aggregation: agg,
        dateGranularity: 'month',
        colorPalette: 'theme',
        topNLimit: 8,
        groupOtherBucket: true,
        sortMode: 'value-desc',
        colSpan: 4,
        height: 320,
      },
      {
        id: nextId(),
        type: 'table',
        title: `${fields.primaryCategory} Summary`,
        categoryField: fields.primaryCategory,
        valueField: fields.primaryValue,
        aggregation: agg,
        dateGranularity: 'month',
        colorPalette: 'theme',
        showTableTotals: true,
        tableConditionalFormatting: true,
        sortMode: 'value-desc',
        colSpan: 12,
        height: 300,
      },
    ];
    return visuals;
  }

  if (templateId === 'category_dive') {
    return [
      {
        id: nextId(),
        type: 'slicer',
        title: `Filter ${fields.primaryCategory}`,
        categoryField: fields.primaryCategory,
        valueField: fields.primaryValue,
        aggregation: 'count',
        dateGranularity: 'full',
        colorPalette: 'theme',
        sortMode: 'value-desc',
        colSpan: 3,
        height: 340,
      },
      {
        id: nextId(),
        type: 'bar',
        title: `Top ${fields.secondaryCategory || fields.primaryCategory}`,
        categoryField: fields.secondaryCategory || fields.primaryCategory,
        valueField: fields.primaryValue,
        aggregation: agg,
        dateGranularity: 'month',
        colorPalette: 'theme',
        topNLimit: 10,
        groupOtherBucket: true,
        showDataLabels: true,
        sortMode: 'value-desc',
        colSpan: 5,
        height: 340,
      },
      {
        id: nextId(),
        type: 'pie',
        title: `${fields.primaryValue} Share`,
        categoryField: fields.primaryCategory,
        valueField: fields.primaryValue,
        aggregation: agg,
        dateGranularity: 'month',
        colorPalette: 'theme',
        donut: true,
        topNLimit: 6,
        groupOtherBucket: true,
        sortMode: 'value-desc',
        colSpan: 4,
        height: 340,
      },
      {
        id: nextId(),
        type: 'table',
        title: `${fields.secondaryCategory || fields.primaryCategory} Breakdown`,
        categoryField: fields.secondaryCategory || fields.primaryCategory,
        valueField: fields.primaryValue,
        aggregation: agg,
        dateGranularity: 'month',
        colorPalette: 'theme',
        showTableTotals: true,
        sortMode: 'value-desc',
        colSpan: 12,
        height: 300,
      },
    ];
  }

  // trend_compare
  return [
    {
      id: nextId(),
      type: 'kpi',
      title: fields.hasNumeric ? `Total ${fields.primaryValue}` : 'Total Records',
      categoryField: fields.dateField,
      valueField: fields.primaryValue,
      aggregation: agg,
      dateGranularity: 'month',
      colorPalette: 'theme',
      showKpiPeriodComparison: true,
      colSpan: 6,
      height: 170,
    },
    {
      id: nextId(),
      type: 'kpi',
      title:
        fields.secondaryValue && fields.secondaryValue !== fields.primaryValue
          ? `Average ${fields.secondaryValue}`
          : `Average ${fields.primaryValue}`,
      categoryField: fields.dateField,
      valueField: fields.secondaryValue || fields.primaryValue,
      aggregation: fields.hasNumeric ? 'average' : 'count',
      dateGranularity: 'month',
      colorPalette: 'theme',
      showKpiPeriodComparison: true,
      colSpan: 6,
      height: 170,
    },
    {
      id: nextId(),
      type: 'line',
      title: `${fields.primaryValue} Trend & Moving Average`,
      categoryField: fields.dateField,
      valueField: fields.primaryValue,
      aggregation: agg,
      dateGranularity: 'month',
      colorPalette: 'theme',
      showAreaFill: true,
      movingAverageWindow: 3,
      showLegend: true,
      sortMode: fields.hasDate ? 'label-asc' : 'value-desc',
      colSpan: 12,
      height: 320,
    },
    {
      id: nextId(),
      type:
        fields.secondaryValue && fields.secondaryValue !== fields.primaryValue
          ? 'combo'
          : 'column',
      title:
        fields.secondaryValue && fields.secondaryValue !== fields.primaryValue
          ? `${fields.primaryValue} vs ${fields.secondaryValue}`
          : `${fields.primaryValue} by ${fields.primaryCategory}`,
      categoryField: fields.primaryCategory,
      valueField: fields.primaryValue,
      secondaryValueField:
        fields.secondaryValue && fields.secondaryValue !== fields.primaryValue
          ? fields.secondaryValue
          : undefined,
      aggregation: agg,
      dateGranularity: 'month',
      colorPalette: 'theme',
      sortMode: 'value-desc',
      colSpan: 12,
      height: 320,
    },
  ];
}
