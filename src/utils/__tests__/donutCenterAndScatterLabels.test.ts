import { describe, expect, it } from 'vitest';
import { computeDonutCenterTotal, truncateScatterPointLabel } from '../visualFormatting.ts';

describe('computeDonutCenterTotal', () => {
  it('sums finite slice values and ignores NaN or Infinity', () => {
    expect(
      computeDonutCenterTotal([
        { value: 120 },
        { value: Number.NaN },
        { value: 80 },
        { value: Number.POSITIVE_INFINITY },
      ])
    ).toBe(200);
  });

  it('returns 0 for empty input', () => {
    expect(computeDonutCenterTotal([])).toBe(0);
  });
});

describe('truncateScatterPointLabel', () => {
  it('returns trimmed short labels unchanged', () => {
    expect(truncateScatterPointLabel('  North  ', 14)).toBe('North');
    expect(truncateScatterPointLabel('', 14)).toBe('');
    expect(truncateScatterPointLabel(null, 14)).toBe('');
  });

  it('truncates long labels with an ellipsis', () => {
    expect(truncateScatterPointLabel('Enterprise Cloud Plan', 14)).toBe('Enterprise Cl…');
  });
});
