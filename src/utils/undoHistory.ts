import {
  ActiveFilter,
  CalculatedColumnDef,
  CleaningStep,
  ColumnNumberFormat,
  ColumnSchema,
  DataRow,
  DatasetRelationship,
  MeasureDef,
  MetricGoalDef,
  ReportDocument,
  ReportPage,
  VisualConfig,
} from '../types/bi';

export const MAX_UNDO_HISTORY = 50;
export const DEFAULT_COALESCE_WINDOW_MS = 600;

export interface PageSnapshot {
  id: string;
  name: string;
  visuals: VisualConfig[];
  datasetName?: string;
  columns?: ColumnSchema[];
  rows?: DataRow[];
  rawColumns?: ColumnSchema[];
  rawRows?: DataRow[];
  cleaningSteps?: CleaningStep[];
  calculatedColumns?: CalculatedColumnDef[];
  measures?: MeasureDef[];
}

export interface ReportUndoSnapshot {
  datasetName: string;
  columns: ColumnSchema[];
  rows: DataRow[];
  rawColumns?: ColumnSchema[];
  rawRows?: DataRow[];
  cleaningSteps?: CleaningStep[];
  calculatedColumns?: CalculatedColumnDef[];
  measures?: MeasureDef[];
  relationships?: DatasetRelationship[];
  pages: PageSnapshot[];
  filters: ActiveFilter[];
  columnFormats?: Record<string, ColumnNumberFormat>;
  columnDescriptions?: Record<string, string>;
  metricGoals?: MetricGoalDef[];
  highlightOnClick?: boolean;
  activePageId: string;
  selectedVisualId: string | null;
}

export interface UndoHistoryState {
  past: ReportUndoSnapshot[];
  future: ReportUndoSnapshot[];
  lastCoalesceKey: string | null;
  lastTimestamp: number;
}

export const EMPTY_UNDO_HISTORY: UndoHistoryState = {
  past: [],
  future: [],
  lastCoalesceKey: null,
  lastTimestamp: 0,
};

function cloneVisuals(visuals: VisualConfig[]): VisualConfig[] {
  return visuals.map((v) => ({ ...v }));
}

function cloneColumns(columns: ColumnSchema[]): ColumnSchema[] {
  return columns.map((c) => ({ ...c }));
}

function cloneCleaningSteps(steps?: CleaningStep[]): CleaningStep[] | undefined {
  if (!steps) return undefined;
  return steps.map((s) => ({ ...s }));
}

function cloneCalculatedColumns(
  cols?: CalculatedColumnDef[]
): CalculatedColumnDef[] | undefined {
  if (!cols) return undefined;
  return cols.map((c) => ({ ...c }));
}

function cloneMeasures(measures?: MeasureDef[]): MeasureDef[] | undefined {
  if (!measures) return undefined;
  return measures.map((m) => ({ ...m }));
}

function cloneRelationships(
  relationships?: DatasetRelationship[]
): DatasetRelationship[] | undefined {
  if (!relationships) return undefined;
  return relationships.map((r) => ({ ...r }));
}

function cloneMetricGoals(goals?: MetricGoalDef[]): MetricGoalDef[] | undefined {
  if (!goals) return undefined;
  return goals.map((g) => ({ ...g }));
}

function cloneFilters(filters: ActiveFilter[]): ActiveFilter[] {
  return filters.map((f) => ({ ...f, values: [...f.values] }));
}

function cloneColumnFormats(
  formats?: Record<string, ColumnNumberFormat>
): Record<string, ColumnNumberFormat> | undefined {
  if (!formats) return undefined;
  const next: Record<string, ColumnNumberFormat> = {};
  for (const [k, v] of Object.entries(formats)) {
    next[k] = { ...v };
  }
  return next;
}

function clonePageSnapshot(page: ReportPage): PageSnapshot {
  const snap: PageSnapshot = {
    id: page.id,
    name: page.name,
    visuals: cloneVisuals(page.visuals),
  };
  if (page.datasetName !== undefined) snap.datasetName = page.datasetName;
  if (page.columns !== undefined) snap.columns = cloneColumns(page.columns);
  if (page.rows !== undefined) snap.rows = page.rows; // immutable row arrays kept by ref
  if (page.rawColumns !== undefined) snap.rawColumns = cloneColumns(page.rawColumns);
  if (page.rawRows !== undefined) snap.rawRows = page.rawRows;
  if (page.cleaningSteps !== undefined) {
    snap.cleaningSteps = cloneCleaningSteps(page.cleaningSteps);
  }
  if (page.calculatedColumns !== undefined) {
    snap.calculatedColumns = cloneCalculatedColumns(page.calculatedColumns);
  }
  if (page.measures !== undefined) {
    snap.measures = cloneMeasures(page.measures);
  }
  return snap;
}

function restorePageFromSnapshot(snap: PageSnapshot): ReportPage {
  const page: ReportPage = {
    id: snap.id,
    name: snap.name,
    visuals: cloneVisuals(snap.visuals),
  };
  if (snap.datasetName !== undefined) page.datasetName = snap.datasetName;
  if (snap.columns !== undefined) page.columns = cloneColumns(snap.columns);
  if (snap.rows !== undefined) page.rows = snap.rows;
  if (snap.rawColumns !== undefined) page.rawColumns = cloneColumns(snap.rawColumns);
  if (snap.rawRows !== undefined) page.rawRows = snap.rawRows;
  if (snap.cleaningSteps !== undefined) {
    page.cleaningSteps = cloneCleaningSteps(snap.cleaningSteps);
  }
  if (snap.calculatedColumns !== undefined) {
    page.calculatedColumns = cloneCalculatedColumns(snap.calculatedColumns);
  }
  if (snap.measures !== undefined) {
    page.measures = cloneMeasures(snap.measures);
  }
  return page;
}

export function captureUndoSnapshot(
  report: ReportDocument,
  selectedVisualId: string | null
): ReportUndoSnapshot {
  return {
    datasetName: report.datasetName,
    columns: cloneColumns(report.columns),
    rows: report.rows,
    rawColumns: report.rawColumns ? cloneColumns(report.rawColumns) : undefined,
    rawRows: report.rawRows,
    cleaningSteps: cloneCleaningSteps(report.cleaningSteps),
    calculatedColumns: cloneCalculatedColumns(report.calculatedColumns),
    measures: cloneMeasures(report.measures),
    relationships: cloneRelationships(report.relationships),
    pages: report.pages.map(clonePageSnapshot),
    filters: cloneFilters(report.filters),
    columnFormats: cloneColumnFormats(report.columnFormats),
    columnDescriptions: report.columnDescriptions ? { ...report.columnDescriptions } : undefined,
    metricGoals: cloneMetricGoals(report.metricGoals),
    highlightOnClick: report.highlightOnClick,
    activePageId: report.activePageId,
    selectedVisualId,
  };
}

export function restoreUndoSnapshot(
  report: ReportDocument,
  snapshot: ReportUndoSnapshot
): ReportDocument {
  const pages = snapshot.pages.map(restorePageFromSnapshot);
  const activePageId = pages.some((p) => p.id === snapshot.activePageId)
    ? snapshot.activePageId
    : (pages[0]?.id ?? report.activePageId);

  return {
    ...report,
    datasetName: snapshot.datasetName,
    columns: cloneColumns(snapshot.columns),
    rows: snapshot.rows,
    rawColumns: snapshot.rawColumns ? cloneColumns(snapshot.rawColumns) : undefined,
    rawRows: snapshot.rawRows,
    cleaningSteps: cloneCleaningSteps(snapshot.cleaningSteps),
    calculatedColumns: cloneCalculatedColumns(snapshot.calculatedColumns),
    measures: cloneMeasures(snapshot.measures),
    relationships: cloneRelationships(snapshot.relationships),
    pages,
    activePageId,
    filters: cloneFilters(snapshot.filters),
    columnFormats: cloneColumnFormats(snapshot.columnFormats) ?? report.columnFormats,
    columnDescriptions: snapshot.columnDescriptions
      ? { ...snapshot.columnDescriptions }
      : report.columnDescriptions,
    metricGoals: cloneMetricGoals(snapshot.metricGoals),
    highlightOnClick: snapshot.highlightOnClick,
  };
}

// Legacy aliases preserved for compatibility
export const captureVisualUndoSnapshot = captureUndoSnapshot;
export const restoreVisualUndoSnapshot = restoreUndoSnapshot;
export type VisualUndoSnapshot = ReportUndoSnapshot;

export interface PushUndoOptions {
  coalesceKey?: string;
  timestamp?: number;
  coalesceWindowMs?: number;
  maxEntries?: number;
}

export function pushUndoSnapshot(
  state: UndoHistoryState,
  snapshot: ReportUndoSnapshot,
  options: PushUndoOptions = {}
): UndoHistoryState {
  const timestamp = options.timestamp ?? Date.now();
  const coalesceWindowMs = options.coalesceWindowMs ?? DEFAULT_COALESCE_WINDOW_MS;
  const maxEntries = options.maxEntries ?? MAX_UNDO_HISTORY;
  const coalesceKey = options.coalesceKey ?? null;

  if (
    coalesceKey !== null &&
    state.lastCoalesceKey === coalesceKey &&
    state.past.length > 0 &&
    timestamp - state.lastTimestamp <= coalesceWindowMs
  ) {
    return {
      ...state,
      future: [],
      lastTimestamp: timestamp,
    };
  }

  const nextPast = [...state.past, snapshot];
  if (nextPast.length > maxEntries) {
    nextPast.splice(0, nextPast.length - maxEntries);
  }

  return {
    past: nextPast,
    future: [],
    lastCoalesceKey: coalesceKey,
    lastTimestamp: timestamp,
  };
}

export function undoSnapshot(
  state: UndoHistoryState,
  currentSnapshot: ReportUndoSnapshot,
  maxEntries = MAX_UNDO_HISTORY
): {
  snapshot: ReportUndoSnapshot | null;
  nextState: UndoHistoryState;
} {
  if (state.past.length === 0) {
    return { snapshot: null, nextState: state };
  }

  const snapshot = state.past[state.past.length - 1];
  const nextFuture = [...state.future, currentSnapshot];
  if (nextFuture.length > maxEntries) {
    nextFuture.splice(0, nextFuture.length - maxEntries);
  }

  return {
    snapshot,
    nextState: {
      past: state.past.slice(0, -1),
      future: nextFuture,
      lastCoalesceKey: null,
      lastTimestamp: 0,
    },
  };
}

export function redoSnapshot(
  state: UndoHistoryState,
  currentSnapshot: ReportUndoSnapshot,
  maxEntries = MAX_UNDO_HISTORY
): {
  snapshot: ReportUndoSnapshot | null;
  nextState: UndoHistoryState;
} {
  if (state.future.length === 0) {
    return { snapshot: null, nextState: state };
  }

  const snapshot = state.future[state.future.length - 1];
  const nextPast = [...state.past, currentSnapshot];
  if (nextPast.length > maxEntries) {
    nextPast.splice(0, nextPast.length - maxEntries);
  }

  return {
    snapshot,
    nextState: {
      past: nextPast,
      future: state.future.slice(0, -1),
      lastCoalesceKey: null,
      lastTimestamp: 0,
    },
  };
}
