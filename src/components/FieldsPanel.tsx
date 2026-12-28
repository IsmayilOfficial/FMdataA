import { BookOpen, Check, ListFilter, PanelLeftClose, PanelLeftOpen, Pencil, Plus, RotateCcw, Search, Sigma, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { ColumnNumberFormat, ColumnSchema, DataRow, MeasureDef } from '../types/bi';
import { buildDataDictionary } from '../utils/dataDictionary';
import { FieldIcon } from './FieldIcon';

type FieldsPanelTab = 'fields' | 'dictionary';

interface FieldsPanelProps {
  datasetName: string;
  columns: ColumnSchema[];
  measures?: MeasureDef[];
  rows?: DataRow[];
  rowCount: number;
  columnFormats?: Record<string, ColumnNumberFormat>;
  columnDescriptions?: Record<string, string>;
  isReadOnly?: boolean;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
  onUpdateColumnDescription?: (columnName: string, description: string | null) => void;
  onQuickAddField: (column: ColumnSchema) => void;
  onQuickAddMeasure?: (measure: MeasureDef) => void;
  onUploadClick: () => void;
  onLoadSample: () => void;
}

export function FieldsPanel({
  datasetName,
  columns,
  measures = [],
  rows = [],
  rowCount,
  columnFormats = {},
  columnDescriptions = {},
  isReadOnly = false,
  isCollapsed = false,
  onToggleCollapse,
  onUpdateColumnDescription,
  onQuickAddField,
  onQuickAddMeasure,
  onUploadClick,
  onLoadSample,
}: FieldsPanelProps) {
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState<FieldsPanelTab>('fields');
  const [query, setQuery] = useState('');
  const [editingFieldName, setEditingFieldName] = useState<string | null>(null);
  const [draftDescription, setDraftDescription] = useState('');

  const filteredColumns = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return columns;
    return columns.filter((col) => col.name.toLowerCase().includes(q));
  }, [columns, query]);

  const filteredMeasures = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return measures;
    return measures.filter((m) => m.name.toLowerCase().includes(q));
  }, [measures, query]);

  const dictionary = useMemo(() => {
    if (activeTab !== 'dictionary' || columns.length === 0) return null;
    return buildDataDictionary(columns, rows, measures, columnDescriptions, columnFormats);
  }, [activeTab, columns, rows, measures, columnDescriptions, columnFormats]);

  const filteredDictColumns = useMemo(() => {
    if (!dictionary) return [];
    const q = query.trim().toLowerCase();
    if (!q) return dictionary.columns;
    return dictionary.columns.filter(
      (entry) =>
        entry.name.toLowerCase().includes(q) ||
        entry.typeLabel.toLowerCase().includes(q) ||
        entry.description.toLowerCase().includes(q)
    );
  }, [dictionary, query]);

  const filteredDictMeasures = useMemo(() => {
    if (!dictionary) return [];
    const q = query.trim().toLowerCase();
    if (!q) return dictionary.measures;
    return dictionary.measures.filter(
      (entry) =>
        entry.name.toLowerCase().includes(q) ||
        entry.expression.toLowerCase().includes(q) ||
        entry.description.toLowerCase().includes(q)
    );
  }, [dictionary, query]);

  const startEditing = (fieldName: string, currentDescription: string) => {
    setEditingFieldName(fieldName);
    setDraftDescription(currentDescription);
  };

  const cancelEditing = () => {
    setEditingFieldName(null);
    setDraftDescription('');
  };

  const commitEditing = (fieldName: string) => {
    if (onUpdateColumnDescription) {
      const trimmed = draftDescription.trim();
      onUpdateColumnDescription(fieldName, trimmed.length > 0 ? trimmed : null);
    }
    setEditingFieldName(null);
    setDraftDescription('');
  };

  if (isCollapsed) {
    return (
      <aside
        aria-label={t('Data fields (collapsed)', 'Məlumat sahələri (yığılı)')}
        className="flex w-full shrink-0 items-center justify-between border-b border-slate-200 bg-white px-3 py-1.5 md:w-10 md:flex-col md:justify-start md:border-r md:border-b-0 md:px-0 md:py-3 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center gap-2 md:flex-col md:gap-0">
          <button
            type="button"
            onClick={onToggleCollapse}
            title={t('Expand Fields panel', 'Sahələr panelini aç')}
            aria-label={t('Expand Fields panel', 'Sahələr panelini aç')}
            className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
          <span
            className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase md:mt-4 md:[writing-mode:vertical-rl] dark:text-slate-500"
          >
            {t('Fields', 'Sahələr')}
          </span>
        </div>
        {columns.length > 0 && (
          <span className="text-[11px] text-slate-400 tabular-nums md:hidden dark:text-slate-500">
            {columns.length + measures.length}
          </span>
        )}
      </aside>
    );
  }

  return (
    <aside
      aria-label="Data fields"
      className="flex max-h-56 w-full shrink-0 flex-col border-b border-slate-200 bg-white md:max-h-none md:w-52 md:border-r md:border-b-0 xl:w-60 dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t('Fields', 'Sahələr')}
          </h2>
          <div className="flex items-center gap-1.5">
            {columns.length > 0 && (
              <span className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
                {columns.length + measures.length}
              </span>
            )}
            {onToggleCollapse && (
              <button
                type="button"
                onClick={onToggleCollapse}
                title={t('Collapse Fields panel', 'Sahələr panelini yığ')}
                aria-label={t('Collapse Fields panel', 'Sahələr panelini yığ')}
                className="rounded p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <PanelLeftClose className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
        {columns.length > 0 ? (
          <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400" title={datasetName}>
            {datasetName} · <span className="tabular-nums">{rowCount.toLocaleString()}</span> rows
          </p>
        ) : (
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            No data loaded yet
          </p>
        )}

        {columns.length > 0 && (
          <div
            role="tablist"
            aria-label="Fields panel view"
            className="mt-2.5 grid grid-cols-2 gap-1 rounded-md bg-slate-100 p-0.5 dark:bg-slate-800"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'fields'}
              onClick={() => setActiveTab('fields')}
              className={`flex items-center justify-center gap-1 rounded px-2 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                activeTab === 'fields'
                  ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <ListFilter className="h-3 w-3 shrink-0" />
              <span>Fields</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'dictionary'}
              onClick={() => setActiveTab('dictionary')}
              className={`flex items-center justify-center gap-1 rounded px-2 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                activeTab === 'dictionary'
                  ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <BookOpen className="h-3 w-3 shrink-0" />
              <span>Dictionary</span>
            </button>
          </div>
        )}
      </div>

      {columns.length > 0 ? (
        <>
          <div className="border-b border-slate-200 px-3 py-2.5 dark:border-slate-800">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={activeTab === 'dictionary' ? 'Search metadata & descriptions' : 'Find a field'}
                aria-label={activeTab === 'dictionary' ? 'Search data dictionary' : 'Find a field'}
                className="w-full rounded-md border border-slate-200 bg-slate-50 py-1.5 pr-2.5 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-400 dark:focus:bg-slate-800"
              />
            </div>
          </div>

          {activeTab === 'fields' ? (
            <div role="tabpanel" aria-label="Fields list" className="scrollbar-thin flex-1 overflow-y-auto px-2 py-2">
              {filteredColumns.length === 0 && filteredMeasures.length === 0 ? (
                <p className="px-2 py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                  No fields match “{query}”.
                </p>
              ) : (
                <div className="space-y-3">
                  {filteredMeasures.length > 0 && (
                    <div>
                      <div className="px-2.5 pb-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase dark:text-slate-500">
                        Measures
                      </div>
                      <ul className="space-y-0.5" role="list">
                        {filteredMeasures.map((m) => (
                          <li key={m.id}>
                            <button
                              type="button"
                              onClick={() => onQuickAddMeasure?.(m)}
                              title={`Add a visual using measure ${m.name}`}
                              className="group flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-xs font-medium text-blue-700 transition-colors hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-950/50"
                            >
                              <span className="flex min-w-0 items-center gap-2">
                                <Sigma className="h-3.5 w-3.5 shrink-0" />
                                <span className="truncate">{m.name}</span>
                              </span>
                              <span className="flex shrink-0 items-center gap-1.5">
                                <span className="font-mono text-[10px] font-normal opacity-75">
                                  calc
                                </span>
                                <Plus className="h-3.5 w-3.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {filteredColumns.length > 0 && (
                    <ul className="space-y-0.5" role="list">
                      {filteredColumns.map((col) => (
                        <li key={col.id}>
                          <button
                            type="button"
                            onClick={() => onQuickAddField(col)}
                            title={`Add a visual using ${col.name}`}
                            className="group flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                          >
                            <span className="flex min-w-0 items-center gap-2">
                              <FieldIcon type={col.type} />
                              <span className="truncate">{col.name}</span>
                            </span>
                            <span className="flex shrink-0 items-center gap-1.5">
                              <span className="text-[11px] font-normal text-slate-400 capitalize dark:text-slate-500">
                                {col.isCalculated ? 'fx' : col.type}
                              </span>
                              <Plus className="h-3.5 w-3.5 text-slate-400 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 dark:text-slate-500" />
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div
              role="tabpanel"
              aria-label="Data Dictionary"
              className="scrollbar-thin flex-1 overflow-y-auto px-2.5 py-2.5"
            >
              {dictionary && (
                <div className="mb-2.5 flex items-center justify-between rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[10px] text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                  <span>
                    <strong className="font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                      {dictionary.columns.length}
                    </strong>{' '}
                    {dictionary.columns.length === 1 ? 'column' : 'columns'}
                    {dictionary.measures.length > 0 && ` · ${dictionary.measures.length} meas`}
                  </span>
                  <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                    {dictionary.overallCompletenessPct}% filled
                  </span>
                </div>
              )}

              {filteredDictColumns.length === 0 && filteredDictMeasures.length === 0 ? (
                <p className="px-2 py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                  No dictionary entries match “{query}”.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {filteredDictMeasures.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="px-0.5 text-[10px] font-semibold tracking-wider text-slate-400 uppercase dark:text-slate-500">
                        Measures ({filteredDictMeasures.length})
                      </div>
                      {filteredDictMeasures.map((m) => {
                        const isEditing = editingFieldName === m.name;
                        const sourceMeasure = measures.find((item) => item.id === m.id);
                        return (
                          <div
                            key={m.id}
                            className="rounded-md border border-blue-200/80 bg-blue-50/40 p-2 dark:border-blue-900/60 dark:bg-blue-950/20"
                          >
                            <div className="flex items-start justify-between gap-1.5">
                              <div className="flex min-w-0 items-center gap-1.5">
                                <Sigma className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
                                <span
                                  className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100"
                                  title={m.name}
                                >
                                  {m.name}
                                </span>
                              </div>
                              <div className="flex shrink-0 items-center gap-1">
                                <span className="rounded bg-blue-100 px-1.5 py-0.5 font-mono text-[9px] font-medium text-blue-700 dark:bg-blue-900/60 dark:text-blue-300">
                                  Measure
                                </span>
                                {sourceMeasure && onQuickAddMeasure && (
                                  <button
                                    type="button"
                                    onClick={() => onQuickAddMeasure(sourceMeasure)}
                                    title={`Add visual using ${m.name}`}
                                    aria-label={`Add visual using ${m.name}`}
                                    className="rounded p-0.5 text-slate-400 hover:bg-white hover:text-blue-600 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                                  >
                                    <Plus className="h-3 w-3" />
                                  </button>
                                )}
                              </div>
                            </div>

                            <p
                              className="mt-1 truncate rounded bg-white/80 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-slate-900/60 dark:text-slate-300"
                              title={m.expression}
                            >
                              {m.expression}
                            </p>

                            {isEditing ? (
                              <div className="mt-1.5 space-y-1">
                                <textarea
                                  rows={2}
                                  value={draftDescription}
                                  onChange={(e) => setDraftDescription(e.target.value)}
                                  aria-label={`Description for ${m.name}`}
                                  placeholder="Enter measure description..."
                                  className="w-full rounded border border-blue-400 bg-white px-1.5 py-1 text-[11px] text-slate-900 focus:outline-none dark:border-blue-500 dark:bg-slate-900 dark:text-slate-100"
                                />
                                <div className="flex items-center justify-end gap-1">
                                  {m.hasCustomDescription && onUpdateColumnDescription && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onUpdateColumnDescription(m.name, null);
                                        cancelEditing();
                                      }}
                                      title="Reset to default description"
                                      className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] text-slate-500 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:bg-slate-700"
                                    >
                                      <RotateCcw className="h-2.5 w-2.5" />
                                      Reset
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={cancelEditing}
                                    className="rounded p-1 text-slate-500 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:bg-slate-700"
                                    aria-label="Cancel description edit"
                                  >
                                    <X className="h-3 w-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => commitEditing(m.name)}
                                    className="rounded bg-blue-600 p-1 text-white hover:bg-blue-700"
                                    aria-label="Save description"
                                  >
                                    <Check className="h-3 w-3" />
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div className="mt-1.5 flex items-start justify-between gap-1">
                                <p className="text-[11px] leading-snug text-slate-600 dark:text-slate-300">
                                  {m.description}
                                </p>
                                {!isReadOnly && onUpdateColumnDescription && (
                                  <button
                                    type="button"
                                    onClick={() => startEditing(m.name, m.description)}
                                    aria-label={`Edit description for ${m.name}`}
                                    title="Edit description"
                                    className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-white hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                                  >
                                    <Pencil className="h-2.5 w-2.5" />
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {filteredDictColumns.length > 0 && (
                    <div className="space-y-1.5">
                      {filteredDictMeasures.length > 0 && (
                        <div className="px-0.5 text-[10px] font-semibold tracking-wider text-slate-400 uppercase dark:text-slate-500">
                          Columns ({filteredDictColumns.length})
                        </div>
                      )}
                      {filteredDictColumns.map((entry) => {
                        const isEditing = editingFieldName === entry.name;
                        const sourceCol = columns.find((c) => c.id === entry.id);
                        return (
                          <div
                            key={entry.id}
                            className="rounded-md border border-slate-200 bg-white p-2 shadow-2xs dark:border-slate-800 dark:bg-slate-900/60"
                          >
                            <div className="flex items-start justify-between gap-1.5">
                              <div className="flex min-w-0 items-center gap-1.5">
                                <FieldIcon type={entry.type} />
                                <span
                                  className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100"
                                  title={entry.name}
                                >
                                  {entry.name}
                                </span>
                              </div>
                              <div className="flex shrink-0 items-center gap-1">
                                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                  {entry.typeLabel}
                                </span>
                                {sourceCol && (
                                  <button
                                    type="button"
                                    onClick={() => onQuickAddField(sourceCol)}
                                    title={`Add visual using ${entry.name}`}
                                    aria-label={`Add visual using ${entry.name}`}
                                    className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-blue-600 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                                  >
                                    <Plus className="h-3 w-3" />
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                              <span>{entry.distinctCount.toLocaleString()} unique</span>
                              <span>·</span>
                              <span
                                className={
                                  entry.missingCount > 0
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : undefined
                                }
                              >
                                {entry.completenessPct}% filled
                                {entry.missingCount > 0
                                  ? ` (${entry.missingCount} null)`
                                  : ''}
                              </span>
                            </div>

                            {entry.minMaxLabel && (
                              <p className="mt-0.5 truncate font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                                Range: {entry.minMaxLabel}
                              </p>
                            )}

                            {entry.sampleValues.length > 0 && (
                              <p
                                className="mt-0.5 truncate text-[10px] text-slate-400 dark:text-slate-500"
                                title={entry.sampleValues.join(', ')}
                              >
                                Samples: {entry.sampleValues.join(', ')}
                              </p>
                            )}

                            {entry.expression && (
                              <p
                                className="mt-1 truncate rounded bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                                title={entry.expression}
                              >
                                fx: {entry.expression}
                              </p>
                            )}

                            {isEditing ? (
                              <div className="mt-1.5 space-y-1">
                                <textarea
                                  rows={2}
                                  value={draftDescription}
                                  onChange={(e) => setDraftDescription(e.target.value)}
                                  aria-label={`Description for ${entry.name}`}
                                  placeholder="Enter column description..."
                                  className="w-full rounded border border-blue-400 bg-white px-1.5 py-1 text-[11px] text-slate-900 focus:outline-none dark:border-blue-500 dark:bg-slate-900 dark:text-slate-100"
                                />
                                <div className="flex items-center justify-end gap-1">
                                  {entry.hasCustomDescription && onUpdateColumnDescription && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onUpdateColumnDescription(entry.name, null);
                                        cancelEditing();
                                      }}
                                      title="Reset to default description"
                                      className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                                    >
                                      <RotateCcw className="h-2.5 w-2.5" />
                                      Reset
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={cancelEditing}
                                    className="rounded p-1 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                                    aria-label="Cancel description edit"
                                  >
                                    <X className="h-3 w-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => commitEditing(entry.name)}
                                    className="rounded bg-blue-600 p-1 text-white hover:bg-blue-700"
                                    aria-label="Save description"
                                  >
                                    <Check className="h-3 w-3" />
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div className="mt-1.5 flex items-start justify-between gap-1 border-t border-slate-100 pt-1.5 dark:border-slate-800">
                                <p className="text-[11px] leading-snug text-slate-600 dark:text-slate-300">
                                  {entry.description}
                                </p>
                                {!isReadOnly && onUpdateColumnDescription && (
                                  <button
                                    type="button"
                                    onClick={() => startEditing(entry.name, entry.description)}
                                    aria-label={`Edit description for ${entry.name}`}
                                    title="Edit description"
                                    className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                                  >
                                    <Pencil className="h-2.5 w-2.5" />
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center px-4 py-8 text-center">
          <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Upload a CSV or Excel file to see your fields here.
          </p>
          <div className="mt-4 flex w-full flex-col gap-2">
            <button
              type="button"
              onClick={onUploadClick}
              className="w-full rounded-md bg-blue-600 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700"
            >
              Upload file
            </button>
            <button
              type="button"
              onClick={onLoadSample}
              className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Load sample data
            </button>
          </div>
        </div>
      )}
    </aside>
  );
}
