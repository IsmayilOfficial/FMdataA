import { describe, expect, it } from 'vitest';
import {
  clampPresentationInterval,
  DEFAULT_PRESENTATION_INTERVALS,
  resolveAnnotationPinColor,
  resolveCardSurfaceStyle,
  resolveGridlineStyle,
} from '../visualFormatting.ts';

describe('resolveCardSurfaceStyle', () => {
  it('resolves flat style by default or when unspecified', () => {
    const lightDefault = resolveCardSurfaceStyle(undefined, false);
    expect(lightDefault.surfaceStyle).toBe('flat');
    expect(lightDefault.containerClass).toContain('border-slate-200');
    expect(lightDefault.defaultBgAlpha).toBe(1);

    const darkDefault = resolveCardSurfaceStyle(undefined, true);
    expect(darkDefault.surfaceStyle).toBe('flat');
    expect(darkDefault.containerClass).toContain('border-slate-800');
    expect(darkDefault.defaultBgAlpha).toBe(1);

    const explicitFlat = resolveCardSurfaceStyle('flat', false);
    expect(explicitFlat.surfaceStyle).toBe('flat');
  });

  it('resolves elevated card appearance with shadow and border elevation', () => {
    const lightElevated = resolveCardSurfaceStyle('elevated', false);
    expect(lightElevated.surfaceStyle).toBe('elevated');
    expect(lightElevated.containerClass).toContain('shadow-lg');
    expect(lightElevated.containerClass).toContain('shadow-slate-200/85');
    expect(lightElevated.defaultBgAlpha).toBe(1);

    const darkElevated = resolveCardSurfaceStyle('elevated', true);
    expect(darkElevated.surfaceStyle).toBe('elevated');
    expect(darkElevated.containerClass).toContain('shadow-xl');
    expect(darkElevated.containerClass).toContain('shadow-black/45');
    expect(darkElevated.defaultBgAlpha).toBe(1);
  });

  it('resolves glassmorphic card appearance with backdrop-blur and translucent alphas', () => {
    const lightGlass = resolveCardSurfaceStyle('glass', false);
    expect(lightGlass.surfaceStyle).toBe('glass');
    expect(lightGlass.containerClass).toContain('backdrop-blur-md');
    expect(lightGlass.containerClass).toContain('border-white/80');
    expect(lightGlass.defaultBgAlpha).toBe(0.72);

    const darkGlass = resolveCardSurfaceStyle('glass', true);
    expect(darkGlass.surfaceStyle).toBe('glass');
    expect(darkGlass.containerClass).toContain('backdrop-blur-md');
    expect(darkGlass.containerClass).toContain('border-slate-700/60');
    expect(darkGlass.defaultBgAlpha).toBe(0.65);
  });
});

describe('clampPresentationInterval', () => {
  it('keeps valid presentation intervals between 3 and 300 seconds', () => {
    expect(clampPresentationInterval(5)).toBe(5);
    expect(clampPresentationInterval(20)).toBe(20);
    expect(clampPresentationInterval(45.4)).toBe(45);
    expect(clampPresentationInterval(300)).toBe(300);
  });

  it('clamps intervals below 3 seconds up to 3', () => {
    expect(clampPresentationInterval(0)).toBe(3);
    expect(clampPresentationInterval(-10)).toBe(3);
    expect(clampPresentationInterval(2)).toBe(3);
  });

  it('clamps intervals above 300 seconds down to 300', () => {
    expect(clampPresentationInterval(301)).toBe(300);
    expect(clampPresentationInterval(600)).toBe(300);
  });

  it('falls back to default fallback (20s) or custom fallback on non-finite values', () => {
    expect(clampPresentationInterval(Number.NaN)).toBe(20);
    expect(clampPresentationInterval(Number.POSITIVE_INFINITY, 15)).toBe(15);
    expect(clampPresentationInterval(Number.NEGATIVE_INFINITY, 30)).toBe(30);
  });

  it('provides standard presentation intervals array', () => {
    expect(DEFAULT_PRESENTATION_INTERVALS).toEqual([5, 10, 15, 20, 30, 45, 60]);
  });
});

describe('gridline and annotation pin helpers', () => {
  it('resolves chart gridline styles correctly', () => {
    expect(resolveGridlineStyle('dashed').strokeDasharray).toBe('3 3');
    expect(resolveGridlineStyle('dotted').strokeDasharray).toBe('2 3');
    expect(resolveGridlineStyle('solid').visible).toBe(true);
    expect(resolveGridlineStyle('none').visible).toBe(false);
  });

  it('resolves annotation pin colors correctly with default fallback', () => {
    expect(resolveAnnotationPinColor('amber').hex).toBe('#f59e0b');
    expect(resolveAnnotationPinColor('emerald').color).toBe('emerald');
    expect(resolveAnnotationPinColor(undefined).color).toBe('indigo');
  });
});

