import {
  ColumnSchema,
  DataRow,
  MeasureDef,
  VisualConfig,
  isCategoricalColumnType,
  isNumericColumnType,
} from '../types/bi';

export type DashboardTemplateId =
  | 'sales'
  | 'financial'
  | 'profitability'
  | 'inventory'
  | 'customer'
  | 'marketing'
  | 'operations';

export type SemanticRole =
  | 'date'
  | 'revenue'
  | 'profit'
  | 'cost'
  | 'quantity'
  | 'inventory'
  | 'category'
  | 'product'
  | 'region'
  | 'customer'
  | 'channel'
  | 'orderId';

export type SemanticRoleMapping = Partial<Record<SemanticRole, string>>;

export interface DashboardTemplateDef {
  id: DashboardTemplateId;
  name: string;
  description: string;
  preferredRoles: SemanticRole[];
  requiredRoles: SemanticRole[];
}

export interface RankedTemplateRecommendation {
  template: DashboardTemplateDef;
  score: number; // 0..100
  matchedRoles: SemanticRole[];
  visualCountPreview: number;
}

export const DASHBOARD_TEMPLATES: DashboardTemplateDef[] = [
  {
    id: 'sales',
    name: 'Sales Performance',
    description: 'Revenue KPIs, time-series trends, product/category rankings, and regional mix.',
    preferredRoles: ['revenue', 'date', 'category', 'product', 'region', 'quantity'],
    requiredRoles: ['revenue'],
  },
  {
    id: 'financial',
    name: 'Financial Overview',
    description: 'Executive summary of revenue, expenses/costs, net profit, and monthly bridge.',
    preferredRoles: ['revenue', 'cost', 'profit', 'date', 'category'],
    requiredRoles: ['revenue'],
  },
  {
    id: 'profitability',
    name: 'Profitability Analysis',
    description: 'Compare profit vs revenue across categories, scatter efficiency, and margin drivers.',
    preferredRoles: ['profit', 'revenue', 'cost', 'category', 'product', 'region'],
    requiredRoles: ['revenue'],
  },
  {
    id: 'inventory',
    name: 'Inventory Management',
    description: 'Monitor stock quantities, product velocity, category distribution, and order counts.',
    preferredRoles: ['inventory', 'quantity', 'product', 'category', 'date', 'region'],
    requiredRoles: ['category'],
  },
  {
    id: 'customer',
    name: 'Customer Analytics',
    description: 'Customer concentration, spend breakdown, regional retention, and order trends.',
    preferredRoles: ['customer', 'revenue', 'orderId', 'region', 'date', 'category'],
    requiredRoles: ['customer'],
  },
  {
    id: 'marketing',
    name: 'Marketing Performance',
    description: 'Channel attribution, spend vs revenue combo chart, campaign share, and funnel view.',
    preferredRoles: ['channel', 'revenue', 'cost', 'date', 'region', 'quantity'],
    requiredRoles: ['revenue'],
  },
  {
    id: 'operations',
    name: 'Business Operations',
    description: 'Throughput volume, order counts, anomaly tracking, and operational breakdown.',
    preferredRoles: ['date', 'orderId', 'quantity', 'category', 'region', 'cost'],
    requiredRoles: ['date'],
  },
];

const ROLE_PATTERNS: Record<SemanticRole, RegExp> = {
  date: /\b(date|day|month|year|quarter|week|time|created|ordered|timestamp)\b/i,
  revenue: /\b(revenue|sales|turnover|gmv|income|total_?amount|amount|billing|mrr|arr)\b/i,
  profit: /\b(profit|margin|ebitda|net_?income|earnings|gain)\b/i,
  cost: /\b(cost|expense|spend|cogs|budget|discount|loss|fee|overhead)\b/i,
  quantity: /\b(qty|quantity|units?|volume|items?_?sold|count)\b/i,
  inventory: /\b(stock|inventory|on_?hand|warehouse|sku_?qty|available|reorder)\b/i,
  product: /\b(product|item|sku|goods|merchandise|service|plan|offering)\b/i,
  category: /\b(category|segment|group|department|type|class|sub_?category|vertical)\b/i,
  region: /\b(region|country|city|state|territory|area|market|location|branch|store)\b/i,
  customer: /\b(customer|client|buyer|account|member|user|company|org)\b/i,
  channel: /\b(channel|source|campaign|medium|platform|referrer|ads?|marketing)\b/i,
  orderId: /\b(order_?id|invoice|transaction|txn|receipt|ticket|id)\b/i,
};

function findBestColumn(
  columns: ColumnSchema[],
  role: SemanticRole,
  used: Set<string>
): string | undefined {
  const regex = ROLE_PATTERNS[role];
  const isNumericRole =
    role === 'revenue' ||
    role === 'profit' ||
    role === 'cost' ||
    role === 'quantity' ||
    role === 'inventory';

  const candidates = columns.filter((c) => {
    if (role === 'date') return c.type === 'date';
    if (isNumericRole) return isNumericColumnType(c.type);
    if (role === 'orderId') return c.type === 'id' || isCategoricalColumnType(c.type);
    return isCategoricalColumnType(c.type) && c.type !== 'id';
  });

  // Prefer exact regex match not yet used
  const unusedMatch = candidates.find((c) => !used.has(c.name) && regex.test(c.name));
  if (unusedMatch) return unusedMatch.name;

  // Fallback to already-used match
  const anyMatch = candidates.find((c) => regex.test(c.name));
  if (anyMatch) return anyMatch.name;

  return undefined;
}

export function detectSemanticRoles(
  columns: ColumnSchema[],
  _rows: DataRow[] = []
): SemanticRoleMapping {
  const mapping: SemanticRoleMapping = {};
  const used = new Set<string>();

  const order: SemanticRole[] = [
    'date',
    'revenue',
    'profit',
    'cost',
    'inventory',
    'quantity',
    'product',
    'category',
    'region',
    'customer',
    'channel',
    'orderId',
  ];

  for (const role of order) {
    const match = findBestColumn(columns, role, used);
    if (match) {
      mapping[role] = match;
      used.add(match);
    }
  }

  // Gentle fallbacks only for core generic roles so dashboards work on arbitrary CSVs
  if (!mapping.revenue) {
    const firstNum = columns.find((c) => isNumericColumnType(c.type));
    if (firstNum) mapping.revenue = firstNum.name;
  }
  if (!mapping.category) {
    const firstCat = columns.find((c) => isCategoricalColumnType(c.type) && c.type !== 'id');
    if (firstCat) mapping.category = firstCat.name;
  }
  if (!mapping.date) {
    const firstDate = columns.find((c) => c.type === 'date');
    if (firstDate) mapping.date = firstDate.name;
  }

  return mapping;
}

function makeVisualId(prefix: string, idx: number): string {
  return `vis_gen_${prefix}_${Date.now()}_${idx}`;
}

export function buildVisualsForTemplate(
  templateId: DashboardTemplateId,
  mapping: SemanticRoleMapping,
  columns: ColumnSchema[],
  _measures: MeasureDef[] = []
): VisualConfig[] {
  const colSet = new Set(columns.map((c) => c.name));
  const valid = (name?: string): string | undefined =>
    name && colSet.has(name) ? name : undefined;

  const dateCol = valid(mapping.date);
  const revenueCol = valid(mapping.revenue);
  const profitCol = valid(mapping.profit);
  const costCol = valid(mapping.cost);
  const qtyCol = valid(mapping.quantity);
  const invCol = valid(mapping.inventory);
  const catCol = valid(mapping.category);
  const prodCol = valid(mapping.product);
  const regCol = valid(mapping.region);
  const custCol = valid(mapping.customer);
  const chanCol = valid(mapping.channel);
  const orderCol = valid(mapping.orderId);

  const primaryMetric =
    templateId === 'inventory'
      ? (invCol ?? qtyCol ?? revenueCol)
      : templateId === 'profitability'
        ? (profitCol ?? revenueCol)
        : (revenueCol ?? qtyCol ?? profitCol ?? costCol);

  const fallbackCat = catCol ?? prodCol ?? regCol ?? custCol ?? chanCol ?? columns[0]?.name;
  const fallbackMetric = primaryMetric ?? columns.find((c) => isNumericColumnType(c.type))?.name ?? columns[0]?.name;

  if (!fallbackCat || !fallbackMetric) return [];

  const visuals: VisualConfig[] = [];
  let idx = 0;

  const push = (cfg: Omit<VisualConfig, 'id'>) => {
    visuals.push({ ...cfg, id: makeVisualId(templateId, ++idx) });
  };

  // Helper for KPI cards
  const addKpi = (title: string, valueField: string, aggregation: VisualConfig['aggregation'] = 'sum') => {
    push({
      type: 'kpi',
      title,
      categoryField: dateCol ?? fallbackCat,
      valueField,
      aggregation,
      dateGranularity: 'month',
      colorPalette: 'theme',
      colSpan: 3,
      height: 180,
    });
  };

  if (templateId === 'sales') {
    if (revenueCol) addKpi(`Total ${revenueCol}`, revenueCol, 'sum');
    if (profitCol) addKpi(`Total ${profitCol}`, profitCol, 'sum');
    if (qtyCol) addKpi(`Total ${qtyCol}`, qtyCol, 'sum');
    addKpi('Order / Row Count', orderCol ?? fallbackMetric, 'count');

    if (dateCol && primaryMetric) {
      push({
        type: 'line',
        title: `${primaryMetric} Trend over Time`,
        categoryField: dateCol,
        valueField: primaryMetric,
        aggregation: 'sum',
        dateGranularity: 'month',
        colorPalette: 'theme',
        showTrendLine: true,
        trendLineType: 'linear',
        showForecast: true,
        forecastSteps: 3,
        showConfidenceBand: true,
        sortMode: 'label-asc',
        colSpan: 8,
        height: 320,
      });
    }
    if (regCol && primaryMetric) {
      push({
        type: 'pie',
        title: `${primaryMetric} Share by ${regCol}`,
        categoryField: regCol,
        valueField: primaryMetric,
        aggregation: 'sum',
        dateGranularity: 'month',
        colorPalette: 'theme',
        donut: true,
        showLegend: true,
        colSpan: dateCol ? 4 : 6,
        height: 320,
      });
    }
    if (prodCol && primaryMetric) {
      push({
        type: 'bar',
        title: `Top ${prodCol} by ${primaryMetric}`,
        categoryField: prodCol,
        valueField: primaryMetric,
        aggregation: 'sum',
        dateGranularity: 'month',
        colorPalette: 'theme',
        sortMode: 'value-desc',
        colSpan: 6,
        height: 320,
      });
    } else if (catCol && primaryMetric) {
      push({
        type: 'column',
        title: `${primaryMetric} by ${catCol}`,
        categoryField: catCol,
        valueField: primaryMetric,
        aggregation: 'sum',
        dateGranularity: 'month',
        colorPalette: 'theme',
        sortMode: 'value-desc',
        colSpan: 6,
        height: 320,
      });
    }
    if (catCol && primaryMetric) {
      push({
        type: 'table',
        title: `${catCol} Summary Table`,
        categoryField: catCol,
        valueField: primaryMetric,
        aggregation: 'sum',
        dateGranularity: 'month',
        colorPalette: 'theme',
        tableConditionalFormatting: true,
        sortMode: 'value-desc',
        colSpan: 6,
        height: 320,
      });
    }
  } else if (templateId === 'financial') {
    if (revenueCol) addKpi(`Total ${revenueCol}`, revenueCol, 'sum');
    if (costCol) addKpi(`Total ${costCol}`, costCol, 'sum');
    if (profitCol) addKpi(`Net ${profitCol}`, profitCol, 'sum');
    if (revenueCol) addKpi(`Avg ${revenueCol}`, revenueCol, 'average');

    if (dateCol && revenueCol && (profitCol || costCol)) {
      push({
        type: 'combo',
        title: `${revenueCol} & ${profitCol ?? costCol} over Time`,
        categoryField: dateCol,
        valueField: revenueCol,
        secondaryValueField: profitCol ?? costCol,
        aggregation: 'sum',
        secondaryAggregation: 'sum',
        dateGranularity: 'month',
        colorPalette: 'theme',
        sortMode: 'label-asc',
        colSpan: 8,
        height: 340,
      });
    } else if (dateCol && revenueCol) {
      push({
        type: 'line',
        title: `${revenueCol} over Time`,
        categoryField: dateCol,
        valueField: revenueCol,
        aggregation: 'sum',
        dateGranularity: 'month',
        colorPalette: 'theme',
        showTrendLine: true,
        sortMode: 'label-asc',
        colSpan: 8,
        height: 320,
      });
    }
    if (fallbackCat && (profitCol ?? revenueCol)) {
      push({
        type: 'waterfall',
        title: `${profitCol ?? revenueCol} Bridge by ${fallbackCat}`,
        categoryField: fallbackCat,
        valueField: (profitCol ?? revenueCol)!,
        aggregation: 'sum',
        dateGranularity: 'month',
        colorPalette: 'theme',
        sortMode: 'value-desc',
        colSpan: 6,
        height: 320,
      });
    }
    if (catCol && fallbackMetric) {
      push({
        type: 'table',
        title: `Financial Breakdown by ${catCol}`,
        categoryField: catCol,
        valueField: fallbackMetric,
        aggregation: 'sum',
        dateGranularity: 'month',
        colorPalette: 'theme',
        tableConditionalFormatting: true,
        colSpan: 6,
        height: 320,
      });
    }
  } else if (templateId === 'profitability') {
    if (profitCol) addKpi(`Total ${profitCol}`, profitCol, 'sum');
    if (revenueCol) addKpi(`Total ${revenueCol}`, revenueCol, 'sum');
    if (costCol) addKpi(`Total ${costCol}`, costCol, 'sum');
    if (profitCol && revenueCol && fallbackCat) {
      push({
        type: 'scatter',
        title: `${revenueCol} vs ${profitCol} by ${fallbackCat}`,
        categoryField: fallbackCat,
        valueField: revenueCol,
        secondaryValueField: profitCol,
        aggregation: 'sum',
        dateGranularity: 'month',
        colorPalette: 'theme',
        colSpan: 6,
        height: 340,
      });
    }
    if ((prodCol ?? catCol) && (profitCol ?? revenueCol)) {
      push({
        type: 'treemap',
        title: `${profitCol ?? revenueCol} Treemap by ${prodCol ?? catCol}`,
        categoryField: (prodCol ?? catCol)!,
        valueField: (profitCol ?? revenueCol)!,
        aggregation: 'sum',
        dateGranularity: 'month',
        colorPalette: 'theme',
        colSpan: 6,
        height: 340,
      });
    }
    if (catCol && regCol && (profitCol ?? revenueCol)) {
      push({
        type: 'heatmap',
        heatmapMode: 'matrix',
        title: `${profitCol ?? revenueCol} (${catCol} × ${regCol})`,
        categoryField: catCol,
        secondaryCategoryField: regCol,
        valueField: (profitCol ?? revenueCol)!,
        aggregation: 'sum',
        dateGranularity: 'month',
        colorPalette: 'theme',
        colSpan: 8,
        height: 340,
      });
    }
  } else if (templateId === 'inventory') {
    const stockMetric = invCol ?? qtyCol ?? fallbackMetric;
    addKpi(`Total ${stockMetric}`, stockMetric, 'sum');
    addKpi(`Avg ${stockMetric}`, stockMetric, 'average');
    if (prodCol) addKpi('SKU Entries', prodCol, 'count');
    push({
      type: 'bar',
      title: `${stockMetric} by ${prodCol ?? fallbackCat}`,
      categoryField: prodCol ?? fallbackCat,
      valueField: stockMetric,
      aggregation: 'sum',
      dateGranularity: 'month',
      colorPalette: 'theme',
      sortMode: 'value-desc',
      colSpan: 6,
      height: 340,
    });
    if (catCol) {
      push({
        type: 'treemap',
        title: `${stockMetric} Distribution by ${catCol}`,
        categoryField: catCol,
        valueField: stockMetric,
        aggregation: 'sum',
        dateGranularity: 'month',
        colorPalette: 'theme',
        colSpan: 6,
        height: 340,
      });
    }
    if (dateCol) {
      push({
        type: 'line',
        title: `${stockMetric} Movement over Time`,
        categoryField: dateCol,
        valueField: stockMetric,
        aggregation: 'sum',
        dateGranularity: 'month',
        colorPalette: 'theme',
        sortMode: 'label-asc',
        colSpan: 12,
        height: 300,
      });
    }
  } else if (templateId === 'customer') {
    const groupCol = custCol ?? fallbackCat;
    addKpi(`Total ${fallbackMetric}`, fallbackMetric, 'sum');
    addKpi(`Avg per Row`, fallbackMetric, 'average');
    addKpi('Record Count', orderCol ?? groupCol, 'count');
    push({
      type: 'bar',
      title: `Top ${groupCol} by ${fallbackMetric}`,
      categoryField: groupCol,
      valueField: fallbackMetric,
      aggregation: 'sum',
      dateGranularity: 'month',
      colorPalette: 'theme',
      sortMode: 'value-desc',
      colSpan: 6,
      height: 340,
    });
    if (regCol) {
      push({
        type: 'pie',
        title: `${fallbackMetric} by ${regCol}`,
        categoryField: regCol,
        valueField: fallbackMetric,
        aggregation: 'sum',
        dateGranularity: 'month',
        colorPalette: 'theme',
        donut: true,
        colSpan: 6,
        height: 340,
      });
    }
    if (dateCol) {
      push({
        type: 'column',
        title: `Activity over Time`,
        categoryField: dateCol,
        valueField: fallbackMetric,
        aggregation: 'sum',
        dateGranularity: 'month',
        colorPalette: 'theme',
        sortMode: 'label-asc',
        colSpan: 8,
        height: 320,
      });
    }
    push({
      type: 'slicer',
      title: `Filter by ${regCol ?? catCol ?? groupCol}`,
      categoryField: regCol ?? catCol ?? groupCol,
      valueField: fallbackMetric,
      aggregation: 'count',
      dateGranularity: 'month',
      colorPalette: 'theme',
      colSpan: 4,
      height: 320,
    });
  } else if (templateId === 'marketing') {
    const groupCol = chanCol ?? catCol ?? fallbackCat;
    addKpi(`Total ${fallbackMetric}`, fallbackMetric, 'sum');
    if (costCol) addKpi(`Total ${costCol}`, costCol, 'sum');
    if (qtyCol) addKpi(`Total ${qtyCol}`, qtyCol, 'sum');
    push({
      type: 'funnel',
      title: `${fallbackMetric} Funnel by ${groupCol}`,
      categoryField: groupCol,
      valueField: fallbackMetric,
      aggregation: 'sum',
      dateGranularity: 'month',
      colorPalette: 'theme',
      sortMode: 'value-desc',
      colSpan: 6,
      height: 320,
    });
    if (dateCol && costCol && revenueCol) {
      push({
        type: 'combo',
        title: `${revenueCol} vs ${costCol} over Time`,
        categoryField: dateCol,
        valueField: revenueCol,
        secondaryValueField: costCol,
        aggregation: 'sum',
        secondaryAggregation: 'sum',
        dateGranularity: 'month',
        colorPalette: 'theme',
        sortMode: 'label-asc',
        colSpan: 6,
        height: 320,
      });
    } else if (dateCol) {
      push({
        type: 'line',
        title: `${fallbackMetric} Trend`,
        categoryField: dateCol,
        valueField: fallbackMetric,
        aggregation: 'sum',
        dateGranularity: 'month',
        colorPalette: 'theme',
        showTrendLine: true,
        sortMode: 'label-asc',
        colSpan: 6,
        height: 320,
      });
    }
    push({
      type: 'table',
      title: `${groupCol} Performance`,
      categoryField: groupCol,
      valueField: fallbackMetric,
      aggregation: 'sum',
      dateGranularity: 'month',
      colorPalette: 'theme',
      tableConditionalFormatting: true,
      colSpan: 12,
      height: 300,
    });
  } else {
    // operations
    const opMetric = qtyCol ?? revenueCol ?? fallbackMetric;
    addKpi(`Total ${opMetric}`, opMetric, 'sum');
    addKpi('Total Records', orderCol ?? fallbackCat, 'count');
    addKpi(`Avg ${opMetric}`, opMetric, 'average');
    if (dateCol) {
      push({
        type: 'line',
        title: `${opMetric} Over Time (Anomalies)`,
        categoryField: dateCol,
        valueField: opMetric,
        aggregation: 'sum',
        dateGranularity: 'month',
        colorPalette: 'theme',
        anomalyDetection: 'iqr',
        showTrendLine: true,
        sortMode: 'label-asc',
        colSpan: 8,
        height: 320,
      });
    }
    if (catCol && regCol) {
      push({
        type: 'stacked_column',
        title: `${opMetric} by ${catCol} & ${regCol}`,
        categoryField: catCol,
        secondaryCategoryField: regCol,
        valueField: opMetric,
        aggregation: 'sum',
        dateGranularity: 'month',
        colorPalette: 'theme',
        colSpan: 6,
        height: 320,
      });
    } else {
      push({
        type: 'column',
        title: `${opMetric} by ${fallbackCat}`,
        categoryField: fallbackCat,
        valueField: opMetric,
        aggregation: 'sum',
        dateGranularity: 'month',
        colorPalette: 'theme',
        colSpan: 6,
        height: 320,
      });
    }
    push({
      type: 'table',
      title: `Operational Summary`,
      categoryField: fallbackCat,
      valueField: opMetric,
      aggregation: 'sum',
      dateGranularity: 'month',
      colorPalette: 'theme',
      tableConditionalFormatting: true,
      colSpan: 6,
      height: 320,
    });
  }

  // Ensure every generated visual keeps a non-empty slicer on spacious dashboards
  if (visuals.length >= 4 && fallbackCat && !visuals.some((v) => v.type === 'slicer')) {
    push({
      type: 'slicer',
      title: `Filter by ${regCol ?? fallbackCat}`,
      categoryField: regCol ?? fallbackCat,
      valueField: fallbackMetric,
      aggregation: 'count',
      dateGranularity: 'month',
      colorPalette: 'theme',
      colSpan: 4,
      height: 300,
    });
  }

  return visuals;
}

export function recommendDashboardTemplates(
  columns: ColumnSchema[],
  mapping: SemanticRoleMapping
): RankedTemplateRecommendation[] {
  return DASHBOARD_TEMPLATES.map((template) => {
    const matchedRoles = template.preferredRoles.filter((r) => Boolean(mapping[r]));
    const requiredOk = template.requiredRoles.every((r) => Boolean(mapping[r]));
    const ratio =
      template.preferredRoles.length > 0
        ? matchedRoles.length / template.preferredRoles.length
        : 0;
    const score = Math.round((requiredOk ? 35 : 10) + ratio * 65);
    const previewVisuals = buildVisualsForTemplate(template.id, mapping, columns);
    return {
      template,
      score: Math.min(100, score),
      matchedRoles,
      visualCountPreview: previewVisuals.length,
    };
  }).sort((a, b) => b.score - a.score);
}
