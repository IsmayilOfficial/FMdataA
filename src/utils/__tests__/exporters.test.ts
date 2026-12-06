import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { ActiveFilter, ColumnSchema, DataRow } from '../../types/bi';
import { buildFormattedXlsxBuffer } from '../exporters';

describe('buildFormattedXlsxBuffer', () => {
  it('writes formatted Data and Report Summary sheets with styles, frozen header, and typed cells', async () => {
    const columns: ColumnSchema[] = [
      { id: 'c1', name: 'Date', type: 'date' },
      { id: 'c2', name: 'Region', type: 'text' },
      { id: 'c3', name: 'Revenue', type: 'currency' },
      { id: 'c4', name: 'MarginPct', type: 'percentage' },
      { id: 'c5', name: 'Active', type: 'boolean' },
    ];

    const rows: DataRow[] = [
      { Date: '2026-04-01', Region: 'North', Revenue: 12500.5, MarginPct: 24.5, Active: 'true' },
      { Date: '2026-04-02', Region: 'South', Revenue: 8400.25, MarginPct: 19.2, Active: 'false' },
    ];

    const filters: ActiveFilter[] = [
      {
        id: 'f1',
        sourceVisualId: 'filterbar_rel:Date',
        field: 'Date',
        granularity: 'full',
        values: ['this_month'],
        relativePreset: 'this_month',
        anchorDate: '2026-04-08',
      },
    ];

    const bytes = await buildFormattedXlsxBuffer({
      datasetName: 'Q2 Sales',
      columns,
      rows,
      totalRowCount: 10,
      columnFormats: {
        Revenue: { prefix: '$', decimals: 2 },
        MarginPct: { suffix: '%', decimals: 1 },
      },
      filters,
      pageName: 'Executive Overview',
    });

    expect(bytes.byteLength).toBeGreaterThan(2000);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(bytes) as unknown as ArrayBuffer);

    const dataSheet = wb.getWorksheet('Q2 Sales');
    expect(dataSheet).toBeDefined();
    expect(dataSheet!.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 });
    expect(dataSheet!.autoFilter).toBeDefined();

    // Header styling preserved
    const hCell = dataSheet!.getRow(1).getCell(1);
    expect(hCell.value).toBe('Date');
    expect(hCell.font?.bold).toBe(true);

    // Typed & formatted values in row 2
    const row2 = dataSheet!.getRow(2);
    expect(row2.getCell(1).value instanceof Date).toBe(true);
    expect(row2.getCell(1).numFmt).toBe('yyyy-mm-dd');
    expect(row2.getCell(2).value).toBe('North');
    expect(row2.getCell(3).value).toBe(12500.5);
    expect(row2.getCell(3).numFmt).toBe('"$"#,##0.00');
    expect(row2.getCell(4).value).toBe(24.5);
    expect(row2.getCell(4).numFmt).toBe('#,##0.0"%"');
    expect(row2.getCell(5).value).toBe(true);

    // Summary tab
    const summarySheet = wb.getWorksheet('Report Summary');
    expect(summarySheet).toBeDefined();
    expect(summarySheet!.getRow(2).getCell(2).value).toBe('Q2 Sales');
    expect(summarySheet!.getRow(3).getCell(2).value).toBe('Executive Overview');
    expect(summarySheet!.getRow(4).getCell(2).value).toBe(2);
    expect(summarySheet!.getRow(5).getCell(2).value).toBe(10);
    expect(String(summarySheet!.getRow(8).getCell(2).value)).toContain('Date: This month');
  });
});
