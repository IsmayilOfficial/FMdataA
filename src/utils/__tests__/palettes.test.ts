import { describe, expect, it } from 'vitest';
import {
  GLOBAL_COLOR_SCHEMES,
  getGlobalColorScheme,
  isGlobalColorSchemeId,
  resolveSchemePalette,
} from '../palettes';

describe('global color schemes', () => {
  it('provides Modern, Corporate, Vibrant, and Monochrome presets', () => {
    expect(GLOBAL_COLOR_SCHEMES.map((s) => s.label)).toEqual([
      'Modern',
      'Corporate',
      'Vibrant',
      'Monochrome',
    ]);
    for (const scheme of GLOBAL_COLOR_SCHEMES) {
      expect(isGlobalColorSchemeId(scheme.id)).toBe(true);
      expect(scheme.colors.length).toBeGreaterThanOrEqual(6);
    }
  });

  it('adapts monochrome and corporate palettes for dark mode legibility', () => {
    const mono = getGlobalColorScheme('monochrome');
    const lightMono = resolveSchemePalette(mono, false);
    const darkMono = resolveSchemePalette(mono, true);
    expect(lightMono.primary).toBe('#1e293b');
    expect(darkMono.primary).toBe('#e2e8f0');
    expect(darkMono.colors[0]).toBe('#f8fafc');
  });

  it('falls back to Modern for unknown scheme IDs', () => {
    expect(getGlobalColorScheme('unknown').id).toBe('modern');
    expect(isGlobalColorSchemeId('unknown')).toBe(false);
  });
});
