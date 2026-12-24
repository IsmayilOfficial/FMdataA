import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Lightbulb,
  Plus,
  TrendingDown,
  TrendingUp,
  Upload,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { useAnimatedNumber } from '../hooks/useAnimatedNumber';
import {
  ColumnSchema,
  DataRow,
  VisualConfig,
  isCategoricalColumnType,
  isNumericColumnType,
} from '../types/bi';
import { formatMetricValue } from '../utils/aggregator';
import {
  DetectedSalesColumns,
  detectSalesColumns,
  generateSalesInsights,
} from '../utils/salesInsights';

interface InsightsTabProps {
  datasetName: string;
  columns: ColumnSchema[];
  rows: DataRow[];
  totalRowsCount: number;
  isFiltered: boolean;
  onAddVisualFromInsight: (visual: Omit<VisualConfig, 'id'>) => void;
  onUploadClick: () => void;
  onLoadSample: () => void;
}

export function InsightsTab({
  datasetName,
  columns,
  rows,
  totalRowsCount,
  isFiltered,
  onAddVisualFromInsight,
  onUploadClick,
  onLoadSample,
}: InsightsTabProps) {
  const { lang, setLang } = useLanguage();
  const [pinnedIds, setPinnedIds] = useState<Record<string, boolean>>({});

  const autoDetected = useMemo(
    () => detectSalesColumns(columns, rows),
    [columns, rows]
  );

  const [selection, setSelection] = useState<DetectedSalesColumns>(autoDetected);

  useEffect(() => {
    setSelection((prev) => {
      const colNames = new Set(columns.map((c) => c.name));
      return {
        salesColumn: colNames.has(prev.salesColumn) ? prev.salesColumn : autoDetected.salesColumn,
        profitColumn:
          prev.profitColumn === '' || colNames.has(prev.profitColumn)
            ? prev.profitColumn || autoDetected.profitColumn
            : autoDetected.profitColumn,
        categoryColumn: colNames.has(prev.categoryColumn)
          ? prev.categoryColumn
          : autoDetected.categoryColumn,
        dateColumn: colNames.has(prev.dateColumn) ? prev.dateColumn : autoDetected.dateColumn,
      };
    });
  }, [columns, autoDetected]);

  const numericColumns = useMemo(
    () => columns.filter((c) => isNumericColumnType(c.type)),
    [columns]
  );
  const categoryColumns = useMemo(
    () => columns.filter((c) => isCategoricalColumnType(c.type)),
    [columns]
  );
  const dateColumns = useMemo(
    () => columns.filter((c) => c.type === 'date'),
    [columns]
  );

  const insights = useMemo(
    () => generateSalesInsights(rows, columns, selection, lang),
    [rows, columns, selection, lang]
  );

  const az = lang === 'az';
  const animatedTotalSales = useAnimatedNumber(insights.totalSales, {
    durationMs: 460,
    resetKey: `${datasetName}:${selection.salesColumn}`,
    enabled: columns.length > 0 && numericColumns.length > 0,
  });
  const animatedAvgSales = useAnimatedNumber(insights.avgSales, {
    durationMs: 460,
    resetKey: `${datasetName}:${selection.salesColumn}`,
    enabled: columns.length > 0 && numericColumns.length > 0,
  });
  const animatedMarginPct = useAnimatedNumber(insights.overallMarginPct ?? 0, {
    durationMs: 460,
    resetKey: `${datasetName}:${selection.profitColumn}`,
    enabled: columns.length > 0 && insights.overallMarginPct !== null,
  });
  const animatedTrendPct = useAnimatedNumber(insights.trendPct ?? 0, {
    durationMs: 460,
    resetKey: `${datasetName}:${selection.dateColumn}`,
    enabled: columns.length > 0 && insights.trendPct !== null,
  });

  if (columns.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
        <div className="max-w-md rounded-xl border border-slate-200 bg-white p-8 dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
            <Lightbulb className="h-6 w-6" />
          </div>
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            {az ? 'Məsləhət almaq üçün məlumat yükləyin' : 'Load data to generate sales insights'}
          </h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            {az
              ? 'CSV və ya Excel (.xlsx) faylı yükləyin, proqram satış göstəricilərini avtomatik təhlil edib tövsiyələr verəcək.'
              : 'Upload a CSV or Excel (.xlsx) file, or load sample data to receive automated recommendations based on your sales.'}
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onUploadClick}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700"
            >
              <Upload className="h-4 w-4" />
              Upload file
            </button>
            <button
              type="button"
              onClick={onLoadSample}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Load sample data
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="scrollbar-thin flex min-w-0 flex-1 flex-col overflow-y-auto bg-slate-50 dark:bg-slate-950">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3.5 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h1 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            {az ? 'Satışlara görə məsləhətlər' : 'Sales insights & recommendations'}
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {datasetName} ·{' '}
            {isFiltered
              ? `${rows.length.toLocaleString()} / ${totalRowsCount.toLocaleString()} ${az ? 'filtrli sətir təhlil olunur' : 'filtered rows analyzed'}`
              : `${rows.length.toLocaleString()} ${az ? 'sətir əsasında avtomatik təhlil' : 'rows analyzed locally'}`}
          </p>
        </div>

        {/* Language switch */}
        <div
          role="group"
          aria-label="Insights language"
          className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800"
        >
          <button
            type="button"
            onClick={() => setLang('az')}
            aria-pressed={lang === 'az'}
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
              lang === 'az'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            Azərbaycanca
          </button>
          <button
            type="button"
            onClick={() => setLang('en')}
            aria-pressed={lang === 'en'}
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
              lang === 'en'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            English
          </button>
        </div>
      </div>

      <div className="mx-auto w-full max-w-5xl space-y-5 p-5">
        {/* Field mapping controls */}
        <section
          aria-label={az ? 'Təhlil parametrləri' : 'Analysis fields'}
          className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4 dark:border-slate-800 dark:bg-slate-900"
        >
          <div>
            <label
              htmlFor="insight-sales-col"
              className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
            >
              {az ? 'Satış / Gəlir sütunu' : 'Sales / Revenue column'}
            </label>
            <select
              id="insight-sales-col"
              value={selection.salesColumn}
              onChange={(e) => setSelection((s) => ({ ...s, salesColumn: e.target.value }))}
              className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              {numericColumns.length === 0 ? (
                <option value="">{az ? 'Rəqəm sütunu yoxdur' : 'No numeric columns'}</option>
              ) : (
                numericColumns.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label
              htmlFor="insight-profit-col"
              className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
            >
              {az ? 'Mənfəət sütunu (istəyə bağlı)' : 'Profit column (optional)'}
            </label>
            <select
              id="insight-profit-col"
              value={selection.profitColumn}
              onChange={(e) => setSelection((s) => ({ ...s, profitColumn: e.target.value }))}
              className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="">{az ? 'Seçilməyib' : 'None'}</option>
              {numericColumns
                .filter((c) => c.name !== selection.salesColumn)
                .map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="insight-cat-col"
              className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
            >
              {az ? 'Seqment / Kateqoriya' : 'Segment / Category'}
            </label>
            <select
              id="insight-cat-col"
              value={selection.categoryColumn}
              onChange={(e) => setSelection((s) => ({ ...s, categoryColumn: e.target.value }))}
              className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="">{az ? 'Seçilməyib' : 'None'}</option>
              {categoryColumns.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="insight-date-col"
              className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
            >
              {az ? 'Tarix sütunu' : 'Date column'}
            </label>
            <select
              id="insight-date-col"
              value={selection.dateColumn}
              onChange={(e) => setSelection((s) => ({ ...s, dateColumn: e.target.value }))}
              className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="">{az ? 'Seçilməyib' : 'None'}</option>
              {dateColumns.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </section>

        {numericColumns.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-6 text-center dark:border-slate-800 dark:bg-slate-900">
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
              {az
                ? 'Satış təhlili üçün ən azı bir rəqəm tipli sütun lazımdır.'
                : 'At least one number column is needed to compute sales insights.'}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {az
                ? '“Data” bölməsindən sütun tipini “Number” olaraq dəyişə bilərsiniz.'
                : 'You can change a column type to Number in the Data tab.'}
            </p>
          </div>
        ) : (
          <>
            {/* Summary strip */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {az ? `Cəmi ${selection.salesColumn}` : `Total ${selection.salesColumn}`}
                </p>
                <p className="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
                  {formatMetricValue(animatedTotalSales, 'sum')}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {az ? 'Orta əməliyyat' : 'Average per record'}
                </p>
                <p className="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
                  {formatMetricValue(animatedAvgSales, 'average')}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {insights.overallMarginPct !== null
                    ? az
                      ? 'Orta mənfəət marjası'
                      : 'Profit margin'
                    : az
                      ? 'Ən güclü seqment'
                      : 'Top segment'}
                </p>
                <p className="mt-1 truncate font-display text-2xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
                  {insights.overallMarginPct !== null
                    ? `${animatedMarginPct.toFixed(1)}%`
                    : insights.topCategory
                      ? insights.topCategory.label
                      : '—'}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {az ? 'Dövr üzrə dinamika' : 'Period trend'}
                </p>
                <p className="mt-1 flex items-center gap-1.5 font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {insights.trendPct === null ? (
                    '—'
                  ) : (
                    <>
                      {insights.trendPct >= 0 ? (
                        <TrendingUp className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <TrendingDown className="h-5 w-5 text-rose-600 dark:text-rose-400" />
                      )}
                      <span>
                        {animatedTrendPct >= 0 ? '+' : ''}
                        {animatedTrendPct.toFixed(1)}%
                      </span>
                    </>
                  )}
                </p>
              </div>
            </div>

            {/* Recommendations list */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {az
                    ? `Tövsiyə olunan addımlar (${insights.recommendations.length})`
                    : `Recommended actions (${insights.recommendations.length})`}
                </h2>
              </div>

              {insights.recommendations.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                  {az
                    ? 'Daha ətraflı məsləhətlər üçün kateqoriya və ya tarix sütunu seçin.'
                    : 'Select a category or date column above to generate targeted recommendations.'}
                </div>
              ) : (
                insights.recommendations.map((rec) => {
                  const isPinned = Boolean(pinnedIds[rec.id]);
                  const PriorityIcon =
                    rec.priority === 'high'
                      ? AlertTriangle
                      : rec.priority === 'info'
                        ? ArrowUpRight
                        : Lightbulb;
                  const iconColor =
                    rec.priority === 'high'
                      ? 'text-amber-600 dark:text-amber-400'
                      : rec.priority === 'info'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-blue-600 dark:text-blue-400';

                  return (
                    <article
                      key={rec.id}
                      className="rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                            <PriorityIcon className={`h-3.5 w-3.5 shrink-0 ${iconColor}`} />
                            <span className="font-medium text-slate-700 dark:text-slate-300">
                              {rec.tag}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono font-medium text-slate-700 tabular-nums dark:text-slate-300">
                              {rec.metricValue}
                            </span>
                          </div>

                          <h3 className="mt-1.5 font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {rec.title}
                          </h3>
                          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                            {rec.detail}
                          </p>
                          <p className="mt-2.5 text-xs leading-relaxed font-medium text-slate-800 dark:text-slate-200">
                            <span className="text-blue-600 dark:text-blue-400">
                              {az ? 'Məsləhət: ' : 'Recommendation: '}
                            </span>
                            {rec.action}
                          </p>
                        </div>

                        {rec.suggestedVisual && (
                          <button
                            type="button"
                            disabled={isPinned}
                            onClick={() => {
                              if (rec.suggestedVisual) {
                                onAddVisualFromInsight(rec.suggestedVisual);
                                setPinnedIds((prev) => ({ ...prev, [rec.id]: true }));
                              }
                            }}
                            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                              isPinned
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                            }`}
                          >
                            {isPinned ? (
                              <>
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                {az ? 'Hesabata əlavə edildi' : 'Added to report'}
                              </>
                            ) : (
                              <>
                                <Plus className="h-3.5 w-3.5" />
                                {az ? 'Qrafiki hesabata əlavə et' : 'Add chart to report'}
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
