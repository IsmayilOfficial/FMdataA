/// <reference lib="webworker" />
import { ColumnSchema, DataRow } from '../types/bi';
import { computeVisualAggregation, filterRows } from '../utils/aggregator';
import { parseFileBuffer } from '../utils/dataParser';
import { WorkerRequest, WorkerResponse } from '../utils/dataEngineProtocol';

interface CachedDataset {
  columns: ColumnSchema[];
  rows: DataRow[];
}

const datasetCache = new Map<string, CachedDataset>();

function postMessageTyped(msg: WorkerResponse): void {
  self.postMessage(msg);
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;

  try {
    switch (msg.type) {
      case 'parseFile': {
        const result = await parseFileBuffer(
          {
            name: msg.name,
            size: msg.size,
            buffer: msg.buffer,
          },
          (progress) => {
            postMessageTyped({
              id: msg.id,
              type: 'progress',
              progress,
            });
          }
        );
        postMessageTyped({
          id: msg.id,
          type: 'parseResult',
          result,
        });
        break;
      }

      case 'syncDataset': {
        // Keep cache bounded to recent active datasets
        if (datasetCache.size >= 8 && !datasetCache.has(msg.datasetKey)) {
          const oldestKey = datasetCache.keys().next().value;
          if (oldestKey !== undefined) {
            datasetCache.delete(oldestKey);
          }
        }
        datasetCache.set(msg.datasetKey, {
          columns: msg.columns,
          rows: msg.rows,
        });
        postMessageTyped({
          id: msg.id,
          type: 'syncAck',
        });
        break;
      }

      case 'computeVisual': {
        const cached = datasetCache.get(msg.datasetKey);
        if (!cached) {
          throw new Error(`Dataset "${msg.datasetKey}" is not synced in worker.`);
        }
        const result = computeVisualAggregation(
          cached.rows,
          cached.columns,
          msg.visual,
          msg.filters,
          msg.slicerVisualIds,
          msg.measures ?? []
        );
        postMessageTyped({
          id: msg.id,
          type: 'visualResult',
          result,
        });
        break;
      }

      case 'filterDataset': {
        const cached = datasetCache.get(msg.datasetKey);
        if (!cached) {
          throw new Error(`Dataset "${msg.datasetKey}" is not synced in worker.`);
        }
        const filtered = filterRows(cached.rows, cached.columns, msg.filters);
        postMessageTyped({
          id: msg.id,
          type: 'filterResult',
          count: filtered.length,
          rows: msg.includeRows ? filtered : undefined,
        });
        break;
      }
    }
  } catch (err) {
    postMessageTyped({
      id: msg.id,
      type: 'error',
      error: err instanceof Error ? err.message : 'Worker data engine error.',
    });
  }
};
