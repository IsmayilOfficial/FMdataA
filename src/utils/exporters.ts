import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import { ReportDocument } from '../types/bi';

function sanitizeFileSlug(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'mini-bi-report'
  );
}

function downloadDataUrl(dataUrl: string, filename: string) {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function exportReportJson(report: ReportDocument) {
  const json = JSON.stringify(report, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  downloadDataUrl(url, `${sanitizeFileSlug(report.datasetName)}-report.json`);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function importReportJson(file: File): Promise<ReportDocument> {
  const text = await file.text();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('This JSON file could not be read. Check that it is a valid Mini BI report file.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid report format. Expected a Mini BI JSON object.');
  }

  const doc = parsed as Partial<ReportDocument>;
  if (!Array.isArray(doc.columns) || !Array.isArray(doc.rows) || !Array.isArray(doc.pages)) {
    throw new Error('This JSON file is missing required report data (columns, rows, or pages).');
  }

  if (doc.pages.length === 0) {
    throw new Error('This report has no pages.');
  }

  return {
    version: typeof doc.version === 'number' ? doc.version : 1,
    datasetName: typeof doc.datasetName === 'string' ? doc.datasetName : 'Imported report',
    columns: doc.columns,
    rows: doc.rows,
    pages: doc.pages,
    activePageId:
      typeof doc.activePageId === 'string' && doc.pages.some((p) => p.id === doc.activePageId)
        ? doc.activePageId
        : doc.pages[0].id,
    filters: Array.isArray(doc.filters) ? doc.filters : [],
  };
}

export async function exportCanvasPng(
  element: HTMLElement,
  pageName: string,
  isDark: boolean
): Promise<void> {
  const dataUrl = await toPng(element, {
    pixelRatio: 2,
    backgroundColor: isDark ? '#020617' : '#f8fafc',
    cacheBust: true,
  });
  downloadDataUrl(dataUrl, `${sanitizeFileSlug(pageName)}.png`);
}

export async function exportCanvasPdf(
  element: HTMLElement,
  pageName: string,
  isDark: boolean
): Promise<void> {
  const dataUrl = await toPng(element, {
    pixelRatio: 2,
    backgroundColor: isDark ? '#020617' : '#f8fafc',
    cacheBust: true,
  });

  const rect = element.getBoundingClientRect();
  const width = Math.max(rect.width, 400);
  const height = Math.max(rect.height, 300);
  const orientation = width >= height ? 'landscape' : 'portrait';

  const pdf = new jsPDF({
    orientation,
    unit: 'px',
    format: [width, height],
  });

  pdf.addImage(dataUrl, 'PNG', 0, 0, width, height);
  pdf.save(`${sanitizeFileSlug(pageName)}.pdf`);
}
