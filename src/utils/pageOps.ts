import type { ReportPage } from '../types/bi';

function buildCopyName(sourceName: string, existingNames: Set<string>): string {
  const base = `${sourceName} (Copy)`;
  if (!existingNames.has(base)) return base;
  let counter = 2;
  while (existingNames.has(`${sourceName} (Copy ${counter})`)) {
    counter += 1;
  }
  return `${sourceName} (Copy ${counter})`;
}

export function duplicateReportPage(
  pages: ReportPage[],
  pageId: string,
  nowMs: number = Date.now()
): { pages: ReportPage[]; duplicatedPageId: string | null } {
  const sourceIndex = pages.findIndex((p) => p.id === pageId);
  if (sourceIndex === -1) {
    return { pages, duplicatedPageId: null };
  }

  const source = pages[sourceIndex];
  const existingNames = new Set(pages.map((p) => p.name));
  const duplicatedPageId = `page_${nowMs}_${Math.random().toString(36).slice(2, 6)}`;

  const clonedVisuals = source.visuals.map((visual, idx) => ({
    ...visual,
    id: `vis_${nowMs}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
    drillPath: visual.drillPath ? { ...visual.drillPath } : undefined,
  }));

  const duplicatedPage: ReportPage = {
    ...source,
    id: duplicatedPageId,
    name: buildCopyName(source.name, existingNames),
    visuals: clonedVisuals,
    columns: source.columns ? [...source.columns] : undefined,
    rows: source.rows ? [...source.rows] : undefined,
    rawColumns: source.rawColumns ? [...source.rawColumns] : undefined,
    rawRows: source.rawRows ? [...source.rawRows] : undefined,
    cleaningSteps: source.cleaningSteps ? [...source.cleaningSteps] : undefined,
    calculatedColumns: source.calculatedColumns ? [...source.calculatedColumns] : undefined,
    measures: source.measures ? [...source.measures] : undefined,
  };

  const nextPages = [...pages];
  nextPages.splice(sourceIndex + 1, 0, duplicatedPage);

  return { pages: nextPages, duplicatedPageId };
}

export function moveReportPage(
  pages: ReportPage[],
  pageId: string,
  direction: -1 | 1
): ReportPage[] {
  const index = pages.findIndex((p) => p.id === pageId);
  if (index === -1) return pages;
  const targetIndex = index + direction;
  if (targetIndex < 0 || targetIndex >= pages.length) return pages;

  const nextPages = [...pages];
  const [moved] = nextPages.splice(index, 1);
  nextPages.splice(targetIndex, 0, moved);
  return nextPages;
}
