import { describe, expect, it } from 'vitest';
import { ColumnSchema, DataRow, MetricGoalDef } from '../../types/bi';
import {
  buildVerifiedFactPack,
  computeDriverAndCorrelationPack,
  computeExecutiveBrief,
} from '../analystClient';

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

  it('includes evaluated active Business Goals in verified facts', () => {
    const columns: ColumnSchema[] = [{ id: 'r', name: 'Revenue', type: 'currency' }];
    const rows: DataRow[] = [{ Revenue: 8000 }, { Revenue: 4000 }];
    const goals: MetricGoalDef[] = [
      {
        id: 'g1',
        name: 'Quarterly Revenue',
        category: 'revenue',
        metricField: 'Revenue',
        aggregation: 'sum',
        targetValue: 10000,
        direction: 'higher_is_better',
        period: 'all',
        unit: 'currency',
        createdAt: '2025-01-01T00:00:00.000Z',
      },
    ];
    const facts = buildVerifiedFactPack({ columns, rows, goals });
    expect(facts.some((f) => f.label === 'Goal: Quarterly Revenue' && f.detail.includes('exceeded'))).toBe(true);
  });

  it('returns empty array when rows or columns are empty', () => {
    expect(buildVerifiedFactPack({ columns: [], rows: [] })).toEqual([]);
  });
});

describe('computeDriverAndCorrelationPack', () => {
  it('identifies top/bottom drivers and Pearson correlation across numeric columns', () => {
    const columns: ColumnSchema[] = [
      { id: 'cat', name: 'Region', type: 'text' },
      { id: 'rev', name: 'Revenue', type: 'currency' },
      { id: 'qty', name: 'Units', type: 'number' },
    ];
    const rows: DataRow[] = [
      { Region: 'North', Revenue: 100, Units: 10 },
      { Region: 'North', Revenue: 200, Units: 20 },
      { Region: 'South', Revenue: 300, Units: 30 },
      { Region: 'West', Revenue: 50, Units: 5 },
    ];

    const pack = computeDriverAndCorrelationPack({ columns, rows });
    expect(pack.drivers.length).toBeGreaterThanOrEqual(2);
    expect(pack.drivers[0].label).toContain('North');
    expect(pack.drivers[0].direction).toBe('positive');
    expect(pack.correlations.length).toBe(1);
    expect(pack.correlations[0].r).toBe('+1.00');
  });
});

describe('computeExecutiveBrief', () => {
  it('summarizes totals, MoM delta, top driver, correlation, and goals', () => {
    const columns: ColumnSchema[] = [
      { id: 'd', name: 'OrderDate', type: 'date' },
      { id: 'cat', name: 'Category', type: 'text' },
      { id: 'rev', name: 'Revenue', type: 'currency' },
      { id: 'prof', name: 'Profit', type: 'currency' },
    ];
    const rows: DataRow[] = [
      { OrderDate: '2025-01-05', Category: 'Software', Revenue: 1000, Profit: 400 },
      { OrderDate: '2025-01-12', Category: 'Hardware', Revenue: 500, Profit: 100 },
      { OrderDate: '2025-02-05', Category: 'Software', Revenue: 1800, Profit: 720 },
      { OrderDate: '2025-02-15', Category: 'Hardware', Revenue: 600, Profit: 120 },
    ];
    const goals: MetricGoalDef[] = [
      {
        id: 'g1',
        name: 'Revenue Goal',
        category: 'revenue',
        metricField: 'Revenue',
        aggregation: 'sum',
        targetValue: 3000,
        direction: 'higher_is_better',
        period: 'all',
        unit: 'currency',
        createdAt: '2025-01-01T00:00:00.000Z',
      },
    ];

    const brief = computeExecutiveBrief({
      datasetName: 'Q1 Sales',
      columns,
      rows,
      goals,
    });

    expect(brief).not.toBeNull();
    expect(brief?.headline).toContain('Software');
    expect(brief?.topDriver?.label).toContain('Software');
    expect(brief?.metrics.some((m) => m.delta?.includes('MoM'))).toBe(true);
    expect(brief?.goalsSummary?.onTrackOrExceeded).toBe(1);
    expect(brief?.topCorrelation?.r).toBeGreaterThan(0.9);
  });
});
