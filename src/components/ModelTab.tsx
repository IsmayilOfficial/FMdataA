import {
  AlertCircle,
  Calculator,
  CheckCircle2,
  FunctionSquare,
  GitBranch,
  Link2,
  Merge,
  Pencil,
  Plus,
  Sigma,
  Table2,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  CalculatedColumnDef,
  ColumnSchema,
  ColumnType,
  DataRow,
  DatasetRelationship,
  JoinType,
  MeasureDef,
} from '../types/bi';
import { analyzeRelationship } from '../utils/dataModeling';
import {
  ExpressionMode,
  evaluateMeasureNode,
  evaluateRowNode,
  validateExpression,
} from '../utils/expressionParser';
import { FieldIcon } from './FieldIcon';
import { JoinMergeModal, ModelDatasetOption } from './JoinMergeModal';
import { ModelDiagram } from './ModelDiagram';

export interface ModelPageEntry extends ModelDatasetOption {
  calculatedColumns: CalculatedColumnDef[];
  measures: MeasureDef[];
}

interface ModelTabProps {
  datasets: ModelPageEntry[];
  activePageId: string;
  relationships: DatasetRelationship[];
  onAddRelationship: (rel: Omit<DatasetRelationship, 'id'>) => void;
  onRemoveRelationship: (id: string) => void;
  onSaveCalculatedColumn: (
    pageId: string,
    col: Omit<CalculatedColumnDef, 'id'>,
    editingId?: string
  ) => void;
  onDeleteCalculatedColumn: (pageId: string, id: string) => void;
  onSaveMeasure: (
    pageId: string,
    measure: Omit<MeasureDef, 'id'>,
    editingId?: string
  ) => void;
  onDeleteMeasure: (pageId: string, id: string) => void;
  onExecuteJoin: (params: {
    leftPageId: string;
    rightPageId: string;
    joinType: JoinType;
    leftKey: string;
    rightKey: string;
    outputMode: 'new_page' | 'update_left';
    outputName: string;
  }) => void;
  onUploadClick: () => void;
  onLoadSample: () => void;
}

const COLUMN_SNIPPETS: Array<{ label: string; insert: string }> = [
  { label: 'IF', insert: 'IF([Column] > 0, [Column], 0)' },
  { label: 'DIVIDE', insert: 'DIVIDE([Numerator], [Denominator], 0)' },
  { label: 'YEAR', insert: 'YEAR([Date])' },
  { label: 'MONTH', insert: 'MONTH([Date])' },
];

const MEASURE_SNIPPETS: Array<{ label: string; insert: string }> = [
  { label: 'SUM', insert: 'SUM([Column])' },
  { label: 'AVG', insert: 'AVG([Column])' },
  { label: 'COUNT', insert: 'COUNT(*)' },
  { label: 'DISTINCTCOUNT', insert: 'DISTINCTCOUNT([Column])' },
  { label: 'DIVIDE', insert: 'DIVIDE(SUM([A]), SUM([B]), 0)' },
  { label: 'IF', insert: 'IF(SUM([A]) > 0, SUM([A]), 0)' },
  { label: 'YTD', insert: 'YTD(SUM([Revenue]))' },
  { label: 'PREVIOUS_PERIOD', insert: 'PREVIOUS_PERIOD(SUM([Revenue]))' },
  { label: 'YOY_PCT', insert: 'YOY_PCT(SUM([Revenue]))' },
];

export function ModelTab({
  datasets,
  activePageId,
  relationships,
  onAddRelationship,
  onRemoveRelationship,
  onSaveCalculatedColumn,
  onDeleteCalculatedColumn,
  onSaveMeasure,
  onDeleteMeasure,
  onExecuteJoin,
  onUploadClick,
  onLoadSample,
}: ModelTabProps) {
  const [showJoinModal, setShowJoinModal] = useState(false);

  // Target dataset for calculated columns & measures
  const [targetPageId, setTargetPageId] = useState(activePageId);
  const resolvedTargetDataset = useMemo(
    () => datasets.find((d) => d.pageId === targetPageId) ?? datasets[0],
    [datasets, targetPageId]
  );

  // Relationship builder state
  const [fromPageIdState, setFromPageIdState] = useState(activePageId);
  const [toPageIdState, setToPageIdState] = useState('');
  const [fromColState, setFromColState] = useState('');
  const [toColState, setToColState] = useState('');

  const resolvedFromDataset = useMemo(
    () => datasets.find((d) => d.pageId === fromPageIdState) ?? datasets[0],
    [datasets, fromPageIdState]
  );
  const resolvedToDataset = useMemo(() => {
    if (toPageIdState && datasets.some((d) => d.pageId === toPageIdState)) {
      return datasets.find((d) => d.pageId === toPageIdState)!;
    }
    return (
      datasets.find((d) => d.pageId !== resolvedFromDataset?.pageId) ??
      datasets[0]
    );
  }, [datasets, toPageIdState, resolvedFromDataset?.pageId]);

  const resolvedFromCol = useMemo(() => {
    if (!resolvedFromDataset) return '';
    if (fromColState && resolvedFromDataset.columns.some((c) => c.name === fromColState)) {
      return fromColState;
    }
    const idCol = resolvedFromDataset.columns.find((c) => c.type === 'id');
    return idCol?.name ?? resolvedFromDataset.columns[0]?.name ?? '';
  }, [resolvedFromDataset, fromColState]);

  const resolvedToCol = useMemo(() => {
    if (!resolvedToDataset) return '';
    if (toColState && resolvedToDataset.columns.some((c) => c.name === toColState)) {
      return toColState;
    }
    if (
      resolvedFromCol &&
      resolvedToDataset.columns.some((c) => c.name === resolvedFromCol)
    ) {
      return resolvedFromCol;
    }
    const idCol = resolvedToDataset.columns.find((c) => c.type === 'id');
    return idCol?.name ?? resolvedToDataset.columns[0]?.name ?? '';
  }, [resolvedToDataset, toColState, resolvedFromCol]);

  const relationshipPreview = useMemo(() => {
    if (!resolvedFromDataset || !resolvedToDataset || !resolvedFromCol || !resolvedToCol) {
      return null;
    }
    return analyzeRelationship(
      resolvedFromDataset.rows,
      resolvedFromCol,
      resolvedToDataset.rows,
      resolvedToCol
    );
  }, [resolvedFromDataset, resolvedToDataset, resolvedFromCol, resolvedToCol]);

  const relationshipExists = useMemo(() => {
    if (!resolvedFromDataset || !resolvedToDataset) return false;
    return relationships.some(
      (r) =>
        r.fromPageId === resolvedFromDataset.pageId &&
        r.fromColumn === resolvedFromCol &&
        r.toPageId === resolvedToDataset.pageId &&
        r.toColumn === resolvedToCol
    );
  }, [
    relationships,
    resolvedFromDataset,
    resolvedToDataset,
    resolvedFromCol,
    resolvedToCol,
  ]);

  // Formula studio state
  const [formulaMode, setFormulaMode] = useState<ExpressionMode>('measure');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formulaName, setFormulaName] = useState('');
  const [formulaExpr, setFormulaExpr] = useState('');
  const [columnTypeOverride, setColumnTypeOverride] = useState<'auto' | ColumnType>('auto');

  const availableSchemaColumns: ColumnSchema[] = useMemo(() => {
    if (!resolvedTargetDataset) return [];
    // When editing an existing calculated column, exclude itself from schema so it cannot self-reference
    if (formulaMode === 'column' && editingId) {
      const targetCalc = resolvedTargetDataset.calculatedColumns.find(
        (c) => c.id === editingId
      );
      if (targetCalc) {
        return resolvedTargetDataset.columns.filter((c) => c.name !== targetCalc.name);
      }
    }
    return resolvedTargetDataset.columns;
  }, [resolvedTargetDataset, formulaMode, editingId]);

  const validation = useMemo(() => {
    if (!formulaExpr.trim()) return null;
    return validateExpression(formulaExpr, {
      mode: formulaMode,
      columns: availableSchemaColumns,
    });
  }, [formulaExpr, formulaMode, availableSchemaColumns]);

  const nameConflictError = useMemo(() => {
    if (!resolvedTargetDataset || !formulaName.trim()) return null;
    const trimmed = formulaName.trim().toLowerCase();
    if (formulaMode === 'column') {
      const conflict = resolvedTargetDataset.columns.find(
        (c) =>
          c.name.toLowerCase() === trimmed &&
          (!editingId || c.id !== editingId)
      );
      if (conflict) {
        return `A column named "${conflict.name}" already exists on this dataset.`;
      }
    } else {
      const conflict = resolvedTargetDataset.measures.find(
        (m) => m.name.toLowerCase() === trimmed && m.id !== editingId
      );
      if (conflict) {
        return `A measure named "${conflict.name}" already exists on this dataset.`;
      }
    }
    return null;
  }, [resolvedTargetDataset, formulaName, formulaMode, editingId]);

  const livePreviewValue = useMemo(() => {
    if (!resolvedTargetDataset || !validation?.valid || !validation.ast) return null;
    if (formulaMode === 'column') {
      const sampleRows: DataRow[] = resolvedTargetDataset.rows.slice(0, 3);
      if (sampleRows.length === 0) return 'No rows to preview';
      const formatted = sampleRows.map((r) => {
        const v = evaluateRowNode(validation.ast!, r);
        return v === null || v === undefined ? '—' : String(v);
      });
      return `Sample rows: ${formatted.join(' · ')}`;
    }
    const evaluated = evaluateMeasureNode(validation.ast, {
      rows: resolvedTargetDataset.rows,
      baselineRows: resolvedTargetDataset.rows,
      columns: availableSchemaColumns,
    });
    if (evaluated === null || evaluated === undefined) return 'Result: —';
    if (typeof evaluated === 'number') {
      return `Dataset result: ${evaluated.toLocaleString(undefined, {
        maximumFractionDigits: 2,
      })}`;
    }
    return `Dataset result: ${String(evaluated)}`;
  }, [resolvedTargetDataset, validation, formulaMode, availableSchemaColumns]);

  const insertTokenIntoFormula = (snippet: string) => {
    setFormulaExpr((prev) => {
      if (!prev.trim()) return snippet;
      const needsSpace = !/[\s(+\-*/,]$/.test(prev);
      return `${prev}${needsSpace ? ' ' : ''}${snippet}`;
    });
  };

  const resetFormulaEditor = () => {
    setEditingId(null);
    setFormulaName('');
    setFormulaExpr('');
    setColumnTypeOverride('auto');
  };

  const handleFormulaSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolvedTargetDataset || !formulaName.trim() || !validation?.valid || nameConflictError) {
      return;
    }

    if (formulaMode === 'column') {
      const finalType: ColumnType =
        columnTypeOverride === 'auto' ? validation.inferredType : columnTypeOverride;
      onSaveCalculatedColumn(
        resolvedTargetDataset.pageId,
        {
          name: formulaName.trim(),
          expression: formulaExpr.trim(),
          type: finalType,
        },
        editingId ?? undefined
      );
    } else {
      onSaveMeasure(
        resolvedTargetDataset.pageId,
        {
          name: formulaName.trim(),
          expression: formulaExpr.trim(),
        },
        editingId ?? undefined
      );
    }
    resetFormulaEditor();
  };

  const handleCreateRelationship = (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !resolvedFromDataset ||
      !resolvedToDataset ||
      !resolvedFromCol ||
      !resolvedToCol ||
      relationshipExists
    ) {
      return;
    }
    if (
      resolvedFromDataset.pageId === resolvedToDataset.pageId &&
      resolvedFromCol === resolvedToCol
    ) {
      return;
    }
    onAddRelationship({
      fromPageId: resolvedFromDataset.pageId,
      fromColumn: resolvedFromCol,
      toPageId: resolvedToDataset.pageId,
      toColumn: resolvedToCol,
      cardinality: 'one-to-many',
    });
  };

  if (datasets.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
        <div className="max-w-md rounded-xl border border-slate-200 bg-white p-8 dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
            <GitBranch className="h-6 w-6" />
          </div>
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            No data model yet
          </h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Upload a CSV or Excel file, or load the sample dataset to define relationships, join tables, and write calculated fields.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onUploadClick}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700"
            >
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
    <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-slate-50 dark:bg-slate-950">
      {/* Model header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Data model & calculations
          </h2>
          <p className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {datasets.length} {datasets.length === 1 ? 'dataset' : 'datasets'} ·{' '}
            {relationships.length}{' '}
            {relationships.length === 1 ? 'relationship' : 'relationships'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowJoinModal(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700"
        >
          <Merge className="h-3.5 w-3.5" />
          Join / Merge datasets
        </button>
      </div>

      <div className="scrollbar-thin flex-1 overflow-y-auto p-5">
        <div className="mx-auto max-w-7xl space-y-5">
          <ModelDiagram
            datasets={datasets}
            relationships={relationships}
            selectedPageId={resolvedTargetDataset?.pageId ?? ''}
            onSelectDataset={setTargetPageId}
            onRemoveRelationship={onRemoveRelationship}
          />
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          {/* Left column: Datasets diagram + Relationships */}
          <div className="space-y-5 xl:col-span-6">
            {/* Page dataset schema cards */}
            <section
              aria-label="Page datasets"
              className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Table2 className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  <h3 className="font-display text-xs font-semibold tracking-wide text-slate-800 uppercase dark:text-slate-200">
                    Page datasets
                  </h3>
                </div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Click a table to edit formulas
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {datasets.map((ds) => {
                  const isTarget = resolvedTargetDataset?.pageId === ds.pageId;
                  return (
                    <div
                      key={ds.pageId}
                      className={`flex flex-col rounded-lg border transition-colors ${
                        isTarget
                          ? 'border-blue-500 bg-blue-50/30 dark:border-blue-500/70 dark:bg-blue-950/20'
                          : 'border-slate-200 bg-slate-50/50 dark:border-slate-800 dark:bg-slate-800/30'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setTargetPageId(ds.pageId);
                          resetFormulaEditor();
                        }}
                        className="flex items-center justify-between border-b border-slate-200 px-3 py-2 text-left dark:border-slate-800"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {ds.pageName}
                          </div>
                          <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                            {ds.datasetName}
                          </div>
                        </div>
                        <span className="shrink-0 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                          {ds.rows.length.toLocaleString()}r
                        </span>
                      </button>

                      <ul className="scrollbar-thin max-h-48 divide-y divide-slate-100 overflow-y-auto px-3 py-1 text-xs dark:divide-slate-800/80">
                        {ds.columns.map((col) => (
                          <li
                            key={col.id}
                            className="flex items-center justify-between gap-2 py-1"
                          >
                            <div className="flex min-w-0 items-center gap-1.5">
                              <FieldIcon type={col.type} />
                              <span className="truncate text-slate-700 dark:text-slate-300">
                                {col.name}
                              </span>
                            </div>
                            <span className="shrink-0 font-mono text-[10px] text-slate-400 uppercase">
                              {col.isCalculated ? 'fx' : col.type}
                            </span>
                          </li>
                        ))}
                        {ds.measures.map((m) => (
                          <li
                            key={m.id}
                            className="flex items-center justify-between gap-2 py-1 text-blue-700 dark:text-blue-300"
                          >
                            <div className="flex min-w-0 items-center gap-1.5">
                              <Sigma className="h-3 w-3 shrink-0" />
                              <span className="truncate font-medium">{m.name}</span>
                            </div>
                            <span className="shrink-0 font-mono text-[10px] uppercase opacity-75">
                              measure
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* One-to-many Relationships */}
            <section
              aria-label="Relationships"
              className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="mb-3 flex items-center gap-2">
                <Link2 className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                <h3 className="font-display text-xs font-semibold tracking-wide text-slate-800 uppercase dark:text-slate-200">
                  Relationships (1 : N)
                </h3>
              </div>

              <form
                onSubmit={handleCreateRelationship}
                className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-800/40"
              >
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="rel-from-page"
                      className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                    >
                      From table (One side)
                    </label>
                    <select
                      id="rel-from-page"
                      value={resolvedFromDataset?.pageId ?? ''}
                      onChange={(e) => {
                        setFromPageIdState(e.target.value);
                        setFromColState('');
                      }}
                      className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    >
                      {datasets.map((d) => (
                        <option key={d.pageId} value={d.pageId}>
                          {d.pageName} ({d.datasetName})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="rel-from-col"
                      className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                    >
                      One-side key column
                    </label>
                    <select
                      id="rel-from-col"
                      value={resolvedFromCol}
                      onChange={(e) => setFromColState(e.target.value)}
                      className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    >
                      {resolvedFromDataset?.columns.map((c) => (
                        <option key={c.id} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="rel-to-page"
                      className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                    >
                      To table (Many side)
                    </label>
                    <select
                      id="rel-to-page"
                      value={resolvedToDataset?.pageId ?? ''}
                      onChange={(e) => {
                        setToPageIdState(e.target.value);
                        setToColState('');
                      }}
                      className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    >
                      {datasets.map((d) => (
                        <option key={d.pageId} value={d.pageId}>
                          {d.pageName} ({d.datasetName})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="rel-to-col"
                      className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                    >
                      Many-side key column
                    </label>
                    <select
                      id="rel-to-col"
                      value={resolvedToCol}
                      onChange={(e) => setToColState(e.target.value)}
                      className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    >
                      {resolvedToDataset?.columns.map((c) => (
                        <option key={c.id} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {relationshipPreview && (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2 text-[11px] dark:border-slate-700">
                    <span
                      className={
                        relationshipPreview.oneSideUnique
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }
                    >
                      {relationshipPreview.oneSideUnique
                        ? 'Key is unique on One side'
                        : `${relationshipPreview.oneSideDuplicateCount} duplicate keys on One side`}
                    </span>
                    <span className="text-slate-600 tabular-nums dark:text-slate-300">
                      Match coverage: {relationshipPreview.matchCoveragePct.toFixed(0)}% (
                      {relationshipPreview.matchedManyRowCount.toLocaleString()}/
                      {relationshipPreview.manySideNonBlankCount.toLocaleString()})
                    </span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={
                    !resolvedFromDataset ||
                    !resolvedToDataset ||
                    relationshipExists ||
                    (resolvedFromDataset.pageId === resolvedToDataset.pageId &&
                      resolvedFromCol === resolvedToCol)
                  }
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {relationshipExists
                    ? 'Relationship already exists'
                    : 'Create 1:N relationship'}
                </button>
              </form>

              {relationships.length > 0 ? (
                <ul className="mt-3 divide-y divide-slate-200 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                  {relationships.map((rel) => {
                    const fromDs = datasets.find((d) => d.pageId === rel.fromPageId);
                    const toDs = datasets.find((d) => d.pageId === rel.toPageId);
                    const analysis =
                      fromDs && toDs
                        ? analyzeRelationship(
                            fromDs.rows,
                            rel.fromColumn,
                            toDs.rows,
                            rel.toColumn
                          )
                        : null;
                    return (
                      <li
                        key={rel.id}
                        className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-slate-800 dark:text-slate-200">
                            {fromDs?.pageName ?? rel.fromPageId}.[{rel.fromColumn}] →{' '}
                            {toDs?.pageName ?? rel.toPageId}.[{rel.toColumn}]
                          </div>
                          {analysis && (
                            <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                              1:N · {analysis.matchCoveragePct.toFixed(0)}% matched
                              {!analysis.oneSideUnique &&
                                ` · ${analysis.oneSideDuplicateCount} duplicates`}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => onRemoveRelationship(rel.id)}
                          aria-label={`Remove relationship ${rel.fromColumn} to ${rel.toColumn}`}
                          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/60 dark:hover:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                  No relationships defined yet. Global slicer filters propagate across linked pages once connected.
                </p>
              )}
            </section>
          </div>

          {/* Right column: Calculated Columns & Measures Studio */}
          <div className="space-y-5 xl:col-span-6">
            <section
              aria-label="Calculated columns and measures"
              className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Calculator className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  <h3 className="font-display text-xs font-semibold tracking-wide text-slate-800 uppercase dark:text-slate-200">
                    Calculated columns & measures
                  </h3>
                </div>

                {datasets.length > 1 && (
                  <select
                    aria-label="Target dataset for formulas"
                    value={resolvedTargetDataset?.pageId ?? ''}
                    onChange={(e) => {
                      setTargetPageId(e.target.value);
                      resetFormulaEditor();
                    }}
                    className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    {datasets.map((d) => (
                      <option key={d.pageId} value={d.pageId}>
                        {d.pageName} ({d.datasetName})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Mode toggle */}
              <div className="mb-3 grid grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-800/70">
                <button
                  type="button"
                  onClick={() => {
                    setFormulaMode('measure');
                    setEditingId(null);
                  }}
                  aria-pressed={formulaMode === 'measure'}
                  className={`flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    formulaMode === 'measure'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  <Sigma className="h-3.5 w-3.5" />
                  Measure
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFormulaMode('column');
                    setEditingId(null);
                  }}
                  aria-pressed={formulaMode === 'column'}
                  className={`flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    formulaMode === 'column'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  <FunctionSquare className="h-3.5 w-3.5" />
                  Calculated column
                </button>
              </div>

              <form onSubmit={handleFormulaSubmit} className="space-y-3">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <div className={formulaMode === 'column' ? 'sm:col-span-2' : 'sm:col-span-3'}>
                    <label
                      htmlFor="formula-name-input"
                      className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      {formulaMode === 'measure' ? 'Measure name' : 'Column name'}
                    </label>
                    <input
                      id="formula-name-input"
                      type="text"
                      value={formulaName}
                      onChange={(e) => setFormulaName(e.target.value)}
                      placeholder={
                        formulaMode === 'measure'
                          ? 'e.g. Margin % or YTD Revenue'
                          : 'e.g. Profit or Order Year'
                      }
                      className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>

                  {formulaMode === 'column' && (
                    <div>
                      <label
                        htmlFor="calc-col-type"
                        className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        Output type
                      </label>
                      <select
                        id="calc-col-type"
                        value={columnTypeOverride}
                        onChange={(e) =>
                          setColumnTypeOverride(e.target.value as 'auto' | ColumnType)
                        }
                        className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      >
                        <option value="auto">Auto</option>
                        <option value="number">Number</option>
                        <option value="currency">Currency</option>
                        <option value="percentage">Percentage</option>
                        <option value="text">Text</option>
                        <option value="boolean">Boolean</option>
                      </select>
                    </div>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="formula-expression-input"
                    className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Expression
                  </label>
                  <textarea
                    id="formula-expression-input"
                    rows={3}
                    value={formulaExpr}
                    onChange={(e) => setFormulaExpr(e.target.value)}
                    placeholder={
                      formulaMode === 'measure'
                        ? 'e.g. DIVIDE(SUM([Profit]), SUM([Revenue]), 0) * 100'
                        : 'e.g. [Revenue] - [Cost]'
                    }
                    className={`w-full rounded-md border bg-white px-3 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none dark:bg-slate-800 dark:text-slate-100 ${
                      validation && !validation.valid
                        ? 'border-red-500 focus:border-red-500'
                        : 'border-slate-200 focus:border-blue-500 dark:border-slate-700'
                    }`}
                  />
                </div>

                {/* Inline validation / live preview */}
                {(nameConflictError || (validation && !validation.valid)) && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-2.5 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
                  >
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{nameConflictError ?? validation?.error}</span>
                  </div>
                )}

                {!nameConflictError && validation?.valid && livePreviewValue && (
                  <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate font-mono text-[11px]">{livePreviewValue}</span>
                  </div>
                )}

                {/* Quick insert functions & columns */}
                <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/60 p-2.5 dark:border-slate-800 dark:bg-slate-800/40">
                  <div>
                    <div className="mb-1 text-[10px] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                      Insert function
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {(formulaMode === 'measure' ? MEASURE_SNIPPETS : COLUMN_SNIPPETS).map(
                        (fn) => (
                          <button
                            key={fn.label}
                            type="button"
                            onClick={() => insertTokenIntoFormula(fn.insert)}
                            className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px] text-slate-700 hover:border-blue-400 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:text-blue-400"
                          >
                            {fn.label}
                          </button>
                        )
                      )}
                    </div>
                  </div>

                  {availableSchemaColumns.length > 0 && (
                    <div>
                      <div className="mb-1 text-[10px] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                        Insert column
                      </div>
                      <div className="flex max-h-20 flex-wrap gap-1 overflow-y-auto">
                        {availableSchemaColumns.map((col) => (
                          <button
                            key={col.id}
                            type="button"
                            onClick={() => insertTokenIntoFormula(`[${col.name}]`)}
                            className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] text-slate-700 hover:border-blue-400 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:text-blue-400"
                          >
                            [{col.name}]
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2">
                  {editingId && (
                    <button
                      type="button"
                      onClick={resetFormulaEditor}
                      className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      Cancel edit
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={
                      !formulaName.trim() ||
                      !validation?.valid ||
                      Boolean(nameConflictError)
                    }
                    className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {editingId
                      ? `Update ${formulaMode}`
                      : `Add ${formulaMode === 'measure' ? 'measure' : 'column'}`}
                  </button>
                </div>
              </form>

              {/* Defined Measures & Calculated Columns */}
              {resolvedTargetDataset && (
                <div className="mt-5 grid grid-cols-1 gap-4 border-t border-slate-200 pt-4 sm:grid-cols-2 dark:border-slate-800">
                  <div>
                    <h4 className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Measures ({resolvedTargetDataset.measures.length})
                    </h4>
                    {resolvedTargetDataset.measures.length === 0 ? (
                      <p className="text-xs text-slate-400">No measures defined.</p>
                    ) : (
                      <ul className="space-y-1.5">
                        {resolvedTargetDataset.measures.map((m) => (
                          <li
                            key={m.id}
                            className="flex items-start justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2 dark:border-slate-800 dark:bg-slate-800/40"
                          >
                            <div className="min-w-0">
                              <div className="truncate text-xs font-medium text-slate-800 dark:text-slate-200">
                                {m.name}
                              </div>
                              <div className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                {m.expression}
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-0.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setFormulaMode('measure');
                                  setEditingId(m.id);
                                  setFormulaName(m.name);
                                  setFormulaExpr(m.expression);
                                }}
                                aria-label={`Edit measure ${m.name}`}
                                className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onDeleteMeasure(resolvedTargetDataset.pageId, m.id)
                                }
                                aria-label={`Delete measure ${m.name}`}
                                className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/60 dark:hover:text-red-400"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div>
                    <h4 className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Calculated columns ({resolvedTargetDataset.calculatedColumns.length})
                    </h4>
                    {resolvedTargetDataset.calculatedColumns.length === 0 ? (
                      <p className="text-xs text-slate-400">No calculated columns yet.</p>
                    ) : (
                      <ul className="space-y-1.5">
                        {resolvedTargetDataset.calculatedColumns.map((col) => (
                          <li
                            key={col.id}
                            className="flex items-start justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2 dark:border-slate-800 dark:bg-slate-800/40"
                          >
                            <div className="min-w-0">
                              <div className="truncate text-xs font-medium text-slate-800 dark:text-slate-200">
                                {col.name}
                              </div>
                              <div className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                {col.expression}
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-0.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setFormulaMode('column');
                                  setEditingId(col.id);
                                  setFormulaName(col.name);
                                  setFormulaExpr(col.expression);
                                  setColumnTypeOverride(col.type);
                                }}
                                aria-label={`Edit calculated column ${col.name}`}
                                className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onDeleteCalculatedColumn(
                                    resolvedTargetDataset.pageId,
                                    col.id
                                  )
                                }
                                aria-label={`Delete calculated column ${col.name}`}
                                className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/60 dark:hover:text-red-400"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              )}
            </section>
          </div>
          </div>
        </div>
      </div>

      {showJoinModal && (
        <JoinMergeModal
          datasets={datasets}
          initialLeftPageId={resolvedTargetDataset?.pageId ?? activePageId}
          onClose={() => setShowJoinModal(false)}
          onApplyJoin={(params) => {
            onExecuteJoin(params);
            setShowJoinModal(false);
          }}
        />
      )}
    </div>
  );
}
