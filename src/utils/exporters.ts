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
import type { ExecutiveBriefSummary } from './analystClient';
import type { VisualAggregationResult } from './aggregator';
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

export function shouldIncludeExportNode(node: HTMLElement): boolean {
  return node?.dataset?.exportHide !== 'true';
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
  if (filter.dateRange) {
    return `${filter.field}: ${filter.dateRange.start || '…'} → ${filter.dateRange.end || '…'}`;
  }
  if (filter.numericRange) {
    return `${filter.field}: ${filter.numericRange.min.toLocaleString()} – ${filter.numericRange.max.toLocaleString()}`;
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
  executiveBrief?: ExecutiveBriefSummary | null;
}): Promise<void> {
  const { report, activePageId, switchToPage, getCanvasElement, isDark, executiveBrief } = params;
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.author = 'Mini BI';
  pptx.title = report.datasetName || 'Mini BI Report';

  const bgHex = isDark ? '0F172A' : 'F8FAFC';
  const titleHex = isDark ? 'F8FAFC' : '0F172A';
  const mutedHex = isDark ? '94A3B8' : '64748B';
  const accentHex = '2563EB';
  const cardBg = isDark ? '#0f172a' : '#ffffff';
  const surfaceHex = isDark ? '1E293B' : 'FFFFFF';
  const borderHex = isDark ? '334155' : 'E2E8F0';

  if (executiveBrief) {
    const cover = pptx.addSlide();
    cover.background = { color: bgHex };

    cover.addText('EXECUTIVE BRIEF', {
      x: 0.6,
      y: 0.55,
      w: 5.0,
      h: 0.3,
      fontSize: 10,
      bold: true,
      color: accentHex,
      fontFace: 'Arial',
    });

    cover.addText(report.datasetName || 'Mini BI Report', {
      x: 0.6,
      y: 0.9,
      w: 11.8,
      h: 0.65,
      fontSize: 28,
      bold: true,
      color: titleHex,
      fontFace: 'Arial',
    });

    cover.addText(executiveBrief.headline, {
      x: 0.6,
      y: 1.65,
      w: 11.8,
      h: 0.6,
      fontSize: 14,
      color: mutedHex,
      fontFace: 'Arial',
    });

    cover.addShape(pptx.ShapeType.line, {
      x: 0.6,
      y: 2.38,
      w: 12.1,
      h: 0,
      line: { color: accentHex, width: 2 },
    });

    const cardCount = Math.min(4, executiveBrief.metrics.length);
    const cardGap = 0.25;
    const cardW = cardCount > 0 ? (12.1 - cardGap * (cardCount - 1)) / cardCount : 3.0;
    executiveBrief.metrics.slice(0, 4).forEach((m, i) => {
      const cx = 0.6 + i * (cardW + cardGap);
      cover.addShape(pptx.ShapeType.roundRect, {
        x: cx,
        y: 2.75,
        w: cardW,
        h: 1.55,
        fill: { color: surfaceHex },
        line: { color: borderHex, width: 1 },
        rectRadius: 0.08,
      });
      cover.addText(m.label, {
        x: cx + 0.2,
        y: 2.95,
        w: cardW - 0.4,
        h: 0.3,
        fontSize: 11,
        color: mutedHex,
      });
      cover.addText(m.value, {
        x: cx + 0.2,
        y: 3.3,
        w: cardW - 0.4,
        h: 0.55,
        fontSize: 24,
        bold: true,
        color: titleHex,
      });
      if (m.delta) {
        cover.addText(m.delta, {
          x: cx + 0.2,
          y: 3.88,
          w: cardW - 0.4,
          h: 0.28,
          fontSize: 10,
          bold: true,
          color: m.deltaPositive ? '059669' : 'DC2626',
        });
      }
    });

    const highlights: string[] = [];
    if (executiveBrief.topDriver) {
      highlights.push(
        `Top driver: ${executiveBrief.topDriver.label} (${executiveBrief.topDriver.sharePct}% share · ${executiveBrief.topDriver.value})`
      );
    }
    if (executiveBrief.bottomDriver) {
      highlights.push(
        `Lowest segment: ${executiveBrief.bottomDriver.label} (${executiveBrief.bottomDriver.sharePct}% share · ${executiveBrief.bottomDriver.value})`
      );
    }
    if (executiveBrief.topCorrelation && Number.isFinite(executiveBrief.topCorrelation.r)) {
      const sign = executiveBrief.topCorrelation.r >= 0 ? '+' : '';
      highlights.push(
        `Strongest correlation: ${executiveBrief.topCorrelation.pair} (r = ${sign}${executiveBrief.topCorrelation.r.toFixed(2)})`
      );
    }
    if (executiveBrief.goalsSummary) {
      highlights.push(
        `Goals pulse: ${executiveBrief.goalsSummary.onTrackOrExceeded} of ${executiveBrief.goalsSummary.total} goals on track or exceeded`
      );
    }

    if (highlights.length > 0) {
      cover.addShape(pptx.ShapeType.roundRect, {
        x: 0.6,
        y: 4.65,
        w: 12.1,
        h: 1.9,
        fill: { color: surfaceHex },
        line: { color: borderHex, width: 1 },
        rectRadius: 0.08,
      });
      cover.addText('Key Analytical Highlights', {
        x: 0.85,
        y: 4.82,
        w: 8.0,
        h: 0.3,
        fontSize: 12,
        bold: true,
        color: titleHex,
      });
      cover.addText(
        highlights.map((h) => ({ text: `• ${h}`, options: { breakLine: true } })),
        {
          x: 0.85,
          y: 5.2,
          w: 11.6,
          h: 1.2,
          fontSize: 11,
          color: mutedHex,
          valign: 'top',
          paraSpaceAfter: 6,
        }
      );
    }

    cover.addText(
      `Generated by Mini BI · ${report.pages.length} page${report.pages.length === 1 ? '' : 's'} · ${new Date().toLocaleDateString()}`,
      {
        x: 0.6,
        y: 6.95,
        w: 12.1,
        h: 0.25,
        fontSize: 9,
        color: mutedHex,
        align: 'right',
      }
    );
  }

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
              filter: shouldIncludeExportNode,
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
            filter: shouldIncludeExportNode,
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

      const notesText = page.speakerNotes?.trim();
      if (notesText && typeof slide.addNotes === 'function') {
        slide.addNotes(notesText);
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
    filter: shouldIncludeExportNode,
  });
  downloadDataUrl(dataUrl, `${sanitizeFileSlug(pageName)}.png`);
}

export async function exportVisualPng(
  element: HTMLElement,
  visualTitle: string,
  isDark: boolean
): Promise<void> {
  const dataUrl = await toPng(element, {
    pixelRatio: 2,
    backgroundColor: isDark ? '#0f172a' : '#ffffff',
    cacheBust: true,
    filter: shouldIncludeExportNode,
  });
  downloadDataUrl(dataUrl, `${sanitizeFileSlug(visualTitle || 'chart')}.png`);
}

export function buildVisualAggregatedCsv(params: {
  visual: VisualConfig;
  aggResult: VisualAggregationResult;
  valueLabel: string;
  secondaryValueLabel?: string;
}): string {
  const { visual, aggResult, valueLabel, secondaryValueLabel } = params;
  const rowsAsCsv: Array<Array<string | number>> = [];

  if (visual.type === 'kpi' || visual.type === 'gauge') {
    rowsAsCsv.push(['Metric', 'Value', 'Row Count']);
    rowsAsCsv.push([
      valueLabel,
      aggResult.kpiResult.value,
      aggResult.kpiResult.count,
    ]);
  } else if (visual.type === 'combo' && aggResult.comboData) {
    rowsAsCsv.push([
      'Category',
      valueLabel,
      secondaryValueLabel || visual.secondaryValueField || 'Secondary',
      'Row Count',
    ]);
    for (const d of aggResult.comboData) {
      rowsAsCsv.push([d.label, d.barValue, d.lineValue, d.count]);
    }
  } else if (visual.type === 'scatter' && aggResult.scatterData) {
    rowsAsCsv.push([
      'Group',
      valueLabel,
      secondaryValueLabel || visual.secondaryValueField || 'Y Metric',
      'Row Count',
    ]);
    for (const d of aggResult.scatterData) {
      rowsAsCsv.push([d.label, d.x, d.y, d.count]);
    }
  } else if (visual.type === 'heatmap' && aggResult.correlationData) {
    rowsAsCsv.push(['Field 1', 'Field 2', 'Correlation (r)', 'Pair Count']);
    for (const cell of aggResult.correlationData.cells) {
      rowsAsCsv.push([
        cell.rowField,
        cell.colField,
        cell.r ?? '',
        cell.pairCount,
      ]);
    }
  } else if (visual.type === 'heatmap' && aggResult.heatmapData) {
    rowsAsCsv.push(['Row', 'Column', valueLabel, 'Row Count']);
    const rowLabelByKey = new Map(
      aggResult.heatmapData.rowItems.map((r) => [r.key, r.label])
    );
    const colLabelByKey = new Map(
      aggResult.heatmapData.colItems.map((c) => [c.key, c.label])
    );
    for (const cell of aggResult.heatmapData.cells) {
      rowsAsCsv.push([
        rowLabelByKey.get(cell.rowKey) ?? cell.rowKey,
        colLabelByKey.get(cell.colKey) ?? cell.colKey,
        cell.value,
        cell.count,
      ]);
    }
  } else if (
    visual.type === 'stacked_column' &&
    aggResult.stackedData &&
    aggResult.stackedSeriesKeys
  ) {
    const keys = aggResult.stackedSeriesKeys;
    rowsAsCsv.push(['Category', ...keys]);
    for (const row of aggResult.stackedData) {
      rowsAsCsv.push([
        String(row.label),
        ...keys.map((k) => Number(row.values[k] ?? 0)),
      ]);
    }
  } else if (visual.type === 'waterfall' && aggResult.waterfallData) {
    rowsAsCsv.push(['Step', 'Delta', 'Running Total', 'Row Count']);
    for (const d of aggResult.waterfallData) {
      rowsAsCsv.push([d.label, d.delta, d.runningTotal, d.count]);
    }
  } else {
    rowsAsCsv.push(['Category', valueLabel, 'Row Count']);
    for (const d of aggResult.chartData) {
      rowsAsCsv.push([d.label, d.value, d.filteredCount]);
    }
  }

  return `\uFEFF${rowsAsCsv.map((r) => r.map((c) => escapeCsvCell(c)).join(',')).join('\r\n')}`;
}

export function exportVisualAggregatedCsv(params: {
  visual: VisualConfig;
  aggResult: VisualAggregationResult;
  valueLabel: string;
  secondaryValueLabel?: string;
}): void {
  const csvContent = buildVisualAggregatedCsv(params);
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  downloadBlob(blob, `${sanitizeFileSlug(params.visual.title || 'visual-data')}.csv`);
}

export async function exportCanvasPdf(
  element: HTMLElement,
  pageName: string,
  isDark: boolean,
  executiveBrief?: ExecutiveBriefSummary | null,
  datasetName?: string
): Promise<void> {
  const dataUrl = await toPng(element, {
    pixelRatio: 2,
    backgroundColor: isDark ? '#020617' : '#f8fafc',
    cacheBust: true,
    filter: shouldIncludeExportNode,
  });

  const rect = element.getBoundingClientRect();
  const width = Math.max(rect.width, 600);
  const height = Math.max(rect.height, 400);
  const orientation = width >= height ? 'landscape' : 'portrait';

  const pdf = new jsPDF({
    orientation,
    unit: 'px',
    format: [width, height],
  });

  if (executiveBrief) {
    // Cover summary page
    pdf.setFillColor(isDark ? 15 : 248, isDark ? 23 : 250, isDark ? 42 : 252);
    pdf.rect(0, 0, width, height, 'F');

    const pad = Math.max(32, width * 0.05);
    pdf.setTextColor(37, 99, 235);
    pdf.setFontSize(11);
    pdf.text('EXECUTIVE BRIEF', pad, pad + 10);

    pdf.setTextColor(isDark ? 248 : 15, isDark ? 250 : 23, isDark ? 252 : 42);
    pdf.setFontSize(26);
    pdf.text(`${datasetName || pageName}`, pad, pad + 40);

    pdf.setTextColor(isDark ? 148 : 100, isDark ? 163 : 116, isDark ? 184 : 139);
    pdf.setFontSize(12);
    const wrappedHeadline = pdf.splitTextToSize(executiveBrief.headline, width - pad * 2);
    pdf.text(wrappedHeadline, pad, pad + 64);

    // Accent divider
    pdf.setDrawColor(37, 99, 235);
    pdf.setLineWidth(1.5);
    pdf.line(pad, pad + 92, width - pad, pad + 92);

    // KPI metric cards row
    const metrics = executiveBrief.metrics.slice(0, 4);
    if (metrics.length > 0) {
      const gap = 16;
      const cardW = (width - pad * 2 - gap * (metrics.length - 1)) / metrics.length;
      const cardY = pad + 114;
      const cardH = 82;
      metrics.forEach((m, idx) => {
        const cx = pad + idx * (cardW + gap);
        pdf.setFillColor(isDark ? 30 : 255, isDark ? 41 : 255, isDark ? 59 : 255);
        pdf.setDrawColor(isDark ? 51 : 226, isDark ? 65 : 232, isDark ? 85 : 240);
        pdf.roundedRect(cx, cardY, cardW, cardH, 6, 6, 'FD');

        pdf.setTextColor(isDark ? 148 : 100, isDark ? 163 : 116, isDark ? 184 : 139);
        pdf.setFontSize(10);
        pdf.text(m.label, cx + 14, cardY + 22);

        pdf.setTextColor(isDark ? 248 : 15, isDark ? 250 : 23, isDark ? 252 : 42);
        pdf.setFontSize(20);
        pdf.text(m.value, cx + 14, cardY + 50);

        if (m.delta) {
          pdf.setTextColor(m.deltaPositive ? 5 : 220, m.deltaPositive ? 150 : 38, m.deltaPositive ? 105 : 38);
          pdf.setFontSize(9.5);
          pdf.text(m.delta, cx + 14, cardY + 68);
        }
      });
    }

    // Key highlights block
    const lines: string[] = [];
    if (executiveBrief.topDriver) {
      lines.push(
        `Top driver: ${executiveBrief.topDriver.label} (${executiveBrief.topDriver.sharePct}% share)`
      );
    }
    if (executiveBrief.bottomDriver) {
      lines.push(
        `Lowest segment: ${executiveBrief.bottomDriver.label} (${executiveBrief.bottomDriver.sharePct}% share)`
      );
    }
    if (executiveBrief.topCorrelation && Number.isFinite(executiveBrief.topCorrelation.r)) {
      const sign = executiveBrief.topCorrelation.r >= 0 ? '+' : '';
      lines.push(
        `Strongest correlation: ${executiveBrief.topCorrelation.pair} (r = ${sign}${executiveBrief.topCorrelation.r.toFixed(2)})`
      );
    }
    if (executiveBrief.goalsSummary) {
      lines.push(
        `Goals pulse: ${executiveBrief.goalsSummary.onTrackOrExceeded}/${executiveBrief.goalsSummary.total} goals on track or exceeded`
      );
    }

    if (lines.length > 0) {
      let yCursor = pad + 230;
      pdf.setTextColor(isDark ? 248 : 15, isDark ? 250 : 23, isDark ? 252 : 42);
      pdf.setFontSize(13);
      pdf.text('Key Highlights', pad, yCursor);
      yCursor += 22;

      pdf.setTextColor(isDark ? 203 : 71, isDark ? 213 : 85, isDark ? 225 : 105);
      pdf.setFontSize(11);
      for (const line of lines) {
        pdf.text(`•  ${line}`, pad, yCursor);
        yCursor += 20;
      }
    }

    pdf.setTextColor(isDark ? 148 : 100, isDark ? 163 : 116, isDark ? 184 : 139);
    pdf.setFontSize(9);
    pdf.text(
      `Mini BI · ${pageName} · ${new Date().toLocaleDateString()}`,
      pad,
      height - 24
    );

    pdf.addPage([width, height], orientation);
  }

  pdf.addImage(dataUrl, 'PNG', 0, 0, width, height);
  pdf.save(`${sanitizeFileSlug(pageName)}.pdf`);
}

export interface PageMarkdownVisualEntry {
  title: string;
  subtitle?: string;
  type: VisualConfig['type'];
  kpiValue?: string;
  rows?: Array<{ label: string; value: string }>;
  note?: string;
}

export interface PageMarkdownSummaryParams {
  reportTitle?: string;
  reportSubtitle?: string;
  pageName: string;
  datasetName: string;
  totalRowCount: number;
  filteredRowCount: number;
  filterLabels?: string[];
  speakerNotes?: string;
  visuals: PageMarkdownVisualEntry[];
  generatedDate?: string;
}

function escapeMarkdownCell(text: string): string {
  return text.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
}

export function buildPageMarkdownSummary(params: PageMarkdownSummaryParams): string {
  const lines: string[] = [];
  const heading = params.reportTitle?.trim() || params.pageName;
  lines.push(`# ${heading}`);
  if (params.reportSubtitle?.trim()) {
    lines.push('');
    lines.push(params.reportSubtitle.trim());
  }
  lines.push('');
  lines.push(`- **Page**: ${params.pageName}`);
  lines.push(`- **Dataset**: ${params.datasetName}`);
  lines.push(
    `- **Rows**: ${params.filteredRowCount.toLocaleString()} / ${params.totalRowCount.toLocaleString()}`
  );
  if (params.generatedDate) {
    lines.push(`- **Generated**: ${params.generatedDate}`);
  }
  if (params.filterLabels && params.filterLabels.length > 0) {
    lines.push(`- **Active filters**: ${params.filterLabels.join('; ')}`);
  }

  if (params.speakerNotes?.trim()) {
    lines.push('');
    lines.push('## Speaker Notes');
    lines.push('');
    lines.push(params.speakerNotes.trim());
  }

  for (const vis of params.visuals) {
    lines.push('');
    lines.push(`## ${vis.title}`);
    if (vis.subtitle?.trim()) {
      lines.push('');
      lines.push(`*${vis.subtitle.trim()}*`);
    }
    if (vis.kpiValue !== undefined) {
      lines.push('');
      lines.push(`**Value**: ${vis.kpiValue}`);
    }
    if (vis.rows && vis.rows.length > 0) {
      lines.push('');
      lines.push('| Category | Value |');
      lines.push('| --- | ---: |');
      for (const row of vis.rows) {
        lines.push(`| ${escapeMarkdownCell(row.label)} | ${escapeMarkdownCell(row.value)} |`);
      }
    }
    if (vis.note?.trim()) {
      lines.push('');
      lines.push(`> ${vis.note.trim().replace(/\r?\n/g, '\n> ')}`);
    }
  }

  lines.push('');
  return lines.join('\n');
}

export function exportPageMarkdownSummary(params: PageMarkdownSummaryParams): void {
  const markdown = buildPageMarkdownSummary({
    ...params,
    generatedDate: params.generatedDate ?? new Date().toLocaleDateString(),
  });
  const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${sanitizeFileSlug(params.pageName)}-summary.md`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

