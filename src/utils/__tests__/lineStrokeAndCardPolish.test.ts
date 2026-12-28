import { describe, expect, it } from 'vitest';
import { resolveLineStrokeWidth } from '../visualFormatting.ts';

describe('resolveLineStrokeWidth', () => {
  it('maps thin, medium, and bold weights to expected stroke widths', () => {
    expect(resolveLineStrokeWidth('thin')).toBe(1.5);
    expect(resolveLineStrokeWidth('medium')).toBe(2.25);
    expect(resolveLineStrokeWidth('bold')).toBe(3.5);
  });

  it('defaults to medium stroke width when unset', () => {
    expect(resolveLineStrokeWidth(undefined)).toBe(2.25);
  });
});
