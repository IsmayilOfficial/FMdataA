import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';

export interface SafeUserRecord {
  id: string;
  email: string;
  displayName: string;
  role: string;
  createdAt: string;
}

export interface SavedDatasetSummary {
  id: string;
  name: string;
  rowCount: number;
  columnCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface SavedDatasetRecord extends SavedDatasetSummary {
  columns: unknown[];
  rows: unknown[];
}

export interface SavedReportSummary {
  id: string;
  title: string;
  datasetId: string | null;
  datasetName: string;
  pageCount: number;
  snapshotCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface SavedReportRecord extends SavedReportSummary {
  document: Record<string, unknown>;
}

export interface ShareLinkRecord {
  token: string;
  reportId: string;
  label: string;
  revoked: boolean;
  expiresAt: string | null;
  createdAt: string;
}

export interface SharedReportPayload {
  token: string;
  title: string;
  label: string;
  createdAt: string;
  expiresAt: string | null;
  readOnly: true;
  document: Record<string, unknown>;
}

export interface ReportVersionSummary {
  id: string;
  reportId: string;
  versionNumber: number;
  title: string;
  pageCount: number;
  snapshotCount: number;
  createdAt: string;
}

export interface WorkspaceStorageStatus {
  engine: 'sqlite';
  persistentPath: boolean;
  journalMode: string;
  reportCount: number;
  datasetCount: number;
  versionCount: number;
  durabilityNote: string;
}

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_REPORT_VERSIONS = 20;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hexDigest] = parts;
  if (!salt || !hexDigest) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(hexDigest, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim()) && email.length <= 160;
}

export class MiniBISqliteStore {
  private readonly db: DatabaseSync;
  private readonly isPersistentPath: boolean;

  constructor(dbPath?: string) {
    const targetPath =
      dbPath ??
      (process.env.MINI_BI_DB_PATH?.trim() ||
        path.resolve(process.cwd(), 'data', 'mini-bi.sqlite'));

    if (targetPath !== ':memory:') {
      const resolved = path.resolve(targetPath);
      let openedDb: DatabaseSync | null = null;
      let persistent = true;
      try {
        fs.mkdirSync(path.dirname(resolved), { recursive: true });
        openedDb = new DatabaseSync(resolved);
        openedDb.exec('PRAGMA journal_mode = WAL;');
      } catch (err) {
        const fallbackPath = path.join(os.tmpdir(), 'mini-bi.sqlite');
        console.warn(
          `[MiniBI] Could not open SQLite DB at ${resolved} (${err instanceof Error ? err.message : String(err)}). Falling back to ${fallbackPath}.`
        );
        fs.mkdirSync(path.dirname(fallbackPath), { recursive: true });
        openedDb = new DatabaseSync(fallbackPath);
        openedDb.exec('PRAGMA journal_mode = WAL;');
        persistent = false;
      }
      this.db = openedDb;
      this.isPersistentPath = persistent;
    } else {
      this.db = new DatabaseSync(':memory:');
      this.isPersistentPath = false;
    }

    this.db.exec('PRAGMA foreign_keys = ON;');
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        display_name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'user',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);

      CREATE TABLE IF NOT EXISTS datasets (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        columns_json TEXT NOT NULL,
        rows_json TEXT NOT NULL,
        row_count INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_datasets_user_id ON datasets(user_id);

      CREATE TABLE IF NOT EXISTS reports (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        dataset_id TEXT REFERENCES datasets(id) ON DELETE SET NULL,
        title TEXT NOT NULL,
        document_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_reports_user_id ON reports(user_id);

      CREATE TABLE IF NOT EXISTS share_links (
        token TEXT PRIMARY KEY,
        report_id TEXT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
        created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        label TEXT NOT NULL DEFAULT '',
        revoked INTEGER NOT NULL DEFAULT 0,
        expires_at TEXT,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_share_links_report_id ON share_links(report_id);

      CREATE TABLE IF NOT EXISTS report_versions (
        id TEXT PRIMARY KEY,
        report_id TEXT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        document_json TEXT NOT NULL,
        version_number INTEGER NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_report_versions_report_id
        ON report_versions(report_id, version_number DESC);
    `);
  }

  close(): void {
    this.db.close();
  }

  createUser(params: {
    email: string;
    password: string;
    displayName?: string;
  }): { user: SafeUserRecord; token: string } {
    const email = normalizeEmail(params.email);
    if (!isValidEmail(email)) {
      throw new Error('INVALID_EMAIL');
    }
    if (typeof params.password !== 'string' || params.password.length < 8) {
      throw new Error('WEAK_PASSWORD');
    }

    const existing = this.db
      .prepare('SELECT id FROM users WHERE email = ?')
      .get(email) as { id: string } | undefined;
    if (existing) {
      throw new Error('EMAIL_EXISTS');
    }

    const id = `usr_${crypto.randomUUID()}`;
    const displayName =
      (params.displayName?.trim() || email.split('@')[0] || 'Analyst').slice(0, 80);
    const createdAt = new Date().toISOString();
    const passwordHash = hashPassword(params.password);

    this.db
      .prepare(
        `INSERT INTO users (id, email, display_name, password_hash, role, created_at)
         VALUES (?, ?, ?, ?, 'user', ?)`
      )
      .run(id, email, displayName, passwordHash, createdAt);

    const token = this.createSession(id);
    return {
      user: { id, email, displayName, role: 'user', createdAt },
      token,
    };
  }

  authenticateCredentials(emailRaw: string, password: string): SafeUserRecord | null {
    const email = normalizeEmail(emailRaw);
    if (!email || !password) return null;

    const row = this.db
      .prepare(
        `SELECT id, email, display_name, password_hash, role, created_at
         FROM users WHERE email = ?`
      )
      .get(email) as
      | {
          id: string;
          email: string;
          display_name: string;
          password_hash: string;
          role: string;
          created_at: string;
        }
      | undefined;

    if (!row) return null;
    if (!verifyPassword(password, row.password_hash)) return null;

    return {
      id: row.id,
      email: row.email,
      displayName: row.display_name,
      role: row.role,
      createdAt: row.created_at,
    };
  }

  createSession(userId: string): string {
    const rawToken = crypto.randomBytes(32).toString('base64url');
    const tokenHash = hashToken(rawToken);
    const createdAt = new Date().toISOString();
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();

    this.db
      .prepare(
        `INSERT INTO sessions (token_hash, user_id, created_at, expires_at)
         VALUES (?, ?, ?, ?)`
      )
      .run(tokenHash, userId, createdAt, expiresAt);

    return rawToken;
  }

  getUserByToken(rawToken: string): SafeUserRecord | null {
    if (!rawToken) return null;
    const tokenHash = hashToken(rawToken);
    const row = this.db
      .prepare(
        `SELECT u.id, u.email, u.display_name, u.role, u.created_at, s.expires_at
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ?`
      )
      .get(tokenHash) as
      | {
          id: string;
          email: string;
          display_name: string;
          role: string;
          created_at: string;
          expires_at: string;
        }
      | undefined;

    if (!row) return null;
    if (Date.parse(row.expires_at) <= Date.now()) {
      this.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
      return null;
    }

    return {
      id: row.id,
      email: row.email,
      displayName: row.display_name,
      role: row.role,
      createdAt: row.created_at,
    };
  }

  revokeSession(rawToken: string): void {
    if (!rawToken) return;
    const tokenHash = hashToken(rawToken);
    this.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
  }

  // Datasets CRUD (strict user ownership)
  saveDataset(
    userId: string,
    params: {
      id?: string;
      name: string;
      columns: unknown[];
      rows: unknown[];
    }
  ): SavedDatasetSummary {
    const now = new Date().toISOString();
    const name = params.name.trim().slice(0, 120) || 'Untitled dataset';
    const columnsJson = JSON.stringify(params.columns);
    const rowsJson = JSON.stringify(params.rows);
    const rowCount = params.rows.length;

    if (params.id) {
      const existing = this.db
        .prepare('SELECT id, created_at FROM datasets WHERE id = ? AND user_id = ?')
        .get(params.id, userId) as { id: string; created_at: string } | undefined;
      if (existing) {
        this.db
          .prepare(
            `UPDATE datasets
             SET name = ?, columns_json = ?, rows_json = ?, row_count = ?, updated_at = ?
             WHERE id = ? AND user_id = ?`
          )
          .run(name, columnsJson, rowsJson, rowCount, now, params.id, userId);
        return {
          id: existing.id,
          name,
          rowCount,
          columnCount: params.columns.length,
          createdAt: existing.created_at,
          updatedAt: now,
        };
      }
    }

    const id = `ds_${crypto.randomUUID()}`;
    this.db
      .prepare(
        `INSERT INTO datasets (id, user_id, name, columns_json, rows_json, row_count, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(id, userId, name, columnsJson, rowsJson, rowCount, now, now);

    return {
      id,
      name,
      rowCount,
      columnCount: params.columns.length,
      createdAt: now,
      updatedAt: now,
    };
  }

  listDatasets(userId: string): SavedDatasetSummary[] {
    const rows = this.db
      .prepare(
        `SELECT id, name, columns_json, row_count, created_at, updated_at
         FROM datasets
         WHERE user_id = ?
         ORDER BY updated_at DESC`
      )
      .all(userId) as Array<{
      id: string;
      name: string;
      columns_json: string;
      row_count: number;
      created_at: string;
      updated_at: string;
    }>;

    return rows.map((r) => {
      let colCount = 0;
      try {
        const parsed = JSON.parse(r.columns_json);
        if (Array.isArray(parsed)) colCount = parsed.length;
      } catch {
        colCount = 0;
      }
      return {
        id: r.id,
        name: r.name,
        rowCount: r.row_count,
        columnCount: colCount,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      };
    });
  }

  getDataset(userId: string, datasetId: string): SavedDatasetRecord | null {
    const row = this.db
      .prepare(
        `SELECT id, name, columns_json, rows_json, row_count, created_at, updated_at
         FROM datasets
         WHERE id = ? AND user_id = ?`
      )
      .get(datasetId, userId) as
      | {
          id: string;
          name: string;
          columns_json: string;
          rows_json: string;
          row_count: number;
          created_at: string;
          updated_at: string;
        }
      | undefined;

    if (!row) return null;
    const columns = JSON.parse(row.columns_json) as unknown[];
    const rows = JSON.parse(row.rows_json) as unknown[];
    return {
      id: row.id,
      name: row.name,
      columns,
      rows,
      rowCount: row.row_count,
      columnCount: Array.isArray(columns) ? columns.length : 0,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  deleteDataset(userId: string, datasetId: string): boolean {
    const res = this.db
      .prepare('DELETE FROM datasets WHERE id = ? AND user_id = ?')
      .run(datasetId, userId);
    return res.changes > 0;
  }

  // Reports CRUD (strict user ownership)
  saveReport(
    userId: string,
    params: {
      id?: string;
      title: string;
      datasetId?: string | null;
      document: Record<string, unknown>;
    }
  ): SavedReportSummary {
    const now = new Date().toISOString();
    const title = params.title.trim().slice(0, 140) || 'Untitled report';
    const docJson = JSON.stringify(params.document);

    let safeDatasetId: string | null = null;
    if (params.datasetId) {
      const ownedDs = this.db
        .prepare('SELECT id FROM datasets WHERE id = ? AND user_id = ?')
        .get(params.datasetId, userId) as { id: string } | undefined;
      if (ownedDs) safeDatasetId = ownedDs.id;
    }

    const pagesCount = Array.isArray(params.document.pages)
      ? params.document.pages.length
      : 1;
    const snapshotsCount = Array.isArray(params.document.snapshots)
      ? params.document.snapshots.length
      : 0;
    const datasetName =
      typeof params.document.datasetName === 'string'
        ? params.document.datasetName
        : '';

    if (params.id) {
      const existing = this.db
        .prepare(
          'SELECT id, title, document_json, created_at, updated_at FROM reports WHERE id = ? AND user_id = ?'
        )
        .get(params.id, userId) as
        | {
            id: string;
            title: string;
            document_json: string;
            created_at: string;
            updated_at: string;
          }
        | undefined;
      if (existing) {
        this.snapshotReportVersion(userId, existing.id, existing.title, existing.document_json);
        this.db
          .prepare(
            `UPDATE reports
             SET title = ?, dataset_id = ?, document_json = ?, updated_at = ?
             WHERE id = ? AND user_id = ?`
          )
          .run(title, safeDatasetId, docJson, now, params.id, userId);
        return {
          id: existing.id,
          title,
          datasetId: safeDatasetId,
          datasetName,
          pageCount: pagesCount,
          snapshotCount: snapshotsCount,
          createdAt: existing.created_at,
          updatedAt: now,
        };
      }
    }

    const id = `rpt_${crypto.randomUUID()}`;
    this.db
      .prepare(
        `INSERT INTO reports (id, user_id, dataset_id, title, document_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(id, userId, safeDatasetId, title, docJson, now, now);

    return {
      id,
      title,
      datasetId: safeDatasetId,
      datasetName,
      pageCount: pagesCount,
      snapshotCount: snapshotsCount,
      createdAt: now,
      updatedAt: now,
    };
  }

  listReports(userId: string): SavedReportSummary[] {
    const rows = this.db
      .prepare(
        `SELECT id, title, dataset_id, document_json, created_at, updated_at
         FROM reports
         WHERE user_id = ?
         ORDER BY updated_at DESC`
      )
      .all(userId) as Array<{
      id: string;
      title: string;
      dataset_id: string | null;
      document_json: string;
      created_at: string;
      updated_at: string;
    }>;

    return rows.map((r) => {
      let datasetName = '';
      let pageCount = 1;
      let snapshotCount = 0;
      try {
        const doc = JSON.parse(r.document_json) as Record<string, unknown>;
        if (typeof doc.datasetName === 'string') datasetName = doc.datasetName;
        if (Array.isArray(doc.pages)) pageCount = doc.pages.length;
        if (Array.isArray(doc.snapshots)) snapshotCount = doc.snapshots.length;
      } catch {
        // Ignore parse issues
      }
      return {
        id: r.id,
        title: r.title,
        datasetId: r.dataset_id,
        datasetName,
        pageCount,
        snapshotCount,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      };
    });
  }

  getReport(userId: string, reportId: string): SavedReportRecord | null {
    const row = this.db
      .prepare(
        `SELECT id, title, dataset_id, document_json, created_at, updated_at
         FROM reports
         WHERE id = ? AND user_id = ?`
      )
      .get(reportId, userId) as
      | {
          id: string;
          title: string;
          dataset_id: string | null;
          document_json: string;
          created_at: string;
          updated_at: string;
        }
      | undefined;

    if (!row) return null;
    const document = JSON.parse(row.document_json) as Record<string, unknown>;
    return {
      id: row.id,
      title: row.title,
      datasetId: row.dataset_id,
      datasetName:
        typeof document.datasetName === 'string' ? document.datasetName : '',
      pageCount: Array.isArray(document.pages) ? document.pages.length : 1,
      snapshotCount: Array.isArray(document.snapshots)
        ? document.snapshots.length
        : 0,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      document,
    };
  }

  deleteReport(userId: string, reportId: string): boolean {
    const res = this.db
      .prepare('DELETE FROM reports WHERE id = ? AND user_id = ?')
      .run(reportId, userId);
    return res.changes > 0;
  }

  private snapshotReportVersion(
    userId: string,
    reportId: string,
    title: string,
    documentJson: string
  ): void {
    const maxRow = this.db
      .prepare(
        'SELECT COALESCE(MAX(version_number), 0) AS max_ver FROM report_versions WHERE report_id = ? AND user_id = ?'
      )
      .get(reportId, userId) as { max_ver: number } | undefined;
    const nextVersion = (maxRow?.max_ver ?? 0) + 1;
    const versionId = `ver_${crypto.randomUUID()}`;
    const createdAt = new Date().toISOString();

    this.db
      .prepare(
        `INSERT INTO report_versions (id, report_id, user_id, title, document_json, version_number, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(versionId, reportId, userId, title, documentJson, nextVersion, createdAt);

    // Keep only the latest MAX_REPORT_VERSIONS versions per report
    this.db
      .prepare(
        `DELETE FROM report_versions
         WHERE report_id = ? AND user_id = ? AND id NOT IN (
           SELECT id FROM report_versions
           WHERE report_id = ? AND user_id = ?
           ORDER BY version_number DESC
           LIMIT ?
         )`
      )
      .run(reportId, userId, reportId, userId, MAX_REPORT_VERSIONS);
  }

  listReportVersions(userId: string, reportId: string): ReportVersionSummary[] | null {
    const owned = this.db
      .prepare('SELECT id FROM reports WHERE id = ? AND user_id = ?')
      .get(reportId, userId) as { id: string } | undefined;
    if (!owned) return null;

    const rows = this.db
      .prepare(
        `SELECT id, report_id, version_number, title, document_json, created_at
         FROM report_versions
         WHERE report_id = ? AND user_id = ?
         ORDER BY version_number DESC`
      )
      .all(reportId, userId) as Array<{
      id: string;
      report_id: string;
      version_number: number;
      title: string;
      document_json: string;
      created_at: string;
    }>;

    return rows.map((r) => {
      let pageCount = 1;
      let snapshotCount = 0;
      try {
        const doc = JSON.parse(r.document_json) as Record<string, unknown>;
        if (Array.isArray(doc.pages)) pageCount = doc.pages.length;
        if (Array.isArray(doc.snapshots)) snapshotCount = doc.snapshots.length;
      } catch {
        // Ignore parse issues
      }
      return {
        id: r.id,
        reportId: r.report_id,
        versionNumber: r.version_number,
        title: r.title,
        pageCount,
        snapshotCount,
        createdAt: r.created_at,
      };
    });
  }

  restoreReportVersion(
    userId: string,
    reportId: string,
    versionId: string
  ): SavedReportRecord | null {
    const current = this.db
      .prepare(
        'SELECT id, title, dataset_id, document_json, created_at FROM reports WHERE id = ? AND user_id = ?'
      )
      .get(reportId, userId) as
      | {
          id: string;
          title: string;
          dataset_id: string | null;
          document_json: string;
          created_at: string;
        }
      | undefined;
    if (!current) return null;

    const version = this.db
      .prepare(
        `SELECT id, title, document_json
         FROM report_versions
         WHERE id = ? AND report_id = ? AND user_id = ?`
      )
      .get(versionId, reportId, userId) as
      | { id: string; title: string; document_json: string }
      | undefined;
    if (!version) return null;

    this.snapshotReportVersion(userId, current.id, current.title, current.document_json);
    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE reports
         SET title = ?, document_json = ?, updated_at = ?
         WHERE id = ? AND user_id = ?`
      )
      .run(version.title, version.document_json, now, reportId, userId);

    return this.getReport(userId, reportId);
  }

  getStorageStatus(userId?: string): WorkspaceStorageStatus {
    const journalRow = this.db.prepare('PRAGMA journal_mode;').get() as
      | { journal_mode?: string }
      | undefined;
    const journalMode = journalRow?.journal_mode ?? 'unknown';

    let reportCount = 0;
    let datasetCount = 0;
    let versionCount = 0;

    if (userId) {
      reportCount =
        (
          this.db
            .prepare('SELECT COUNT(*) AS cnt FROM reports WHERE user_id = ?')
            .get(userId) as { cnt: number } | undefined
        )?.cnt ?? 0;
      datasetCount =
        (
          this.db
            .prepare('SELECT COUNT(*) AS cnt FROM datasets WHERE user_id = ?')
            .get(userId) as { cnt: number } | undefined
        )?.cnt ?? 0;
      versionCount =
        (
          this.db
            .prepare('SELECT COUNT(*) AS cnt FROM report_versions WHERE user_id = ?')
            .get(userId) as { cnt: number } | undefined
        )?.cnt ?? 0;
    }

    return {
      engine: 'sqlite',
      persistentPath: this.isPersistentPath,
      journalMode,
      reportCount,
      datasetCount,
      versionCount,
      durabilityNote: this.isPersistentPath
        ? 'Cloud workspace uses SQLite (WAL mode). Export a JSON backup regularly if running on ephemeral container storage.'
        : 'Running with an in-memory SQLite database. Data will reset on server restart.',
    };
  }

  // Shareable read-only links
  createShareLink(
    userId: string,
    reportId: string,
    options?: { label?: string; expiresInDays?: number }
  ): ShareLinkRecord | null {
    const owned = this.db
      .prepare('SELECT id FROM reports WHERE id = ? AND user_id = ?')
      .get(reportId, userId) as { id: string } | undefined;
    if (!owned) return null;

    const token = crypto.randomBytes(24).toString('base64url');
    const createdAt = new Date().toISOString();
    const label = (options?.label?.trim() || 'Read-only link').slice(0, 100);
    const expiresAt =
      typeof options?.expiresInDays === 'number' &&
      Number.isFinite(options.expiresInDays) &&
      options.expiresInDays > 0
        ? new Date(Date.now() + options.expiresInDays * 86_400_000).toISOString()
        : null;

    this.db
      .prepare(
        `INSERT INTO share_links (token, report_id, created_by, label, revoked, expires_at, created_at)
         VALUES (?, ?, ?, ?, 0, ?, ?)`
      )
      .run(token, reportId, userId, label, expiresAt, createdAt);

    return {
      token,
      reportId,
      label,
      revoked: false,
      expiresAt,
      createdAt,
    };
  }

  listShareLinks(userId: string, reportId: string): ShareLinkRecord[] | null {
    const owned = this.db
      .prepare('SELECT id FROM reports WHERE id = ? AND user_id = ?')
      .get(reportId, userId) as { id: string } | undefined;
    if (!owned) return null;

    const rows = this.db
      .prepare(
        `SELECT token, report_id, label, revoked, expires_at, created_at
         FROM share_links
         WHERE report_id = ? AND created_by = ?
         ORDER BY created_at DESC`
      )
      .all(reportId, userId) as Array<{
      token: string;
      report_id: string;
      label: string;
      revoked: number;
      expires_at: string | null;
      created_at: string;
    }>;

    return rows.map((r) => ({
      token: r.token,
      reportId: r.report_id,
      label: r.label,
      revoked: Boolean(r.revoked),
      expiresAt: r.expires_at,
      createdAt: r.created_at,
    }));
  }

  revokeShareLink(userId: string, token: string): boolean {
    const res = this.db
      .prepare(
        `UPDATE share_links SET revoked = 1
         WHERE token = ? AND created_by = ?`
      )
      .run(token, userId);
    return res.changes > 0;
  }

  getSharedReportByToken(token: string): SharedReportPayload | null {
    if (!token || token.length > 128) return null;
    const row = this.db
      .prepare(
        `SELECT s.token, s.label, s.revoked, s.expires_at, s.created_at, r.title, r.document_json
         FROM share_links s
         JOIN reports r ON r.id = s.report_id
         WHERE s.token = ?`
      )
      .get(token) as
      | {
          token: string;
          label: string;
          revoked: number;
          expires_at: string | null;
          created_at: string;
          title: string;
          document_json: string;
        }
      | undefined;

    if (!row || row.revoked) return null;
    if (row.expires_at && Date.parse(row.expires_at) <= Date.now()) {
      return null;
    }

    const document = JSON.parse(row.document_json) as Record<string, unknown>;
    return {
      token: row.token,
      title: row.title,
      label: row.label,
      createdAt: row.created_at,
      expiresAt: row.expires_at,
      readOnly: true,
      document,
    };
  }
}
