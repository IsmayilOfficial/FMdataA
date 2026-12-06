import { describe, expect, it } from 'vitest';
import { ColumnSchema, DataRow } from '../../types/bi';
import {
  evaluateMeasureExpression,
  evaluateRowExpression,
  validateExpression,
} from '../expressionParser';
import { computeVisualAggregation } from '../aggregator';

const COLUMNS: ColumnSchema[] = [
  { id: 'c1', name: 'Order Date', type: 'date' },
  { id: 'c2', name: 'Region', type: 'text' },
  { id: 'c3', name: 'Revenue', type: 'currency' },
  { id: 'c4', name: 'Cost', type: 'currency' },
  { id: 'c5', name: 'Units', type: 'number' },
];

const ROWS: DataRow[] = [
  { 'Order Date': '2024-01-15', Region: 'North', Revenue: 100, Cost: 40, Units: 2 },
  { 'Order Date': '2024-02-10', Region: 'North', Revenue: 150, Cost: 60, Units: 3 },
  { 'Order Date': '2024-03-05', Region: 'South', Revenue: 250, Cost: 100, Units: 5 },
  { 'Order Date': '2025-01-20', Region: 'North', Revenue: 125, Cost: 50, Units: 2 },
  { 'Order Date': '2025-02-14', Region: 'South', Revenue: 300, Cost: 120, Units: 6 },
];

describe('expressionParser (safe AST parser, no eval)', () => {
  it('evaluates calculated column arithmetic, IF, DIVIDE, YEAR, and MONTH', () => {
    const profit = evaluateRowExpression('[Revenue] - [Cost]', ROWS[0], COLUMNS);
    expect(profit).toBe(60);

    const marginRatio = evaluateRowExpression(
      'DIVIDE([Revenue] - [Cost], [Revenue], 0) * 100',
      ROWS[0],
      COLUMNS
    );
    expect(marginRatio).toBeCloseTo(60, 5);

    const divByZeroFallback = evaluateRowExpression(
      'DIVIDE([Revenue], 0, -1)',
      ROWS[0],
      COLUMNS
    );
    expect(divByZeroFallback).toBe(-1);

    const divOperatorZero = evaluateRowExpression(
      '[Revenue] / 0',
      ROWS[0],
      COLUMNS
    );
    expect(divOperatorZero).toBeNull();

    const tier = evaluateRowExpression(
      'IF([Revenue] >= 200, "High", "Standard")',
      ROWS[2],
      COLUMNS
    );
    expect(tier).toBe('High');

    expect(evaluateRowExpression('YEAR([Order Date])', ROWS[0], COLUMNS)).toBe(2024);
    expect(evaluateRowExpression('MONTH([Order Date])', ROWS[1], COLUMNS)).toBe(2);
  });

  it('evaluates measure aggregates SUM, AVG, COUNT, DISTINCTCOUNT, DIVIDE, and IF', () => {
    expect(
      evaluateMeasureExpression('SUM([Revenue])', { rows: ROWS, columns: COLUMNS })
    ).toBe(925);

    expect(
      evaluateMeasureExpression('AVG([Revenue])', { rows: ROWS, columns: COLUMNS })
    ).toBe(185);

    expect(
      evaluateMeasureExpression('COUNT(*)', { rows: ROWS, columns: COLUMNS })
    ).toBe(5);

    expect(
      evaluateMeasureExpression('DISTINCTCOUNT([Region])', { rows: ROWS, columns: COLUMNS })
    ).toBe(2);

    const marginPct = evaluateMeasureExpression(
      'DIVIDE(SUM([Revenue]) - SUM([Cost]), SUM([Revenue]), 0) * 100',
      { rows: ROWS, columns: COLUMNS }
    );
    expect(marginPct).toBeCloseTo(60, 4);

    expect(
      evaluateMeasureExpression(
        'IF(SUM([Revenue]) > 500, SUM([Units]), 0)',
        { rows: ROWS, columns: COLUMNS }
      )
    ).toBe(18);
  });

  it('evaluates time-intelligence helpers YTD, PREVIOUS_PERIOD, and YOY_PCT across buckets', () => {
    const result = computeVisualAggregation(
      ROWS,
      COLUMNS,
      {
        id: 'vis_ti',
        type: 'line',
        title: 'YOY',
        categoryField: 'Order Date',
        valueField: 'YoY Growth',
        aggregation: 'sum',
        dateGranularity: 'month',
        colorPalette: 'theme',
        colSpan: 6,
        height: 300,
      },
      [],
      [],
      [{ id: 'm_yoy', name: 'YoY Growth', expression: 'YOY_PCT(SUM([Revenue]))' }]
    );

    const jan2025 = result.chartData.find((d) => d.key === '2025-01');
    const feb2025 = result.chartData.find((d) => d.key === '2025-02');
    // Jan 2025 = 125 vs Jan 2024 = 100 -> +25%
    expect(jan2025?.value).toBeCloseTo(25, 4);
    // Feb 2025 = 300 vs Feb 2024 = 150 -> +100%
    expect(feb2025?.value).toBeCloseTo(100, 4);

    // Test YTD and PREVIOUS_PERIOD directly for month 2024-02
    const feb2024Rows = ROWS.filter((r) => r['Order Date'] === '2024-02-10');
    const ytdFeb = evaluateMeasureExpression('YTD(SUM([Revenue]), [Order Date])', {
      rows: feb2024Rows,
      baselineRows: ROWS,
      columns: COLUMNS,
      dateField: 'Order Date',
      dateGranularity: 'month',
      bucketKey: '2024-02',
    });
    // Jan 2024 (100) + Feb 2024 (150) = 250
    expect(ytdFeb).toBe(250);

    const prevPeriodFeb = evaluateMeasureExpression(
      'PREVIOUS_PERIOD(SUM([Revenue]), [Order Date])',
      {
        rows: feb2024Rows,
        baselineRows: ROWS,
        columns: COLUMNS,
        dateField: 'Order Date',
        dateGranularity: 'month',
        bucketKey: '2024-02',
      }
    );
    // Jan 2024 = 100
    expect(prevPeriodFeb).toBe(100);
  });

  it('returns clear inline validation errors for invalid expressions', () => {
    const empty = validateExpression('   ', { mode: 'column', columns: COLUMNS });
    expect(empty.valid).toBe(false);
    expect(empty.error).toMatch(/Enter an expression/i);

    const unknownCol = validateExpression('[MissingCol] + 1', {
      mode: 'column',
      columns: COLUMNS,
    });
    expect(unknownCol.valid).toBe(false);
    expect(unknownCol.error).toContain('Unknown column');

    const unclosedBracket = validateExpression('[Revenue + 1', {
      mode: 'column',
      columns: COLUMNS,
    });
    expect(unclosedBracket.valid).toBe(false);
    expect(unclosedBracket.error).toContain('Unclosed column bracket');

    const aggInCol = validateExpression('SUM([Revenue])', {
      mode: 'column',
      columns: COLUMNS,
    });
    expect(aggInCol.valid).toBe(false);
    expect(aggInCol.error).toContain('only be used in Measures');

    const bareColInMeasure = validateExpression('[Revenue] * 2', {
      mode: 'measure',
      columns: COLUMNS,
    });
    expect(bareColInMeasure.valid).toBe(false);
    expect(bareColInMeasure.error).toContain('wrapped in an aggregate function');

    const unknownFn = validateExpression('FOOBAR([Revenue])', {
      mode: 'measure',
      columns: COLUMNS,
    });
    expect(unknownFn.valid).toBe(false);
    expect(unknownFn.error).toContain('Unknown function');
  });
});
