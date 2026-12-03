import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import { CellValue, ColumnSchema, ColumnType, DataRow } from '../types/bi';

export interface ParsedDatasetResult {
  datasetName: string;
  columns: ColumnSchema[];
  rows: DataRow[];
}

const EXCEL_EPOCH_OFFSET = 25569; // Days between 1899-12-30 and 1970-01-01

export function parseNumericValue(val: CellValue): number | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : null;
  }
  if (typeof val === 'boolean') return null;

  const raw = String(val).trim();
  if (!raw) return null;

  // Handle accounting negatives like ($1,234.50)
  const isParenNeg = /^\(.*\)$/.test(raw);
  const unwrapped = isParenNeg ? raw.slice(1, -1).trim() : raw;

  // Strip common currency symbols, commas, spaces, and trailing %
  const cleaned = unwrapped.replace(/^[$€£¥₹\s]+|[\s,%]+$/g, '').replace(/,/g, '');
  if (!cleaned || !/^[+-]?(\d+(\.\d+)?|\.\d+)$/.test(cleaned)) {
    return null;
  }

  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) return null;
  return isParenNeg ? -Math.abs(parsed) : parsed;
}

export function parseDateValue(val: CellValue | Date): Date | null {
  if (val === null || val === undefined || val === '') return null;

  if (val instanceof Date) {
    return Number.isNaN(val.getTime()) ? null : val;
  }

  if (typeof val === 'number') {
    // Reject plain small integers or arbitrary numbers unless explicitly converted by caller
    return null;
  }

  const raw = String(val).trim();
  if (!raw) return null;

  // Avoid treating plain numbers (e.g. "2024", "12345", "99.5") as dates
  if (/^[+-]?[\d,.]+$/.test(raw)) {
    return null;
  }

  // Must contain a separator or month name to be considered a date
  const hasDatePattern =
    /^\d{4}[-/]\d{1,2}([-/]\d{1,2})?([T\s].*)?$/.test(raw) ||
    /^\d{1,2}[-/]\d{1,2}[-/]\d{2,4}$/.test(raw) ||
    /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2},?\s+\d{2,4}$/i.test(raw) ||
    /^\d{1,2}\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{2,4}$/i.test(raw);

  if (!hasDatePattern) return null;

  // Normalize YYYY-MM to YYYY-MM-01 in local time
  const yearMonthMatch = raw.match(/^(\d{4})[-/](\d{1,2})$/);
  if (yearMonthMatch) {
    const year = Number(yearMonthMatch[1]);
    const month = Number(yearMonthMatch[2]) - 1;
    const d = new Date(year, month, 1);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  // Normalize YYYY-MM-DD to local midnight to avoid UTC off-by-one day shifts
  const isoDateOnly = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (isoDateOnly) {
    const year = Number(isoDateOnly[1]);
    const month = Number(isoDateOnly[2]) - 1;
    const day = Number(isoDateOnly[3]);
    const d = new Date(year, month, day);
    if (d.getFullYear() === year && d.getMonth() === month && d.getDate() === day) {
      return d;
    }
    return null;
  }

  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return null;
  const yr = parsed.getFullYear();
  if (yr < 1900 || yr > 2150) return null;
  return parsed;
}

export function detectColumnType(rows: DataRow[], columnName: string): ColumnType {
  const sampleLimit = 200;
  let nonEmptyCount = 0;
  let numericMatches = 0;
  let dateMatches = 0;

  for (let i = 0; i < rows.length && nonEmptyCount < sampleLimit; i++) {
    const val = rows[i][columnName];
    if (val === null || val === undefined || String(val).trim() === '') continue;
    nonEmptyCount++;

    if (parseNumericValue(val) !== null) {
      numericMatches++;
    } else if (parseDateValue(val) !== null) {
      dateMatches++;
    }
  }

  if (nonEmptyCount === 0) return 'text';
  if (numericMatches / nonEmptyCount >= 0.85) return 'number';
  if (dateMatches / nonEmptyCount >= 0.8) return 'date';
  return 'text';
}

function normalizeCellValue(val: unknown): CellValue {
  if (val === null || val === undefined) return '';
  if (val instanceof Date) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : '';
  }
  if (typeof val === 'boolean') {
    return val ? 'True' : 'False';
  }
  return String(val).trim();
}

function normalizeColumnHeaders(rawHeaders: string[]): string[] {
  const seen = new Map<string, number>();
  return rawHeaders.map((header, index) => {
    const base = String(header ?? '').trim() || `Column ${index + 1}`;
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base} (${count + 1})`;
  });
}

function buildDatasetFromRecords(
  datasetName: string,
  headers: string[],
  rawRows: Record<string, unknown>[]
): ParsedDatasetResult {
  if (headers.length === 0) {
    throw new Error('This file has no column headers. Check that the first row contains column names.');
  }

  const nonEmptyRows = rawRows.filter((row) =>
    headers.some((h) => {
      const v = row[h];
      return v !== null && v !== undefined && String(v).trim() !== '';
    })
  );

  if (nonEmptyRows.length === 0) {
    throw new Error('This file has no data rows. Check that the first row contains column names.');
  }

  const cleanHeaders = normalizeColumnHeaders(headers);
  const rows: DataRow[] = nonEmptyRows.map((raw) => {
    const out: DataRow = {};
    headers.forEach((origHeader, idx) => {
      out[cleanHeaders[idx]] = normalizeCellValue(raw[origHeader]);
    });
    return out;
  });

  const columns: ColumnSchema[] = cleanHeaders.map((name, idx) => ({
    id: `col_${idx}_${name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
    name,
    type: detectColumnType(rows, name),
  }));

  return {
    datasetName,
    columns,
    rows,
  };
}

export async function parseUploadedFile(file: File): Promise<ParsedDatasetResult> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const baseName = file.name.replace(/\.[^.]+$/, '') || 'Uploaded dataset';

  if (file.size === 0) {
    throw new Error('This file is empty. Choose a CSV or Excel (.xlsx) file that contains data.');
  }

  if (ext === 'csv' || ext === 'tsv' || ext === 'txt') {
    const text = await file.text();
    if (!text.trim()) {
      throw new Error('This file is empty. Check that it contains header names and data rows.');
    }

    const result = Papa.parse<Record<string, unknown>>(text, {
      header: true,
      skipEmptyLines: 'greedy',
      dynamicTyping: false,
    });

    if (result.errors.length > 0 && result.data.length === 0) {
      throw new Error(`Could not read this CSV file (${result.errors[0].message}).`);
    }

    const headers = result.meta.fields ?? [];
    return buildDatasetFromRecords(baseName, headers, result.data);
  }

  if (ext === 'xlsx' || ext === 'xls') {
    const buffer = await file.arrayBuffer();
    let workbook: XLSX.WorkBook;
    try {
      workbook = XLSX.read(buffer, { type: 'array', cellDates: true });
    } catch {
      throw new Error('Could not open this Excel file. Make sure it is a valid .xlsx workbook.');
    }

    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) {
      throw new Error('This Excel workbook contains no sheets.');
    }

    const sheet = workbook.Sheets[firstSheetName];
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: '',
      blankrows: false,
    });

    if (matrix.length === 0) {
      throw new Error('This sheet is empty. Check that the first row contains column names.');
    }

    const firstRow = matrix[0] ?? [];
    const rawHeaders = firstRow.map((cell, idx) => String(cell ?? '').trim() || `Column ${idx + 1}`);
    const dataRows = matrix.slice(1);

    if (dataRows.length === 0) {
      throw new Error('This file has no data rows. Check that the first row contains column names.');
    }

    const records: Record<string, unknown>[] = dataRows.map((arr) => {
      const record: Record<string, unknown> = {};
      rawHeaders.forEach((h, idx) => {
        let cell = arr[idx];
        // Handle numeric Excel dates if cellDates didn't convert
        if (typeof cell === 'number' && cell > 25000 && cell < 70000 && h.toLowerCase().includes('date')) {
          const utcDays = Math.floor(cell - EXCEL_EPOCH_OFFSET);
          cell = new Date(utcDays * 86400 * 1000);
        }
        record[h] = cell;
      });
      return record;
    });

    return buildDatasetFromRecords(baseName, rawHeaders, records);
  }

  throw new Error('Unsupported file type. Upload a .csv or .xlsx file.');
}
