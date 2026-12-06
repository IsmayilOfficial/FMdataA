import { describe, expect, it } from 'vitest';
import { VisualConfig } from '../../types/bi';
import { autoLayoutVisuals } from '../gridSnapping';

function makeVisual(
  id: string,
  overrides: Partial<VisualConfig> = {}
): VisualConfig {
  return {
    id,
    type: 'column',
    title: id,
    categoryField: 'Region',
    valueField: 'Revenue',
    aggregation: 'sum',
    dateGranularity: 'month',
    colorPalette: 'blue',
    colSpan: 6,
    height: 320,
    ...overrides,
  };
}

describe('autoLayoutVisuals', () => {
  it('packs mismatched spans into exact 12-column rows and clears manual colStart pins', () => {
    const visuals: VisualConfig[] = [
      makeVisual('v1', { colSpan: 6, colStart: 7 }),
      makeVisual('v2', { colSpan: 8, colStart: 2 }),
      makeVisual('v3', { colSpan: 6 }),
      makeVisual('v4', { colSpan: 4 }),
    ];

    const laidOut = autoLayoutVisuals(visuals);
    expect(laidOut).toHaveLength(4);
    expect(laidOut.every((v) => v.colStart === undefined)).toBe(true);

    // Row 1: v2 (8) + v4 (4) = 12, Row 2: v1 (6) + v3 (6) = 12
    expect(laidOut.map((v) => v.id)).toEqual(['v2', 'v4', 'v1', 'v3']);
    expect(laidOut.map((v) => v.colSpan)).toEqual([8, 4, 6, 6]);
  });

  it('groups KPI cards at the top and expands incomplete rows to eliminate gaps', () => {
    const visuals: VisualConfig[] = [
      makeVisual('chart1', { type: 'bar', colSpan: 8, height: 320 }),
      makeVisual('kpi1', { type: 'kpi', colSpan: 3, height: 180 }),
      makeVisual('kpi2', { type: 'kpi', colSpan: 3, height: 180 }),
      makeVisual('kpi3', { type: 'kpi', colSpan: 3, height: 180 }),
      makeVisual('heatmap1', { type: 'heatmap', colSpan: 8, height: 340 }),
      makeVisual('slicer1', { type: 'slicer', colSpan: 4, height: 300 }),
    ];

    const laidOut = autoLayoutVisuals(visuals);

    // First 3 items should be KPIs expanded to 4 cols each (4+4+4=12) at 180px
    expect(laidOut.slice(0, 3).map((v) => v.id)).toEqual(['kpi1', 'kpi2', 'kpi3']);
    expect(laidOut.slice(0, 3).map((v) => v.colSpan)).toEqual([4, 4, 4]);
    expect(laidOut.slice(0, 3).map((v) => v.height)).toEqual([180, 180, 180]);

    // Next row: chart1 (8, originalIndex 0) + slicer1 (4) = 12, aligned to max height 320
    expect(laidOut.slice(3, 5).map((v) => v.id)).toEqual(['chart1', 'slicer1']);
    expect(laidOut.slice(3, 5).map((v) => v.colSpan)).toEqual([8, 4]);
    expect(laidOut.slice(3, 5).map((v) => v.height)).toEqual([320, 320]);

    // Final single item row: heatmap1 expanded from 8 -> 12
    expect(laidOut[5].id).toBe('heatmap1');
    expect(laidOut[5].colSpan).toBe(12);
  });

  it('aligns heights of visuals placed in the same row', () => {
    const visuals: VisualConfig[] = [
      makeVisual('hm', { type: 'heatmap', colSpan: 8, height: 340 }),
      makeVisual('tbl', { type: 'table', colSpan: 4, height: 280 }),
    ];

    const laidOut = autoLayoutVisuals(visuals);
    expect(laidOut.map((v) => v.colSpan)).toEqual([8, 4]);
    expect(laidOut.map((v) => v.height)).toEqual([340, 340]);
  });

  it('returns empty array unchanged', () => {
    expect(autoLayoutVisuals([])).toEqual([]);
  });
});
