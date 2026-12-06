export interface VirtualWindowInput {
  totalCount: number;
  scrollTop: number;
  viewportHeight: number;
  rowHeight: number;
  overscan?: number;
}

export interface VirtualWindowResult {
  startIndex: number;
  endIndex: number;
  topSpacerHeight: number;
  bottomSpacerHeight: number;
  visibleCount: number;
}

export function computeVirtualWindow({
  totalCount,
  scrollTop,
  viewportHeight,
  rowHeight,
  overscan = 6,
}: VirtualWindowInput): VirtualWindowResult {
  const safeTotal = Math.max(0, Math.floor(totalCount));
  if (safeTotal === 0) {
    return {
      startIndex: 0,
      endIndex: 0,
      topSpacerHeight: 0,
      bottomSpacerHeight: 0,
      visibleCount: 0,
    };
  }

  const safeRowHeight = Math.max(1, rowHeight);
  const safeScrollTop = Math.max(0, scrollTop);
  const safeViewportHeight = Math.max(safeRowHeight, viewportHeight);
  const safeOverscan = Math.max(0, Math.floor(overscan));

  const rawStart = Math.floor(safeScrollTop / safeRowHeight) - safeOverscan;
  const rawEnd = Math.ceil((safeScrollTop + safeViewportHeight) / safeRowHeight) + safeOverscan;

  const startIndex = Math.max(0, Math.min(safeTotal - 1, rawStart));
  const endIndex = Math.max(startIndex, Math.min(safeTotal, rawEnd));

  return {
    startIndex,
    endIndex,
    topSpacerHeight: startIndex * safeRowHeight,
    bottomSpacerHeight: Math.max(0, (safeTotal - endIndex) * safeRowHeight),
    visibleCount: endIndex - startIndex,
  };
}
