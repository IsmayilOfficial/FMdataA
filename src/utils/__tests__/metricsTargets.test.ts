import { describe, expect, it } from 'vitest';
import { ColumnSchema, DataRow, MetricGoalDef } from '../../types/bi';
import {
  buildGoalSummaryStats,
  evaluateMetricGoal,
  findMatchingGoalForVisual,
  formatGoalTargetLabel,
} from '../metricsTargets';

describe('metricsTargets', () => {
  const columns: ColumnSchema[] = [
    { id: 'd', name: 'Month', type: 'date' },
    { id: 'r', name: 'Revenue', type: 'currency' },
    { id: 'c', name: 'Cost', type: 'currency' },
  ];
  const rows: DataRow[] = [
    { Month: '2025-01-01', Revenue: 40000, Cost: 20000 },
    { Month: '2025-02-01', Revenue: 50000, Cost: 25000 },
    { Month: '2025-03-01', Revenue: 60000, Cost: 32000 },
  ];

  it('evaluates higher-is-better goals with variance and MoM comparison', () => {
    const goal: MetricGoalDef = {
      id: 'g1',
      name: 'Total Revenue Target',
      category: 'revenue',
      metricField: 'Revenue',
      aggregation: 'sum',
      targetValue: 140000,
      direction: 'higher_is_better',
      period: 'all',
      unit: 'currency',
      createdAt: '2025-03-01T00:00:00Z',
    };

    const evaluated = evaluateMetricGoal(goal, rows, columns);
    expect(evaluated.actualValue).toBe(150000);
    expect(evaluated.variance).toBe(10000);
    expect(evaluated.status).toBe('exceeded');
    expect(evaluated.periodChangePct).toBeCloseTo(20, 1);
  });

  it('evaluates lower-is-better budget goals and monthly period slicing', () => {
    const budgetGoal: MetricGoalDef = {
      id: 'g2',
      name: 'Monthly Cost Cap',
      category: 'budget',
      metricField: 'Cost',
      aggregation: 'sum',
      targetValue: 30000,
      direction: 'lower_is_better',
      period: 'month',
      dateField: 'Month',
      unit: 'currency',
      createdAt: '2025-03-01T00:00:00Z',
    };

    const evaluated = evaluateMetricGoal(budgetGoal, rows, columns);
    expect(evaluated.actualValue).toBe(32000);
    expect(evaluated.status).toBe('at_risk');

    const summary = buildGoalSummaryStats([evaluated]);
    expect(summary.total).toBe(1);
    expect(summary.atRisk).toBe(1);
  });

  it('matches goals only to compatible visuals with the same metric and aggregation', () => {
    const goal: MetricGoalDef = {
      id: 'g3',
      name: 'Monthly Rev',
      category: 'revenue',
      metricField: 'Revenue',
      aggregation: 'sum',
      targetValue: 50000,
      direction: 'higher_is_better',
      period: 'month',
      unit: 'currency',
      createdAt: '2025-03-01T00:00:00Z',
    };

    expect(
      findMatchingGoalForVisual(
        { type: 'column', valueField: 'Revenue', aggregation: 'sum' },
        [goal]
      )?.id
    ).toBe('g3');

    // Different aggregation must not match (different scale)
    expect(
      findMatchingGoalForVisual(
        { type: 'column', valueField: 'Revenue', aggregation: 'average' },
        [goal]
      )
    ).toBeNull();

    // Case-insensitive field matching works for line/bar/kpi/gauge
    expect(
      findMatchingGoalForVisual(
        { type: 'line', valueField: 'revenue', aggregation: 'sum' },
        [goal]
      )?.id
    ).toBe('g3');

    // Incompatible visual types return null
    expect(
      findMatchingGoalForVisual(
        { type: 'pie', valueField: 'Revenue', aggregation: 'sum' },
        [goal]
      )
    ).toBeNull();

    expect(formatGoalTargetLabel(goal)).toContain('Monthly Rev:');
    expect(formatGoalTargetLabel(goal)).toContain('$50,000');
  });
});
