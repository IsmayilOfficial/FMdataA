import ExcelJS from 'exceljs';
import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import PptxGenJS from 'pptxgenjs';
import {
  ActiveFilter,
  ColumnNumberFormat,
  ColumnSchema,
  DataRow,
  ReportDocument,
  VisualConfig,
} from '../types/bi';
import { detectDateOrderForValues, parseDateValue, parseNumericValue } from './dataParser';
import { getRelativeDatePresetLabel } from './relativeDates';
import { normalizeReportDocument } from './storage';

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

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  downloadDataUrl(url, filename);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportFilteredCsv(
  columns: ColumnSchema[],
  rows: DataRow[],
  datasetName: string
) {
  const headers = columns.map((col) => col.name);
  const lines: string[] = [headers.map((h) => escapeCsvCell(h)).join(',')];

  for (const row of rows) {
    const line = headers.map((header) => escapeCsvCell(row[header])).join(',');
    lines.push(line);
  }

  const csvContent = `\uFEFF${lines.join('\r\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  downloadBlob(blob, `${sanitizeFileSlug(datasetName)}-filtered.csv`);
}

function buildExcelNumFmt(col: ColumnSchema, format?: ColumnNumberFormat): string | undefined {
  const decimals =
    format?.decimals !== undefined
      ? Math.max(0, Math.min(6, format.decimals))
      : col.type === 'currency'
        ? 2
        : col.type === 'percentage'
          ? 1
          : 2;

  const decimalMask = decimals > 0 ? `.${'0'.repeat(decimals)}` : '';
  const basePattern = `#,##0${decimalMask}`;

  const prefix =
    format?.prefix ?? (col.type === 'currency' ? '$' : '');
  const suffix =
    format?.suffix ?? (col.type === 'percentage' ? '%' : '');

  if (
    col.type !== 'number' &&
    col.type !== 'currency' &&
    col.type !== 'percentage' &&
    !format
  ) {
    return undefined;
  }

  const escapedPrefix = prefix ? `"${prefix.replace(/"/g, '')}"` : '';
  const escapedSuffix = suffix ? `"${suffix.replace(/"/g, '')}"` : '';
  return `${escapedPrefix}${basePattern}${escapedSuffix}`;
}

function formatFilterSummaryLine(filter: ActiveFilter): string {
  if (filter.relativePreset) {
    const label = getRelativeDatePresetLabel(filter.relativePreset);
    return filter.anchorDate ? `${filter.field}: ${label} (anchor ${filter.anchorDate})` : `${filter.field}: ${label}`;
  }
  return `${filter.field}: ${filter.values.join(', ')}`;
}

export async function buildFormattedXlsxBuffer(params: {
  datasetName: string;
  columns: ColumnSchema[];
  rows: DataRow[];
  totalRowCount?: number;
  columnFormats?: Record<string, ColumnNumberFormat>;
  filters?: ActiveFilter[];
  pageName?: string;
}): Promise<Uint8Array> {
  const {
    datasetName,
    columns,
    rows,
    totalRowCount = rows.length,
    columnFormats = {},
    filters = [],
    pageName = 'Page 1',
  } = params;

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Mini BI';
  workbook.created = new Date();

  const sheetTitle = (datasetName || 'Data').replace(/[\\/*?:[\]]/g, '').slice(0, 28) || 'Data';
  const dataSheet = workbook.addWorksheet(sheetTitle, {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  // Pre-compute date order per date column
  const dateOrderByCol = new Map<string, boolean>();
  for (const col of columns) {
    if (col.type === 'date') {
      const sample = rows.slice(0, 250).map((r) => r[col.name]);
      dateOrderByCol.set(col.name, detectDateOrderForValues(sample));
    }
  }

  dataSheet.columns = columns.map((col) => {
    let maxLen = col.name.length + 4;
    for (let i = 0; i < Math.min(rows.length, 200); i++) {
      const len = String(rows[i][col.name] ?? '').length + 2;
      if (len > maxLen) maxLen = len;
    }
    return {
      header: col.name,
      key: col.name,
      width: Math.max(12, Math.min(38, maxLen)),
    };
  });

  // Style header row
  const headerRow = dataSheet.getRow(1);
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF1E293B' },
    };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
    cell.border = {
      bottom: { style: 'thin', color: { argb: 'FF334155' } },
    };
  });

  // Populate typed, formatted data rows
  for (let rowIdx = 0; rowIdx < rows.length; rowIdx++) {
    const srcRow = rows[rowIdx];
    const rowValues: Record<string, string | number | boolean | Date | null> = {};
    for (const col of columns) {
      const raw = srcRow[col.name];
      if (raw === null || raw === undefined || String(raw).trim() === '') {
        rowValues[col.name] = null;
        continue;
      }
      if (col.type === 'number' || col.type === 'currency' || col.type === 'percentage') {
        const parsedNum = parseNumericValue(raw);
        rowValues[col.name] = parsedNum !== null ? parsedNum : String(raw);
      } else if (col.type === 'date') {
        const parsedDate = parseDateValue(raw, dateOrderByCol.get(col.name) ?? false);
        rowValues[col.name] = parsedDate ?? String(raw);
      } else if (col.type === 'boolean') {
        const lower = String(raw).trim().toLowerCase();
        rowValues[col.name] = lower === 'true' || lower === '1' || lower === 'yes';
      } else {
        rowValues[col.name] = String(raw);
      }
    }

    const excelRow = dataSheet.addRow(rowValues);
    const isEven = rowIdx % 2 === 1;
    excelRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      const col = columns[colNumber - 1];
      if (col) {
        if (col.type === 'date' && cell.value instanceof Date) {
          cell.numFmt = 'yyyy-mm-dd';
        } else if (
          typeof cell.value === 'number' &&
          (col.type === 'number' ||
            col.type === 'currency' ||
            col.type === 'percentage' ||
            columnFormats[col.name])
        ) {
          const fmt = buildExcelNumFmt(col, columnFormats[col.name]);
          if (fmt) cell.numFmt = fmt;
          cell.alignment = { vertical: 'middle', horizontal: 'right' };
        }
      }
      if (isEven) {
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFF8FAFC' },
        };
      }
      cell.border = {
        bottom: { style: 'hair', color: { argb: 'FFE2E8F0' } },
      };
    });
  }

  if (columns.length > 0) {
    dataSheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1, column: columns.length },
    };
  }

  // Summary tab
  const summarySheet = workbook.addWorksheet('Report Summary');
  summarySheet.columns = [
    { header: 'Property', key: 'prop', width: 26 },
    { header: 'Value', key: 'val', width: 58 },
  ];
  const sHeader = summarySheet.getRow(1);
  sHeader.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  sHeader.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2563EB' } };

  summarySheet.addRow({ prop: 'Dataset', val: datasetName || 'Current dataset' });
  summarySheet.addRow({ prop: 'Active Page', val: pageName });
  summarySheet.addRow({ prop: 'Exported Rows', val: rows.length });
  summarySheet.addRow({ prop: 'Total Dataset Rows', val: totalRowCount });
  summarySheet.addRow({ prop: 'Columns', val: columns.length });
  summarySheet.addRow({ prop: 'Exported At', val: new Date().toISOString() });
  summarySheet.addRow({
    prop: 'Active Filters',
    val:
      filters.length > 0
        ? filters.map(formatFilterSummaryLine).join(' | ')
        : 'None (all rows included)',
  });

  const buffer = await workbook.xlsx.writeBuffer();
  return new Uint8Array(buffer);
}

export async function exportFilteredXlsx(params: {
  datasetName: string;
  columns: ColumnSchema[];
  rows: DataRow[];
  totalRowCount?: number;
  columnFormats?: Record<string, ColumnNumberFormat>;
  filters?: ActiveFilter[];
  pageName?: string;
}): Promise<void> {
  const bytes = await buildFormattedXlsxBuffer(params);
  const blob = new Blob([bytes.buffer as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  downloadBlob(blob, `${sanitizeFileSlug(params.datasetName || 'report')}-formatted.xlsx`);
}

function waitFrames(ms = 260): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setTimeout(resolve, ms);
      });
    });
  });
}

interface PositionedVisualSlot {
  visual: VisualConfig;
  x: number;
  y: number;
  w: number;
  h: number;
}

function layoutVisualsForSlide(visuals: VisualConfig[]): PositionedVisualSlot[] {
  if (visuals.length === 0) return [];
  // Group into 12-column rows mirroring the dashboard flow
  const rows: VisualConfig[][] = [];
  let currentRow: VisualConfig[] = [];
  let usedCols = 0;

  for (const vis of visuals) {
    const span = Math.max(3, Math.min(12, vis.colSpan || 6));
    if (currentRow.length > 0 && usedCols + span > 12) {
      rows.push(currentRow);
      currentRow = [vis];
      usedCols = span;
    } else {
      currentRow.push(vis);
      usedCols += span;
    }
  }
  if (currentRow.length > 0) rows.push(currentRow);

  const areaX = 0.4;
  const areaY = 1.02;
  const areaW = 12.53;
  const areaH = 6.02;
  const gap = 0.16;

  const totalNaturalHeight = rows.reduce(
    (sum, r) => sum + Math.max(...r.map((v) => v.height || 300)),
    0
  );
  const availHeight = areaH - gap * Math.max(0, rows.length - 1);

  const slots: PositionedVisualSlot[] = [];
  let cursorY = areaY;

  for (const r of rows) {
    const rowNaturalH = Math.max(...r.map((v) => v.height || 300));
    const rowH = Math.max(1.1, (rowNaturalH / Math.max(1, totalNaturalHeight)) * availHeight);
    let cursorX = areaX;

    for (const vis of r) {
      const span = Math.max(3, Math.min(12, vis.colSpan || 6));
      const w = (span / 12) * areaW - gap * 0.5;
      slots.push({
        visual: vis,
        x: cursorX,
        y: cursorY,
        w,
        h: rowH,
      });
      cursorX += (span / 12) * areaW + gap * 0.15;
    }
    cursorY += rowH + gap;
  }

  return slots;
}

export async function exportReportPptx(params: {
  report: ReportDocument;
  activePageId: string;
  switchToPage: (pageId: string) => void;
  getCanvasElement: () => HTMLElement | null;
  isDark: boolean;
}): Promise<void> {
  const { report, activePageId, switchToPage, getCanvasElement, isDark } = params;
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.author = 'Mini BI';
  pptx.title = report.datasetName || 'Mini BI Report';

  const bgHex = isDark ? '0F172A' : 'F8FAFC';
  const titleHex = isDark ? 'F8FAFC' : '0F172A';
  const mutedHex = isDark ? '94A3B8' : '64748B';
  const accentHex = '2563EB';
  const cardBg = isDark ? '#0f172a' : '#ffffff';

  try {
    for (let idx = 0; idx < report.pages.length; idx++) {
      const page = report.pages[idx];
      if (page.id !== activePageId) {
        switchToPage(page.id);
        await waitFrames(300);
      } else {
        await waitFrames(80);
      }

      const slide = pptx.addSlide();
      slide.background = { color: bgHex };

      // Slide header
      slide.addText(page.name, {
        x: 0.4,
        y: 0.22,
        w: 9.0,
        h: 0.42,
        fontSize: 20,
        bold: true,
        color: titleHex,
        fontFace: 'Arial',
      });

      const pageFilters = report.filters.filter(
        (f) => f.isGlobal || !f.pageId || f.pageId === page.id
      );
      const subtitle =
        `${report.datasetName || 'Dataset'} · ` +
        (pageFilters.length > 0
          ? `Filters: ${pageFilters.map(formatFilterSummaryLine).join('; ')}`
          : 'All records');

      slide.addText(subtitle, {
        x: 0.4,
        y: 0.62,
        w: 12.5,
        h: 0.28,
        fontSize: 10,
        color: mutedHex,
        fontFace: 'Arial',
      });

      slide.addShape(pptx.ShapeType.line, {
        x: 0.4,
        y: 0.94,
        w: 12.53,
        h: 0,
        line: { color: accentHex, width: 1.5 },
      });

      const canvasEl = getCanvasElement();
      if (page.visuals.length === 0 || !canvasEl) {
        slide.addText('No visuals on this page.', {
          x: 2.0,
          y: 3.4,
          w: 9.3,
          h: 0.6,
          align: 'center',
          fontSize: 14,
          color: mutedHex,
        });
      } else {
        const slots = layoutVisualsForSlide(page.visuals);
        let capturedAnyIndividual = false;

        for (const slot of slots) {
          const cardEl = canvasEl.querySelector<HTMLElement>(
            `[data-visual-card-id="${slot.visual.id}"]`
          );
          if (!cardEl) continue;
          try {
            const dataUrl = await toPng(cardEl, {
              pixelRatio: 2,
              backgroundColor: cardBg,
              cacheBust: true,
            });
            slide.addImage({
              data: dataUrl,
              x: slot.x,
              y: slot.y,
              w: slot.w,
              h: slot.h,
              sizing: { type: 'contain', w: slot.w, h: slot.h },
            });
            capturedAnyIndividual = true;
          } catch {
            // Fall back to whole-canvas capture below
          }
        }

        if (!capturedAnyIndividual) {
          const fallbackImg = await toPng(canvasEl, {
            pixelRatio: 2,
            backgroundColor: isDark ? '#020617' : '#f8fafc',
            cacheBust: true,
          });
          slide.addImage({
            data: fallbackImg,
            x: 0.4,
            y: 1.04,
            w: 12.53,
            h: 5.95,
            sizing: { type: 'contain', w: 12.53, h: 5.95 },
          });
        }
      }

      slide.addText(
        `Mini BI · Page ${idx + 1} of ${report.pages.length} · Exported ${new Date().toLocaleDateString()}`,
        {
          x: 0.4,
          y: 7.12,
          w: 12.53,
          h: 0.24,
          fontSize: 9,
          color: mutedHex,
          align: 'right',
        }
      );
    }
  } finally {
    switchToPage(activePageId);
  }

  await pptx.writeFile({
    fileName: `${sanitizeFileSlug(report.datasetName || 'mini-bi-report')}.pptx`,
  });
}

export function exportReportJson(report: ReportDocument) {
  const json = JSON.stringify(report, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  downloadBlob(blob, `${sanitizeFileSlug(report.datasetName)}-report.json`);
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

  return normalizeReportDocument({
    ...doc,
    datasetName: typeof doc.datasetName === 'string' ? doc.datasetName : 'Imported report',
  });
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
