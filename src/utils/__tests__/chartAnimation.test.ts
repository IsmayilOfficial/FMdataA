import { describe, expect, it } from 'vitest';
import {
  buildChartMotionKey,
  computeStaggerDelayMs,
  getStaggerStyle,
} from '../chartAnimation';

describe('chartAnimation helpers', () => {
  it('caps stagger delays so large series finish promptly', () => {
    expect(computeStaggerDelayMs(0)).toBe(0);
    expect(computeStaggerDelayMs(3, 25, 10)).toBe(75);
    expect(computeStaggerDelayMs(45, 25, 10)).toBe(250);
    expect(getStaggerStyle(2, false)).toBeUndefined();
    expect(getStaggerStyle(2, true, 30, 10)).toEqual({ animationDelay: '60ms' });
  });

  it('produces identical motion keys for identical dataset and filters, and changes on new dataset or filter', () => {
    const base = buildChartMotionKey({
      datasetKey: 'ds_1',
      externalFilters: [
        {
          id: 'f1',
          sourceVisualId: 'slicer_1',
          field: 'Region',
          granularity: 'full',
          values: ['North', 'East'],
        },
      ],
      categoryField: 'Category',
      valueField: 'Revenue',
      aggregation: 'sum',
      granularity: 'month',
      drillPath: [],
    });

    const same = buildChartMotionKey({
      datasetKey: 'ds_1',
      externalFilters: [
        {
          id: 'f1',
          sourceVisualId: 'slicer_1',
          field: 'Region',
          granularity: 'full',
          values: ['North', 'East'],
        },
      ],
      categoryField: 'Category',
      valueField: 'Revenue',
      aggregation: 'sum',
      granularity: 'month',
      drillPath: [],
    });

    const newDataset = buildChartMotionKey({
      datasetKey: 'ds_2',
      externalFilters: [
        {
          id: 'f1',
          sourceVisualId: 'slicer_1',
          field: 'Region',
          granularity: 'full',
          values: ['North', 'East'],
        },
      ],
      categoryField: 'Category',
      valueField: 'Revenue',
      aggregation: 'sum',
      granularity: 'month',
      drillPath: [],
    });

    const changedFilter = buildChartMotionKey({
      datasetKey: 'ds_1',
      externalFilters: [
        {
          id: 'f1',
          sourceVisualId: 'slicer_1',
          field: 'Region',
          granularity: 'full',
          values: ['West'],
        },
      ],
      categoryField: 'Category',
      valueField: 'Revenue',
      aggregation: 'sum',
      granularity: 'month',
      drillPath: [],
    });

    const drilled = buildChartMotionKey({
      datasetKey: 'ds_1',
      externalFilters: [
        {
          id: 'f1',
          sourceVisualId: 'slicer_1',
          field: 'Region',
          granularity: 'full',
          values: ['North', 'East'],
        },
      ],
      categoryField: 'Category',
      valueField: 'Revenue',
      aggregation: 'sum',
      granularity: 'month',
      drillPath: { year: '2025', quarter: 'Q1' },
    });

    expect(base).toBe(same);
    expect(base).not.toBe(newDataset);
    expect(base).not.toBe(changedFilter);
    expect(base).not.toBe(drilled);
  });
});
