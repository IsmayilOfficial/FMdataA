import { describe, expect, it } from 'vitest';
import { buildPageMarkdownSummary } from '../exporters.ts';
import { computeSeriesMean } from '../visualFormatting.ts';

describe('computeSeriesMean', () => {
  it('returns null when there are no finite values', () => {
    expect(computeSeriesMean([])).toBeNull();
    expect(computeSeriesMean([{ value: Number.NaN }, { value: Number.POSITIVE_INFINITY }])).toBeNull();
  });

  it('computes arithmetic mean ignoring non-finite entries', () => {
    expect(
      computeSeriesMean([{ value: 10 }, { value: 20 }, { value: Number.NaN }, { value: 30 }])
    ).toBe(20);
  });
});

describe('buildPageMarkdownSummary', () => {
  it('builds structured markdown with title, metadata, notes, KPI, and table rows', () => {
    const md = buildPageMarkdownSummary({
      reportTitle: 'Q4 Executive Report',
      reportSubtitle: 'Regional snapshot',
      pageName: 'Overview',
      datasetName: 'sales.csv',
      totalRowCount: 100,
      filteredRowCount: 40,
      filterLabels: ['Region = North'],
      speakerNotes: 'Focus on East growth.',
      generatedDate: '2026-12-28',
      visuals: [
        { title: 'Total Revenue', type: 'kpi', kpiValue: '$125,000' },
        {
          title: 'Revenue by Product',
          subtitle: 'Top sellers',
          type: 'column',
          rows: [
            { label: 'Alpha | Pro', value: '$75,000' },
            { label: 'Beta', value: '$50,000' },
          ],
          note: 'Driven by enterprise renewals.',
        },
      ],
    });

    expect(md).toContain('# Q4 Executive Report');
    expect(md).toContain('Regional snapshot');
    expect(md).toContain('- **Page**: Overview');
    expect(md).toContain('- **Rows**: 40 / 100');
    expect(md).toContain('- **Active filters**: Region = North');
    expect(md).toContain('## Speaker Notes');
    expect(md).toContain('Focus on East growth.');
    expect(md).toContain('**Value**: $125,000');
    expect(md).toContain('| Alpha \\| Pro | $75,000 |');
    expect(md).toContain('*Top sellers*');
    expect(md).toContain('> Driven by enterprise renewals.');
  });
});
