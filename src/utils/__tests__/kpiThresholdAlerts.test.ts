import { describe, expect, it } from 'vitest';
import {
  evaluateKpiThresholdStatus,
  resolveKpiAlertPresentation,
} from '../visualFormatting.ts';

describe('KPI threshold warning alerts', () => {
  it('supports single-bound warnAbove thresholds in both default and inverted modes', () => {
    expect(evaluateKpiThresholdStatus(750, { warnAbove: 500 })).toEqual({
      status: 'good',
      label: 'On Target',
    });
    expect(evaluateKpiThresholdStatus(400, { warnAbove: 500 })).toEqual({
      status: 'warn',
      label: 'Warning',
    });

    expect(
      evaluateKpiThresholdStatus(4.5, { warnAbove: 5, invertDirection: true })
    ).toEqual({
      status: 'good',
      label: 'On Target',
    });
    expect(
      evaluateKpiThresholdStatus(7.2, { warnAbove: 5, invertDirection: true })
    ).toEqual({
      status: 'warn',
      label: 'Warning',
    });
  });

  it('triggers card tint, border highlight, top accent, and custom alert message on warning or critical breaches', () => {
    const thresholds = {
      goodAbove: 1000,
      warnAbove: 600,
      alertMessage: '  Revenue below target!  ',
    };

    const warnAlert = resolveKpiAlertPresentation(750, thresholds, false);
    expect(warnAlert).not.toBeNull();
    expect(warnAlert?.status).toBe('warn');
    expect(warnAlert?.isTriggered).toBe(true);
    expect(warnAlert?.highlightMode).toBe('card');
    expect(warnAlert?.showTopAccent).toBe(true);
    expect(warnAlert?.cardTintStyle).toContain('245, 158, 11');
    expect(warnAlert?.cardBorderClass).toContain('border-amber-');
    expect(warnAlert?.alertMessage).toBe('Revenue below target!');

    const badAlert = resolveKpiAlertPresentation(420, thresholds, true);
    expect(badAlert?.status).toBe('bad');
    expect(badAlert?.isTriggered).toBe(true);
    expect(badAlert?.showTopAccent).toBe(true);
    expect(badAlert?.cardTintStyle).toContain('244, 63, 94');
    expect(badAlert?.cardBorderClass).toContain('border-rose-');
    expect(badAlert?.alertMessage).toBe('Revenue below target!');

    const goodAlert = resolveKpiAlertPresentation(1250, thresholds, false);
    expect(goodAlert?.status).toBe('good');
    expect(goodAlert?.isTriggered).toBe(false);
    expect(goodAlert?.alertMessage).toBeNull();
    expect(goodAlert?.cardTintStyle).toContain('16, 185, 129');
  });

  it('respects accent and badge highlight modes without unwanted card tints', () => {
    const accentAlert = resolveKpiAlertPresentation(
      250,
      { goodAbove: 500, warnAbove: 300, highlightMode: 'accent' },
      false
    );
    expect(accentAlert?.status).toBe('bad');
    expect(accentAlert?.showTopAccent).toBe(true);
    expect(accentAlert?.cardBorderClass).toContain('border-rose-');
    expect(accentAlert?.cardTintStyle).toBeUndefined();

    const badgeAlert = resolveKpiAlertPresentation(
      250,
      { goodAbove: 500, warnAbove: 300, highlightMode: 'badge' },
      false
    );
    expect(badgeAlert?.status).toBe('bad');
    expect(badgeAlert?.showTopAccent).toBe(false);
    expect(badgeAlert?.cardBorderClass).toBe('');
    expect(badgeAlert?.cardTintStyle).toBeUndefined();
    expect(badgeAlert?.valueColor).toBe('#e11d48');
  });

  it('returns null when no thresholds are configured or value is non-finite', () => {
    expect(resolveKpiAlertPresentation(100, undefined, false)).toBeNull();
    expect(
      resolveKpiAlertPresentation(100, { alertMessage: 'Only text' }, false)
    ).toBeNull();
    expect(
      resolveKpiAlertPresentation(Number.NaN, { goodAbove: 100 }, false)
    ).toBeNull();
  });
});
