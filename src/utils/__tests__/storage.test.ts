import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { ReportDocument } from '../../types/bi';
import {
  EMPTY_REPORT,
  REPORT_STORAGE_KEY,
  clearReportStorage,
  loadReportFromStorage,
  saveReportToStorage,
} from '../storage';

function installMemoryLocalStorage(): Map<string, string> {
  const store = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockStorage,
    configurable: true,
    writable: true,
  });
  return store;
}

describe('IndexedDB storage & one-time localStorage migration', () => {
  const testDbName = 'mini-bi-storage-test';

  beforeEach(async () => {
    installMemoryLocalStorage();
    await clearReportStorage(testDbName);
  });

  it('migrates legacy localStorage report into IndexedDB once and removes localStorage key', async () => {
    const legacyReport: ReportDocument = {
      version: 1,
      datasetName: 'Legacy CSV',
      columns: [{ id: 'c1', name: 'Region', type: 'text' }],
      rows: [{ Region: 'EMEA' }],
      pages: [{ id: 'p1', name: 'Overview', visuals: [] }],
      activePageId: 'p1',
      filters: [],
    };
    localStorage.setItem(REPORT_STORAGE_KEY, JSON.stringify(legacyReport));

    const loaded = await loadReportFromStorage(testDbName);
    expect(loaded.datasetName).toBe('Legacy CSV');
    expect(loaded.rows).toEqual([{ Region: 'EMEA' }]);
    expect(localStorage.getItem(REPORT_STORAGE_KEY)).toBeNull();

    // Subsequent loads read directly from IndexedDB even if localStorage has stale data
    localStorage.setItem(
      REPORT_STORAGE_KEY,
      JSON.stringify({ ...legacyReport, datasetName: 'Should Be Ignored' })
    );
    const secondLoad = await loadReportFromStorage(testDbName);
    expect(secondLoad.datasetName).toBe('Legacy CSV');
  });

  it('saves and loads updated reports in IndexedDB', async () => {
    const initial = await loadReportFromStorage(testDbName);
    expect(initial).toEqual(EMPTY_REPORT);

    const updated: ReportDocument = {
      version: 1,
      datasetName: 'Q1 Sales',
      columns: [
        { id: 'c1', name: 'Region', type: 'text' },
        { id: 'c2', name: 'Amount', type: 'currency' },
      ],
      rows: [{ Region: 'APAC', Amount: '$4,500' }],
      pages: [{ id: 'p1', name: 'Page 1', visuals: [] }],
      activePageId: 'p1',
      filters: [],
      columnFormats: {
        Amount: { prefix: '$', decimals: 2 },
      },
    };
    await saveReportToStorage(updated, testDbName);

    const reloaded = await loadReportFromStorage(testDbName);
    expect(reloaded.datasetName).toBe('Q1 Sales');
    expect(reloaded.columns[1].type).toBe('currency');
    expect(reloaded.rows).toHaveLength(1);
    expect(reloaded.columnFormats).toEqual({
      Amount: { prefix: '$', decimals: 2 },
    });
  });
});
