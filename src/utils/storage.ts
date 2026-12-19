import { DBSchema, IDBPDatabase, openDB } from 'idb';
import { ColumnNumberFormat, ReportDocument } from '../types/bi';

export const REPORT_STORAGE_KEY = 'mini_bi_report_v1';
export const DEFAULT_IDB_NAME = 'mini-bi-storage';
const IDB_VERSION = 1;
const ACTIVE_REPORT_ID = 'active';
const MIGRATION_META_ID = 'localStorage_migrated_v1';

export const EMPTY_REPORT: ReportDocument = {
  version: 1,
  datasetName: '',
  columns: [],
  rows: [],
  pages: [{ id: 'page_1', name: 'Page 1', visuals: [] }],
  activePageId: 'page_1',
  filters: [],
  snapshots: [],
  columnFormats: {},
  columnDescriptions: {},
};

interface MiniBIDBSchema extends DBSchema {
  reports: {
    key: string;
    value: ReportDocument;
  };
  meta: {
    key: string;
    value: {
      id: string;
      migratedAt: string;
    };
  };
}

function isValidReportDocument(raw: unknown): raw is ReportDocument {
  if (!raw || typeof raw !== 'object') return false;
  const candidate = raw as Partial<ReportDocument>;
  return (
    Array.isArray(candidate.columns) &&
    Array.isArray(candidate.rows) &&
    Array.isArray(candidate.pages) &&
    candidate.pages.length > 0
  );
}

export function normalizeColumnFormats(
  raw: unknown
): Record<string, ColumnNumberFormat> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }

  const result: Record<string, ColumnNumberFormat> = {};
  for (const [colName, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!colName || !val || typeof val !== 'object' || Array.isArray(val)) continue;
    const candidate = val as Record<string, unknown>;
    const normalized: ColumnNumberFormat = {};

    if (
      typeof candidate.decimals === 'number' &&
      Number.isFinite(candidate.decimals)
    ) {
      normalized.decimals = Math.max(0, Math.min(6, Math.round(candidate.decimals)));
    }
    if (typeof candidate.prefix === 'string' && candidate.prefix.length > 0) {
      normalized.prefix = candidate.prefix.slice(0, 12);
    }
    if (typeof candidate.suffix === 'string' && candidate.suffix.length > 0) {
      normalized.suffix = candidate.suffix.slice(0, 12);
    }
    if (candidate.compact === true) {
      normalized.compact = true;
    }

    if (
      normalized.decimals !== undefined ||
      normalized.prefix !== undefined ||
      normalized.suffix !== undefined ||
      normalized.compact
    ) {
      result[colName] = normalized;
    }
  }
  return result;
}

export function normalizeColumnDescriptions(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const result: Record<string, string> = {};
  for (const [colName, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!colName || typeof val !== 'string') continue;
    const trimmed = val.trim().slice(0, 300);
    if (trimmed.length > 0) {
      result[colName] = trimmed;
    }
  }
  return result;
}

function normalizeReportPage(page: ReportDocument['pages'][number]) {
  const normalized: ReportDocument['pages'][number] = {
    id: page.id,
    name: page.name,
    visuals: Array.isArray(page.visuals) ? page.visuals : [],
  };
  if (typeof page.datasetName === 'string') normalized.datasetName = page.datasetName;
  if (Array.isArray(page.columns)) normalized.columns = page.columns;
  if (Array.isArray(page.rows)) normalized.rows = page.rows;
  if (Array.isArray(page.rawColumns)) normalized.rawColumns = page.rawColumns;
  if (Array.isArray(page.rawRows)) normalized.rawRows = page.rawRows;
  if (Array.isArray(page.cleaningSteps)) normalized.cleaningSteps = page.cleaningSteps;
  if (Array.isArray(page.calculatedColumns)) {
    normalized.calculatedColumns = page.calculatedColumns;
  }
  if (Array.isArray(page.measures)) normalized.measures = page.measures;
  return normalized;
}

export function normalizeReportDocument(parsed: Partial<ReportDocument>): ReportDocument {
  const rawPages =
    Array.isArray(parsed.pages) && parsed.pages.length > 0
      ? parsed.pages
      : EMPTY_REPORT.pages;
  const pages = rawPages.map(normalizeReportPage);
  const activePageId =
    typeof parsed.activePageId === 'string' && pages.some((p) => p.id === parsed.activePageId)
      ? parsed.activePageId
      : pages[0].id;

  const doc: ReportDocument = {
    version: typeof parsed.version === 'number' ? parsed.version : 1,
    datasetName: typeof parsed.datasetName === 'string' ? parsed.datasetName : 'Saved dataset',
    columns: Array.isArray(parsed.columns) ? parsed.columns : [],
    rows: Array.isArray(parsed.rows) ? parsed.rows : [],
    pages,
    activePageId,
    filters: Array.isArray(parsed.filters) ? parsed.filters : [],
    columnFormats: normalizeColumnFormats(parsed.columnFormats),
    columnDescriptions: normalizeColumnDescriptions(parsed.columnDescriptions),
  };

  if (Array.isArray(parsed.rawColumns)) doc.rawColumns = parsed.rawColumns;
  if (Array.isArray(parsed.rawRows)) doc.rawRows = parsed.rawRows;
  if (Array.isArray(parsed.cleaningSteps)) doc.cleaningSteps = parsed.cleaningSteps;
  if (Array.isArray(parsed.calculatedColumns)) {
    doc.calculatedColumns = parsed.calculatedColumns;
  }
  if (Array.isArray(parsed.measures)) doc.measures = parsed.measures;
  if (Array.isArray(parsed.relationships)) doc.relationships = parsed.relationships;
  if (Array.isArray(parsed.snapshots)) doc.snapshots = parsed.snapshots;
  if (Array.isArray(parsed.metricGoals)) doc.metricGoals = parsed.metricGoals;
  if (Array.isArray(parsed.analystHistory)) {
    doc.analystHistory = parsed.analystHistory.slice(-40);
  }
  if (typeof parsed.highlightOnClick === 'boolean') doc.highlightOnClick = parsed.highlightOnClick;

  return doc;
}

function getLocalStorageSafely(): Storage | null {
  try {
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    // Ignore security/storage access errors
  }
  return null;
}

function readLegacyLocalStorageReport(): ReportDocument | null {
  const ls = getLocalStorageSafely();
  if (!ls) return null;
  try {
    const raw = ls.getItem(REPORT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!isValidReportDocument(parsed)) return null;
    return normalizeReportDocument(parsed);
  } catch {
    return null;
  }
}

async function openMiniBIDatabase(dbName = DEFAULT_IDB_NAME): Promise<IDBPDatabase<MiniBIDBSchema>> {
  return openDB<MiniBIDBSchema>(dbName, IDB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains('reports')) {
        db.createObjectStore('reports');
      }
      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta');
      }
    },
  });
}

export async function loadReportFromStorage(dbName = DEFAULT_IDB_NAME): Promise<ReportDocument> {
  if (typeof indexedDB === 'undefined') {
    return readLegacyLocalStorageReport() ?? EMPTY_REPORT;
  }

  let db: IDBPDatabase<MiniBIDBSchema> | null = null;
  try {
    db = await openMiniBIDatabase(dbName);
    const migrationDone = await db.get('meta', MIGRATION_META_ID);
    const existingReport = await db.get('reports', ACTIVE_REPORT_ID);

    if (!migrationDone) {
      const legacyReport = readLegacyLocalStorageReport();
      if (legacyReport && !existingReport) {
        await db.put('reports', legacyReport, ACTIVE_REPORT_ID);
        await db.put(
          'meta',
          { id: MIGRATION_META_ID, migratedAt: new Date().toISOString() },
          MIGRATION_META_ID
        );
        getLocalStorageSafely()?.removeItem(REPORT_STORAGE_KEY);
        return legacyReport;
      }

      await db.put(
        'meta',
        { id: MIGRATION_META_ID, migratedAt: new Date().toISOString() },
        MIGRATION_META_ID
      );
      getLocalStorageSafely()?.removeItem(REPORT_STORAGE_KEY);
    }

    if (existingReport && isValidReportDocument(existingReport)) {
      return normalizeReportDocument(existingReport);
    }
    return EMPTY_REPORT;
  } catch {
    return readLegacyLocalStorageReport() ?? EMPTY_REPORT;
  } finally {
    db?.close();
  }
}

export async function saveReportToStorage(
  report: ReportDocument,
  dbName = DEFAULT_IDB_NAME
): Promise<void> {
  if (typeof indexedDB === 'undefined') {
    return;
  }

  let db: IDBPDatabase<MiniBIDBSchema> | null = null;
  try {
    db = await openMiniBIDatabase(dbName);
    await db.put('reports', report, ACTIVE_REPORT_ID);
  } finally {
    db?.close();
  }
}

export async function clearReportStorage(dbName = DEFAULT_IDB_NAME): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  let db: IDBPDatabase<MiniBIDBSchema> | null = null;
  try {
    db = await openMiniBIDatabase(dbName);
    await db.delete('reports', ACTIVE_REPORT_ID);
    await db.delete('meta', MIGRATION_META_ID);
  } finally {
    db?.close();
  }
}
