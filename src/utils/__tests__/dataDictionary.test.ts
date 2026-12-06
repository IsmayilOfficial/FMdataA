import { describe, expect, it } from 'vitest';
import { ColumnSchema, DataRow, MeasureDef } from '../../types/bi';
import { buildDataDictionary, getColumnTypeLabel } from '../dataDictionary';

describe('dataDictionary', () => {
  const columns: ColumnSchema[] = [
    { id: 'c1', name: 'Order Date', type: 'date' },
    { id: 'c2', name: 'Region', type: 'text' },
    { id: 'c3', name: 'Revenue', type: 'currency', description: 'Gross recognized revenue' },
    {
      id: 'c4',
      name: 'Margin',
      type: 'percentage',
      isCalculated: true,
      expression: 'DIVIDE([Profit], [Revenue])',
    },
  ];

  const rows: DataRow[] = [
    { 'Order Date': '2025-01-10', Region: 'North America', Revenue: 1200, Margin: 0.42 },
    { 'Order Date': '2025-02-15', Region: 'Europe', Revenue: 800, Margin: 0.35 },
    { 'Order Date': '2025-03-20', Region: '', Revenue: 1600, Margin: 0.5 },
  ];

  const measures: MeasureDef[] = [
    { id: 'm1', name: 'Total Sales', expression: 'SUM([Revenue])' },
  ];

  it('profiles column completeness, distinct counts, ranges, and custom/inferred descriptions', () => {
    const dict = buildDataDictionary(
      columns,
      rows,
      measures,
      { Region: 'Sales territory grouping' },
      { Revenue: { prefix: '$', decimals: 0 } }
    );

    expect(dict.totalRows).toBe(3);
    expect(dict.columns).toHaveLength(4);
    expect(dict.overallCompletenessPct).toBe(92);

    const dateEntry = dict.columns.find((c) => c.name === 'Order Date')!;
    expect(dateEntry.typeLabel).toBe('Date');
    expect(dateEntry.minMaxLabel).toBe('2025-01-10 → 2025-03-20');
    expect(dateEntry.distinctCount).toBe(3);
    expect(dateEntry.description).toContain('Temporal date dimension');

    const regionEntry = dict.columns.find((c) => c.name === 'Region')!;
    expect(regionEntry.nonNullCount).toBe(2);
    expect(regionEntry.missingCount).toBe(1);
    expect(regionEntry.completenessPct).toBe(67);
    expect(regionEntry.hasCustomDescription).toBe(true);
    expect(regionEntry.description).toBe('Sales territory grouping');

    const revEntry = dict.columns.find((c) => c.name === 'Revenue')!;
    expect(revEntry.hasCustomDescription).toBe(false);
    expect(revEntry.description).toBe('Gross recognized revenue');
    expect(revEntry.minMaxLabel).toBe('$800 – $1,600');

    const calcEntry = dict.columns.find((c) => c.name === 'Margin')!;
    expect(calcEntry.typeLabel).toBe('Percentage (fx)');
    expect(calcEntry.description).toContain('DIVIDE([Profit], [Revenue])');

    expect(dict.measures).toHaveLength(1);
    expect(dict.measures[0].description).toContain('SUM([Revenue])');
  });

  it('formats column type labels cleanly', () => {
    expect(getColumnTypeLabel('currency')).toBe('Currency');
    expect(getColumnTypeLabel('number', true)).toBe('Number (fx)');
  });
});
