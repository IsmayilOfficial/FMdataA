import { describe, expect, it } from 'vitest';
import { shouldIncludeExportNode } from '../exporters';
import { resolveDonutInnerRadius } from '../visualFormatting';

describe('resolveDonutInnerRadius', () => {
  it('returns wider inner radius for thin rings', () => {
    expect(resolveDonutInnerRadius('thin')).toBe('68%');
  });

  it('returns balanced inner radius for standard rings and undefined', () => {
    expect(resolveDonutInnerRadius('standard')).toBe('52%');
    expect(resolveDonutInnerRadius(undefined)).toBe('52%');
  });

  it('returns tighter inner radius for bold thick rings', () => {
    expect(resolveDonutInnerRadius('bold')).toBe('36%');
  });
});

describe('shouldIncludeExportNode', () => {
  it('excludes nodes marked with data-export-hide="true"', () => {
    const hiddenNode = { dataset: { exportHide: 'true' } } as unknown as HTMLElement;
    expect(shouldIncludeExportNode(hiddenNode)).toBe(false);
  });

  it('includes normal nodes without data-export-hide', () => {
    const normalNode = { dataset: {} } as unknown as HTMLElement;
    const otherValueNode = { dataset: { exportHide: 'false' } } as unknown as HTMLElement;
    expect(shouldIncludeExportNode(normalNode)).toBe(true);
    expect(shouldIncludeExportNode(otherValueNode)).toBe(true);
  });
});
