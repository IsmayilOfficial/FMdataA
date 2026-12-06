import {
  ActiveFilter,
  ColumnSchema,
  DataRow,
  MeasureDef,
  ParseProgress,
  VisualConfig,
} from '../types/bi';
import { VisualAggregationResult } from './aggregator';
import { ParsedDatasetResult } from './dataParser';

export type WorkerRequest =
  | {
      id: string;
      type: 'parseFile';
      name: string;
      size: number;
      buffer: ArrayBuffer;
    }
  | {
      id: string;
      type: 'syncDataset';
      datasetKey: string;
      columns: ColumnSchema[];
      rows: DataRow[];
    }
  | {
      id: string;
      type: 'computeVisual';
      datasetKey: string;
      visual: VisualConfig;
      filters: ActiveFilter[];
      slicerVisualIds: string[];
      measures?: MeasureDef[];
    }
  | {
      id: string;
      type: 'filterDataset';
      datasetKey: string;
      filters: ActiveFilter[];
      includeRows: boolean;
    };

export type WorkerResponse =
  | {
      id: string;
      type: 'progress';
      progress: ParseProgress;
    }
  | {
      id: string;
      type: 'parseResult';
      result: ParsedDatasetResult;
    }
  | {
      id: string;
      type: 'syncAck';
    }
  | {
      id: string;
      type: 'visualResult';
      result: VisualAggregationResult;
    }
  | {
      id: string;
      type: 'filterResult';
      count: number;
      rows?: DataRow[];
    }
  | {
      id: string;
      type: 'error';
      error: string;
    };
