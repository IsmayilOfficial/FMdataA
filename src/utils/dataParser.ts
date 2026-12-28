import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import type { CellValue, ColumnSchema, ColumnType, DataRow, ParseProgress } from '../types/bi.ts';

export interface ParsedDatasetResult {
  datasetName: string;
  columns: ColumnSchema[];
  rows: DataRow[];
}

export interface FileBufferInput {
  name: string;
  size: number;
  buffer: ArrayBuffer;
}

const EXCEL_EPOCH_OFFSET = 25569; // Days between 1899-12-30 and 1970-01-01
const CURRENCY_PREFIX_OR_CODE_RE = /(?:[$€£¥₹]|^(?:USD|EUR|GBP|CAD|AUD|CHF|JPY|INR|AZN|TRY)\b|\b(?:USD|EUR|GBP|CAD|AUD|CHF|JPY|INR|AZN|TRY)$)/i;
const PERCENTAGE_VALUE_RE = /^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)\s*%$/;
const BOOLEAN_TOKEN_SET = new Set(['true', 'false', 'yes', 'no', 'y', 'n']);

export function excelSerialToDate(serial: number): Date | null {
  if (!Number.isFinite(serial) || serial < 1 || serial > 2958465) {
    return null;
  }
  // Excel's 1900 leap-year bug treats serial 60 as 1900-02-29
  const wholeDays = Math.floor(serial);
  const adjustedOffset = wholeDays > 60 ? EXCEL_EPOCH_OFFSET : EXCEL_EPOCH_OFFSET - 1;
  const utcMs = (wholeDays - adjustedOffset) * 86400 * 1000;
  const utcDate = new Date(utcMs);
  if (Number.isNaN(utcDate.getTime())) return null;
  return new Date(utcDate.getUTCFullYear(), utcDate.getUTCMonth(), utcDate.getUTCDate());
}

export function stripUtf8Bom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

export function parseNumericValue(val: CellValue): number | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : null;
  }
  if (typeof val === 'boolean') return null;

  const raw = String(val).trim();
  if (!raw) return null;

  // Handle accounting negatives like ($1,234.50) or (12.5%)
  const isParenNeg = /^\(.*\)$/.test(raw);
  const unwrapped = isParenNeg ? raw.slice(1, -1).trim() : raw;

  // Strip common currency symbols/codes, whitespace, and trailing %
  let cleaned = unwrapped
    .replace(/^(?:USD|EUR|GBP|CAD|AUD|CHF|JPY|INR|AZN|TRY)\s+/i, '')
    .replace(/\s+(?:USD|EUR|GBP|CAD|AUD|CHF|JPY|INR|AZN|TRY)$/i, '')
    .replace(/^[$€£¥₹\s]+|[\s%]+$/g, '')
    .replace(/\s+/g, '');

  if (!cleaned) return null;

  let sign = '';
  if (cleaned.startsWith('+') || cleaned.startsWith('-')) {
    sign = cleaned[0];
    cleaned = cleaned.slice(1);
  }
  // Handle currency symbol after sign like "-$1,234.50"
  cleaned = cleaned.replace(/^[$€£¥₹]+/, '');

  if (!cleaned) return null;

  // Determine thousands vs decimal separator cleanly
  const hasComma = cleaned.includes(',');
  const hasDot = cleaned.includes('.');

  if (hasComma && hasDot) {
    const lastComma = cleaned.lastIndexOf(',');
    const lastDot = cleaned.lastIndexOf('.');
    if (lastComma > lastDot) {
      // European format: 1.234,56
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      // US format: 1,234.56
      cleaned = cleaned.replace(/,/g, '');
    }
  } else if (hasComma) {
    // Either US thousands "1,234" / "1,234,567" or European decimal "12,50" / "0,75"
    if (/^\d{1,3}(?:,\d{3})+$/.test(cleaned)) {
      cleaned = cleaned.replace(/,/g, '');
    } else if (/^\d*,\d+$/.test(cleaned)) {
      cleaned = cleaned.replace(',', '.');
    } else {
      return null;
    }
  } else if (/^\d{1,3}(?:\.\d{3}){2,}$/.test(cleaned)) {
    // Multi-dot thousands like 1.234.567
    cleaned = cleaned.replace(/\./g, '');
  }

  const normalized = `${sign}${cleaned}`;
  if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(normalized)) {
    return null;
  }

  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) return null;
  return isParenNeg ? -Math.abs(parsed) : parsed;
}

function buildValidLocalDate(year: number, monthIndex: number, day: number): Date | null {
  if (year < 1900 || year > 2150 || monthIndex < 0 || monthIndex > 11 || day < 1 || day > 31) {
    return null;
  }
  const d = new Date(year, monthIndex, day);
  if (d.getFullYear() === year && d.getMonth() === monthIndex && d.getDate() === day) {
    return d;
  }
  return null;
}

function normalizeTwoDigitYear(yr: number): number {
  if (yr >= 100) return yr;
  return yr >= 70 ? 1900 + yr : 2000 + yr;
}

export function parseDateValue(val: CellValue | Date, dayFirst = false): Date | null {
  if (val === null || val === undefined || val === '') return null;

  if (val instanceof Date) {
    return Number.isNaN(val.getTime()) ? null : val;
  }

  if (typeof val === 'number' || typeof val === 'boolean') {
    return null;
  }

  const raw = String(val).trim();
  if (!raw) return null;

  // 1. Dot-separated European dates: DD.MM.YYYY or DD.MM.YY
  const dotDateMatch = raw.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})$/);
  if (dotDateMatch) {
    const day = Number(dotDateMatch[1]);
    const month = Number(dotDateMatch[2]) - 1;
    const year = normalizeTwoDigitYear(Number(dotDateMatch[3]));
    return buildValidLocalDate(year, month, day);
  }

  // Reject plain numbers (e.g. "2024", "12345", "99.5")
  if (/^[+-]?[\d,.]+$/.test(raw)) {
    return null;
  }

  // 2. YYYY-MM or YYYY/MM
  const yearMonthMatch = raw.match(/^(\d{4})[-/](\d{1,2})$/);
  if (yearMonthMatch) {
    return buildValidLocalDate(Number(yearMonthMatch[1]), Number(yearMonthMatch[2]) - 1, 1);
  }

  // 3. YYYY-MM-DD or YYYY/MM/DD (local midnight to avoid UTC off-by-one shifts)
  const isoDateOnly = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (isoDateOnly) {
    return buildValidLocalDate(
      Number(isoDateOnly[1]),
      Number(isoDateOnly[2]) - 1,
      Number(isoDateOnly[3])
    );
  }

  // 4. ISO timestamp with time part: YYYY-MM-DD[T ]HH:MM...
  const isoTimestamp = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})[T\s](\d{1,2}):(\d{2})/);
  if (isoTimestamp) {
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) {
      const yr = parsed.getFullYear();
      return yr >= 1900 && yr <= 2150 ? parsed : null;
    }
    return buildValidLocalDate(
      Number(isoTimestamp[1]),
      Number(isoTimestamp[2]) - 1,
      Number(isoTimestamp[3])
    );
  }

  // 5. Slash/dash numeric dates: DD/MM/YYYY or MM/DD/YYYY (supports 2- or 4-digit year)
  const slashOrDashMatch = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
  if (slashOrDashMatch) {
    const first = Number(slashOrDashMatch[1]);
    const second = Number(slashOrDashMatch[2]);
    const year = normalizeTwoDigitYear(Number(slashOrDashMatch[3]));

    if (first > 12 && second <= 12) {
      return buildValidLocalDate(year, second - 1, first);
    }
    if (second > 12 && first <= 12) {
      return buildValidLocalDate(year, first - 1, second);
    }
    if (dayFirst) {
      return buildValidLocalDate(year, second - 1, first);
    }
    return buildValidLocalDate(year, first - 1, second);
  }

  // 6. Named-month formats: "Jan 15, 2025", "15-Jan-2025", "15 Jan 2025"
  const namedMonthPattern =
    /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s,-]+\d{1,2},?[\s-]+\d{2,4}$/i.test(
      raw
    ) ||
    /^\d{1,2}[\s-]+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s,-]+\d{2,4}$/i.test(
      raw
    );
  if (!namedMonthPattern) return null;

  const parsed = new Date(raw.replace(/-/g, ' '));
  if (Number.isNaN(parsed.getTime())) return null;
  const yr = parsed.getFullYear();
  if (yr < 1900 || yr > 2150) return null;
  return parsed;
}

function sampleColumnValues(rows: DataRow[], columnName: string, maxSamples = 500): CellValue[] {
  const nonEmpty: CellValue[] = [];
  if (rows.length <= maxSamples * 2) {
    for (let i = 0; i < rows.length && nonEmpty.length < maxSamples; i++) {
      const val = rows[i][columnName];
      if (val !== null && val !== undefined && String(val).trim() !== '') {
        nonEmpty.push(val);
      }
    }
    return nonEmpty;
  }

  const step = Math.max(1, Math.floor(rows.length / maxSamples));
  for (let i = 0; i < rows.length && nonEmpty.length < maxSamples; i += step) {
    const val = rows[i][columnName];
    if (val !== null && val !== undefined && String(val).trim() !== '') {
      nonEmpty.push(val);
    }
  }
  return nonEmpty;
}

export function detectDateOrderForValues(values: CellValue[]): boolean {
  let dayFirstVotes = 0;
  let monthFirstVotes = 0;
  for (const val of values) {
    if (typeof val !== 'string') continue;
    const match = val.trim().match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
    if (!match) continue;
    const first = Number(match[1]);
    const second = Number(match[2]);
    if (first > 12 && second <= 12) dayFirstVotes++;
    else if (second > 12 && first <= 12) monthFirstVotes++;
  }
  return dayFirstVotes > monthFirstVotes;
}

function isLikelyIdHeader(columnName: string): boolean {
  const normalized = columnName.trim();
  return (
    /^(id|uuid|guid|sku|upc|ean|isbn|zip|zipcode|zip_code|postal|postal_code|phone|mobile)$/i.test(
      normalized
    ) ||
    /(?:^|[\s_-])(?:id|sku|code|key|uuid|guid|zip|postal|phone|invoice_no|order_no|account_no|tracking_no)$/i.test(
      normalized
    ) ||
    /[a-z0-9](?:Id|ID|Code|Key|Sku|SKU|Uuid|UUID)$/.test(normalized)
  );
}

function isLikelyBooleanHeader(columnName: string): boolean {
  return /^(?:is|has|can|should|was|will)[\s_-]|^(?:active|enabled|verified|completed|flag|bool|subscribed|cancelled|canceled)$/i.test(
    columnName.trim()
  );
}

function isLikelyCurrencyHeader(columnName: string): boolean {
  return /(?:currency|usd|eur|gbp|azn|price|cost|salary|budget|fee|\(\$\)|\(€\)|\(£\))/i.test(
    columnName.trim()
  );
}

function isCurrencyToken(val: CellValue): boolean {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  return CURRENCY_PREFIX_OR_CODE_RE.test(trimmed) && parseNumericValue(trimmed) !== null;
}

function isPercentageToken(val: CellValue): boolean {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  const unwrapped = /^\(.*\)$/.test(trimmed) ? trimmed.slice(1, -1).trim() : trimmed;
  return PERCENTAGE_VALUE_RE.test(unwrapped) && parseNumericValue(trimmed) !== null;
}

function isBooleanToken(val: CellValue, allowBinaryDigits: boolean): boolean {
  if (typeof val === 'boolean') return true;
  if (typeof val === 'number') {
    return allowBinaryDigits && (val === 0 || val === 1);
  }
  const lower = String(val).trim().toLowerCase();
  if (BOOLEAN_TOKEN_SET.has(lower)) return true;
  if (allowBinaryDigits && (lower === '0' || lower === '1')) return true;
  return false;
}

export function detectColumnType(rows: DataRow[], columnName: string): ColumnType {
  const samples = sampleColumnValues(rows, columnName, 500);
  if (samples.length === 0) return 'text';

  const count = samples.length;
  const allowBinaryBool = isLikelyBooleanHeader(columnName);

  let booleanMatches = 0;
  let currencyMatches = 0;
  let percentageMatches = 0;
  let numericMatches = 0;
  let leadingZeroNumericCount = 0;
  let prefixedCodeCount = 0;
  const uniqueStrings = new Set<string>();

  for (const val of samples) {
    const str = String(val).trim();
    uniqueStrings.add(str);

    if (isBooleanToken(val, allowBinaryBool)) {
      booleanMatches++;
    }
    if (isCurrencyToken(val)) {
      currencyMatches++;
    }
    if (isPercentageToken(val)) {
      percentageMatches++;
    }
    if (parseNumericValue(val) !== null) {
      numericMatches++;
      if (/^0\d+$/.test(str)) {
        leadingZeroNumericCount++;
      }
    } else if (/^[A-Z]{2,6}[-_]\d{2,}$/i.test(str) || /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(str)) {
      prefixedCodeCount++;
    }
  }

  // 1. Boolean check (must precede numeric when 0/1 flags have boolean header)
  if (booleanMatches / count >= 0.9) {
    return 'boolean';
  }

  // 2. Leading-zero codes (e.g., ZIP/postal codes "07030") or explicit ID columns
  if (leadingZeroNumericCount / count >= 0.1) {
    return 'id';
  }

  const uniquenessRatio = uniqueStrings.size / count;
  if (
    isLikelyIdHeader(columnName) &&
    (numericMatches / count >= 0.8 || prefixedCodeCount / count >= 0.5 || uniquenessRatio >= 0.7)
  ) {
    return 'id';
  }
  if (count >= 5 && prefixedCodeCount / count >= 0.8 && uniquenessRatio >= 0.8) {
    return 'id';
  }

  // 3. Currency & Percentage
  if (percentageMatches / count >= 0.7 && numericMatches / count >= 0.8) {
    return 'percentage';
  }
  if (
    (currencyMatches / count >= 0.6 && numericMatches / count >= 0.8) ||
    (numericMatches / count >= 0.85 && isLikelyCurrencyHeader(columnName))
  ) {
    return 'currency';
  }

  // 4. Plain numbers
  if (numericMatches / count >= 0.85) {
    return 'number';
  }

  // 5. Mixed Dates (with column-wide dayFirst disambiguation)
  const dayFirst = detectDateOrderForValues(samples);
  let dateMatches = 0;
  for (const val of samples) {
    if (parseDateValue(val, dayFirst) !== null) {
      dateMatches++;
    }
  }
  if (dateMatches / count >= 0.8) {
    return 'date';
  }

  return 'text';
}

function normalizeCellValue(val: unknown): CellValue {
  if (val === null || val === undefined) return '';
  if (val instanceof Date) {
    if (Number.isNaN(val.getTime())) return '';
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

export function normalizeColumnHeaders(rawHeaders: string[]): string[] {
  const seen = new Map<string, number>();
  return rawHeaders.map((header, index) => {
    const clean = stripUtf8Bom(String(header ?? '')).trim();
    const base = clean || `Column ${index + 1}`;
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base} (${count + 1})`;
  });
}

function detectCsvDelimiter(text: string): string | undefined {
  const lines = text.split(/\r?\n/);
  const firstNonEmpty = lines.find((line) => line.trim().length > 0);
  if (!firstNonEmpty) return undefined;

  const candidates = [',', ';', '\t', '|'] as const;
  let bestDelim: string | undefined;
  let bestCount = 0;

  for (const delim of candidates) {
    let inQuotes = false;
    let count = 0;
    for (let i = 0; i < firstNonEmpty.length; i++) {
      const ch = firstNonEmpty[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (!inQuotes && ch === delim) {
        count++;
      }
    }
    if (count > bestCount) {
      bestCount = count;
      bestDelim = delim;
    }
  }

  return bestCount > 0 ? bestDelim : undefined;
}

function buildDatasetFromMatrix(
  datasetName: string,
  rawHeaders: string[],
  rawMatrix: unknown[][],
  onProgress?: (progress: ParseProgress) => void
): ParsedDatasetResult {
  if (rawHeaders.length === 0) {
    throw new Error('This file has no column headers. Check that the first row contains column names.');
  }

  const cleanHeaders = normalizeColumnHeaders(rawHeaders);
  const rows: DataRow[] = [];
  const total = rawMatrix.length;

  for (let r = 0; r < total; r++) {
    const rawRow = rawMatrix[r];
    if (!rawRow) continue;
    let hasAnyValue = false;
    const out: DataRow = {};
    for (let c = 0; c < cleanHeaders.length; c++) {
      const cell = normalizeCellValue(rawRow[c]);
      if (cell !== '') hasAnyValue = true;
      out[cleanHeaders[c]] = cell;
    }
    if (hasAnyValue) {
      rows.push(out);
    }

    if (onProgress && r > 0 && r % 25000 === 0) {
      const ratio = r / Math.max(1, total);
      onProgress({
        phase: 'parsing',
        percent: Math.round(35 + ratio * 45),
        rowsProcessed: rows.length,
        message: `Processed ${rows.length.toLocaleString()} rows…`,
      });
    }
  }

  if (rows.length === 0) {
    throw new Error('This file has no data rows. Check that the first row contains column names.');
  }

  onProgress?.({
    phase: 'inferring',
    percent: 85,
    rowsProcessed: rows.length,
    message: 'Inferring column types…',
  });

  const columns: ColumnSchema[] = cleanHeaders.map((name, idx) => ({
    id: `col_${idx}_${name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
    name,
    type: detectColumnType(rows, name),
  }));

  onProgress?.({
    phase: 'complete',
    percent: 100,
    rowsProcessed: rows.length,
    message: `Loaded ${rows.length.toLocaleString()} rows`,
  });

  return {
    datasetName,
    columns,
    rows,
  };
}

function isDateHeaderHint(header: string): boolean {
  return /(?:date|time|created|updated|dob|timestamp|period|month)/i.test(header);
}

export function parseDelimitedText(
  rawText: string,
  datasetName = 'Pasted dataset',
  onProgress?: (progress: ParseProgress) => void
): ParsedDatasetResult {
  const text = stripUtf8Bom(rawText);
  if (!text.trim()) {
    throw new Error('This text is empty. Paste column headers and at least one data row.');
  }

  onProgress?.({
    phase: 'parsing',
    percent: 30,
    message: 'Parsing delimited rows…',
  });

  const detectedDelimiter = detectCsvDelimiter(text);
  const result = Papa.parse<string[]>(text, {
    header: false,
    delimiter: detectedDelimiter ?? '',
    delimitersToGuess: [',', ';', '\t', '|'],
    skipEmptyLines: 'greedy',
    dynamicTyping: false,
  });

  if (result.errors.length > 0 && result.data.length === 0) {
    throw new Error(`Could not read this delimited data (${result.errors[0].message}).`);
  }

  const headerRowIndex = result.data.findIndex((row) =>
    row.some((cell) => stripUtf8Bom(String(cell ?? '')).trim() !== '')
  );
  if (headerRowIndex === -1) {
    throw new Error('No column headers found. Check that the first row contains column names.');
  }

  const rawHeaders = result.data[headerRowIndex].map((h) => stripUtf8Bom(String(h ?? '')));
  const dataRows = result.data.slice(headerRowIndex + 1);
  return buildDatasetFromMatrix(datasetName.trim() || 'Pasted dataset', rawHeaders, dataRows, onProgress);
}

export async function parseFileBuffer(
  input: FileBufferInput,
  onProgress?: (progress: ParseProgress) => void
): Promise<ParsedDatasetResult> {
  const ext = input.name.split('.').pop()?.toLowerCase() ?? '';
  const baseName = input.name.replace(/\.[^.]+$/, '') || 'Uploaded dataset';

  if (input.size === 0 || input.buffer.byteLength === 0) {
    throw new Error('This file is empty. Choose a CSV or Excel (.xlsx) file that contains data.');
  }

  onProgress?.({
    phase: 'reading',
    percent: 15,
    message: 'Reading file contents…',
  });

  if (ext === 'csv' || ext === 'tsv' || ext === 'txt') {
    const decoder = new TextDecoder('utf-8');
    const text = stripUtf8Bom(decoder.decode(input.buffer));
    if (!text.trim()) {
      throw new Error('This file is empty. Check that it contains header names and data rows.');
    }
    return parseDelimitedText(text, baseName, onProgress);
  }

  if (ext === 'xlsx' || ext === 'xls') {
    onProgress?.({
      phase: 'parsing',
      percent: 30,
      message: 'Reading Excel workbook…',
    });

    let workbook: XLSX.WorkBook;
    try {
      workbook = XLSX.read(input.buffer, {
        type: 'array',
        cellDates: true,
        cellNF: true,
      });
    } catch {
      throw new Error('Could not open this Excel file. Make sure it is a valid .xlsx workbook.');
    }

    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) {
      throw new Error('This Excel workbook contains no sheets.');
    }

    const sheet = workbook.Sheets[firstSheetName];
    const ref = sheet['!ref'];
    if (!ref) {
      throw new Error('This sheet is empty. Check that the first row contains column names.');
    }

    const range = XLSX.utils.decode_range(ref);
    const colCount = range.e.c - range.s.c + 1;
    if (colCount <= 0 || range.e.r <= range.s.r) {
      throw new Error('This file has no data rows. Check that the first row contains column names.');
    }

    const rawHeaders: string[] = [];
    for (let c = range.s.c; c <= range.e.c; c++) {
      const addr = XLSX.utils.encode_cell({ r: range.s.r, c });
      const cell = sheet[addr] as XLSX.CellObject | undefined;
      const headerText = cell?.v !== undefined && cell?.v !== null ? String(cell.v).trim() : '';
      rawHeaders.push(headerText || `Column ${c - range.s.c + 1}`);
    }

    const matrix: unknown[][] = [];
    const totalDataRows = range.e.r - range.s.r;

    for (let r = range.s.r + 1; r <= range.e.r; r++) {
      const rowValues: unknown[] = new Array(colCount);
      for (let c = range.s.c; c <= range.e.c; c++) {
        const colIdx = c - range.s.c;
        const header = rawHeaders[colIdx];
        const addr = XLSX.utils.encode_cell({ r, c });
        const cell = sheet[addr] as XLSX.CellObject | undefined;
        if (!cell || cell.v === undefined || cell.v === null) {
          rowValues[colIdx] = '';
          continue;
        }

        let value: unknown = cell.v;
        if (typeof value === 'number') {
          const nf = typeof cell.z === 'string' ? cell.z : '';
          const isFormattedDate = nf !== '' && XLSX.SSF.is_date(nf);
          const isSerialHint =
            isDateHeaderHint(header) && value >= 1 && value <= 2958465;
          if (isFormattedDate || isSerialHint) {
            value = excelSerialToDate(value) ?? value;
          }
        }
        rowValues[colIdx] = value;
      }
      matrix.push(rowValues);

      const processedIdx = r - range.s.r;
      if (onProgress && processedIdx % 10000 === 0) {
        onProgress({
          phase: 'parsing',
          percent: Math.round(30 + (processedIdx / Math.max(1, totalDataRows)) * 20),
          rowsProcessed: processedIdx,
          message: `Extracted ${processedIdx.toLocaleString()} Excel rows…`,
        });
      }
    }

    return buildDatasetFromMatrix(baseName, rawHeaders, matrix, onProgress);
  }

  throw new Error('Unsupported file type. Upload a .csv or .xlsx file.');
}

export async function parseUploadedFile(
  file: File,
  onProgress?: (progress: ParseProgress) => void
): Promise<ParsedDatasetResult> {
  onProgress?.({
    phase: 'reading',
    percent: 5,
    message: `Reading ${file.name}…`,
  });
  const buffer = await file.arrayBuffer();
  return parseFileBuffer(
    {
      name: file.name,
      size: file.size,
      buffer,
    },
    onProgress
  );
}
