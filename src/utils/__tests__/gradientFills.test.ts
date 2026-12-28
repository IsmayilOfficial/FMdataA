import { describe, expect, it } from 'vitest';
import { computeGradientStops, sanitizeGradientId } from '../visualFormatting.ts';

describe('sanitizeGradientId', () => {
  it('replaces non-alphanumeric characters with underscores while preserving hyphens and underscores', () => {
    expect(sanitizeGradientId('vis-1:sales/2026 q1')).toBe('vis-1_sales_2026_q1');
  });
});

describe('computeGradientStops', () => {
  it('returns richer 3-stop area fade when smooth gradient is enabled', () => {
    const offLight = computeGradientStops('area', false, false);
    const onLight = computeGradientStops('area', true, false);
    const onDark = computeGradientStops('area', true, true);

    expect(offLight).toHaveLength(2);
    expect(onLight).toHaveLength(3);
    expect(onLight[0].opacity).toBeGreaterThan(offLight[0].opacity);
    expect(onDark[0].opacity).toBeGreaterThan(onLight[0].opacity);
    expect(onLight[2].opacity).toBeCloseTo(0.02);
  });

  it('orders vertical column stops from opaque top to lighter base', () => {
    const colStops = computeGradientStops('column', true, false);
    expect(colStops).toHaveLength(3);
    expect(colStops[0].opacity).toBe(1);
    expect(colStops[2].opacity).toBeLessThan(colStops[1].opacity);
  });

  it('orders horizontal bar stops from lighter base to opaque tip', () => {
    const barStops = computeGradientStops('bar', true, false);
    expect(barStops).toHaveLength(3);
    expect(barStops[2].opacity).toBe(1);
    expect(barStops[0].opacity).toBeLessThan(barStops[1].opacity);
  });
});
