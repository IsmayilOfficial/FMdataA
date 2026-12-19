import { describe, expect, it } from 'vitest';
import { ColumnSchema, DataRow } from '../../types/bi';
import { analyzeDataHealth } from '../dataHealth';

describe('analyzeDataHealth', () => {
  it('returns perfect score for empty dataset', () => {
    const report = analyzeDataHealth([], []);
    expect(report.healthScore).toBe(100);
    expect(report.issues).toEqual([]);
  });

  it('detects duplicate rows, missing values, whitespace, inconsistent categories, wrong types, and suspicious negatives', () => {
    const columns: ColumnSchema[] = [
      { id: 'c1', name: 'Category', type: 'text' },
      { id: 'c2', name: 'Revenue', type: 'currency' },
      { id: 'c3', name: 'RawAmount', type: 'text' },
      { id: 'c4', name: 'OrderId', type: 'id' },
    ];
    const rows: DataRow[] = [
      { Category: 'Electronics', Revenue: 100, RawAmount: '10', OrderId: 'O1' },
      { Category: 'Electronics', Revenue: 100, RawAmount: '10', OrderId: 'O1' },
      { Category: ' electronics ', Revenue: -25, RawAmount: '20', OrderId: 'O2' },
      { Category: 'Electronics', Revenue: null, RawAmount: '30', OrderId: 'O3' },
      { Category: 'Books', Revenue: 50, RawAmount: '40', OrderId: 'O4' },
    ];

    const report = analyzeDataHealth(columns, rows);
    const kinds = new Set(report.issues.map((i) => i.kind));

    expect(report.duplicateRows).toBe(1);
    expect(report.missingCells).toBe(1);
    expect(kinds.has('duplicate_rows')).toBe(true);
    expect(kinds.has('duplicate_ids')).toBe(true);
    expect(kinds.has('missing_values')).toBe(true);
    expect(kinds.has('whitespace')).toBe(true);
    expect(kinds.has('inconsistent_categories')).toBe(true);
    expect(kinds.has('wrong_type')).toBe(true);
    expect(kinds.has('suspicious_numeric')).toBe(true);
    expect(report.healthScore).toBeLessThan(100);
  });

  it('detects IQR outliers and unusual date gaps', () => {
    const columns: ColumnSchema[] = [
      { id: 'd1', name: 'OrderDate', type: 'date' },
      { id: 'n1', name: 'Sales', type: 'number' },
    ];
    const rows: DataRow[] = [
      { OrderDate: '2025-01-01', Sales: 10 },
      { OrderDate: '2025-01-02', Sales: 11 },
      { OrderDate: '2025-01-03', Sales: 10 },
      { OrderDate: '2025-01-04', Sales: 12 },
      { OrderDate: '2025-01-05', Sales: 11 },
      { OrderDate: '2025-01-06', Sales: 10 },
      { OrderDate: '2025-01-07', Sales: 12 },
      { OrderDate: '2025-03-01', Sales: 500 }, // big date gap + outlier
    ];

    const report = analyzeDataHealth(columns, rows);
    expect(report.issues.some((i) => i.kind === 'outliers')).toBe(true);
    expect(report.issues.some((i) => i.kind === 'date_gaps')).toBe(true);
  });

  it('marks destructive fixes so batch auto-fix can skip them safely', () => {
    const columns: ColumnSchema[] = [{ id: 'c1', name: 'Name', type: 'text' }];
    const rows: DataRow[] = [{ Name: 'Alice' }, { Name: 'Alice' }];
    const report = analyzeDataHealth(columns, rows);
    const dupIssue = report.issues.find((i) => i.kind === 'duplicate_rows');
    expect(dupIssue?.isDestructive).toBe(true);
  });

  it('populates affectedRows samples for invalid dates, suspicious negatives, and outliers', () => {
    const columns: ColumnSchema[] = [
      { id: 'd1', name: 'OrderDate', type: 'date' },
      { id: 'n1', name: 'Revenue', type: 'currency' },
    ];
    const rows: DataRow[] = [
      { OrderDate: '2025-01-01', Revenue: 100 },
      { OrderDate: '2025-01-02', Revenue: 105 },
      { OrderDate: '2025-01-03', Revenue: 98 },
      { OrderDate: '2025-01-04', Revenue: 102 },
      { OrderDate: '2025-01-05', Revenue: 101 },
      { OrderDate: '2025-01-06', Revenue: 99 },
      { OrderDate: 'not-a-date', Revenue: -50 },
      { OrderDate: '2025-01-08', Revenue: 9999 },
    ];

    const report = analyzeDataHealth(columns, rows);
    const badDate = report.issues.find((i) => i.kind === 'invalid_dates');
    const negIssue = report.issues.find((i) => i.kind === 'suspicious_numeric');
    const outlierIssue = report.issues.find((i) => i.kind === 'outliers');

    expect(badDate?.affectedRows?.some((r) => r.value === 'not-a-date')).toBe(true);
    expect(negIssue?.affectedRows?.some((r) => r.value === '-50')).toBe(true);
    expect(outlierIssue?.affectedRows?.some((r) => r.value === '9999')).toBe(true);
  });
});
