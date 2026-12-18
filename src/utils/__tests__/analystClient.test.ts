import { describe, expect, it } from 'vitest';
import { ColumnSchema, DataRow } from '../../types/bi';
import { buildVerifiedFactPack } from '../analystClient';

describe('buildVerifiedFactPack', () => {
  it('computes verified revenue, profit margin, cost, and MoM change locally', () => {
    const columns: ColumnSchema[] = [
      { id: 'd', name: 'OrderDate', type: 'date' },
      { id: 'r', name: 'Revenue', type: 'currency' },
      { id: 'p', name: 'Profit', type: 'currency' },
      { id: 'c', name: 'Cost', type: 'currency' },
    ];
    const rows: DataRow[] = [
      { OrderDate: '2025-01-10', Revenue: 1000, Profit: 250, Cost: 750 },
      { OrderDate: '2025-02-10', Revenue: 1500, Profit: 500, Cost: 1000 },
    ];

    const facts = buildVerifiedFactPack({ columns, rows });
    expect(facts.some((f) => f.label === 'Total Revenue' && f.value.includes('2,500'))).toBe(true);
    expect(facts.some((f) => f.label === 'Overall Profit margin' && f.value === '30.0%')).toBe(true);
    expect(facts.some((f) => f.label === 'Total Cost' && f.value.includes('1,750'))).toBe(true);
    expect(facts.some((f) => f.value === '+50.0%')).toBe(true);
  });

  it('returns empty array when rows or columns are empty', () => {
    expect(buildVerifiedFactPack({ columns: [], rows: [] })).toEqual([]);
  });
});
