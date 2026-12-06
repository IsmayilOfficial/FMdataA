import { VisualConfig } from '../types/bi';

export const GRID_COLUMNS = 12;
const SNAP_COLS = [3, 4, 6, 8, 9, 12] as const;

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

function normalizeSnapSpan(span: number): number {
  const clamped = Math.max(3, Math.min(GRID_COLUMNS, span));
  for (let i = 0; i < SNAP_COLS.length; i++) {
    if (SNAP_COLS[i] >= clamped) return SNAP_COLS[i];
  }
  return GRID_COLUMNS;
}

function expandRowSpansToFullWidth(spans: number[]): number[] {
  const result = [...spans];
  if (result.length === 0) return result;
  if (result.length === 1) {
    return [GRID_COLUMNS];
  }

  let total = result.reduce((sum, s) => sum + s, 0);
  while (total < GRID_COLUMNS) {
    const remaining = GRID_COLUMNS - total;
    let bestIdx = -1;
    let bestCurrentSpan = Infinity;
    let bestDelta = Infinity;

    for (let i = 0; i < result.length; i++) {
      const current = result[i];
      const nextSnap = SNAP_COLS.find((s) => s > current);
      if (nextSnap === undefined) continue;
      const delta = nextSnap - current;
      if (delta <= remaining) {
        if (
          current < bestCurrentSpan ||
          (current === bestCurrentSpan && delta < bestDelta)
        ) {
          bestIdx = i;
          bestCurrentSpan = current;
          bestDelta = delta;
        }
      }
    }

    if (bestIdx === -1) break;
    result[bestIdx] += bestDelta;
    total += bestDelta;
  }

  return result;
}

/**
 * Rearranges visuals on a page into packed 12-column rows to eliminate empty grid gaps,
 * grouping KPIs together, clearing manual colStart offsets, and aligning row heights.
 */
export function autoLayoutVisuals(visuals: VisualConfig[]): VisualConfig[] {
  if (visuals.length === 0) return visuals;

  interface IndexedVisual {
    visual: VisualConfig;
    originalIndex: number;
    tier: number;
    span: number;
  }

  const pool: IndexedVisual[] = visuals.map((visual, idx) => ({
    visual,
    originalIndex: idx,
    tier: visual.type === 'kpi' ? 0 : visual.type === 'slicer' ? 1 : 2,
    span: normalizeSnapSpan(visual.colSpan),
  }));

  // Prioritize KPIs at the top so compact KPI cards stay on the same row,
  // then pack wider visuals first while preserving original order on ties.
  pool.sort((a, b) => {
    const aIsKpi = a.tier === 0 ? 0 : 1;
    const bIsKpi = b.tier === 0 ? 0 : 1;
    if (aIsKpi !== bIsKpi) return aIsKpi - bIsKpi;
    if (b.span !== a.span) return b.span - a.span;
    return a.originalIndex - b.originalIndex;
  });

  const rows: IndexedVisual[][] = [];
  const used = new Set<number>();

  for (let i = 0; i < pool.length; i++) {
    if (used.has(i)) continue;
    const anchor = pool[i];
    used.add(i);
    const currentRow: IndexedVisual[] = [anchor];
    let rowSum = anchor.span;

    while (rowSum < GRID_COLUMNS) {
      const remaining = GRID_COLUMNS - rowSum;
      let bestCandidateIdx = -1;
      let bestScore = -Infinity;

      for (let j = i + 1; j < pool.length; j++) {
        if (used.has(j)) continue;
        const cand = pool[j];
        if (cand.span > remaining) continue;

        let score = 0;
        if (cand.span === remaining) score += 1000;
        if ((cand.tier === 0) === (anchor.tier === 0)) score += 200;
        if (cand.visual.height === anchor.visual.height) score += 50;
        score += cand.span * 10;
        score -= cand.originalIndex * 0.01;

        if (score > bestScore) {
          bestScore = score;
          bestCandidateIdx = j;
        }
      }

      if (bestCandidateIdx === -1) break;
      const chosen = pool[bestCandidateIdx];
      used.add(bestCandidateIdx);
      currentRow.push(chosen);
      rowSum += chosen.span;
    }

    rows.push(currentRow);
  }

  const arranged: VisualConfig[] = [];
  for (const row of rows) {
    // Keep original relative order inside each packed row
    row.sort((a, b) => a.originalIndex - b.originalIndex);
    const expandedSpans = expandRowSpansToFullWidth(row.map((item) => item.span));
    const maxRowHeight = Math.max(...row.map((item) => item.visual.height));

    for (let idx = 0; idx < row.length; idx++) {
      arranged.push({
        ...row[idx].visual,
        colSpan: expandedSpans[idx],
        colStart: undefined,
        height: maxRowHeight,
      });
    }
  }

  return arranged;
}
