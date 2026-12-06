import { describe, expect, it } from 'vitest';
import { ColumnSchema, MeasureDef } from '../../types/bi';
import {
  containsUnsafeCodePattern,
  hasForbiddenRawRowsField,
  validateAndResolveAskDataResponse,
  validateAskDataRequest,
  validateTrendAnalysisRequest,
} from '../askDataSchema';
import { SlidingWindowRateLimiter } from '../rateLimiter';

const sampleColumns: ColumnSchema[] = [
  { id: 'c1', name: 'OrderDate', type: 'date' },
  { id: 'c2', name: 'Region', type: 'text' },
  { id: 'c3', name: 'Category', type: 'text' },
  { id: 'c4', name: 'Revenue', type: 'currency' },
  { id: 'c5', name: 'Profit', type: 'currency' },
];

const sampleMeasures: MeasureDef[] = [
  { id: 'm1', name: 'MarginPct', expression: 'DIVIDE(SUM(Profit), SUM(Revenue))' },
];

describe('askDataSchema & API hardening', () => {
  it('enforces sliding-window rate limits per client key and resets after window expires', () => {
    const limiter = new SlidingWindowRateLimiter({ maxRequests: 3, windowMs: 10_000 });
    const t0 = 1_000_000;

    expect(limiter.check('10.0.0.1', t0)).toMatchObject({ allowed: true, remaining: 2 });
    expect(limiter.check('10.0.0.1', t0 + 100)).toMatchObject({ allowed: true, remaining: 1 });
    expect(limiter.check('10.0.0.1', t0 + 200)).toMatchObject({ allowed: true, remaining: 0 });

    const blocked = limiter.check('10.0.0.1', t0 + 300);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(9);

    // Different client IP is unaffected
    expect(limiter.check('10.0.0.2', t0 + 300).allowed).toBe(true);

    // After sliding window passes t0 + 10_001, earliest slot opens
    expect(limiter.check('10.0.0.1', t0 + 10_001).allowed).toBe(true);
  });

  it('rejects raw row payloads on both /api/trend-analysis and /api/ask-data requests', () => {
    expect(hasForbiddenRawRowsField({ sampleRows: [{ Revenue: 100 }] })).toBe('sampleRows');
    expect(hasForbiddenRawRowsField({ rows: [{ Revenue: 100 }] })).toBe('rows');

    const trendCheck = validateTrendAnalysisRequest({
      datasetName: 'Sales',
      filteredRowCount: 50,
      totalRowCount: 100,
      sampleRows: [{ Region: 'East', Revenue: 10 }],
    });
    expect(trendCheck.ok).toBe(false);
    if (!trendCheck.ok) {
      expect(trendCheck.status).toBe(400);
      expect(trendCheck.error).toMatch(/Raw row/i);
    }

    const askCheck = validateAskDataRequest({
      question: 'Show revenue by region',
      datasetName: 'Sales',
      filteredRowCount: 50,
      totalRowCount: 50,
      columns: [{ name: 'Region', type: 'text' }],
      rawRows: [{ Region: 'East' }],
    });
    expect(askCheck.ok).toBe(false);

    const validTrend = validateTrendAnalysisRequest({
      datasetName: 'Sales',
      filteredRowCount: 50,
      totalRowCount: 100,
      seasonalityDetection: true,
      columns: [{ name: 'Revenue', type: 'currency' }],
      numericSummary: [{ column: 'Revenue', sum: 5000, average: 100, min: 20, max: 300, records: 50 }],
      categoryBreakdowns: [],
      timeSeries: [{ period: 'Jan 2025', value: 1200, count: 12 }],
    });
    expect(validTrend.ok).toBe(true);
  });

  it('rejects script/code injection patterns in questions and model outputs', () => {
    expect(containsUnsafeCodePattern('eval(process.env.KEY)')).toBe(true);
    expect(containsUnsafeCodePattern('<script>alert(1)</script>')).toBe(true);

    const badAsk = validateAskDataRequest({
      question: 'Run eval(1+1) on revenue',
      datasetName: 'Sales',
      filteredRowCount: 10,
      totalRowCount: 10,
      columns: [{ name: 'Revenue', type: 'currency' }],
    });
    expect(badAsk.ok).toBe(false);

    const unsafeModelOutput = validateAndResolveAskDataResponse(
      {
        visual: {
          type: 'bar',
          title: '<script>alert(1)</script>',
          categoryField: 'Region',
          valueField: 'Revenue',
          aggregation: 'sum',
          dateGranularity: 'month',
        },
        filters: [],
        explanation: 'Shows revenue by region.',
      },
      sampleColumns
    );
    expect(unsafeModelOutput.ok).toBe(false);
  });

  it('validates Ask Your Data visual config strictly against dataset columns and measures', () => {
    const valid = validateAndResolveAskDataResponse(
      {
        visual: {
          type: 'combo',
          title: 'Revenue and Profit Margin by Region',
          categoryField: 'region', // case-insensitive resolution
          valueField: 'revenue',
          secondaryValueField: 'MarginPct',
          aggregation: 'sum',
          dateGranularity: 'month',
          showForecast: true,
          showConfidenceBand: true,
          anomalyMethod: 'zscore',
        },
        filters: [{ field: 'Category', values: ['Electronics'], granularity: 'full' }],
        explanation: 'Combines revenue bars with profit margin line for Electronics.',
      },
      sampleColumns,
      sampleMeasures
    );

    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.result.visual.categoryField).toBe('Region');
      expect(valid.result.visual.valueField).toBe('Revenue');
      expect(valid.result.visual.secondaryValueField).toBe('MarginPct');
      expect(valid.result.filters).toEqual([
        { field: 'Category', values: ['Electronics'], granularity: 'full' },
      ]);
    }

    // Reject unknown visual types and hallucinated columns
    const badType = validateAndResolveAskDataResponse(
      {
        visual: {
          type: 'executable_widget',
          title: 'Hack',
          categoryField: 'Region',
          valueField: 'Revenue',
          aggregation: 'sum',
        },
      },
      sampleColumns
    );
    expect(badType.ok).toBe(false);

    const badColumn = validateAndResolveAskDataResponse(
      {
        visual: {
          type: 'bar',
          title: 'Test',
          categoryField: 'NonExistentColumn',
          valueField: 'Revenue',
          aggregation: 'sum',
        },
      },
      sampleColumns
    );
    expect(badColumn.ok).toBe(false);

    const badFilterCol = validateAndResolveAskDataResponse(
      {
        visual: {
          type: 'kpi',
          title: 'Total Revenue',
          categoryField: 'Region',
          valueField: 'Revenue',
          aggregation: 'sum',
        },
        filters: [{ field: 'SecretColumn', values: ['X'], granularity: 'full' }],
      },
      sampleColumns
    );
    expect(badFilterCol.ok).toBe(false);
  });
});
