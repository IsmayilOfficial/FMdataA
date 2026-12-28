import {
  ArrowDownRight,
  ArrowUpRight,
  Gauge,
  Pencil,
  Plus,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { AnimatedMetricText } from '../hooks/useAnimatedNumber';
import {
  AggregationType,
  ColumnNumberFormat,
  ColumnSchema,
  DataRow,
  MeasureDef,
  MetricGoalCategory,
  MetricGoalDef,
  MetricGoalDirection,
  MetricGoalPeriod,
  isNumericColumnType,
} from '../types/bi';
import {
  GoalStatus,
  buildGoalSummaryStats,
  evaluateMetricGoal,
  formatForGoal,
} from '../utils/metricsTargets';

interface GoalsTabProps {
  goals: MetricGoalDef[];
  columns: ColumnSchema[];
  rows: DataRow[];
  measures: MeasureDef[];
  columnFormats?: Record<string, ColumnNumberFormat>;
  isReadOnly?: boolean;
  onSaveGoal: (goal: MetricGoalDef) => void;
  onDeleteGoal: (goalId: string) => void;
  onPinGoalAsGauge: (goal: MetricGoalDef) => void;
}

const STATUS_META: Record<
  GoalStatus,
  { label: string; badge: string; bar: string }
> = {
  exceeded: {
    label: 'Exceeded',
    badge: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300',
    bar: 'bg-emerald-500',
  },
  on_track: {
    label: 'On Track',
    badge: 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300',
    bar: 'bg-blue-500',
  },
  at_risk: {
    label: 'At Risk',
    badge: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300',
    bar: 'bg-amber-500',
  },
  behind: {
    label: 'Behind',
    badge: 'border-red-200 bg-red-50 text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300',
    bar: 'bg-red-500',
  },
};

const CATEGORIES: Array<{ id: MetricGoalCategory; label: string }> = [
  { id: 'revenue', label: 'Revenue' },
  { id: 'profit', label: 'Profit' },
  { id: 'growth', label: 'Growth' },
  { id: 'budget', label: 'Budget / Cost' },
  { id: 'inventory', label: 'Inventory' },
  { id: 'customer', label: 'Customer' },
  { id: 'custom', label: 'Custom' },
];

export function GoalsTab({
  goals,
  columns,
  rows,
  measures,
  columnFormats,
  isReadOnly = false,
  onSaveGoal,
  onDeleteGoal,
  onPinGoalAsGauge,
}: GoalsTabProps) {
  const { t } = useLanguage();
  const numericCols = useMemo(() => columns.filter((c) => isNumericColumnType(c.type)), [columns]);
  const dateCols = useMemo(() => columns.filter((c) => c.type === 'date'), [columns]);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<MetricGoalCategory>('revenue');
  const [metricField, setMetricField] = useState('');
  const [aggregation, setAggregation] = useState<AggregationType>('sum');
  const [targetValue, setTargetValue] = useState('100000');
  const [direction, setDirection] = useState<MetricGoalDirection>('higher_is_better');
  const [period, setPeriod] = useState<MetricGoalPeriod>('all');
  const [dateField, setDateField] = useState('');
  const [unit, setUnit] = useState<'currency' | 'percentage' | 'number'>('currency');
  const [description, setDescription] = useState('');

  const evaluated = useMemo(
    () => goals.map((g) => evaluateMetricGoal(g, rows, columns, columnFormats, measures)),
    [goals, rows, columns, columnFormats, measures]
  );

  const summary = useMemo(() => buildGoalSummaryStats(evaluated), [evaluated]);

  const openCreateForm = () => {
    setEditingId(null);
    setName('');
    setCategory('revenue');
    const defaultCol = numericCols[0]?.name ?? columns[0]?.name ?? '';
    setMetricField(defaultCol);
    setAggregation('sum');
    setTargetValue('100000');
    setDirection('higher_is_better');
    setPeriod('all');
    setDateField(dateCols[0]?.name ?? '');
    setUnit(numericCols[0]?.type === 'percentage' ? 'percentage' : 'currency');
    setDescription('');
    setFormOpen(true);
  };

  const openEditForm = (g: MetricGoalDef) => {
    setEditingId(g.id);
    setName(g.name);
    setCategory(g.category);
    setMetricField(g.metricField);
    setAggregation(g.aggregation);
    setTargetValue(String(g.targetValue));
    setDirection(g.direction);
    setPeriod(g.period);
    setDateField(g.dateField ?? '');
    setUnit(g.unit ?? 'number');
    setDescription(g.description ?? '');
    setFormOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numericTarget = Number(targetValue);
    if (!name.trim() || !metricField || !Number.isFinite(numericTarget)) return;

    onSaveGoal({
      id: editingId ?? `goal_${Date.now()}`,
      name: name.trim(),
      category,
      metricField,
      aggregation,
      targetValue: numericTarget,
      direction,
      period,
      dateField: dateField || undefined,
      unit,
      description: description.trim() || undefined,
      createdAt:
        goals.find((g) => g.id === editingId)?.createdAt ?? new Date().toISOString(),
    });
    setFormOpen(false);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-slate-50/70 p-4 dark:bg-slate-950/50 sm:p-6">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-5">
        {/* Header */}
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-400">
              <Target className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                {t('Business Metrics & Goals', 'Biznes Göstəriciləri və Hədəflər')}
              </h2>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                {t(
                  'Track revenue, profit, budget, inventory, and custom KPIs against targets with MoM / YoY comparisons and one-click dashboard gauges.',
                  'Gəlir, mənfəət, büdcə, stok və fərdi KPI-ları hədəflərlə müqayisəli izləyin və bir kliklə panelə əlavə edin.'
                )}
              </p>
            </div>
          </div>

          {!isReadOnly && (
            <button
              type="button"
              disabled={columns.length === 0}
              onClick={openCreateForm}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-45"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{t('Add goal', 'Hədəf əlavə et')}</span>
            </button>
          )}
        </section>

        {/* Summary strip */}
        {goals.length > 0 && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {[
              { label: t('Total goals', 'Ümumi hədəflər'), value: summary.total, tone: 'text-slate-900 dark:text-slate-100' },
              { label: t('Exceeded', 'Aşıldı'), value: summary.exceeded, tone: 'text-emerald-600 dark:text-emerald-400' },
              { label: t('On track', 'Yolundadır'), value: summary.onTrack, tone: 'text-blue-600 dark:text-blue-400' },
              { label: t('At risk', 'Risk altında'), value: summary.atRisk, tone: 'text-amber-600 dark:text-amber-400' },
              { label: t('Behind', 'Geridə'), value: summary.behind, tone: 'text-red-600 dark:text-red-400' },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {item.label}
                </div>
                <div className={`mt-0.5 text-xl font-semibold tabular-nums ${item.tone}`}>
                  <AnimatedMetricText
                    value={item.value}
                    durationMs={360}
                    format={(v) => String(Math.round(v))}
                  />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Create / Edit form */}
        {formOpen && !isReadOnly && (
          <form
            onSubmit={handleSubmit}
            className="rounded-xl border border-blue-200 bg-white p-5 shadow-xs dark:border-blue-900/60 dark:bg-slate-900"
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {editingId ? 'Edit metric goal' : 'Create metric goal'}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="flex flex-col gap-1 text-xs lg:col-span-2">
                <span className="font-medium text-slate-700 dark:text-slate-300">Goal name</span>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Monthly Revenue Target"
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">Category</span>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as MetricGoalCategory)}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">Metric column</span>
                <select
                  value={metricField}
                  onChange={(e) => setMetricField(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {(numericCols.length > 0 ? numericCols : columns).map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">Aggregation</span>
                <select
                  value={aggregation}
                  onChange={(e) => setAggregation(e.target.value as AggregationType)}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="sum">Sum</option>
                  <option value="average">Average</option>
                  <option value="median">Median</option>
                  <option value="count">Count</option>
                  <option value="distinct_count">Distinct Count</option>
                  <option value="min">Minimum</option>
                  <option value="max">Maximum</option>
                </select>
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">Target value</span>
                <input
                  type="number"
                  step="any"
                  required
                  value={targetValue}
                  onChange={(e) => setTargetValue(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs tabular-nums text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">Direction</span>
                <select
                  value={direction}
                  onChange={(e) => setDirection(e.target.value as MetricGoalDirection)}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="higher_is_better">Higher is better</option>
                  <option value="lower_is_better">Lower is better (budget/cost)</option>
                </select>
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">Unit format</span>
                <select
                  value={unit}
                  onChange={(e) => setUnit(e.target.value as 'currency' | 'percentage' | 'number')}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="currency">Currency ($)</option>
                  <option value="percentage">Percentage (%)</option>
                  <option value="number">Number</option>
                </select>
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">Reporting period</span>
                <select
                  value={period}
                  onChange={(e) => setPeriod(e.target.value as MetricGoalPeriod)}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="all">All filtered data</option>
                  <option value="month">Latest month</option>
                  <option value="quarter">Latest quarter</option>
                  <option value="year">Latest year</option>
                </select>
              </label>

              {dateCols.length > 0 && (
                <label className="flex flex-col gap-1 text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">Date column</span>
                  <select
                    value={dateField}
                    onChange={(e) => setDateField(e.target.value)}
                    className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    <option value="">Auto-detect</option>
                    {dateCols.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <label className="flex flex-col gap-1 text-xs sm:col-span-2">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  Notes (optional)
                </span>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Context or owner notes"
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
              >
                {editingId ? 'Save changes' : 'Create goal'}
              </button>
            </div>
          </form>
        )}

        {/* Scorecard Grid */}
        {evaluated.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center dark:border-slate-700 dark:bg-slate-900">
            <Target className="h-9 w-9 text-slate-400" />
            <h3 className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
              No business goals configured yet
            </h3>
            <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
              Create your first revenue, margin, budget, or operational target to track actual vs
              goal progress and pin live gauges onto your dashboard.
            </p>
            {!isReadOnly && columns.length > 0 && (
              <button
                type="button"
                onClick={openCreateForm}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Create first goal</span>
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
            {evaluated.map((ev) => {
              const meta = STATUS_META[ev.status];
              return (
                <article
                  key={ev.goal.id}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {ev.goal.name}
                          </h3>
                          <span className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${meta.badge}`}>
                            {meta.label}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {ev.goal.aggregation.toUpperCase()}({ev.goal.metricField}) ·{' '}
                          {ev.periodLabel}
                        </p>
                      </div>
                      {!isReadOnly && (
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => openEditForm(ev.goal)}
                            aria-label={`Edit ${ev.goal.name}`}
                            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteGoal(ev.goal.id)}
                            aria-label={`Delete ${ev.goal.name}`}
                            className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="mt-3 flex items-baseline justify-between gap-2">
                      <div>
                        <span className="font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                          <AnimatedMetricText
                            value={ev.actualValue}
                            resetKey={ev.goal.id}
                            durationMs={460}
                            format={(v) => formatForGoal(v, ev.goal, columnFormats)}
                          />
                        </span>
                        <span className="ml-2 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                          / {ev.formattedTarget}
                        </span>
                      </div>
                      <span className="text-xs font-medium tabular-nums text-slate-700 dark:text-slate-300">
                        {ev.formattedVariance}
                        {ev.variancePct !== null
                          ? ` (${ev.variancePct >= 0 ? '+' : ''}${ev.variancePct.toFixed(1)}%)`
                          : ''}
                      </span>
                    </div>

                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className={`h-full transition-all duration-300 ${meta.bar}`}
                        style={{ width: `${Math.min(100, ev.progressPct)}%` }}
                      />
                    </div>

                    {ev.goal.description && (
                      <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                        {ev.goal.description}
                      </p>
                    )}
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] dark:border-slate-800">
                    <div className="flex flex-wrap items-center gap-3 text-slate-600 dark:text-slate-400">
                      {ev.periodChangePct !== null && (
                        <span className="inline-flex items-center gap-0.5 tabular-nums">
                          {ev.periodChangePct >= 0 ? (
                            <ArrowUpRight className="h-3.5 w-3.5 text-emerald-500" />
                          ) : (
                            <ArrowDownRight className="h-3.5 w-3.5 text-red-500" />
                          )}
                          MoM: {ev.periodChangePct >= 0 ? '+' : ''}
                          {ev.periodChangePct.toFixed(1)}%
                        </span>
                      )}
                      {ev.yoyChangePct !== null && (
                        <span className="inline-flex items-center gap-0.5 tabular-nums">
                          YoY: {ev.yoyChangePct >= 0 ? '+' : ''}
                          {ev.yoyChangePct.toFixed(1)}%
                        </span>
                      )}
                    </div>

                    {!isReadOnly && (
                      <button
                        type="button"
                        onClick={() => onPinGoalAsGauge(ev.goal)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-blue-600 dark:hover:text-blue-300"
                      >
                        <Gauge className="h-3 w-3" />
                        <span>Pin as Gauge</span>
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
