import {
  Ban,
  Bookmark,
  Calendar,
  Check,
  ChevronDown,
  Filter,
  Globe,
  MousePointerClick,
  Search,
  SlidersHorizontal,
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
import {
  computeNumericColumnRange,
  extractCategoricalValueCounts,
  getDateBucket,
} from '../utils/aggregator';
import {
  RELATIVE_DATE_PRESETS,
  findDateBoundsIso,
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
  onApplyCustomDateRangeFilter: (
    field: string,
    range: { start: string; end: string } | null
  ) => void;
  onApplyNumericRangeFilter: (
    field: string,
    range: { min: number; max: number } | null
  ) => void;
  onRemoveFilterValue: (filterId: string, value: string) => void;
  onToggleFilterGlobal: (filterId: string) => void;
  onToggleFilterExclude?: (filterId: string) => void;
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
  onApplyCustomDateRangeFilter,
  onApplyNumericRangeFilter,
  onRemoveFilterValue,
  onToggleFilterGlobal,
  onToggleFilterExclude,
  onToggleAllGlobal,
  onToggleHighlightOnClick,
  onClearAll,
  onOpenSnapshots,
  onRunTrendAnalysis,
}: FilterBarProps) {
  const filterableColumns = useMemo(() => {
    const categoricalNoDate = columns.filter(
      (c) => !isNumericColumnType(c.type) && c.type !== 'date' && c.type !== 'id'
    );
    if (categoricalNoDate.length > 0) {
      const others = columns.filter((c) => !categoricalNoDate.includes(c) && !isNumericColumnType(c.type));
      return [...categoricalNoDate, ...others];
    }
    const categorical = columns.filter((c) => !isNumericColumnType(c.type));
    return categorical.length > 0 ? categorical : columns;
  }, [columns]);

  const dateColumns = useMemo(
    () => columns.filter((c) => c.type === 'date'),
    [columns]
  );

  const numericColumns = useMemo(
    () => columns.filter((c) => isNumericColumnType(c.type)),
    [columns]
  );

  const [selectedField, setSelectedField] = useState<string>(
    filterableColumns[0]?.name ?? ''
  );
  const [selectedDateField, setSelectedDateField] = useState<string>(
    dateColumns[0]?.name ?? ''
  );
  const [selectedNumericField, setSelectedNumericField] = useState<string>(
    numericColumns[0]?.name ?? ''
  );
  const [anchorMode, setAnchorMode] = useState<'today' | 'dataset_latest'>('today');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [dateMenuOpen, setDateMenuOpen] = useState(false);
  const [numericMenuOpen, setNumericMenuOpen] = useState(false);

  const searchContainerRef = useRef<HTMLDivElement>(null);
  const dateMenuRef = useRef<HTMLDivElement>(null);
  const numericMenuRef = useRef<HTMLDivElement>(null);

  const effectiveField = filterableColumns.some((c) => c.name === selectedField)
    ? selectedField
    : (filterableColumns[0]?.name ?? '');

  const effectiveDateField = dateColumns.some((c) => c.name === selectedDateField)
    ? selectedDateField
    : (dateColumns[0]?.name ?? '');

  const effectiveNumericField = numericColumns.some((c) => c.name === selectedNumericField)
    ? selectedNumericField
    : (numericColumns[0]?.name ?? '');

  const dateBounds = useMemo(
    () => (effectiveDateField ? findDateBoundsIso(rows, effectiveDateField) : null),
    [rows, effectiveDateField]
  );
  const latestDatasetDateIso = dateBounds?.maxIso ?? null;

  const numericBounds = useMemo(
    () => (effectiveNumericField ? computeNumericColumnRange(rows, effectiveNumericField) : null),
    [rows, effectiveNumericField]
  );

  const activeRelativeFilter = useMemo(
    () =>
      filters.find(
        (f) => f.field === effectiveDateField && Boolean(f.relativePreset)
      ) ?? null,
    [filters, effectiveDateField]
  );

  const activeCustomDateFilter = useMemo(
    () =>
      filters.find(
        (f) => f.field === effectiveDateField && Boolean(f.dateRange)
      ) ?? null,
    [filters, effectiveDateField]
  );

  const activeNumericFilter = useMemo(
    () =>
      filters.find(
        (f) => f.field === effectiveNumericField && Boolean(f.numericRange)
      ) ?? null,
    [filters, effectiveNumericField]
  );

  const [draftDateStart, setDraftDateStart] = useState('');
  const [draftDateEnd, setDraftDateEnd] = useState('');
  const [draftNumMin, setDraftNumMin] = useState<number>(0);
  const [draftNumMax, setDraftNumMax] = useState<number>(100);

  useEffect(() => {
    if (!dateMenuOpen) return;
    setDraftDateStart(
      activeCustomDateFilter?.dateRange?.start ?? dateBounds?.minIso ?? ''
    );
    setDraftDateEnd(
      activeCustomDateFilter?.dateRange?.end ?? dateBounds?.maxIso ?? ''
    );
  }, [dateMenuOpen, effectiveDateField, activeCustomDateFilter, dateBounds]);

  useEffect(() => {
    if (!numericMenuOpen || !numericBounds) return;
    setDraftNumMin(
      activeNumericFilter?.numericRange?.min ?? numericBounds.min
    );
    setDraftNumMax(
      activeNumericFilter?.numericRange?.max ?? numericBounds.max
    );
  }, [numericMenuOpen, effectiveNumericField, activeNumericFilter, numericBounds]);

  useEffect(() => {
    if (!searchOpen && !dateMenuOpen && !numericMenuOpen) return;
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
      if (
        numericMenuOpen &&
        numericMenuRef.current &&
        !numericMenuRef.current.contains(e.target as Node)
      ) {
        setNumericMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSearchOpen(false);
        setDateMenuOpen(false);
        setNumericMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [searchOpen, dateMenuOpen, numericMenuOpen]);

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
    const isExcluded = Boolean(filter.exclude);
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
          isExcluded,
        },
      ];
    }
    if (filter.dateRange) {
      return [
        {
          key: `${filter.id}__daterange`,
          filterId: filter.id,
          field: filter.field,
          rawValue: '__daterange__',
          displayLabel: `${filter.dateRange.start || '…'} → ${filter.dateRange.end || '…'}`,
          isGlobal: Boolean(filter.isGlobal),
          isExcluded,
        },
      ];
    }
    if (filter.numericRange) {
      return [
        {
          key: `${filter.id}__numrange`,
          filterId: filter.id,
          field: filter.field,
          rawValue: '__numrange__',
          displayLabel: `${filter.numericRange.min.toLocaleString()} – ${filter.numericRange.max.toLocaleString()}`,
          isGlobal: Boolean(filter.isGlobal),
          isExcluded,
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
        isExcluded,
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
          <div className="relative flex min-w-0 max-w-full items-center" ref={searchContainerRef}>
            <div className="flex min-w-0 max-w-full items-center overflow-hidden rounded-md border border-slate-200 bg-slate-50 focus-within:border-blue-500 focus-within:bg-white dark:border-slate-700 dark:bg-slate-800 dark:focus-within:bg-slate-900">
              {filterableColumns.length > 1 && (
                <select
                  value={effectiveField}
                  onChange={(e) => {
                    setSelectedField(e.target.value);
                    setSearchQuery('');
                  }}
                  aria-label="Filter categorical field"
                  className="max-w-[110px] shrink-0 truncate border-r border-slate-200 bg-transparent py-1 pr-1.5 pl-2 text-xs font-medium text-slate-700 focus:outline-none dark:border-slate-700 dark:text-slate-200"
                >
                  {filterableColumns.map((col) => (
                    <option key={col.id} value={col.name} className="dark:bg-slate-900">
                      {col.name}
                    </option>
                  ))}
                </select>
              )}
              <div className="relative flex min-w-0 items-center">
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
                  className="w-28 min-w-0 bg-transparent py-1 pr-2 pl-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none sm:w-40 dark:text-slate-100"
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

        {/* Date preset & custom date range picker */}
        {dateColumns.length > 0 && (
          <div className="relative" ref={dateMenuRef}>
            <button
              type="button"
              onClick={() => setDateMenuOpen((prev) => !prev)}
              aria-expanded={dateMenuOpen}
              aria-haspopup="menu"
              aria-label="Date range filter"
              className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-medium transition-colors ${
                activeRelativeFilter || activeCustomDateFilter
                  ? 'border-blue-400 bg-blue-50 text-blue-800 dark:border-blue-700 dark:bg-blue-950/60 dark:text-blue-200'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              <Calendar className="h-3.5 w-3.5 shrink-0" />
              <span>
                {activeRelativeFilter?.relativePreset
                  ? getRelativeDatePresetLabel(activeRelativeFilter.relativePreset)
                  : activeCustomDateFilter?.dateRange
                    ? `${activeCustomDateFilter.dateRange.start || '…'} → ${activeCustomDateFilter.dateRange.end || '…'}`
                    : 'Date range'}
              </span>
              <ChevronDown className="h-3 w-3 opacity-70" />
            </button>

            {dateMenuOpen && (
              <div
                role="menu"
                aria-label="Date filters"
                className="absolute top-full left-0 z-40 mt-1.5 w-76 rounded-lg border border-slate-200 bg-white p-2.5 shadow-lg dark:border-slate-700 dark:bg-slate-900"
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

                <div className="mt-2.5 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                      Custom date range
                    </span>
                    {dateBounds && (
                      <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                        {dateBounds.minIso}..{dateBounds.maxIso}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="block">
                      <span className="mb-0.5 block text-[10px] text-slate-500 dark:text-slate-400">
                        From
                      </span>
                      <input
                        type="date"
                        aria-label="Custom start date"
                        value={draftDateStart}
                        onChange={(e) => setDraftDateStart(e.target.value)}
                        className="w-full rounded border border-slate-200 bg-slate-50 px-1.5 py-1 text-[11px] text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-0.5 block text-[10px] text-slate-500 dark:text-slate-400">
                        To
                      </span>
                      <input
                        type="date"
                        aria-label="Custom end date"
                        value={draftDateEnd}
                        onChange={(e) => setDraftDateEnd(e.target.value)}
                        className="w-full rounded border border-slate-200 bg-slate-50 px-1.5 py-1 text-[11px] text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                    </label>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-1.5">
                    {activeCustomDateFilter ? (
                      <button
                        type="button"
                        onClick={() => {
                          onApplyCustomDateRangeFilter(effectiveDateField, null);
                          setDateMenuOpen(false);
                        }}
                        className="rounded px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        Clear dates
                      </button>
                    ) : (
                      <span />
                    )}
                    <button
                      type="button"
                      disabled={!draftDateStart && !draftDateEnd}
                      onClick={() => {
                        onApplyCustomDateRangeFilter(effectiveDateField, {
                          start: draftDateStart,
                          end: draftDateEnd,
                        });
                        setDateMenuOpen(false);
                      }}
                      className="rounded bg-blue-600 px-2.5 py-1 text-[11px] font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-40"
                    >
                      Apply dates
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Numeric range slider popover */}
        {numericColumns.length > 0 && (
          <div className="relative" ref={numericMenuRef}>
            <button
              type="button"
              onClick={() => setNumericMenuOpen((prev) => !prev)}
              aria-expanded={numericMenuOpen}
              aria-haspopup="dialog"
              aria-label="Numeric range filter"
              className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-medium transition-colors ${
                activeNumericFilter
                  ? 'border-blue-400 bg-blue-50 text-blue-800 dark:border-blue-700 dark:bg-blue-950/60 dark:text-blue-200'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
              <span>
                {activeNumericFilter?.numericRange
                  ? `${activeNumericFilter.field}: ${activeNumericFilter.numericRange.min.toLocaleString()}–${activeNumericFilter.numericRange.max.toLocaleString()}`
                  : 'Numeric range'}
              </span>
              <ChevronDown className="h-3 w-3 opacity-70" />
            </button>

            {numericMenuOpen && (
              <div
                role="dialog"
                aria-label="Numeric range slider"
                className="absolute top-full left-0 z-40 mt-1.5 w-76 rounded-lg border border-slate-200 bg-white p-3 shadow-lg dark:border-slate-700 dark:bg-slate-900"
              >
                <div className="mb-2">
                  <label className="mb-1 block text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                    Numeric field
                  </label>
                  <select
                    value={effectiveNumericField}
                    onChange={(e) => setSelectedNumericField(e.target.value)}
                    aria-label="Numeric range field"
                    className="w-full rounded border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    {numericColumns.map((col) => (
                      <option key={col.id} value={col.name}>
                        {col.name}
                      </option>
                    ))}
                  </select>
                </div>

                {!numericBounds ? (
                  <p className="py-2 text-xs text-slate-500 dark:text-slate-400">
                    No numeric values found in {effectiveNumericField}.
                  </p>
                ) : (
                  <>
                    <div className="mb-2 flex items-center justify-between text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                      <span>Min: {numericBounds.min.toLocaleString()}</span>
                      <span>Max: {numericBounds.max.toLocaleString()}</span>
                    </div>

                    {numericBounds.max > numericBounds.min && (
                      <div className="relative my-3 h-5">
                        {(() => {
                          const span = numericBounds.max - numericBounds.min;
                          const clampedMin = Math.max(
                            numericBounds.min,
                            Math.min(draftNumMin, draftNumMax)
                          );
                          const clampedMax = Math.min(
                            numericBounds.max,
                            Math.max(draftNumMin, draftNumMax)
                          );
                          const leftPct = ((clampedMin - numericBounds.min) / span) * 100;
                          const rightPct = ((clampedMax - numericBounds.min) / span) * 100;
                          return (
                            <>
                              <div className="absolute top-1/2 right-0 left-0 h-1.5 -translate-y-1/2 rounded-full bg-slate-200 dark:bg-slate-700" />
                              <div
                                className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-blue-600 dark:bg-blue-500"
                                style={{
                                  left: `${leftPct}%`,
                                  width: `${Math.max(0, rightPct - leftPct)}%`,
                                }}
                              />
                              <input
                                type="range"
                                aria-label={`Minimum ${effectiveNumericField}`}
                                min={numericBounds.min}
                                max={numericBounds.max}
                                step={numericBounds.step}
                                value={clampedMin}
                                onChange={(e) => {
                                  const next = Math.min(Number(e.target.value), clampedMax);
                                  setDraftNumMin(next);
                                }}
                                className="pointer-events-none absolute inset-0 h-5 w-full appearance-none bg-transparent [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:bg-blue-600 [&::-webkit-slider-thumb]:shadow"
                              />
                              <input
                                type="range"
                                aria-label={`Maximum ${effectiveNumericField}`}
                                min={numericBounds.min}
                                max={numericBounds.max}
                                step={numericBounds.step}
                                value={clampedMax}
                                onChange={(e) => {
                                  const next = Math.max(Number(e.target.value), clampedMin);
                                  setDraftNumMax(next);
                                }}
                                className="pointer-events-none absolute inset-0 h-5 w-full appearance-none bg-transparent [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:bg-blue-600 [&::-webkit-slider-thumb]:shadow"
                              />
                            </>
                          );
                        })()}
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2">
                      <label className="block">
                        <span className="mb-0.5 block text-[10px] text-slate-500 dark:text-slate-400">
                          From
                        </span>
                        <input
                          type="number"
                          aria-label="Numeric range minimum"
                          step="any"
                          value={draftNumMin}
                          onChange={(e) => setDraftNumMin(Number(e.target.value))}
                          className="w-full rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-xs text-slate-800 tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      </label>
                      <label className="block">
                        <span className="mb-0.5 block text-[10px] text-slate-500 dark:text-slate-400">
                          To
                        </span>
                        <input
                          type="number"
                          aria-label="Numeric range maximum"
                          step="any"
                          value={draftNumMax}
                          onChange={(e) => setDraftNumMax(Number(e.target.value))}
                          className="w-full rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-xs text-slate-800 tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      </label>
                    </div>

                    <div className="mt-2.5 flex items-center justify-between gap-2">
                      {activeNumericFilter ? (
                        <button
                          type="button"
                          onClick={() => {
                            onApplyNumericRangeFilter(effectiveNumericField, null);
                            setNumericMenuOpen(false);
                          }}
                          className="rounded px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          Clear
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setDraftNumMin(numericBounds.min);
                            setDraftNumMax(numericBounds.max);
                          }}
                          className="rounded px-2 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                        >
                          Reset
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={!Number.isFinite(draftNumMin) || !Number.isFinite(draftNumMax)}
                        onClick={() => {
                          const lo = Math.min(draftNumMin, draftNumMax);
                          const hi = Math.max(draftNumMin, draftNumMax);
                          if (
                            Math.abs(lo - numericBounds.min) < 1e-9 &&
                            Math.abs(hi - numericBounds.max) < 1e-9
                          ) {
                            onApplyNumericRangeFilter(effectiveNumericField, null);
                          } else {
                            onApplyNumericRangeFilter(effectiveNumericField, {
                              min: lo,
                              max: hi,
                            });
                          }
                          setNumericMenuOpen(false);
                        }}
                        className="rounded bg-blue-600 px-3 py-1 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-40"
                      >
                        Apply range
                      </button>
                    </div>
                  </>
                )}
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
                  chip.isExcluded
                    ? 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-700 dark:bg-rose-950/60 dark:text-rose-200'
                    : chip.isGlobal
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
                  className={`inline-flex items-center gap-1 rounded px-1 py-0.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 ${
                    chip.isGlobal
                      ? 'bg-indigo-100/80 text-indigo-700 hover:bg-indigo-200/80 dark:bg-indigo-900/60 dark:text-indigo-200 dark:hover:bg-indigo-900'
                      : 'text-blue-400 hover:bg-blue-100 hover:text-blue-700 dark:text-blue-400/70 dark:hover:bg-blue-900/60 dark:hover:text-blue-200'
                  }`}
                >
                  <Globe className="h-3 w-3 shrink-0" />
                  {chip.isGlobal && (
                    <span className="text-[10px] font-semibold">All pages</span>
                  )}
                </button>
                {onToggleFilterExclude && (
                  <button
                    type="button"
                    onClick={() => onToggleFilterExclude(chip.filterId)}
                    aria-pressed={chip.isExcluded}
                    title={
                      chip.isExcluded
                        ? 'Excluding matching rows (NOT) — click to switch to Include'
                        : 'Including matching rows — click to switch to Exclude (NOT)'
                    }
                    aria-label={`Toggle include or exclude for ${chip.field}: ${chip.displayLabel}`}
                    className={`inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[10px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 ${
                      chip.isExcluded
                        ? 'bg-rose-200/70 text-rose-800 hover:bg-rose-200 dark:bg-rose-900/70 dark:text-rose-100'
                        : 'text-slate-400 hover:bg-black/5 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-slate-200'
                    }`}
                  >
                    <Ban className="h-2.5 w-2.5 shrink-0" />
                    {chip.isExcluded && <span>Exclude</span>}
                  </button>
                )}
                <span
                  className={
                    chip.isExcluded
                      ? 'text-rose-700 dark:text-rose-300'
                      : chip.isGlobal
                        ? 'text-indigo-600 dark:text-indigo-300'
                        : 'text-blue-600 dark:text-blue-400'
                  }
                >
                  {chip.field} {chip.isExcluded ? '≠' : ':'}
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
                  ? 'Active filters apply globally to all pages — click to limit to current page'
                  : 'Apply active filters globally across all report pages'
              }
              className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                allGlobal
                  ? 'border-indigo-500 bg-indigo-600 text-white hover:bg-indigo-700 dark:border-indigo-500 dark:bg-indigo-600 dark:hover:bg-indigo-500'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              <Globe className="h-3 w-3 shrink-0" />
              <span>{allGlobal ? 'All pages' : 'Global'}</span>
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
