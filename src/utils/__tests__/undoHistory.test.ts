import { describe, expect, it } from 'vitest';
import { ReportDocument, VisualConfig } from '../../types/bi';
import {
  EMPTY_UNDO_HISTORY,
  captureUndoSnapshot,
  pushUndoSnapshot,
  redoSnapshot,
  restoreUndoSnapshot,
  undoSnapshot,
} from '../undoHistory';

function makeVisual(id: string, overrides: Partial<VisualConfig> = {}): VisualConfig {
  return {
    id,
    type: 'column',
    title: id,
    categoryField: 'Region',
    valueField: 'Revenue',
    aggregation: 'sum',
    dateGranularity: 'month',
    colorPalette: 'blue',
    colSpan: 6,
    height: 320,
    ...overrides,
  };
}

function makeReport(visuals: VisualConfig[]): ReportDocument {
  return {
    version: 1,
    datasetName: 'Test Dataset',
    columns: [
      { id: 'c1', name: 'Region', type: 'text' },
      { id: 'c2', name: 'Revenue', type: 'currency' },
    ],
    rows: [{ Region: 'North', Revenue: 100 }],
    pages: [{ id: 'page_1', name: 'Page 1', visuals }],
    activePageId: 'page_1',
    filters: [
      {
        id: 'flt_1',
        sourceVisualId: visuals[0]?.id ?? 'v1',
        pageId: 'page_1',
        field: 'Region',
        granularity: 'month',
        values: ['North'],
      },
    ],
  };
}

describe('undoHistory (full Undo & Redo)', () => {
  it('captures and restores visuals, filters, cleaning steps, and relationships', () => {
    const initialReport: ReportDocument = {
      ...makeReport([makeVisual('v1', { title: 'Original' })]),
      cleaningSteps: [{ id: 's1', type: 'trim_whitespace' }],
      relationships: [
        {
          id: 'r1',
          fromPageId: 'page_1',
          fromColumn: 'Region',
          toPageId: 'page_2',
          toColumn: 'Region',
          cardinality: 'one-to-many',
        },
      ],
    };
    const snapshot = captureUndoSnapshot(initialReport, 'v1');

    const modifiedReport: ReportDocument = {
      ...initialReport,
      pages: [{ id: 'page_1', name: 'Page 1', visuals: [] }],
      filters: [],
      cleaningSteps: [],
      relationships: [],
    };

    const restored = restoreUndoSnapshot(modifiedReport, snapshot);
    expect(restored.pages[0].visuals).toHaveLength(1);
    expect(restored.pages[0].visuals[0].title).toBe('Original');
    expect(restored.filters).toHaveLength(1);
    expect(restored.cleaningSteps).toHaveLength(1);
    expect(restored.relationships).toHaveLength(1);
    expect(restored.rows).toBe(initialReport.rows);
  });

  it('supports undoSnapshot and redoSnapshot round-trip and clears future on new push', () => {
    const r1 = makeReport([makeVisual('v1', { title: 'Step 1' })]);
    const r2 = makeReport([makeVisual('v1', { title: 'Step 2' })]);
    const r3 = makeReport([makeVisual('v1', { title: 'Branch 3' })]);

    let history = EMPTY_UNDO_HISTORY;
    history = pushUndoSnapshot(history, captureUndoSnapshot(r1, 'v1'), { timestamp: 1000 });
    expect(history.past).toHaveLength(1);
    expect(history.future).toHaveLength(0);

    // Undo from r2 -> restores r1 and puts r2 in future
    const undone = undoSnapshot(history, captureUndoSnapshot(r2, 'v1'));
    expect(undone.snapshot?.pages[0].visuals[0].title).toBe('Step 1');
    expect(undone.nextState.past).toHaveLength(0);
    expect(undone.nextState.future).toHaveLength(1);

    // Redo from r1 -> restores r2 and puts r1 back in past
    const redone = redoSnapshot(undone.nextState, captureUndoSnapshot(r1, 'v1'));
    expect(redone.snapshot?.pages[0].visuals[0].title).toBe('Step 2');
    expect(redone.nextState.past).toHaveLength(1);
    expect(redone.nextState.future).toHaveLength(0);

    // Undo again then push a new edit -> clears redo future branch
    const undoneAgain = undoSnapshot(redone.nextState, captureUndoSnapshot(r2, 'v1'));
    expect(undoneAgain.nextState.future).toHaveLength(1);
    const branched = pushUndoSnapshot(
      undoneAgain.nextState,
      captureUndoSnapshot(r3, 'v1'),
      { timestamp: 2000 }
    );
    expect(branched.future).toHaveLength(0);
  });

  it('coalesces rapid updates with matching coalesceKey within the window', () => {
    const r1 = makeReport([makeVisual('v1', { height: 320 })]);
    const r2 = makeReport([makeVisual('v1', { height: 340 })]);
    const r3 = makeReport([makeVisual('v1', { height: 380 })]);

    let history = EMPTY_UNDO_HISTORY;
    history = pushUndoSnapshot(history, captureUndoSnapshot(r1, 'v1'), {
      coalesceKey: 'update:v1:height',
      timestamp: 1000,
    });
    history = pushUndoSnapshot(history, captureUndoSnapshot(r2, 'v1'), {
      coalesceKey: 'update:v1:height',
      timestamp: 1120,
    });
    history = pushUndoSnapshot(history, captureUndoSnapshot(r3, 'v1'), {
      coalesceKey: 'update:v1:height',
      timestamp: 1240,
    });

    expect(history.past).toHaveLength(1);
    const { snapshot, nextState } = undoSnapshot(
      history,
      captureUndoSnapshot(r3, 'v1')
    );
    expect(snapshot?.pages[0].visuals[0].height).toBe(320);
    expect(nextState.past).toHaveLength(0);
    expect(nextState.future).toHaveLength(1);
  });

  it('caps stack size at maxEntries', () => {
    let history = EMPTY_UNDO_HISTORY;
    for (let i = 0; i < 60; i++) {
      const rep = makeReport([makeVisual(`v_${i}`)]);
      history = pushUndoSnapshot(history, captureUndoSnapshot(rep, `v_${i}`), {
        maxEntries: 50,
        timestamp: i * 1000,
      });
    }
    expect(history.past).toHaveLength(50);
    expect(history.past[0].selectedVisualId).toBe('v_10');
    expect(history.past[49].selectedVisualId).toBe('v_59');
  });
});
