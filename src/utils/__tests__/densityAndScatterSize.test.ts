import { describe, expect, it } from 'vitest';
import { resolveScatterDotRadius } from '../visualFormatting.ts';

describe('resolveScatterDotRadius', () => {
  it('maps small, medium, and large sizes to distinct pixel radii', () => {
    expect(resolveScatterDotRadius('small')).toBe(3.5);
    expect(resolveScatterDotRadius('medium')).toBe(5.5);
    expect(resolveScatterDotRadius('large')).toBe(8);
  });

  it('defaults to medium radius when undefined', () => {
    expect(resolveScatterDotRadius(undefined)).toBe(5.5);
  });
});
