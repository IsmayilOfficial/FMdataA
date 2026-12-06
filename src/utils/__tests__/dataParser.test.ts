import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import {
  detectColumnType,
  excelSerialToDate,
  normalizeColumnHeaders,
  parseDateValue,
  parseFileBuffer,
  parseNumericValue,
  stripUtf8Bom,
} from '../dataParser';
import { DataRow, ParseProgress } from '../../types/bi';

function toUtf8Buffer(text: string, includeBom = false): ArrayBuffer {
  const bytes = new TextEncoder().encode(text);
  if (!includeBom) {
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  }
  const withBom = new Uint8Array(bytes.length + 3);
  withBom[0] = 0xef;
  withBom[1] = 0xbb;
  withBom[2] = 0xbf;
  withBom.set(bytes, 3);
  return withBom.buffer;
}

describe('dataParser edge cases & schema inference', () => {
  it('strips UTF-8 BOM from headers and CSV text', async () => {
    expect(stripUtf8Bom('\uFEFFOrder ID')).toBe('Order ID');

    const csv = 'Region,Revenue\nNorth,$1200\nSouth,$800\n';
    const buffer = toUtf8Buffer(csv, true);
    const parsed = await parseFileBuffer({ name: 'bom_test.csv', size: buffer.byteLength, buffer });

    expect(parsed.columns.map((c) => c.name)).toEqual(['Region', 'Revenue']);
    expect(parsed.columns[1].type).toBe('currency');
    expect(parsed.rows).toHaveLength(2);
  });

  it('parses semicolon-delimited CSV files with European decimal commas', async () => {
    const csv = [
      'Category;Amount;Margin',
      'Electronics;1.250,50;14,5%',
      'Office;320,25;18,0%',
      'Furniture;890,00;11,2%',
    ].join('\n');
    const buffer = toUtf8Buffer(csv);
    const parsed = await parseFileBuffer({ name: 'eu_sales.csv', size: buffer.byteLength, buffer });

    expect(parsed.columns.map((c) => c.name)).toEqual(['Category', 'Amount', 'Margin']);
    expect(parsed.columns[2].type).toBe('percentage');
    expect(parseNumericValue(parsed.rows[0]['Amount'])).toBeCloseTo(1250.5, 2);
    expect(parseNumericValue(parsed.rows[0]['Margin'])).toBeCloseTo(14.5, 2);
  });

  it('skips completely empty and delimiter-only rows cleanly', async () => {
    const csv = [
      'Name,Score',
      ',',
      'Alice,95',
      '',
      '   ,   ',
      'Bob,88',
      '',
    ].join('\n');
    const buffer = toUtf8Buffer(csv);
    const parsed = await parseFileBuffer({ name: 'empty_rows.csv', size: buffer.byteLength, buffer });

    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0]).toEqual({ Name: 'Alice', Score: '95' });
    expect(parsed.rows[1]).toEqual({ Name: 'Bob', Score: '88' });
  });

  it('deduplicates duplicate headers without overwriting cell values', async () => {
    expect(normalizeColumnHeaders(['Amount', 'Amount', '', 'Amount'])).toEqual([
      'Amount',
      'Amount (2)',
      'Column 3',
      'Amount (3)',
    ]);

    const csv = [
      'Region,Amount,Amount',
      'East,100,250',
      'West,150,300',
    ].join('\n');
    const buffer = toUtf8Buffer(csv);
    const parsed = await parseFileBuffer({ name: 'dup_headers.csv', size: buffer.byteLength, buffer });

    expect(parsed.columns.map((c) => c.name)).toEqual(['Region', 'Amount', 'Amount (2)']);
    expect(parsed.rows[0]['Amount']).toBe('100');
    expect(parsed.rows[0]['Amount (2)']).toBe('250');
    expect(parsed.rows[1]['Amount']).toBe('150');
    expect(parsed.rows[1]['Amount (2)']).toBe('300');
  });

  it('converts Excel serial dates accurately including 1900 leap-year bug offset', () => {
    // 45292 -> 2024-01-01
    const jan2024 = excelSerialToDate(45292);
    expect(jan2024).not.toBeNull();
    expect(jan2024?.getFullYear()).toBe(2024);
    expect(jan2024?.getMonth()).toBe(0);
    expect(jan2024?.getDate()).toBe(1);

    // Serial 1 -> 1900-01-01
    const jan1900 = excelSerialToDate(1);
    expect(jan1900?.getFullYear()).toBe(1900);
    expect(jan1900?.getMonth()).toBe(0);
    expect(jan1900?.getDate()).toBe(1);

    // Invalid bounds return null
    expect(excelSerialToDate(0)).toBeNull();
    expect(excelSerialToDate(-5)).toBeNull();
  });

  it('parses real Excel (.xlsx) workbooks with serial date cells', async () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ['Order Date', 'Total'],
      [45292, 1200],
      [45323, 1450],
    ]);
    // Apply Excel date number format on date cells
    ws['A2'].z = 'yyyy-mm-dd';
    ws['A3'].z = 'yyyy-mm-dd';
    XLSX.utils.book_append_sheet(wb, ws, 'Orders');

    const raw = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer | Uint8Array;
    const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
    const buffer = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(buffer).set(bytes);

    const progressEvents: ParseProgress[] = [];
    const parsed = await parseFileBuffer(
      { name: 'orders.xlsx', size: buffer.byteLength, buffer },
      (p) => progressEvents.push(p)
    );

    expect(parsed.columns[0]).toMatchObject({ name: 'Order Date', type: 'date' });
    expect(parsed.columns[1]).toMatchObject({ name: 'Total', type: 'number' });
    expect(parsed.rows[0]['Order Date']).toBe('2024-01-01');
    expect(parsed.rows[1]['Order Date']).toBe('2024-02-01');
    expect(progressEvents.some((p) => p.phase === 'complete' && p.percent === 100)).toBe(true);
  });

  it('infers currency, percentage, boolean, id, and mixed date schemas', () => {
    const rows: DataRow[] = [
      {
        OrderID: '00101',
        CustomerCode: 'CUST-1001',
        Price: '$1,250.00',
        Discount: '12.5%',
        IsActive: 'True',
        EUDate: '25/12/2024',
        USDate: '12/25/2024',
        DotDate: '14.03.2025',
        Units: '10',
        Notes: 'Priority shipment',
      },
      {
        OrderID: '00102',
        CustomerCode: 'CUST-1002',
        Price: '($300.50)',
        Discount: '5%',
        IsActive: 'False',
        EUDate: '04/01/2025',
        USDate: '01/04/2025',
        DotDate: '28.03.2025',
        Units: '4',
        Notes: 'Standard delivery',
      },
      {
        OrderID: '00103',
        CustomerCode: 'CUST-1003',
        Price: '€840.00',
        Discount: '0%',
        IsActive: 'Yes',
        EUDate: '19/02/2025',
        USDate: '02/19/2025',
        DotDate: '01.04.2025',
        Units: '7',
        Notes: 'Pickup',
      },
    ];

    expect(detectColumnType(rows, 'OrderID')).toBe('id');
    expect(detectColumnType(rows, 'CustomerCode')).toBe('id');
    expect(detectColumnType(rows, 'Price')).toBe('currency');
    expect(detectColumnType(rows, 'Discount')).toBe('percentage');
    expect(detectColumnType(rows, 'IsActive')).toBe('boolean');
    expect(detectColumnType(rows, 'EUDate')).toBe('date');
    expect(detectColumnType(rows, 'USDate')).toBe('date');
    expect(detectColumnType(rows, 'DotDate')).toBe('date');
    expect(detectColumnType(rows, 'Units')).toBe('number');
    expect(detectColumnType(rows, 'Notes')).toBe('text');

    expect(parseNumericValue('($300.50)')).toBe(-300.5);
    expect(parseDateValue('25/12/2024', true)?.getMonth()).toBe(11);
    expect(parseDateValue('04/01/2025', true)?.getMonth()).toBe(0);
    expect(parseDateValue('04/01/2025', true)?.getDate()).toBe(4);
  });
});
