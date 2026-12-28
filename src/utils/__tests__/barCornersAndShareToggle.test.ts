import { describe, expect, it } from 'vitest';
import { resolveBarCornerRadius } from '../visualFormatting.ts';

describe('resolveBarCornerRadius', () => {
  it('returns zero radius tuple for square corners', () => {
    expect(resolveBarCornerRadius('square', 'vertical')).toEqual([0, 0, 0, 0]);
    expect(resolveBarCornerRadius('square', 'horizontal')).toEqual([0, 0, 0, 0]);
    expect(resolveBarCornerRadius('square', 'all')).toEqual([0, 0, 0, 0]);
  });

  it('returns orientation-appropriate rounded corner tuples by default', () => {
    expect(resolveBarCornerRadius('rounded', 'vertical')).toEqual([4, 4, 0, 0]);
    expect(resolveBarCornerRadius('rounded', 'horizontal')).toEqual([0, 4, 4, 0]);
    expect(resolveBarCornerRadius('rounded', 'all')).toEqual([4, 4, 4, 4]);
    expect(resolveBarCornerRadius(undefined, 'vertical', 6)).toEqual([6, 6, 0, 0]);
  });
});
