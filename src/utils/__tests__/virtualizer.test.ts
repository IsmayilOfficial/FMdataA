import { describe, expect, it } from 'vitest';
import { computeVirtualWindow } from '../virtualizer';

describe('virtualizer window math', () => {
  it('returns empty window when totalCount is 0', () => {
    expect(
      computeVirtualWindow({
        totalCount: 0,
        scrollTop: 200,
        viewportHeight: 400,
        rowHeight: 33,
      })
    ).toEqual({
      startIndex: 0,
      endIndex: 0,
      topSpacerHeight: 0,
      bottomSpacerHeight: 0,
      visibleCount: 0,
    });
  });

  it('computes initial top window with overscan and zero top spacer', () => {
    const win = computeVirtualWindow({
      totalCount: 500_000,
      scrollTop: 0,
      viewportHeight: 330,
      rowHeight: 33,
      overscan: 5,
    });

    expect(win.startIndex).toBe(0);
    expect(win.endIndex).toBe(15); // 10 visible + 5 overscan
    expect(win.topSpacerHeight).toBe(0);
    expect(win.bottomSpacerHeight).toBe((500_000 - 15) * 33);
  });

  it('computes mid-scroll window accurately for 500k+ rows', () => {
    const rowHeight = 33;
    const win = computeVirtualWindow({
      totalCount: 500_000,
      scrollTop: 100_000 * rowHeight,
      viewportHeight: 330,
      rowHeight,
      overscan: 4,
    });

    expect(win.startIndex).toBe(99_996);
    expect(win.endIndex).toBe(100_014);
    expect(win.topSpacerHeight).toBe(99_996 * rowHeight);
    expect(win.bottomSpacerHeight).toBe((500_000 - 100_014) * rowHeight);
  });

  it('clamps endIndex and bottomSpacerHeight at bottom of list', () => {
    const rowHeight = 33;
    const win = computeVirtualWindow({
      totalCount: 100,
      scrollTop: 95 * rowHeight,
      viewportHeight: 330,
      rowHeight,
      overscan: 6,
    });

    expect(win.endIndex).toBe(100);
    expect(win.bottomSpacerHeight).toBe(0);
    expect(win.startIndex).toBe(89);
  });
});
