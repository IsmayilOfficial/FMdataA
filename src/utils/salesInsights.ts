import {
  ColumnSchema,
  DataRow,
  VisualConfig,
  isCategoricalColumnType,
  isNumericColumnType,
} from '../types/bi';
import { aggregateData, computeKpiValue, formatMetricValue } from './aggregator';
import { parseNumericValue } from './dataParser';

export type InsightLanguage = 'az' | 'en';
export type InsightPriority = 'high' | 'medium' | 'info';

export interface SalesRecommendation {
  id: string;
  priority: InsightPriority;
  tag: string;
  title: string;
  detail: string;
  action: string;
  metricValue: string;
  suggestedVisual?: Omit<VisualConfig, 'id'>;
}

export interface DetectedSalesColumns {
  salesColumn: string;
  profitColumn: string;
  categoryColumn: string;
  dateColumn: string;
}

export interface SalesInsightsResult {
  totalSales: number;
  avgSales: number;
  recordCount: number;
  totalProfit: number | null;
  overallMarginPct: number | null;
  topCategory: { label: string; value: number; sharePct: number } | null;
  lowestCategory: { label: string; value: number; sharePct: number } | null;
  trendPct: number | null;
  recommendations: SalesRecommendation[];
}

function matchColumnName(
  columns: ColumnSchema[],
  predicate: (col: ColumnSchema) => boolean,
  patterns: RegExp[]
): string {
  const candidates = columns.filter(predicate);
  for (const pattern of patterns) {
    const found = candidates.find((c) => pattern.test(c.name.toLowerCase()));
    if (found) return found.name;
  }
  return '';
}

export function detectSalesColumns(columns: ColumnSchema[], rows: DataRow[]): DetectedSalesColumns {
  const numericCols = columns.filter((c) => isNumericColumnType(c.type));
  const nonIdCatCols = columns.filter(
    (c) => isCategoricalColumnType(c.type) && c.type !== 'id'
  );
  const textCols =
    nonIdCatCols.length > 0
      ? nonIdCatCols
      : columns.filter((c) => isCategoricalColumnType(c.type));
  const dateCols = columns.filter((c) => c.type === 'date');

  const salesColumn =
    matchColumnName(columns, (c) => isNumericColumnType(c.type), [
      /revenue/,
      /sales/,
      /sat[ıi][sş]/,
      /amount/,
      /total/,
      /g[əe]lir/,
      /m[əe]bl[əe][ğg]/,
      /price/,
      /turnover/,
    ]) ||
    numericCols[0]?.name ||
    '';

  const profitColumn =
    matchColumnName(
      columns.filter((c) => c.name !== salesColumn),
      (c) => isNumericColumnType(c.type),
      [/profit/, /margin/, /m[əe]nf[əe][əe]t/, /xalis/, /net/, /earnings/, /qazanc/]
    ) || '';

  // Prefer category/region/product/segment text columns with 2..30 unique values
  const preferredCat = matchColumnName(
    columns,
    (c) => isCategoricalColumnType(c.type) && c.type !== 'id',
    [
      /category/,
      /kateqoriya/,
      /product/,
      /m[əe]hsul/,
      /region/,
      /segment/,
      /country/,
      /channel/,
      /brand/,
    ]
  );

  let categoryColumn = preferredCat;
  if (!categoryColumn && textCols.length > 0) {
    let bestCol = textCols[0].name;
    let bestScore = -1;
    for (const col of textCols) {
      const unique = new Set<string>();
      for (let i = 0; i < Math.min(rows.length, 300); i++) {
        const v = String(rows[i][col.name] ?? '').trim();
        if (v) unique.add(v);
      }
      const count = unique.size;
      const score = count >= 2 && count <= 25 ? 100 - Math.abs(6 - count) : count > 1 ? 10 : 0;
      if (score > bestScore) {
        bestScore = score;
        bestCol = col.name;
      }
    }
    categoryColumn = bestCol;
  }

  const dateColumn = dateCols[0]?.name ?? '';

  return {
    salesColumn,
    profitColumn,
    categoryColumn,
    dateColumn,
  };
}

export function generateSalesInsights(
  rows: DataRow[],
  columns: ColumnSchema[],
  selection: DetectedSalesColumns,
  lang: InsightLanguage
): SalesInsightsResult {
  const { salesColumn, profitColumn, categoryColumn, dateColumn } = selection;
  const az = lang === 'az';

  if (rows.length === 0 || !salesColumn) {
    return {
      totalSales: 0,
      avgSales: 0,
      recordCount: rows.length,
      totalProfit: null,
      overallMarginPct: null,
      topCategory: null,
      lowestCategory: null,
      trendPct: null,
      recommendations: [],
    };
  }

  const salesSum = computeKpiValue(rows, salesColumn, 'sum');
  const salesAvg = computeKpiValue(rows, salesColumn, 'average');
  const totalSales = salesSum.value;
  const avgSales = salesAvg.value;

  let totalProfit: number | null = null;
  let overallMarginPct: number | null = null;
  if (profitColumn && profitColumn !== salesColumn) {
    totalProfit = computeKpiValue(rows, profitColumn, 'sum').value;
    if (totalSales > 0) {
      overallMarginPct = (totalProfit / totalSales) * 100;
    }
  }

  const recommendations: SalesRecommendation[] = [];

  // 1. Category / Segment breakdown
  let topCategory: { label: string; value: number; sharePct: number } | null = null;
  let lowestCategory: { label: string; value: number; sharePct: number } | null = null;

  if (categoryColumn) {
    const byCategory = aggregateData(
      rows,
      columns,
      categoryColumn,
      salesColumn,
      'sum',
      'month',
      'value-desc'
    );

    if (byCategory.length >= 2 && totalSales > 0) {
      const top = byCategory[0];
      const low = byCategory[byCategory.length - 1];
      const topShare = (top.value / totalSales) * 100;
      const lowShare = (low.value / totalSales) * 100;

      topCategory = { label: top.label, value: top.value, sharePct: topShare };
      lowestCategory = { label: low.label, value: low.value, sharePct: lowShare };

      recommendations.push({
        id: 'rec_top_segment',
        priority: 'high',
        tag: az ? 'Əsas lider' : 'Top performer',
        title: az
          ? `“${top.label}” ən yüksək ${salesColumn} gətirən seqmentdir (${topShare.toFixed(1)}%)`
          : `“${top.label}” drives the highest ${salesColumn} (${topShare.toFixed(1)}% share)`,
        detail: az
          ? `${categoryColumn} üzrə cəmi ${formatMetricValue(top.value, 'sum')} (${top.count} əməliyyat) ilə bütün satışların ${topShare.toFixed(1)}%-ni təşkil edir.`
          : `Generates ${formatMetricValue(top.value, 'sum')} across ${top.count.toLocaleString()} records out of ${formatMetricValue(totalSales, 'sum')} total.`,
        action: az
          ? `Bu seqmentdə stok və reklam büdcəsini prioritetləşdirin, ən yaxşı satış təcrübəsini digər ${categoryColumn} qruplarına tətbiq edin.`
          : `Protect inventory and ad spend here, and replicate the sales playbook used in “${top.label}” across smaller ${categoryColumn} groups.`,
        metricValue: `${topShare.toFixed(1)}%`,
        suggestedVisual: {
          type: 'column',
          title: `${salesColumn} by ${categoryColumn}`,
          categoryField: categoryColumn,
          valueField: salesColumn,
          aggregation: 'sum',
          dateGranularity: 'month',
          colorPalette: 'blue',
          sortMode: 'value-desc',
          colSpan: 6,
          height: 320,
        },
      });

      if (top.value > low.value * 1.6) {
        recommendations.push({
          id: 'rec_weak_segment',
          priority: 'medium',
          tag: az ? 'Böyümə fürsəti' : 'Growth opportunity',
          title: az
            ? `“${low.label}” seqmentində satışlar geridə qalır (${lowShare.toFixed(1)}%)`
            : `“${low.label}” trails other ${categoryColumn} segments (${lowShare.toFixed(1)}%)`,
          detail: az
            ? `${formatMetricValue(low.value, 'sum')} nəticə ilə lider “${top.label}” seqmentindən ${(top.value / Math.max(low.value, 1)).toFixed(1)} dəfə az satış verir.`
            : `At ${formatMetricValue(low.value, 'sum')}, it generates ${(top.value / Math.max(low.value, 1)).toFixed(1)}x less ${salesColumn} than “${top.label}”.`,
          action: az
            ? `“${low.label}” üçün paket (bundle) təklifləri, qiymət testi və ya hədəfli kampaniya keçirin; əgər marja aşağıdırsa büdcəni daha güclü seqmentlərə yönləndirin.`
            : `Test targeted promotions or cross-sell bundles with “${top.label}” to lift demand, or reallocate spend if acquisition cost is high.`,
          metricValue: formatMetricValue(low.value, 'sum', true),
        });
      }

      if (topShare >= 45) {
        recommendations.push({
          id: 'rec_concentration_risk',
          priority: 'high',
          tag: az ? 'Asılılıq riski' : 'Concentration risk',
          title: az
            ? `Satışların ${topShare.toFixed(0)}%-i tək “${top.label}” seqmentindən asılıdır`
            : `${topShare.toFixed(0)}% of ${salesColumn} relies on “${top.label}” alone`,
          detail: az
            ? `Gəlirin demək olar yarısının bir ${categoryColumn} üzərində toplanması mövsümi və ya bazar dəyişikliklərində risk yaradır.`
            : `High concentration in one ${categoryColumn} increases vulnerability to seasonal shifts or demand drops.`,
          action: az
            ? `İkinci və üçüncü ən güclü ${categoryColumn} istiqamətlərində yeni müştəri qazanımı kampaniyaları ilə gəlir mənbələrini şaxələndirin.`
            : `Diversify revenue by setting quarterly growth targets for your 2nd and 3rd largest ${categoryColumn} segments.`,
          metricValue: `${topShare.toFixed(0)}%`,
        });
      }
    }
  }

  // 2. Profit margin analysis
  if (profitColumn && profitColumn !== salesColumn && overallMarginPct !== null && categoryColumn) {
    const salesByCat = aggregateData(rows, columns, categoryColumn, salesColumn, 'sum', 'month', 'value-desc');
    const profitByCat = aggregateData(rows, columns, categoryColumn, profitColumn, 'sum', 'month', 'value-desc');
    const profitMap = new Map(profitByCat.map((d) => [d.key, d.value]));

    const marginList = salesByCat
      .map((s) => {
        const p = profitMap.get(s.key) ?? 0;
        const margin = s.value > 0 ? (p / s.value) * 100 : 0;
        return { label: s.label, sales: s.value, profit: p, margin };
      })
      .sort((a, b) => b.margin - a.margin);

    if (marginList.length >= 2) {
      const bestMargin = marginList[0];
      const worstMargin = marginList[marginList.length - 1];
      const gap = bestMargin.margin - worstMargin.margin;

      if (gap >= 8) {
        recommendations.push({
          id: 'rec_margin_gap',
          priority: 'high',
          tag: az ? 'Mənfəət balansı' : 'Margin alert',
          title: az
            ? `“${bestMargin.label}” ${bestMargin.margin.toFixed(1)}% marja ilə ən gəlirli, “${worstMargin.label}” isə ən aşağıdır (${worstMargin.margin.toFixed(1)}%)`
            : `“${bestMargin.label}” yields ${bestMargin.margin.toFixed(1)}% margin vs. ${worstMargin.margin.toFixed(1)}% in “${worstMargin.label}”`,
          detail: az
            ? `Ümumi orta mənfəət marjası ${overallMarginPct.toFixed(1)}%-dir. Seqmentlər arasında ${gap.toFixed(1)} faiz bəndi marja fərqi var.`
            : `Overall margin is ${overallMarginPct.toFixed(1)}%, with a ${gap.toFixed(1)}-point spread between your highest and lowest margin segments.`,
          action: az
            ? `Satış komandası üçün həvəsləndirməni yüksək marjalı “${bestMargin.label}” istiqamətinə bağlayın; “${worstMargin.label}” üzrə endirimləri azaldın və maya dəyərini nəzərdən keçirin.`
            : `Incentivize upselling “${bestMargin.label}” and audit discounting or supplier costs inside “${worstMargin.label}”.`,
          metricValue: `${overallMarginPct.toFixed(1)}%`,
          suggestedVisual: {
            type: 'bar',
            title: `${profitColumn} by ${categoryColumn}`,
            categoryField: categoryColumn,
            valueField: profitColumn,
            aggregation: 'sum',
            dateGranularity: 'month',
            colorPalette: 'emerald',
            sortMode: 'value-desc',
            colSpan: 6,
            height: 320,
          },
        });
      }
    }
  }

  // 3. Time trend analysis
  let trendPct: number | null = null;
  if (dateColumn) {
    const byMonth = aggregateData(rows, columns, dateColumn, salesColumn, 'sum', 'month', 'label-asc');
    if (byMonth.length >= 2) {
      const half = Math.floor(byMonth.length / 2);
      const firstHalfSum = byMonth.slice(0, half).reduce((s, d) => s + d.value, 0);
      const secondHalfSum = byMonth.slice(half).reduce((s, d) => s + d.value, 0);
      const firstAvg = firstHalfSum / Math.max(half, 1);
      const secondAvg = secondHalfSum / Math.max(byMonth.length - half, 1);

      if (firstAvg > 0) {
        trendPct = ((secondAvg - firstAvg) / firstAvg) * 100;
        const latest = byMonth[byMonth.length - 1];
        const prev = byMonth[byMonth.length - 2];

        if (trendPct <= -5) {
          recommendations.push({
            id: 'rec_trend_down',
            priority: 'high',
            tag: az ? 'Eniş xəbərdarlığı' : 'Downward trend',
            title: az
              ? `Son dövrdə ${salesColumn} orta hesabla ${Math.abs(trendPct).toFixed(1)}% azalıb`
              : `${salesColumn} momentum slowed by ${Math.abs(trendPct).toFixed(1)}% in recent periods`,
            detail: az
              ? `Ən son dövr (${latest.label}: ${formatMetricValue(latest.value, 'sum')}) əvvəlki dövr (${prev.label}: ${formatMetricValue(prev.value, 'sum')}) ilə müqayisədə eniş tendensiyasındadır.`
              : `Latest period (${latest.label}: ${formatMetricValue(latest.value, 'sum')}) vs. prior period (${prev.label}: ${formatMetricValue(prev.value, 'sum')}).`,
            action: az
              ? `Mövcud müştərilər üçün geri qaytarma (win-back) kampaniyası başladın və enişin hansı məhsul/regionda baş verdiyini Report hissəsində filtrlə yoxlayın.`
              : `Launch a win-back offer for repeat buyers and cross-filter by ${categoryColumn || 'region'} to isolate where the drop occurred.`,
            metricValue: `${trendPct.toFixed(1)}%`,
            suggestedVisual: {
              type: 'line',
              title: `${salesColumn} trend by month`,
              categoryField: dateColumn,
              valueField: salesColumn,
              aggregation: 'sum',
              dateGranularity: 'month',
              colorPalette: 'blue',
              showTrendLine: true,
              sortMode: 'label-asc',
              colSpan: 8,
              height: 320,
            },
          });
        } else if (trendPct >= 5) {
          recommendations.push({
            id: 'rec_trend_up',
            priority: 'info',
            tag: az ? 'Müsbət dinamika' : 'Upward trend',
            title: az
              ? `${salesColumn} son dövrdə ${trendPct.toFixed(1)}% artım göstərir`
              : `${salesColumn} is growing (+${trendPct.toFixed(1)}% in recent periods)`,
            detail: az
              ? `Son dövrlərdə orta aylıq satış ${formatMetricValue(secondAvg, 'average')} səviyyəsinə yüksəlib (əvvəl ${formatMetricValue(firstAvg, 'average')}).`
              : `Average period ${salesColumn} rose from ${formatMetricValue(firstAvg, 'average')} to ${formatMetricValue(secondAvg, 'average')}.`,
            action: az
              ? `Artan tələbi qarşılamaq üçün təchizat və dəstək gücünü planlaşdırın, cari müştərilərə əlavə (upsell) paketlər təklif edin.`
              : `Plan supply capacity for higher volume and introduce add-on upsells while buyer demand is expanding.`,
            metricValue: `+${trendPct.toFixed(1)}%`,
            suggestedVisual: {
              type: 'line',
              title: `${salesColumn} trend by month`,
              categoryField: dateColumn,
              valueField: salesColumn,
              aggregation: 'sum',
              dateGranularity: 'month',
              colorPalette: 'emerald',
              showTrendLine: true,
              sortMode: 'label-asc',
              colSpan: 8,
              height: 320,
            },
          });
        } else {
          recommendations.push({
            id: 'rec_trend_flat',
            priority: 'medium',
            tag: az ? 'Sabit gedişat' : 'Steady pace',
            title: az
              ? `${salesColumn} stabil qalır (${trendPct >= 0 ? '+' : ''}${trendPct.toFixed(1)}% dəyişiklik)`
              : `${salesColumn} is holding steady (${trendPct >= 0 ? '+' : ''}${trendPct.toFixed(1)}% shift)`,
            detail: az
              ? `Dövrlər arasında kəskin artım və ya eniş yoxdur. Son dövr (${latest.label}): ${formatMetricValue(latest.value, 'sum')}.`
              : `Period-over-period volume is stable. Latest period (${latest.label}) recorded ${formatMetricValue(latest.value, 'sum')}.`,
            action: az
              ? `Stabil bazanı artıma çevirmək üçün yeni müştəri kanallarını test edin və orta sifariş məbləğini artıran paketlər əlavə edin.`
              : `Test new acquisition channels or tiered bundles to turn steady demand into measurable growth.`,
            metricValue: `${trendPct >= 0 ? '+' : ''}${trendPct.toFixed(1)}%`,
          });
        }
      }
    }
  }

  // 4. Average Order Value & Upsell upside
  const numericValues = rows
    .map((r) => parseNumericValue(r[salesColumn]))
    .filter((n): n is number => n !== null)
    .sort((a, b) => a - b);

  if (numericValues.length >= 10 && avgSales > 0) {
    const median = numericValues[Math.floor(numericValues.length / 2)];
    const p80 = numericValues[Math.floor(numericValues.length * 0.8)];

    if (p80 > median * 1.7) {
      recommendations.push({
        id: 'rec_aov_upsell',
        priority: 'medium',
        tag: az ? 'Orta çek artımı' : 'Order size upside',
        title: az
          ? `Ən yaxşı 20% sifarişlər orta sifarişdən ${(p80 / avgSales).toFixed(1)} dəfə böyükdür`
          : `Top 20% of records are ${(p80 / avgSales).toFixed(1)}x larger than the average`,
        detail: az
          ? `Orta əməliyyat məbləği ${formatMetricValue(avgSales, 'average')}, median isə ${formatMetricValue(median, 'average')}-dir; yüksək həcmli sifarişlər ${formatMetricValue(p80, 'average')}-dən başlayır.`
          : `Average ${salesColumn} is ${formatMetricValue(avgSales, 'average')} (median ${formatMetricValue(median, 'average')}), while the top 20% start at ${formatMetricValue(p80, 'average')}.`,
        action: az
          ? `Kiçik və orta sifarişlərdə minimal həcm endirimi və ya “birlikdə al” təklifləri ilə orta çeki ${formatMetricValue(avgSales * 1.15, 'average')} səviyyəsinə qaldırmağı hədəfləyin.`
          : `Introduce volume thresholds or bundle discounts to lift typical orders closer to ${formatMetricValue(avgSales * 1.15, 'average')}.`,
        metricValue: formatMetricValue(avgSales, 'average', true),
      });
    }
  }

  return {
    totalSales,
    avgSales,
    recordCount: rows.length,
    totalProfit,
    overallMarginPct,
    topCategory,
    lowestCategory,
    trendPct,
    recommendations,
  };
}
