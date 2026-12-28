import type { CSSProperties } from 'react';
import type {
  ActiveFilter,
  AggregationType,
  DateGranularity,
  ValueTransformMode,
  VisualDrillPath,
} from '../types/bi';

export interface ChartMotionKeyParams {
  datasetKey: string;
  externalFilters: ActiveFilter[];
  categoryField?: string;
  valueField?: string;
  aggregation: AggregationType;
  granularity: DateGranularity;
  drillPath?: VisualDrillPath | string[];
  topNLimit?: number;
  groupOtherBucket?: boolean;
  valueTransform?: ValueTransformMode;
}

/**
 * Builds a deterministic key representing the dataset & external filter state
 * so charts replay staggered entrance animations cleanly when datasets or filters load,
 * without re-triggering on hover, title edits, or self-selections.
 */
export function buildChartMotionKey(params: ChartMotionKeyParams): string {
  const filterSig = params.externalFilters
    .map((f) => {
      const rangeSig = f.numericRange
        ? `num:${f.numericRange.min}..${f.numericRange.max}`
        : f.dateRange
          ? `dt:${f.dateRange.start}..${f.dateRange.end}`
          : '';
      return `${f.field}:${f.granularity}:${f.relativePreset ?? ''}:${rangeSig}:${f.values.join(',')}`;
    })
    .sort()
    .join('|');
  const drillSig = Array.isArray(params.drillPath)
    ? params.drillPath.join('>')
    : params.drillPath
      ? `${params.drillPath.year ?? ''}>${params.drillPath.quarter ?? ''}`
      : '';
  const topNSig = params.topNLimit ? `${params.topNLimit}:${params.groupOtherBucket ?? true}` : '';
  const transformSig =
    params.valueTransform && params.valueTransform !== 'none' ? params.valueTransform : '';
  return [
    params.datasetKey,
    filterSig,
    params.categoryField ?? '',
    params.valueField ?? '',
    params.aggregation,
    params.granularity,
    drillSig,
    topNSig,
    transformSig,
  ].join('::');
}

export function computeStaggerDelayMs(
  index: number,
  stepMs = 26,
  maxItems = 18
): number {
  if (!Number.isFinite(index) || index <= 0) return 0;
  return Math.min(Math.floor(index), maxItems) * stepMs;
}

export function getStaggerStyle(
  index: number,
  enabled: boolean,
  stepMs = 26,
  maxItems = 18
): CSSProperties | undefined {
  if (!enabled) return undefined;
  return {
    animationDelay: `${computeStaggerDelayMs(index, stepMs, maxItems)}ms`,
  };
}
