import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MiniBISqliteStore, hashPassword, verifyPassword } from '../sqliteStore';

describe('MiniBISqliteStore', () => {
  let store: MiniBISqliteStore;

  beforeEach(() => {
    store = new MiniBISqliteStore(':memory:');
  });

  afterEach(() => {
    store.close();
  });

  it('hashes passwords with scrypt and enforces email/password validation', () => {
    const hash = hashPassword('StrongPass!2026');
    expect(hash.startsWith('scrypt$')).toBe(true);
    expect(verifyPassword('StrongPass!2026', hash)).toBe(true);
    expect(verifyPassword('WrongPass!2026', hash)).toBe(false);

    expect(() =>
      store.createUser({ email: 'not-an-email', password: 'StrongPass!2026' })
    ).toThrow('INVALID_EMAIL');

    expect(() =>
      store.createUser({ email: 'alice@example.com', password: 'short' })
    ).toThrow('WEAK_PASSWORD');
  });

  it('registers users, authenticates credentials, and manages sessions cleanly', () => {
    const { user, token } = store.createUser({
      email: 'Alice@Example.com',
      password: 'Password123!',
      displayName: 'Alice',
    });

    expect(user.email).toBe('alice@example.com');
    expect(user.displayName).toBe('Alice');
    expect(store.getUserByToken(token)?.id).toBe(user.id);

    expect(() =>
      store.createUser({ email: 'alice@example.com', password: 'Password123!' })
    ).toThrow('EMAIL_EXISTS');

    expect(store.authenticateCredentials('alice@example.com', 'Password123!')?.id).toBe(
      user.id
    );
    expect(store.authenticateCredentials('alice@example.com', 'wrong')).toBeNull();

    store.revokeSession(token);
    expect(store.getUserByToken(token)).toBeNull();
  });

  it('persists datasets and reports in SQLite while enforcing strict per-user ownership', () => {
    const alice = store.createUser({
      email: 'alice@example.com',
      password: 'Password123!',
    }).user;
    const bob = store.createUser({
      email: 'bob@example.com',
      password: 'Password123!',
    }).user;

    const ds = store.saveDataset(alice.id, {
      name: 'Sales 2026',
      columns: [{ id: 'c1', name: 'Amount', type: 'currency' }],
      rows: [{ Amount: 500 }],
    });

    expect(store.listDatasets(alice.id)).toHaveLength(1);
    expect(store.listDatasets(bob.id)).toHaveLength(0);
    expect(store.getDataset(alice.id, ds.id)?.rowCount).toBe(1);
    expect(store.getDataset(bob.id, ds.id)).toBeNull();
    expect(store.deleteDataset(bob.id, ds.id)).toBe(false);

    const rpt = store.saveReport(alice.id, {
      title: 'Executive Deck',
      datasetId: ds.id,
      document: {
        version: 1,
        datasetName: 'Sales 2026',
        columns: [{ id: 'c1', name: 'Amount', type: 'currency' }],
        rows: [{ Amount: 500 }],
        pages: [{ id: 'p1', name: 'Page 1', visuals: [] }],
        activePageId: 'p1',
        filters: [],
        snapshots: [
          {
            id: 'snap_1',
            name: 'Weekly Monday',
            pageId: 'p1',
            filters: [],
            cadence: 'weekly',
            createdAt: '2026-04-01T00:00:00Z',
          },
        ],
      },
    });

    expect(rpt.snapshotCount).toBe(1);
    expect(store.listReports(alice.id)).toHaveLength(1);
    expect(store.getReport(bob.id, rpt.id)).toBeNull();
    expect(store.deleteReport(bob.id, rpt.id)).toBe(false);
    expect(store.createShareLink(bob.id, rpt.id)).toBeNull();
  });

  it('creates, resolves, expires, and revokes read-only share links', () => {
    const alice = store.createUser({
      email: 'alice@example.com',
      password: 'Password123!',
    }).user;

    const rpt = store.saveReport(alice.id, {
      title: 'Board Report',
      document: {
        version: 1,
        datasetName: 'Board KPIs',
        columns: [],
        rows: [],
        pages: [{ id: 'p1', name: 'Overview', visuals: [] }],
        activePageId: 'p1',
        filters: [],
      },
    });

    const share = store.createShareLink(alice.id, rpt.id, {
      label: 'Q2 Stakeholders',
      expiresInDays: 7,
    });
    expect(share).not.toBeNull();
    expect(share!.revoked).toBe(false);

    const resolved = store.getSharedReportByToken(share!.token);
    expect(resolved).not.toBeNull();
    expect(resolved!.readOnly).toBe(true);
    expect(resolved!.title).toBe('Board Report');
    expect(resolved!.label).toBe('Q2 Stakeholders');

    // Cross-user revocation is rejected
    const bob = store.createUser({
      email: 'bob@example.com',
      password: 'Password123!',
    }).user;
    expect(store.revokeShareLink(bob.id, share!.token)).toBe(false);

    // Owner revocation immediately blocks access
    expect(store.revokeShareLink(alice.id, share!.token)).toBe(true);
    expect(store.getSharedReportByToken(share!.token)).toBeNull();
  });

  it('snapshots report versions on update, restores safely, enforces ownership, and reports storage status', () => {
    const alice = store.createUser({
      email: 'alice@example.com',
      password: 'Password123!',
    }).user;
    const bob = store.createUser({
      email: 'bob@example.com',
      password: 'Password123!',
    }).user;

    const initial = store.saveReport(alice.id, {
      title: 'Q1 Report',
      document: {
        version: 1,
        datasetName: 'Q1 Sales',
        columns: [],
        rows: [],
        pages: [{ id: 'p1', name: 'Page 1', visuals: [] }],
        activePageId: 'p1',
        filters: [],
      },
    });

    expect(store.listReportVersions(alice.id, initial.id)).toEqual([]);

    store.saveReport(alice.id, {
      id: initial.id,
      title: 'Q1 Report v2',
      document: {
        version: 1,
        datasetName: 'Q1 Sales Revised',
        columns: [],
        rows: [],
        pages: [
          { id: 'p1', name: 'Page 1', visuals: [] },
          { id: 'p2', name: 'Page 2', visuals: [] },
        ],
        activePageId: 'p1',
        filters: [],
      },
    });

    const versions = store.listReportVersions(alice.id, initial.id);
    expect(versions).toHaveLength(1);
    expect(versions![0].versionNumber).toBe(1);
    expect(versions![0].title).toBe('Q1 Report');
    expect(versions![0].pageCount).toBe(1);

    // Ownership isolation
    expect(store.listReportVersions(bob.id, initial.id)).toBeNull();
    expect(store.restoreReportVersion(bob.id, initial.id, versions![0].id)).toBeNull();

    // Restore original version
    const restored = store.restoreReportVersion(alice.id, initial.id, versions![0].id);
    expect(restored).not.toBeNull();
    expect(restored!.title).toBe('Q1 Report');
    expect(restored!.pageCount).toBe(1);
    // Restore also snapshots the displaced v2 state
    expect(store.listReportVersions(alice.id, initial.id)).toHaveLength(2);

    const status = store.getStorageStatus(alice.id);
    expect(status.engine).toBe('sqlite');
    expect(status.persistentPath).toBe(false);
    expect(status.reportCount).toBe(1);
    expect(status.versionCount).toBe(2);
  });
});
