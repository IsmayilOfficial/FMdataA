export const GRID_COLUMNS = 12;

/**
 * Calculates the snapped 1-indexed starting column (1..12) on the 12-column grid
 * using the current measured gridWidth context.
 */
export function calculateSnappedColumn(
  cardLeftX: number,
  gridLeftX: number,
  gridWidth: number,
  colSpan: number
): number {
  const safeGridWidth = Math.max(240, gridWidth);
  const colWidth = safeGridWidth / GRID_COLUMNS;
  const clampedSpan = Math.max(1, Math.min(GRID_COLUMNS, colSpan));
  const offsetX = Math.max(0, Math.min(safeGridWidth, cardLeftX - gridLeftX));
  const rawCol = Math.round(offsetX / colWidth) + 1;
  const maxStart = Math.max(1, GRID_COLUMNS + 1 - clampedSpan);
  return Math.max(1, Math.min(maxStart, rawCol));
}

export function clampColStart(colStart: number | undefined, colSpan: number): number | undefined {
  if (colStart === undefined) return undefined;
  const maxStart = Math.max(1, GRID_COLUMNS + 1 - colSpan);
  return Math.max(1, Math.min(maxStart, colStart));
}
