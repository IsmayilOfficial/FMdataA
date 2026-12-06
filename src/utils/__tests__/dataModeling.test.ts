import { describe, expect, it } from 'vitest';
import { CleaningStep, ColumnSchema, DataRow } from '../../types/bi';
import {
  analyzeRelationship,
  executeDatasetJoin,
  materializeCalculatedColumns,
  replayCleaningPipeline,
} from '../dataModeling';

const ORDERS_COLS: ColumnSchema[] = [
  { id: 'o1', name: 'OrderID', type: 'id' },
  { id: 'o2', name: 'CustomerID', type: 'id' },
  { id: 'o3', name: 'Amount', type: 'currency' },
];

const ORDERS_ROWS: DataRow[] = [
  { OrderID: '101', CustomerID: 'C1', Amount: 120 },
  { OrderID: '102', CustomerID: 'C2', Amount: 80 },
  { OrderID: '103', CustomerID: 'C9', Amount: 45 },
];

const CUSTOMERS_COLS: ColumnSchema[] = [
  { id: 'c1', name: 'CustomerID', type: 'id' },
  { id: 'c2', name: 'Name', type: 'text' },
  { id: 'c3', name: 'Amount', type: 'currency' }, // intentional name collision
];

const CUSTOMERS_ROWS: DataRow[] = [
  { CustomerID: 'C1', Name: 'Acme Corp', Amount: 999 },
  { CustomerID: 'C2', Name: 'Globex', Amount: 500 },
  { CustomerID: 'C3', Name: 'Initech', Amount: 200 },
];

describe('dataModeling (relationships, joins, and cleaning pipeline)', () => {
  it('analyzes one-to-many relationships for key uniqueness and match coverage', () => {
    const cleanRel = analyzeRelationship(
      CUSTOMERS_ROWS,
      'CustomerID',
      ORDERS_ROWS,
      'CustomerID'
    );
    expect(cleanRel.oneSideUnique).toBe(true);
    expect(cleanRel.oneSideDuplicateCount).toBe(0);
    expect(cleanRel.matchedManyRowCount).toBe(2);
    expect(cleanRel.matchCoveragePct).toBeCloseTo(66.666, 2);

    const dupRows: DataRow[] = [
      ...CUSTOMERS_ROWS,
      { CustomerID: 'C1', Name: 'Acme Duplicate', Amount: 10 },
    ];
    const dupRel = analyzeRelationship(dupRows, 'CustomerID', ORDERS_ROWS, 'CustomerID');
    expect(dupRel.oneSideUnique).toBe(false);
    expect(dupRel.oneSideDuplicateCount).toBe(1);
  });

  it('executes inner, left, and append joins with column disambiguation', () => {
    const inner = executeDatasetJoin({
      leftName: 'Orders',
      leftColumns: ORDERS_COLS,
      leftRows: ORDERS_ROWS,
      rightName: 'Customers',
      rightColumns: CUSTOMERS_COLS,
      rightRows: CUSTOMERS_ROWS,
      joinType: 'inner',
      leftKey: 'CustomerID',
      rightKey: 'CustomerID',
    });
    expect(inner.rows).toHaveLength(2);
    expect(inner.matchedLeftRows).toBe(2);
    expect(inner.unmatchedLeftRows).toBe(1);
    expect(inner.columns.map((c) => c.name)).toEqual([
      'OrderID',
      'CustomerID',
      'Amount',
      'Name',
      'Amount (Customers)',
    ]);
    expect(inner.rows[0]['Name']).toBe('Acme Corp');
    expect(inner.rows[0]['Amount']).toBe(120);
    expect(inner.rows[0]['Amount (Customers)']).toBe(999);

    const left = executeDatasetJoin({
      leftName: 'Orders',
      leftColumns: ORDERS_COLS,
      leftRows: ORDERS_ROWS,
      rightName: 'Customers',
      rightColumns: CUSTOMERS_COLS,
      rightRows: CUSTOMERS_ROWS,
      joinType: 'left',
      leftKey: 'CustomerID',
      rightKey: 'CustomerID',
    });
    expect(left.rows).toHaveLength(3);
    expect(left.rows[2]['OrderID']).toBe('103');
    expect(left.rows[2]['Name']).toBeNull();

    const appended = executeDatasetJoin({
      leftName: 'Orders',
      leftColumns: ORDERS_COLS,
      leftRows: ORDERS_ROWS,
      rightName: 'Customers',
      rightColumns: CUSTOMERS_COLS,
      rightRows: CUSTOMERS_ROWS,
      joinType: 'append',
    });
    expect(appended.rows).toHaveLength(6);
    expect(appended.columns.map((c) => c.name)).toEqual([
      'OrderID',
      'CustomerID',
      'Amount',
      'Name',
    ]);
    expect(appended.rows[3]['OrderID']).toBeNull();
    expect(appended.rows[3]['Name']).toBe('Acme Corp');
  });

  it('replays cleaning steps in order and updates output when steps are reordered or removed', () => {
    const rawCols: ColumnSchema[] = [
      { id: 'col_city', name: 'City', type: 'text' },
      { id: 'col_rev', name: 'Revenue', type: 'number' },
    ];
    const rawRows: DataRow[] = [
      { City: '  New York - East ', Revenue: 100 },
      { City: 'New York - East', Revenue: 100 },
      { City: 'Austin - South', Revenue: null },
      { City: 'Seattle - West', Revenue: '' },
    ];

    const steps: CleaningStep[] = [
      { id: 's1', type: 'trim_whitespace' },
      { id: 's2', type: 'remove_duplicates' },
      { id: 's3', type: 'fill_missing', columnName: 'Revenue', strategy: 'mean_or_zero' },
      {
        id: 's4',
        type: 'split_column',
        columnName: 'City',
        delimiter: '-',
        removeOriginal: false,
      },
    ];

    const calcCols = [
      {
        id: 'calc_1',
        name: 'DoubleRev',
        expression: '[Revenue] * 2',
        type: 'number' as const,
      },
    ];

    const cleaned = replayCleaningPipeline(rawCols, rawRows, steps, calcCols);
    // Trimming first makes row 1 & row 2 identical -> deduplicated to 3 rows
    expect(cleaned.rows).toHaveLength(3);
    // Missing Revenue values filled with mean (100)
    expect(cleaned.rows[1]['Revenue']).toBe(100);
    expect(cleaned.rows[1]['DoubleRev']).toBe(200);
    // Split City produced City 1 & City 2
    expect(cleaned.columns.some((c) => c.name === 'City 1')).toBe(true);
    expect(cleaned.rows[0]['City 1']).toBe('New York');
    expect(cleaned.rows[0]['City 2']).toBe('East');

    // Removing trim_whitespace step keeps row 1 & row 2 distinct (4 rows)
    const withoutTrim = replayCleaningPipeline(
      rawCols,
      rawRows,
      steps.filter((s) => s.id !== 's1'),
      calcCols
    );
    expect(withoutTrim.rows).toHaveLength(4);

    // Drop missing rows removes Austin and Seattle
    const dropMissingResult = replayCleaningPipeline(rawCols, rawRows, [
      { id: 'd1', type: 'drop_missing', columnName: 'Revenue' },
    ]);
    expect(dropMissingResult.rows).toHaveLength(2);
  });

  it('materializes calculated columns cleanly', () => {
    const res = materializeCalculatedColumns(
      ORDERS_COLS,
      ORDERS_ROWS,
      [{ id: 'calc_tax', name: 'Tax', expression: '[Amount] * 0.1', type: 'currency' }]
    );
    expect(res.columns.find((c) => c.name === 'Tax')?.isCalculated).toBe(true);
    expect(res.rows[0]['Tax']).toBe(12);
  });
});
