import { describe, expect, it } from 'vitest';
import { ColumnSchema, DataRow, VisualConfig } from '../../types/bi';
import { computeVisualAggregation } from '../aggregator';
import {
  buildAccessibleTableModel,
  buildChartAriaSummary,
  computeKeyboardMoveOrResize,
} from '../chartAccessibility';

describe('chartAccessibility & keyboard grid navigation', () => {
  const baseVisual: VisualConfig = {
    id: 'vis_a',
    type: 'column',
    title: 'Sales by Region',
    categoryField: 'Region',
    valueField: 'Sales',
    aggregation: 'sum',
    dateGranularity: 'month',
    colorPalette: 'theme',
    colSpan: 6,
    colStart: 2,
    height: 300,
  };

  it('moves visuals horizontally within grid columns and reorders vertically on Arrow keys', () => {
    expect(computeKeyboardMoveOrResize(baseVisual, 'ArrowRight', false)).toEqual({
      kind: 'update',
      patch: { colStart: 3 },
    });
    expect(computeKeyboardMoveOrResize(baseVisual, 'ArrowLeft', false)).toEqual({
      kind: 'update',
      patch: { colStart: 1 },
    });
    expect(
      computeKeyboardMoveOrResize({ ...baseVisual, colStart: 1 }, 'ArrowLeft', false)
    ).toBeNull();
    expect(
      computeKeyboardMoveOrResize({ ...baseVisual, colStart: 7 }, 'ArrowRight', false)
    ).toBeNull();

    expect(computeKeyboardMoveOrResize(baseVisual, 'ArrowUp', false)).toEqual({
      kind: 'reorder',
      direction: -1,
    });
    expect(computeKeyboardMoveOrResize(baseVisual, 'ArrowDown', false)).toEqual({
      kind: 'reorder',
      direction: 1,
    });
  });

  it('resizes width colSpan and height cleanly with Shift + Arrow keys', () => {
    expect(computeKeyboardMoveOrResize(baseVisual, 'ArrowRight', true)).toEqual({
      kind: 'update',
      patch: { colSpan: 8, colStart: 2 },
    });
    expect(computeKeyboardMoveOrResize(baseVisual, 'ArrowLeft', true)).toEqual({
      kind: 'update',
      patch: { colSpan: 4, colStart: 2 },
    });

    // Expanding colSpan near right edge clamps colStart back inside 12 columns
    expect(
      computeKeyboardMoveOrResize({ ...baseVisual, colSpan: 6, colStart: 7 }, 'ArrowRight', true)
    ).toEqual({
      kind: 'update',
      patch: { colSpan: 8, colStart: 5 },
    });

    expect(computeKeyboardMoveOrResize(baseVisual, 'ArrowDown', true)).toEqual({
      kind: 'update',
      patch: { height: 320 },
    });
    expect(computeKeyboardMoveOrResize(baseVisual, 'ArrowUp', true)).toEqual({
      kind: 'update',
      patch: { height: 280 },
    });
    expect(
      computeKeyboardMoveOrResize({ ...baseVisual, height: 180 }, 'ArrowUp', true)
    ).toBeNull();
  });

  it('builds descriptive ARIA summaries and screen-reader table fallbacks', () => {
    const columns: ColumnSchema[] = [
      { id: 'c1', name: 'Region', type: 'text' },
      { id: 'c2', name: 'Sales', type: 'currency' },
    ];
    const rows: DataRow[] = [
      { Region: 'North', Sales: 1200 },
      { Region: 'South', Sales: 800 },
    ];

    const agg = computeVisualAggregation(
      rows,
      columns,
      baseVisual,
      [],
      []
    );

    const ariaSummary = buildChartAriaSummary(baseVisual, agg, 'Sum of Sales', {
      prefix: '$',
      decimals: 0,
    });
    expect(ariaSummary).toContain('Column chart titled Sales by Region');
    expect(ariaSummary).toContain('2 categories');
    expect(ariaSummary).toContain('North: $1,200');

    const table = buildAccessibleTableModel(baseVisual, agg, 'Sum of Sales', {
      prefix: '$',
      decimals: 0,
    });
    expect(table.headers).toEqual(['Region', 'Sum of Sales', 'Records']);
    expect(table.rows).toEqual([
      ['North', '$1,200', '1'],
      ['South', '$800', '1'],
    ]);
  });
});
