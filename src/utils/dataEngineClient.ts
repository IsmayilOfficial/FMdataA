import {
  ActiveFilter,
  ColumnSchema,
  DataRow,
  MeasureDef,
  ParseProgress,
  VisualConfig,
} from '../types/bi';
import {
  VisualAggregationResult,
  computeVisualAggregation,
  filterRows,
} from './aggregator';
import { ParsedDatasetResult, parseUploadedFile } from './dataParser';
import { WorkerRequest, WorkerResponse } from './dataEngineProtocol';

interface PendingRequest {
  resolve: (response: WorkerResponse) => void;
  reject: (err: Error) => void;
  onProgress?: (progress: ParseProgress) => void;
}

class DataEngineClient {
  private worker: Worker | null = null;
  private pending = new Map<string, PendingRequest>();
  private requestSeq = 0;
  private syncPromises = new Map<string, Promise<void>>();
  private lastSyncedSignatures = new Map<
    string,
    { columns: ColumnSchema[]; rows: DataRow[] }
  >();

  private getWorker(): Worker | null {
    if (typeof Worker === 'undefined') return null;
    if (this.worker) return this.worker;

    try {
      const worker = new Worker(
        new URL('../workers/dataEngine.worker.ts', import.meta.url),
        { type: 'module' }
      );
      worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
        const msg = event.data;
        const entry = this.pending.get(msg.id);
        if (!entry) return;

        if (msg.type === 'progress') {
          entry.onProgress?.(msg.progress);
          return;
        }

        this.pending.delete(msg.id);
        if (msg.type === 'error') {
          entry.reject(new Error(msg.error));
        } else {
          entry.resolve(msg);
        }
      };
      worker.onerror = () => {
        for (const [, entry] of this.pending) {
          entry.reject(new Error('Background data worker encountered an unexpected error.'));
        }
        this.pending.clear();
        this.worker = null;
      };
      this.worker = worker;
      return worker;
    } catch {
      return null;
    }
  }

  private sendRequest(
    request: WorkerRequest,
    transferables: Transferable[] = [],
    onProgress?: (progress: ParseProgress) => void
  ): Promise<WorkerResponse> {
    const worker = this.getWorker();
    if (!worker) {
      return Promise.reject(new Error('Web Worker is not available in this environment.'));
    }

    return new Promise<WorkerResponse>((resolve, reject) => {
      this.pending.set(request.id, { resolve, reject, onProgress });
      worker.postMessage(request, transferables);
    });
  }

  private nextId(prefix: string): string {
    this.requestSeq += 1;
    return `${prefix}_${this.requestSeq}`;
  }

  async parseFile(
    file: File,
    onProgress?: (progress: ParseProgress) => void
  ): Promise<ParsedDatasetResult> {
    const worker = this.getWorker();
    if (!worker) {
      return parseUploadedFile(file, onProgress);
    }

    onProgress?.({
      phase: 'reading',
      percent: 5,
      message: `Reading ${file.name}…`,
    });

    const buffer = await file.arrayBuffer();
    const id = this.nextId('parse');
    const response = await this.sendRequest(
      {
        id,
        type: 'parseFile',
        name: file.name,
        size: file.size,
        buffer,
      },
      [buffer],
      onProgress
    );

    if (response.type !== 'parseResult') {
      throw new Error('Unexpected worker response while parsing file.');
    }
    return response.result;
  }

  syncDataset(
    datasetKey: string,
    columns: ColumnSchema[],
    rows: DataRow[]
  ): Promise<void> {
    const existing = this.lastSyncedSignatures.get(datasetKey);
    const existingPromise = this.syncPromises.get(datasetKey);
    if (existing && existing.columns === columns && existing.rows === rows && existingPromise) {
      return existingPromise;
    }

    const worker = this.getWorker();
    if (!worker) {
      this.lastSyncedSignatures.set(datasetKey, { columns, rows });
      const resolved = Promise.resolve();
      this.syncPromises.set(datasetKey, resolved);
      return resolved;
    }

    const id = this.nextId('sync');
    this.lastSyncedSignatures.set(datasetKey, { columns, rows });
    const promise = this.sendRequest({
      id,
      type: 'syncDataset',
      datasetKey,
      columns,
      rows,
    }).then(() => undefined);

    this.syncPromises.set(datasetKey, promise);
    return promise;
  }

  async computeVisual(
    datasetKey: string,
    columns: ColumnSchema[],
    rows: DataRow[],
    visual: VisualConfig,
    filters: ActiveFilter[],
    slicerVisualIds: string[],
    measures: MeasureDef[] = []
  ): Promise<VisualAggregationResult> {
    const worker = this.getWorker();
    if (!worker) {
      return computeVisualAggregation(
        rows,
        columns,
        visual,
        filters,
        slicerVisualIds,
        measures
      );
    }

    await this.syncDataset(datasetKey, columns, rows);
    const id = this.nextId('vis');
    const response = await this.sendRequest({
      id,
      type: 'computeVisual',
      datasetKey,
      visual,
      filters,
      slicerVisualIds,
      measures,
    });
    if (response.type !== 'visualResult') {
      throw new Error('Unexpected worker response while aggregating visual.');
    }
    return response.result;
  }

  async filterDataset(
    datasetKey: string,
    columns: ColumnSchema[],
    rows: DataRow[],
    filters: ActiveFilter[],
    includeRows = true
  ): Promise<{ count: number; rows?: DataRow[] }> {
    const worker = this.getWorker();
    if (!worker) {
      const filtered = filterRows(rows, columns, filters);
      return {
        count: filtered.length,
        rows: includeRows ? filtered : undefined,
      };
    }

    await this.syncDataset(datasetKey, columns, rows);
    const id = this.nextId('flt');
    const response = await this.sendRequest({
      id,
      type: 'filterDataset',
      datasetKey,
      filters,
      includeRows,
    });
    if (response.type !== 'filterResult') {
      throw new Error('Unexpected worker response while filtering dataset.');
    }
    return {
      count: response.count,
      rows: response.rows,
    };
  }
}

export const dataEngineClient = new DataEngineClient();
