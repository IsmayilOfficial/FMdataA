import {
  Bookmark,
  Calendar,
  Check,
  ChevronDown,
  Filter,
  Globe,
  MousePointerClick,
  Search,
  TrendingUp,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActiveFilter,
  ColumnSchema,
  DataRow,
  RelativeDatePreset,
  isNumericColumnType,
} from '../types/bi';
import { extractCategoricalValueCounts, getDateBucket } from '../utils/aggregator';
import {
  RELATIVE_DATE_PRESETS,
  findLatestDatasetDateIso,
  getRelativeDatePresetLabel,
} from '../utils/relativeDates';

const MAX_VISIBLE_SEARCH_RESULTS = 100;

interface FilterBarProps {
  filters: ActiveFilter[];
  columns: ColumnSchema[];
  rows: DataRow[];
  totalRows: number;
  filteredRowsCount: number;
  snapshotsCount?: number;
  highlightOnClick?: boolean;
  onToggleFilterValue: (field: string, value: string) => void;
  onApplyRelativeDateFilter: (
    field: string,
    preset: RelativeDatePreset | null,
    anchorDate?: string
  ) => void;
  onRemoveFilterValue: (filterId: string, value: string) => void;
  onToggleFilterGlobal: (filterId: string) => void;
  onToggleAllGlobal: (isGlobal: boolean) => void;
  onToggleHighlightOnClick?: () => void;
  onClearAll: () => void;
  onOpenSnapshots: () => void;
  onRunTrendAnalysis: () => void;
}

export function FilterBar({
  filters,
  columns,
  rows,
  totalRows,
  filteredRowsCount,
  snapshotsCount = 0,
  highlightOnClick = true,
  onToggleFilterValue,
  onApplyRelativeDateFilter,
  onRemoveFilterValue,
  onToggleFilterGlobal,
  onToggleAllGlobal,
  onToggleHighlightOnClick,
  onClearAll,
  onOpenSnapshots,
  onRunTrendAnalysis,
}: FilterBarProps) {
  const filterableColumns = useMemo(() => {
    const categorical = columns.filter((c) => !isNumericColumnType(c.type));
    return categorical.length > 0 ? categorical : columns;
  }, [columns]);

  const dateColumns = useMemo(
    () => columns.filter((c) => c.type === 'date'),
    [columns]
  );

  const [selectedField, setSelectedField] = useState<string>(
    filterableColumns[0]?.name ?? ''
  );
  const [selectedDateField, setSelectedDateField] = useState<string>(
    dateColumns[0]?.name ?? ''
  );
  const [anchorMode, setAnchorMode] = useState<'today' | 'dataset_latest'>('today');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [dateMenuOpen, setDateMenuOpen] = useState(false);

  const searchContainerRef = useRef<HTMLDivElement>(null);
  const dateMenuRef = useRef<HTMLDivElement>(null);

  const effectiveField = filterableColumns.some((c) => c.name === selectedField)
    ? selectedField
    : (filterableColumns[0]?.name ?? '');

  const effectiveDateField = dateColumns.some((c) => c.name === selectedDateField)
    ? selectedDateField
    : (dateColumns[0]?.name ?? '');

  const latestDatasetDateIso = useMemo(
    () => (effectiveDateField ? findLatestDatasetDateIso(rows, effectiveDateField) : null),
    [rows, effectiveDateField]
  );

  const activeRelativeFilter = useMemo(
    () =>
      filters.find(
        (f) => f.sourceVisualId === `rel:${effectiveDateField}` && Boolean(f.relativePreset)
      ) ?? null,
    [filters, effectiveDateField]
  );

  useEffect(() => {
    if (!searchOpen && !dateMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        searchOpen &&
        searchContainerRef.current &&
        !searchContainerRef.current.contains(e.target as Node)
      ) {
        setSearchOpen(false);
      }
      if (
        dateMenuOpen &&
        dateMenuRef.current &&
        !dateMenuRef.current.contains(e.target as Node)
      ) {
        setDateMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSearchOpen(false);
        setDateMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [searchOpen, dateMenuOpen]);

  const allFieldValues = useMemo(() => {
    if (!effectiveField || (!searchOpen && searchQuery.trim() === '')) {
      return [];
    }
    return extractCategoricalValueCounts(rows, columns, effectiveField, 'full');
  }, [effectiveField, searchOpen, searchQuery, rows, columns]);

  const matchingResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? allFieldValues.filter((item) => item.label.toLowerCase().includes(q))
      : allFieldValues;
    return {
      totalMatches: filtered.length,
      items: filtered.slice(0, MAX_VISIBLE_SEARCH_RESULTS),
    };
  }, [allFieldValues, searchQuery]);

  const selectedValuesForField = useMemo(() => {
    const sourceId = `filterbar:${effectiveField}`;
    const active = filters.find((f) => f.sourceVisualId === sourceId);
    return new Set(active?.values ?? []);
  }, [filters, effectiveField]);

  const colMap = new Map(columns.map((c) => [c.name, c]));

  const chips = filters.flatMap((filter) => {
    if (filter.relativePreset) {
      const label = getRelativeDatePresetLabel(filter.relativePreset);
      const anchorSuffix = filter.anchorDate ? ` (as of ${filter.anchorDate})` : '';
      return [
        {
          key: `${filter.id}__rel__${filter.relativePreset}`,
          filterId: filter.id,
          field: filter.field,
          rawValue: filter.values[0] ?? `__rel:${filter.relativePreset}`,
          displayLabel: `${label}${anchorSuffix}`,
          isGlobal: Boolean(filter.isGlobal),
        },
      ];
    }
    const col = colMap.get(filter.field);
    return filter.values.map((val) => {
      const displayLabel =
        col?.type === 'date' ? getDateBucket(val, filter.granularity).label : val;
      return {
        key: `${filter.id}__${val}`,
        filterId: filter.id,
        field: filter.field,
        rawValue: val,
        displayLabel,
        isGlobal: Boolean(filter.isGlobal),
      };
    });
  });

  const hasActiveFilters = filters.length > 0;
  const allGlobal = hasActiveFilters && filters.every((f) => Boolean(f.isGlobal));

  const resolvedAnchorDate =
    anchorMode === 'dataset_latest' && latestDatasetDateIso ? latestDatasetDateIso : undefined;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
          <Filter className="h-3.5 w-3.5 shrink-0" />
          <span>Filters</span>
        </span>

        {/* Categorical value search & quick-filter picker */}
        {filterableColumns.length > 0 && (
          <div className="relative flex items-center" ref={searchContainerRef}>
            <div className="flex items-center overflow-hidden rounded-md border border-slate-200 bg-slate-50 focus-within:border-blue-500 focus-within:bg-white dark:border-slate-700 dark:bg-slate-800 dark:focus-within:bg-slate-900">
              {filterableColumns.length > 1 && (
                <select
                  value={effectiveField}
                  onChange={(e) => {
                    setSelectedField(e.target.value);
                    setSearchQuery('');
                  }}
                  aria-label="Filter categorical field"
                  className="max-w-[120px] truncate border-r border-slate-200 bg-transparent py-1 pr-1.5 pl-2 text-xs font-medium text-slate-700 focus:outline-none dark:border-slate-700 dark:text-slate-200"
                >
                  {filterableColumns.map((col) => (
                    <option key={col.id} value={col.name} className="dark:bg-slate-900">
                      {col.name}
                    </option>
                  ))}
                </select>
              )}
              <div className="relative flex items-center">
                <Search
                  className="pointer-events-none ml-2 h-3.5 w-3.5 shrink-0 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onFocus={() => setSearchOpen(true)}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    if (!searchOpen) setSearchOpen(true);
                  }}
                  placeholder={`Search ${effectiveField}…`}
                  aria-label={`Search ${effectiveField} values`}
                  aria-expanded={searchOpen}
                  className="w-36 bg-transparent py-1 pr-2 pl-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none sm:w-44 dark:text-slate-100"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear filter search"
                    className="mr-1 rounded p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>

            {searchOpen && (
              <div
                role="listbox"
                aria-label={`${effectiveField} values`}
                className="absolute top-full left-0 z-40 mt-1.5 w-72 rounded-lg border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900"
              >
                <div className="flex items-center justify-between border-b border-slate-100 px-3 py-1.5 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <span>
                    {matchingResults.totalMatches.toLocaleString()}{' '}
                    {matchingResults.totalMatches === 1 ? 'value' : 'values'}
                    {matchingResults.totalMatches > MAX_VISIBLE_SEARCH_RESULTS
                      ? ` (top ${MAX_VISIBLE_SEARCH_RESULTS})`
                      : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSearchOpen(false)}
                    className="rounded px-1.5 py-0.5 text-[11px] font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                  >
                    Done
                  </button>
                </div>

                <div className="scrollbar-thin max-h-60 overflow-y-auto p-1">
                  {matchingResults.items.length === 0 ? (
                    <p className="px-3 py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                      No matching values in {effectiveField}.
                    </p>
                  ) : (
                    matchingResults.items.map((item) => {
                      const isChecked = selectedValuesForField.has(item.key);
                      return (
                        <button
                          key={item.key}
                          type="button"
                          role="option"
                          aria-selected={isChecked}
                          onClick={() => onToggleFilterValue(effectiveField, item.key)}
                          className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors ${
                            isChecked
                              ? 'bg-blue-50 font-medium text-blue-900 dark:bg-blue-950/60 dark:text-blue-100'
                              : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <span
                              className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                                isChecked
                                  ? 'border-blue-600 bg-blue-600 text-white'
                                  : 'border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-800'
                              }`}
                            >
                              {isChecked && <Check className="h-3 w-3" />}
                            </span>
                            <span className="truncate">{item.label}</span>
                          </span>
                          <span className="shrink-0 font-mono text-[11px] text-slate-400 tabular-nums dark:text-slate-500">
                            {item.count.toLocaleString()}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Relative date preset filter */}
        {dateColumns.length > 0 && (
          <div className="relative" ref={dateMenuRef}>
            <button
              type="button"
              onClick={() => setDateMenuOpen((prev) => !prev)}
              aria-expanded={dateMenuOpen}
              aria-haspopup="menu"
              aria-label="Relative date filter"
              className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-medium transition-colors ${
                activeRelativeFilter
                  ? 'border-blue-400 bg-blue-50 text-blue-800 dark:border-blue-700 dark:bg-blue-950/60 dark:text-blue-200'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              <Calendar className="h-3.5 w-3.5 shrink-0" />
              <span>
                {activeRelativeFilter?.relativePreset
                  ? getRelativeDatePresetLabel(activeRelativeFilter.relativePreset)
                  : 'Date range'}
              </span>
              <ChevronDown className="h-3 w-3 opacity-70" />
            </button>

            {dateMenuOpen && (
              <div
                role="menu"
                aria-label="Relative date presets"
                className="absolute top-full left-0 z-40 mt-1.5 w-72 rounded-lg border border-slate-200 bg-white p-2 shadow-lg dark:border-slate-700 dark:bg-slate-900"
              >
                {dateColumns.length > 1 && (
                  <div className="mb-2">
                    <label className="mb-1 block text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                      Date field
                    </label>
                    <select
                      value={effectiveDateField}
                      onChange={(e) => setSelectedDateField(e.target.value)}
                      className="w-full rounded border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      {dateColumns.map((col) => (
                        <option key={col.id} value={col.name}>
                          {col.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="mb-2 border-b border-slate-100 pb-2 dark:border-slate-800">
                  <span className="mb-1 block text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                    Reference anchor
                  </span>
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setAnchorMode('today');
                        if (activeRelativeFilter?.relativePreset) {
                          onApplyRelativeDateFilter(
                            effectiveDateField,
                            activeRelativeFilter.relativePreset,
                            undefined
                          );
                        }
                      }}
                      className={`rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                        anchorMode === 'today'
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      Today
                    </button>
                    <button
                      type="button"
                      disabled={!latestDatasetDateIso}
                      onClick={() => {
                        setAnchorMode('dataset_latest');
                        if (activeRelativeFilter?.relativePreset && latestDatasetDateIso) {
                          onApplyRelativeDateFilter(
                            effectiveDateField,
                            activeRelativeFilter.relativePreset,
                            latestDatasetDateIso
                          );
                        }
                      }}
                      title={
                        latestDatasetDateIso
                          ? `Anchor relative windows to latest date in dataset (${latestDatasetDateIso})`
                          : 'No valid dates detected'
                      }
                      className={`truncate rounded px-2 py-1 text-[11px] font-medium transition-colors disabled:opacity-40 ${
                        anchorMode === 'dataset_latest'
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {latestDatasetDateIso ? `Max (${latestDatasetDateIso})` : 'Dataset max'}
                    </button>
                  </div>
                </div>

                <div className="space-y-0.5">
                  {RELATIVE_DATE_PRESETS.map((preset) => {
                    const isActive = activeRelativeFilter?.relativePreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={isActive}
                        onClick={() => {
                          onApplyRelativeDateFilter(
                            effectiveDateField,
                            isActive ? null : preset.id,
                            resolvedAnchorDate
                          );
                          setDateMenuOpen(false);
                        }}
                        className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs transition-colors ${
                          isActive
                            ? 'bg-blue-50 font-medium text-blue-900 dark:bg-blue-950/60 dark:text-blue-100'
                            : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                        }`}
                      >
                        <div>
                          <div>{preset.label}</div>
                          <div className="text-[10px] text-slate-400 dark:text-slate-500">
                            {preset.description}
                          </div>
                        </div>
                        {isActive && (
                          <Check className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {chips.length === 0 ? (
          <span className="hidden text-xs text-slate-400 xl:inline dark:text-slate-500">
            {highlightOnClick
              ? 'Click any chart data point to filter compatible visuals on this page (Ctrl+click for multi-select).'
              : 'Highlight on click is off — use search or slicers to filter.'}
          </span>
        ) : (
          <>
            {chips.map((chip) => (
              <span
                key={chip.key}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium transition-colors ${
                  chip.isGlobal
                    ? 'border-indigo-300 bg-indigo-50 text-indigo-800 dark:border-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-200'
                    : 'border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-200'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onToggleFilterGlobal(chip.filterId)}
                  aria-pressed={chip.isGlobal}
                  title={
                    chip.isGlobal
                      ? 'Global filter (applied to all pages) — click to limit to current page'
                      : 'Page filter — click to apply globally to all pages'
                  }
                  aria-label={`Toggle global scope for ${chip.field}: ${chip.displayLabel}`}
                  className={`rounded p-0.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 ${
                    chip.isGlobal
                      ? 'text-indigo-600 hover:bg-indigo-100 dark:text-indigo-300 dark:hover:bg-indigo-900/60'
                      : 'text-blue-400 hover:bg-blue-100 hover:text-blue-700 dark:text-blue-400/70 dark:hover:bg-blue-900/60 dark:hover:text-blue-200'
                  }`}
                >
                  <Globe className="h-3 w-3 shrink-0" />
                </button>
                <span
                  className={
                    chip.isGlobal
                      ? 'text-indigo-600 dark:text-indigo-300'
                      : 'text-blue-600 dark:text-blue-400'
                  }
                >
                  {chip.field}:
                </span>
                <span className="max-w-[180px] truncate">{chip.displayLabel}</span>
                <button
                  type="button"
                  onClick={() => onRemoveFilterValue(chip.filterId, chip.rawValue)}
                  title={`Remove filter ${chip.field}: ${chip.displayLabel}`}
                  aria-label={`Remove filter ${chip.field}: ${chip.displayLabel}`}
                  className="rounded p-0.5 transition-colors hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-offset-1 dark:hover:bg-white/10"
                >
                  <X className="h-3 w-3 shrink-0" />
                </button>
              </span>
            ))}

            <button
              type="button"
              role="switch"
              aria-checked={allGlobal}
              onClick={() => onToggleAllGlobal(!allGlobal)}
              title={
                allGlobal
                  ? 'Active filters apply globally to all pages'
                  : 'Apply active filters globally across all report pages'
              }
              className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                allGlobal
                  ? 'border-indigo-500 bg-indigo-600 text-white hover:bg-indigo-700 dark:border-indigo-500 dark:bg-indigo-600 dark:hover:bg-indigo-500'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              <Globe className="h-3 w-3 shrink-0" />
              <span>Global</span>
            </button>

            <button
              type="button"
              onClick={onClearAll}
              className="rounded-md px-2 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              Clear all
            </button>
          </>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {totalRows > 0 && (
          <span className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {filteredRowsCount === totalRows
              ? `${totalRows.toLocaleString()} rows`
              : `${filteredRowsCount.toLocaleString()} of ${totalRows.toLocaleString()} rows`}
          </span>
        )}
        {onToggleHighlightOnClick && (
          <button
            type="button"
            role="switch"
            aria-checked={highlightOnClick}
            onClick={onToggleHighlightOnClick}
            title={
              highlightOnClick
                ? 'Highlight on click enabled — clicking a chart data point filters compatible visuals on this page'
                : 'Highlight on click disabled — click to enable chart click cross-filtering'
            }
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
              highlightOnClick
                ? 'border-blue-300 bg-blue-50 text-blue-700 hover:bg-blue-100 dark:border-blue-700 dark:bg-blue-950/60 dark:text-blue-300 dark:hover:bg-blue-900/60'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
            }`}
          >
            <MousePointerClick className="h-3.5 w-3.5 shrink-0" />
            <span>Highlight on click</span>
          </button>
        )}
        <button
          type="button"
          onClick={onOpenSnapshots}
          aria-label={`Snapshot bookmarks (${snapshotsCount})`}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium whitespace-nowrap text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          <Bookmark className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
          <span>Snapshots{snapshotsCount > 0 ? ` (${snapshotsCount})` : ''}</span>
        </button>
        <button
          type="button"
          onClick={onRunTrendAnalysis}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium whitespace-nowrap text-blue-700 transition-colors hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300 dark:hover:bg-blue-900/60"
        >
          <TrendingUp className="h-3.5 w-3.5" />
          Trend analysis
        </button>
      </div>
    </div>
  );
}
