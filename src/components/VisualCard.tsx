import { Check, GripVertical, Search, Trash2, X } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ActiveFilter,
  AggregatedDatum,
  ColumnSchema,
  DataRow,
  DateGranularity,
  VisualConfig,
} from '../types/bi';
import {
  aggregateData,
  computeKpiValue,
  filterRows,
  formatMetricValue,
} from '../utils/aggregator';
import { getPalette } from '../utils/palettes';

interface VisualCardProps {
  visual: VisualConfig;
  columns: ColumnSchema[];
  rows: DataRow[];
  filters: ActiveFilter[];
  isSelected: boolean;
  isDark: boolean;
  gridContainerWidth: number;
  onSelect: (visualId: string) => void;
  onUpdate: (visualId: string, patch: Partial<VisualConfig>) => void;
  onRemove: (visualId: string) => void;
  onToggleFilter: (
    sourceVisualId: string,
    field: string,
    granularity: DateGranularity,
    key: string
  ) => void;
  onClearVisualFilter: (sourceVisualId: string) => void;
  onDragStartCard: (visualId: string) => void;
  onDropOnCard: (targetVisualId: string) => void;
  isDragTarget: boolean;
  onDragEnterCard: (visualId: string) => void;
}

const AGGREGATION_LABELS: Record<VisualConfig['aggregation'], string> = {
  sum: 'Sum',
  average: 'Average',
  count: 'Count',
  min: 'Min',
  max: 'Max',
};

const COL_SPAN_CLASSES: Record<number, string> = {
  3: 'md:col-span-6 lg:col-span-3',
  4: 'md:col-span-6 lg:col-span-4',
  6: 'md:col-span-6 lg:col-span-6',
  8: 'md:col-span-12 lg:col-span-8',
  9: 'md:col-span-12 lg:col-span-9',
  12: 'md:col-span-12 lg:col-span-12',
};

const SNAP_COLS = [3, 4, 6, 8, 9, 12];

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: AggregatedDatum }>;
  aggregation: VisualConfig['aggregation'];
  valueLabel: string;
}

function ChartTooltip({ active, payload, aggregation, valueLabel }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0].payload;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-sm dark:border-slate-700 dark:bg-slate-900">
      <p className="font-medium text-slate-900 dark:text-slate-100">{item.label}</p>
      <p className="mt-1 font-mono text-slate-700 tabular-nums dark:text-slate-300">
        {valueLabel}:{' '}
        <span className="font-semibold text-slate-900 dark:text-white">
          {formatMetricValue(item.value, aggregation, false)}
        </span>
      </p>
      <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
        {item.count.toLocaleString()} {item.count === 1 ? 'row' : 'rows'}
      </p>
    </div>
  );
}

export function VisualCard({
  visual,
  columns,
  rows,
  filters,
  isSelected,
  isDark,
  gridContainerWidth,
  onSelect,
  onUpdate,
  onRemove,
  onToggleFilter,
  onClearVisualFilter,
  onDragStartCard,
  onDropOnCard,
  isDragTarget,
  onDragEnterCard,
}: VisualCardProps) {
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(visual.title);
  const [slicerSearch, setSlicerSearch] = useState('');
  const [isResizing, setIsResizing] = useState(false);
  const resizeStartRef = useRef<{
    startX: number;
    startY: number;
    startColSpan: number;
    startHeight: number;
  } | null>(null);

  const palette = getPalette(visual.colorPalette);

  // Rows filtered by every OTHER visual (Power BI cross-filtering behavior)
  const crossFilteredRows = useMemo(
    () => filterRows(rows, columns, filters, visual.id),
    [rows, columns, filters, visual.id]
  );

  // Active selections initiated by THIS visual
  const ownFilter = useMemo(
    () => filters.find((f) => f.sourceVisualId === visual.id),
    [filters, visual.id]
  );
  const selectedKeys = useMemo(() => new Set(ownFilter?.values ?? []), [ownFilter]);
  const hasOwnSelection = selectedKeys.size > 0;

  const categoryCol = columns.find((c) => c.name === visual.categoryField);
  const effectiveCategoryField = categoryCol?.name ?? columns[0]?.name ?? '';
  const effectiveValueField =
    columns.find((c) => c.name === visual.valueField)?.name ??
    columns.find((c) => c.type === 'number')?.name ??
    columns[0]?.name ??
    '';

  const kpiResult = useMemo(
    () => computeKpiValue(crossFilteredRows, effectiveValueField, visual.aggregation),
    [crossFilteredRows, effectiveValueField, visual.aggregation]
  );

  const chartData = useMemo(() => {
    if (visual.type === 'kpi') return [];
    const raw = aggregateData(
      crossFilteredRows,
      columns,
      effectiveCategoryField,
      effectiveValueField,
      visual.aggregation,
      visual.dateGranularity,
      visual.sortMode ?? (categoryCol?.type === 'date' ? 'label-asc' : 'value-desc')
    );
    return raw;
  }, [
    visual.type,
    crossFilteredRows,
    columns,
    effectiveCategoryField,
    effectiveValueField,
    visual.aggregation,
    visual.dateGranularity,
    visual.sortMode,
    categoryCol?.type,
  ]);

  const totalTableSum = useMemo(
    () => chartData.reduce((acc, d) => acc + Math.max(0, d.value), 0),
    [chartData]
  );

  const filteredSlicerItems = useMemo(() => {
    if (visual.type !== 'slicer') return [];
    const q = slicerSearch.trim().toLowerCase();
    if (!q) return chartData;
    return chartData.filter((d) => d.label.toLowerCase().includes(q));
  }, [visual.type, chartData, slicerSearch]);

  const handleItemClick = (key: string) => {
    if (!effectiveCategoryField) return;
    onToggleFilter(visual.id, effectiveCategoryField, visual.dateGranularity, key);
  };

  const commitTitle = () => {
    const trimmed = titleDraft.trim();
    if (trimmed && trimmed !== visual.title) {
      onUpdate(visual.id, { title: trimmed });
    } else {
      setTitleDraft(visual.title);
    }
    setEditingTitle(false);
  };

  const handleResizePointerDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    onSelect(visual.id);
    setIsResizing(true);
    resizeStartRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      startColSpan: visual.colSpan,
      startHeight: visual.height,
    };

    const handleMove = (moveEvent: PointerEvent) => {
      if (!resizeStartRef.current) return;
      const dx = moveEvent.clientX - resizeStartRef.current.startX;
      const dy = moveEvent.clientY - resizeStartRef.current.startY;

      const colWidth = Math.max(60, (gridContainerWidth || 960) / 12);
      const rawCols = Math.round(resizeStartRef.current.startColSpan + dx / colWidth);
      const clampedCols = Math.max(3, Math.min(12, rawCols));
      const nearestSnap = SNAP_COLS.reduce((prev, curr) =>
        Math.abs(curr - clampedCols) < Math.abs(prev - clampedCols) ? curr : prev
      );

      const nextHeight = Math.max(
        160,
        Math.min(560, Math.round((resizeStartRef.current.startHeight + dy) / 20) * 20)
      );

      onUpdate(visual.id, { colSpan: nearestSnap, height: nextHeight });
    };

    const handleUp = () => {
      setIsResizing(false);
      resizeStartRef.current = null;
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const colSpanClass = COL_SPAN_CLASSES[visual.colSpan] ?? 'md:col-span-6 lg:col-span-6';
  const gridStroke = isDark ? '#1e293b' : '#f1f5f9';
  const axisTickColor = isDark ? '#94a3b8' : '#64748b';
  const valueLabel =
    visual.aggregation === 'count'
      ? 'Count'
      : `${AGGREGATION_LABELS[visual.aggregation]} of ${effectiveValueField}`;

  const renderChartBody = () => {
    if (crossFilteredRows.length === 0) {
      return (
        <div className="flex h-full items-center justify-center px-4 text-center text-xs text-slate-500 dark:text-slate-400">
          No rows match the active filters.
        </div>
      );
    }

    if (visual.type === 'kpi') {
      const formatted = formatMetricValue(kpiResult.value, visual.aggregation, false);
      return (
        <div className="flex h-full flex-col justify-between px-4 py-3">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {AGGREGATION_LABELS[visual.aggregation]} of {effectiveValueField || 'rows'}
            </p>
            <p
              className="mt-2 font-display text-3xl font-bold tracking-tight tabular-nums"
              style={{ color: palette.primary }}
            >
              {formatted}
            </p>
          </div>
          <p className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
            Based on {kpiResult.count.toLocaleString()}{' '}
            {kpiResult.count === 1 ? 'record' : 'records'}
          </p>
        </div>
      );
    }

    if (chartData.length === 0) {
      return (
        <div className="flex h-full items-center justify-center px-4 text-center text-xs text-slate-500 dark:text-slate-400">
          Pick a category field in visual settings to display data.
        </div>
      );
    }

    if (visual.type === 'column') {
      return (
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 10, right: 12, left: 4, bottom: 20 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
            <XAxis
              dataKey="label"
              tick={{ fill: axisTickColor, fontSize: 11 }}
              tickLine={false}
              axisLine={{ stroke: gridStroke }}
              interval={chartData.length > 12 ? 'preserveStartEnd' : 0}
              angle={chartData.length > 7 ? -25 : 0}
              textAnchor={chartData.length > 7 ? 'end' : 'middle'}
              height={chartData.length > 7 ? 46 : 26}
            />
            <YAxis
              tick={{ fill: axisTickColor, fontSize: 11 }}
              tickLine={false}
              axisLine={false}
              width={56}
              tickFormatter={(v: number) => formatMetricValue(v, visual.aggregation, true)}
            />
            <Tooltip
              cursor={{ fill: isDark ? 'rgba(148,163,184,0.08)' : 'rgba(15,23,42,0.04)' }}
              content={<ChartTooltip aggregation={visual.aggregation} valueLabel={valueLabel} />}
            />
            <Bar
              dataKey="value"
              radius={[4, 4, 0, 0]}
              maxBarSize={48}
              className="cursor-pointer"
              onClick={(_entry, index) => {
                const item = chartData[index];
                if (item?.key) handleItemClick(item.key);
              }}
            >
              {chartData.map((entry) => {
                const active = !hasOwnSelection || selectedKeys.has(entry.key);
                return (
                  <Cell
                    key={entry.key}
                    fill={palette.primary}
                    fillOpacity={active ? 1 : 0.25}
                  />
                );
              })}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      );
    }

    if (visual.type === 'bar') {
      return (
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={chartData.slice(0, 15)}
            layout="vertical"
            margin={{ top: 6, right: 16, left: 6, bottom: 6 }}
          >
            <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={gridStroke} />
            <XAxis
              type="number"
              tick={{ fill: axisTickColor, fontSize: 11 }}
              tickLine={false}
              axisLine={false}
              tickFormatter={(v: number) => formatMetricValue(v, visual.aggregation, true)}
            />
            <YAxis
              type="category"
              dataKey="label"
              width={104}
              tick={{ fill: axisTickColor, fontSize: 11 }}
              tickLine={false}
              axisLine={{ stroke: gridStroke }}
              tickFormatter={(v: string) => (v.length > 14 ? `${v.slice(0, 13)}…` : v)}
            />
            <Tooltip
              cursor={{ fill: isDark ? 'rgba(148,163,184,0.08)' : 'rgba(15,23,42,0.04)' }}
              content={<ChartTooltip aggregation={visual.aggregation} valueLabel={valueLabel} />}
            />
            <Bar
              dataKey="value"
              radius={[0, 4, 4, 0]}
              maxBarSize={26}
              className="cursor-pointer"
              onClick={(_entry, index) => {
                const item = chartData.slice(0, 15)[index];
                if (item?.key) handleItemClick(item.key);
              }}
            >
              {chartData.slice(0, 15).map((entry) => {
                const active = !hasOwnSelection || selectedKeys.has(entry.key);
                return (
                  <Cell
                    key={entry.key}
                    fill={palette.primary}
                    fillOpacity={active ? 1 : 0.25}
                  />
                );
              })}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      );
    }

    if (visual.type === 'line') {
      const lineData = visual.trendLine
        ? chartData.map((d, idx, arr) => {
            const prev = arr[idx - 1]?.value ?? d.value;
            const next = arr[idx + 1]?.value ?? d.value;
            const prev2 = arr[idx - 2]?.value ?? prev;
            const next2 = arr[idx + 2]?.value ?? next;
            const smoothed = (prev2 + 2 * prev + 3 * d.value + 2 * next + next2) / 9;
            return { ...d, trendValue: smoothed };
          })
        : chartData;

      return (
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={lineData} margin={{ top: 10, right: 16, left: 4, bottom: 16 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
            <XAxis
              dataKey="label"
              tick={{ fill: axisTickColor, fontSize: 11 }}
              tickLine={false}
              axisLine={{ stroke: gridStroke }}
              interval={lineData.length > 10 ? 'preserveStartEnd' : 0}
            />
            <YAxis
              tick={{ fill: axisTickColor, fontSize: 11 }}
              tickLine={false}
              axisLine={false}
              width={56}
              tickFormatter={(v: number) => formatMetricValue(v, visual.aggregation, true)}
            />
            <Tooltip
              content={<ChartTooltip aggregation={visual.aggregation} valueLabel={valueLabel} />}
            />
            <Line
              type="monotone"
              dataKey="value"
              stroke={palette.primary}
              strokeWidth={2.25}
              dot={(dotProps) => {
                const { cx, cy, payload } = dotProps as {
                  cx?: number;
                  cy?: number;
                  payload?: AggregatedDatum;
                };
                if (cx === undefined || cy === undefined || !payload) return <g key="empty" />;
                const isItemSelected = selectedKeys.has(payload.key);
                const active = !hasOwnSelection || isItemSelected;
                return (
                  <circle
                    key={payload.key}
                    cx={cx}
                    cy={cy}
                    r={isItemSelected ? 6 : 4}
                    fill={palette.primary}
                    fillOpacity={active ? 1 : 0.28}
                    stroke={isDark ? '#0f172a' : '#ffffff'}
                    strokeWidth={isItemSelected ? 2 : 1.5}
                    className="cursor-pointer"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleItemClick(payload.key);
                    }}
                  />
                );
              }}
              activeDot={{
                r: 6,
                className: 'cursor-pointer',
                onClick: (_e, dotPayload) => {
                  const wrapped = dotPayload as unknown as {
                    payload?: AggregatedDatum;
                    index?: number;
                  };
                  const item =
                    wrapped?.payload ??
                    (typeof wrapped?.index === 'number' ? chartData[wrapped.index] : undefined);
                  if (item?.key) handleItemClick(item.key);
                },
              }}
            />
            {visual.trendLine && (
              <Line
                type="monotone"
                dataKey="trendValue"
                stroke={isDark ? '#f59e0b' : '#d97706'}
                strokeWidth={2}
                strokeDasharray="5 4"
                dot={false}
                activeDot={false}
                legendType="none"
              />
            )}
          </LineChart>
        </ResponsiveContainer>
      );
    }

    if (visual.type === 'pie') {
      const pieData = chartData.slice(0, 10);
      return (
        <div className="flex h-full flex-col sm:flex-row">
          <div className="min-h-0 flex-1">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Tooltip
                  content={<ChartTooltip aggregation={visual.aggregation} valueLabel={valueLabel} />}
                />
                <Pie
                  data={pieData}
                  dataKey="value"
                  nameKey="label"
                  cx="50%"
                  cy="50%"
                  innerRadius={visual.donut ? '52%' : 0}
                  outerRadius="82%"
                  paddingAngle={visual.donut ? 2 : 1}
                  className="cursor-pointer"
                  onClick={(_entry, index) => {
                    const item = pieData[index];
                    if (item?.key) handleItemClick(item.key);
                  }}
                >
                  {pieData.map((entry, idx) => {
                    const active = !hasOwnSelection || selectedKeys.has(entry.key);
                    const sliceColor = palette.colors[idx % palette.colors.length];
                    return (
                      <Cell
                        key={entry.key}
                        fill={sliceColor}
                        fillOpacity={active ? 1 : 0.24}
                        stroke={
                          selectedKeys.has(entry.key)
                            ? isDark
                              ? '#f8fafc'
                              : '#0f172a'
                            : isDark
                              ? '#0f172a'
                              : '#ffffff'
                        }
                        strokeWidth={selectedKeys.has(entry.key) ? 2 : 1}
                      />
                    );
                  })}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
          </div>
          <ul
            className="scrollbar-thin flex max-h-24 shrink-0 flex-wrap gap-x-3 gap-y-1 overflow-y-auto px-3 pb-2 sm:max-h-full sm:w-40 sm:flex-col sm:justify-center sm:py-2"
            role="list"
          >
            {pieData.map((entry, idx) => {
              const active = !hasOwnSelection || selectedKeys.has(entry.key);
              const sliceColor = palette.colors[idx % palette.colors.length];
              return (
                <li key={entry.key}>
                  <button
                    type="button"
                    onClick={() => handleItemClick(entry.key)}
                    className={`flex w-full items-center gap-2 rounded px-1 py-0.5 text-left text-xs transition-opacity hover:bg-slate-100 dark:hover:bg-slate-800 ${
                      active ? 'opacity-100' : 'opacity-40'
                    }`}
                  >
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-sm"
                      style={{ backgroundColor: sliceColor }}
                    />
                    <span className="truncate text-slate-700 dark:text-slate-300">
                      {entry.label}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      );
    }

    if (visual.type === 'table') {
      return (
        <div className="scrollbar-thin h-full overflow-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/95">
              <tr>
                <th className="px-3 py-2 font-medium text-slate-600 dark:text-slate-300">
                  {effectiveCategoryField}
                </th>
                <th className="px-3 py-2 text-right font-medium text-slate-600 dark:text-slate-300">
                  {valueLabel}
                </th>
                <th className="px-3 py-2 text-right font-medium text-slate-600 dark:text-slate-300">
                  Share
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {chartData.map((item) => {
                const isRowSelected = selectedKeys.has(item.key);
                const dimmed = hasOwnSelection && !isRowSelected;
                const pct =
                  totalTableSum > 0 ? Math.max(0, (item.value / totalTableSum) * 100) : 0;
                return (
                  <tr
                    key={item.key}
                    onClick={() => handleItemClick(item.key)}
                    className={`cursor-pointer transition-colors ${
                      isRowSelected
                        ? 'bg-blue-50 font-medium dark:bg-blue-950/60'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    } ${dimmed ? 'opacity-40' : 'opacity-100'}`}
                  >
                    <td className="max-w-[180px] truncate px-3 py-2 text-slate-800 dark:text-slate-200">
                      {item.label}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {formatMetricValue(item.value, visual.aggregation, false)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-slate-500 tabular-nums dark:text-slate-400">
                      {pct.toFixed(1)}%
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      );
    }

    // Slicer
    return (
      <div className="flex h-full flex-col">
        {chartData.length > 6 && (
          <div className="border-b border-slate-100 px-3 py-2 dark:border-slate-800">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={slicerSearch}
                onChange={(e) => setSlicerSearch(e.target.value)}
                placeholder={`Filter ${effectiveCategoryField}`}
                aria-label={`Search ${effectiveCategoryField}`}
                className="w-full rounded border border-slate-200 bg-slate-50 py-1 pr-2 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          </div>
        )}
        <div className="scrollbar-thin flex-1 overflow-y-auto px-2 py-1.5">
          {filteredSlicerItems.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
              No matching items.
            </p>
          ) : (
            <ul className="space-y-0.5" role="list">
              {filteredSlicerItems.map((item) => {
                const isItemSelected = selectedKeys.has(item.key);
                const dimmed = hasOwnSelection && !isItemSelected;
                return (
                  <li key={item.key}>
                    <button
                      type="button"
                      onClick={() => handleItemClick(item.key)}
                      aria-pressed={isItemSelected}
                      className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors ${
                        isItemSelected
                          ? 'bg-blue-50 font-medium text-blue-900 dark:bg-blue-950/60 dark:text-blue-100'
                          : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                      } ${dimmed ? 'opacity-45' : 'opacity-100'}`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span
                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                            isItemSelected
                              ? 'border-blue-600 bg-blue-600 text-white'
                              : 'border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-800'
                          }`}
                        >
                          {isItemSelected && <Check className="h-3 w-3" />}
                        </span>
                        <span className="truncate">{item.label}</span>
                      </span>
                      <span className="shrink-0 font-mono text-[11px] text-slate-400 tabular-nums dark:text-slate-500">
                        {item.count}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    );
  };

  const bodyHeight = Math.max(100, visual.height - 46);

  return (
    <section
      aria-label={visual.title}
      onClick={() => onSelect(visual.id)}
      onDragOver={(e) => {
        e.preventDefault();
        onDragEnterCard(visual.id);
      }}
      onDrop={(e) => {
        e.preventDefault();
        onDropOnCard(visual.id);
      }}
      className={`group relative col-span-12 flex flex-col rounded-xl border bg-white transition-shadow dark:bg-slate-900 ${colSpanClass} ${
        isDragTarget
          ? 'border-blue-500 ring-2 ring-blue-500/30'
          : isSelected
            ? 'border-blue-500 ring-1 ring-blue-500/40 dark:border-blue-400'
            : 'border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700'
      } ${isResizing ? 'select-none' : ''}`}
      style={{ height: `${visual.height}px` }}
    >
      {/* Visual header (drag handle + editable title + actions) */}
      <div
        draggable={!editingTitle}
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', visual.id);
          onDragStartCard(visual.id);
        }}
        className="flex h-11 shrink-0 cursor-grab items-center justify-between gap-2 border-b border-slate-100 px-3 active:cursor-grabbing dark:border-slate-800"
      >
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <GripVertical
            className="h-4 w-4 shrink-0 text-slate-300 transition-colors group-hover:text-slate-500 dark:text-slate-600 dark:group-hover:text-slate-400"
            aria-hidden="true"
          />
          {editingTitle ? (
            <input
              type="text"
              value={titleDraft}
              autoFocus
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={commitTitle}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitTitle();
                if (e.key === 'Escape') {
                  setTitleDraft(visual.title);
                  setEditingTitle(false);
                }
              }}
              aria-label="Edit visual title"
              className="w-full rounded border border-blue-500 bg-white px-2 py-0.5 text-sm font-semibold text-slate-900 focus:outline-none dark:bg-slate-800 dark:text-slate-100"
            />
          ) : (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelect(visual.id);
                setTitleDraft(visual.title);
                setEditingTitle(true);
              }}
              title="Click to rename visual"
              className="truncate rounded px-1 py-0.5 text-left font-display text-sm font-semibold text-slate-900 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              {visual.title}
            </button>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {hasOwnSelection && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onClearVisualFilter(visual.id);
              }}
              title="Clear selection in this visual"
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/60"
            >
              <X className="h-3 w-3" />
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onRemove(visual.id);
            }}
            aria-label={`Remove ${visual.title}`}
            title="Remove visual"
            className="rounded p-1 text-slate-400 opacity-60 transition-opacity hover:bg-red-50 hover:text-red-600 group-hover:opacity-100 focus-visible:opacity-100 dark:hover:bg-red-950/60 dark:hover:text-red-400"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="min-h-0 flex-1 overflow-hidden p-1.5" style={{ height: `${bodyHeight}px` }}>
        {renderChartBody()}
      </div>

      {/* Bottom-right resize handle */}
      <button
        type="button"
        onPointerDown={handleResizePointerDown}
        aria-label={`Resize ${visual.title}`}
        title="Drag to resize visual"
        className="absolute right-0.5 bottom-0.5 flex h-5 w-5 cursor-nwse-resize items-end justify-end p-1 text-slate-300 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 dark:text-slate-600"
      >
        <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
          <path d="M9 1L1 9M9 5L5 9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      </button>
    </section>
  );
}
