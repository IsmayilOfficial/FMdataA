import { KeyRound, Link2, Table2, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { DatasetRelationship } from '../types/bi';
import { FieldIcon } from './FieldIcon';
import type { ModelPageEntry } from './ModelTab';

interface ModelDiagramProps {
  datasets: ModelPageEntry[];
  relationships: DatasetRelationship[];
  selectedPageId: string;
  onSelectDataset: (pageId: string) => void;
  onRemoveRelationship: (id: string) => void;
}

const NODE_WIDTH = 244;
const NODE_HEADER_HEIGHT = 48;
const ROW_HEIGHT = 24;
const MAX_VISIBLE_COLS = 7;
const COL_GAP = 84;
const ROW_GAP = 44;
const PADDING_X = 28;
const PADDING_Y = 24;

interface NodeLayout {
  pageId: string;
  x: number;
  y: number;
  height: number;
  visibleColumns: ModelPageEntry['columns'];
  extraColsCount: number;
  columnYMap: Map<string, number>;
}

export function ModelDiagram({
  datasets,
  relationships,
  selectedPageId,
  onSelectDataset,
  onRemoveRelationship,
}: ModelDiagramProps) {
  const { t } = useLanguage();
  const [hoveredRelId, setHoveredRelId] = useState<string | null>(null);

  const keyColumnsByPage = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const rel of relationships) {
      if (!map.has(rel.fromPageId)) map.set(rel.fromPageId, new Set());
      if (!map.has(rel.toPageId)) map.set(rel.toPageId, new Set());
      map.get(rel.fromPageId)!.add(rel.fromColumn);
      map.get(rel.toPageId)!.add(rel.toColumn);
    }
    return map;
  }, [relationships]);

  const layout = useMemo(() => {
    const colsPerRow = Math.max(1, Math.min(3, datasets.length));
    const nodes = new Map<string, NodeLayout>();
    const rowHeights: number[] = [];

    datasets.forEach((ds, index) => {
      const row = Math.floor(index / colsPerRow);
      const linkedKeys = keyColumnsByPage.get(ds.pageId) ?? new Set<string>();
      // Always place linked key columns inside visible node slice so connector lines anchor precisely
      const prioritized = [
        ...ds.columns.filter((c) => linkedKeys.has(c.name) || c.type === 'id'),
        ...ds.columns.filter((c) => !linkedKeys.has(c.name) && c.type !== 'id'),
      ];
      const visibleColumns = prioritized.slice(0, MAX_VISIBLE_COLS);
      const extraColsCount = Math.max(0, ds.columns.length - visibleColumns.length);
      const height =
        NODE_HEADER_HEIGHT +
        visibleColumns.length * ROW_HEIGHT +
        (extraColsCount > 0 ? 22 : 8);
      rowHeights[row] = Math.max(rowHeights[row] ?? 0, height);
    });

    let maxWidth = 0;
    let totalHeight = PADDING_Y;
    const rowYOffsets: number[] = [];
    for (let r = 0; r < rowHeights.length; r++) {
      rowYOffsets[r] = totalHeight;
      totalHeight += rowHeights[r] + ROW_GAP;
    }

    datasets.forEach((ds, index) => {
      const row = Math.floor(index / colsPerRow);
      const col = index % colsPerRow;
      const x = PADDING_X + col * (NODE_WIDTH + COL_GAP);
      const y = rowYOffsets[row];
      const linkedKeys = keyColumnsByPage.get(ds.pageId) ?? new Set<string>();
      const prioritized = [
        ...ds.columns.filter((c) => linkedKeys.has(c.name) || c.type === 'id'),
        ...ds.columns.filter((c) => !linkedKeys.has(c.name) && c.type !== 'id'),
      ];
      const visibleColumns = prioritized.slice(0, MAX_VISIBLE_COLS);
      const extraColsCount = Math.max(0, ds.columns.length - visibleColumns.length);
      const height =
        NODE_HEADER_HEIGHT +
        visibleColumns.length * ROW_HEIGHT +
        (extraColsCount > 0 ? 22 : 8);

      const columnYMap = new Map<string, number>();
      visibleColumns.forEach((c, cIdx) => {
        columnYMap.set(c.name, y + NODE_HEADER_HEIGHT + cIdx * ROW_HEIGHT + ROW_HEIGHT / 2);
      });

      nodes.set(ds.pageId, {
        pageId: ds.pageId,
        x,
        y,
        height,
        visibleColumns,
        extraColsCount,
        columnYMap,
      });

      maxWidth = Math.max(maxWidth, x + NODE_WIDTH + PADDING_X);
    });

    return {
      nodes,
      width: Math.max(540, maxWidth),
      height: Math.max(220, totalHeight - ROW_GAP + PADDING_Y),
    };
  }, [datasets, keyColumnsByPage]);

  const edges = useMemo(() => {
    return relationships
      .map((rel) => {
        const from = layout.nodes.get(rel.fromPageId);
        const to = layout.nodes.get(rel.toPageId);
        if (!from || !to) return null;

        const fromY = from.columnYMap.get(rel.fromColumn) ?? from.y + NODE_HEADER_HEIGHT / 2;
        const toY = to.columnYMap.get(rel.toColumn) ?? to.y + NODE_HEADER_HEIGHT / 2;

        const fromLeft = from.x < to.x;
        const sameCol = Math.abs(from.x - to.x) < 10;

        let x1: number;
        let x2: number;
        let path: string;
        let midX: number;
        let midY: number;

        if (sameCol) {
          x1 = from.x + NODE_WIDTH;
          x2 = to.x + NODE_WIDTH;
          const curveX = x1 + 48;
          path = `M ${x1} ${fromY} C ${curveX} ${fromY}, ${curveX} ${toY}, ${x2} ${toY}`;
          midX = curveX - 6;
          midY = (fromY + toY) / 2;
        } else {
          x1 = fromLeft ? from.x + NODE_WIDTH : from.x;
          x2 = fromLeft ? to.x : to.x + NODE_WIDTH;
          const dx = Math.max(40, Math.abs(x2 - x1) * 0.5);
          const cp1x = fromLeft ? x1 + dx : x1 - dx;
          const cp2x = fromLeft ? x2 - dx : x2 + dx;
          path = `M ${x1} ${fromY} C ${cp1x} ${fromY}, ${cp2x} ${toY}, ${x2} ${toY}`;
          midX = (x1 + x2) / 2;
          midY = (fromY + toY) / 2;
        }

        return { rel, path, x1, y1: fromY, x2, y2: toY, midX, midY };
      })
      .filter((e): e is NonNullable<typeof e> => e !== null);
  }, [relationships, layout]);

  return (
    <section
      aria-label={t('Interactive ER schema diagram', 'İnteraktiv ER sxem diaqramı')}
      className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <Table2 className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          <h3 className="font-display text-xs font-semibold tracking-wide text-slate-800 uppercase dark:text-slate-200">
            {t('Schema diagram', 'Sxem diaqramı')}
          </h3>
        </div>
        <span className="text-[11px] text-slate-500 dark:text-slate-400">
          {t(
            'Click any table to edit formulas · Hover a line to inspect relationship',
            'Formulları redaktə etmək üçün cədvələ klikləyin'
          )}
        </span>
      </div>

      <div className="scrollbar-thin relative overflow-x-auto bg-slate-50/70 bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] [background-size:18px_18px] dark:bg-slate-950/60 dark:bg-[radial-gradient(#1e293b_1px,transparent_1px)]">
        <div
          className="relative"
          style={{ width: `${layout.width}px`, height: `${layout.height}px` }}
        >
          {/* SVG Relationship lines */}
          <svg
            width={layout.width}
            height={layout.height}
            className="pointer-events-none absolute inset-0"
            aria-hidden="true"
          >
            {edges.map(({ rel, path, x1, y1, x2, y2 }) => {
              const isHovered = hoveredRelId === rel.id;
              return (
                <g key={rel.id}>
                  <path
                    d={path}
                    fill="none"
                    stroke={isHovered ? '#2563eb' : '#64748b'}
                    strokeWidth={isHovered ? 2.5 : 1.75}
                    strokeOpacity={isHovered ? 1 : 0.7}
                  />
                  <circle cx={x1} cy={y1} r={4} fill={isHovered ? '#2563eb' : '#3b82f6'} />
                  <circle cx={x2} cy={y2} r={4} fill={isHovered ? '#2563eb' : '#3b82f6'} />
                </g>
              );
            })}
          </svg>

          {/* Relationship cardinality badges */}
          {edges.map(({ rel, midX, midY }) => {
            const isHovered = hoveredRelId === rel.id;
            return (
              <div
                key={`badge-${rel.id}`}
                onMouseEnter={() => setHoveredRelId(rel.id)}
                onMouseLeave={() => setHoveredRelId(null)}
                style={{ left: `${midX}px`, top: `${midY}px` }}
                className="absolute z-20 flex -translate-x-1/2 -translate-y-1/2 items-center gap-1 rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 shadow-xs transition-colors hover:border-blue-400 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-blue-500"
                title={`${rel.fromColumn} (1) → ${rel.toColumn} (N)`}
              >
                <Link2 className="h-2.5 w-2.5 text-blue-500" />
                <span>1:N</span>
                {isHovered && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveRelationship(rel.id);
                    }}
                    aria-label={t('Remove relationship', 'Əlaqəni sil')}
                    className="ml-0.5 rounded-full p-0.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/60"
                  >
                    <Trash2 className="h-2.5 w-2.5" />
                  </button>
                )}
              </div>
            );
          })}

          {/* Dataset Table Nodes */}
          {datasets.map((ds) => {
            const pos = layout.nodes.get(ds.pageId);
            if (!pos) return null;
            const isSelected = ds.pageId === selectedPageId;
            const linkedKeys = keyColumnsByPage.get(ds.pageId) ?? new Set<string>();

            return (
              <button
                key={ds.pageId}
                type="button"
                onClick={() => onSelectDataset(ds.pageId)}
                style={{
                  left: `${pos.x}px`,
                  top: `${pos.y}px`,
                  width: `${NODE_WIDTH}px`,
                }}
                className={`absolute z-10 overflow-hidden rounded-lg border bg-white text-left shadow-sm transition-shadow hover:shadow-md dark:bg-slate-900 ${
                  isSelected
                    ? 'border-blue-500 ring-2 ring-blue-500/20 dark:border-blue-400'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                <div
                  className={`flex items-center justify-between border-b px-3 ${
                    isSelected
                      ? 'border-blue-100 bg-blue-50/80 dark:border-blue-900/50 dark:bg-blue-950/40'
                      : 'border-slate-100 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/80'
                  }`}
                  style={{ height: `${NODE_HEADER_HEIGHT}px` }}
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {ds.pageName}
                    </div>
                    <div className="truncate text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                      {ds.rows.length.toLocaleString()} {t('rows', 'sətir')} · {ds.columns.length}{' '}
                      {t('cols', 'sütun')}
                    </div>
                  </div>
                </div>

                <div className="divide-y divide-slate-50 dark:divide-slate-800/70">
                  {pos.visibleColumns.map((col) => {
                    const isKey = linkedKeys.has(col.name) || col.type === 'id';
                    return (
                      <div
                        key={col.id}
                        style={{ height: `${ROW_HEIGHT}px` }}
                        className="flex items-center justify-between gap-2 px-3 text-[11px]"
                      >
                        <div className="flex min-w-0 items-center gap-1.5">
                          {isKey ? (
                            <KeyRound className="h-3 w-3 shrink-0 text-amber-500" />
                          ) : (
                            <FieldIcon type={col.type} className="h-3 w-3 shrink-0 text-slate-400" />
                          )}
                          <span
                            className={`truncate ${
                              isKey
                                ? 'font-medium text-slate-900 dark:text-slate-100'
                                : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {col.name}
                          </span>
                        </div>
                        <span className="shrink-0 font-mono text-[9px] text-slate-400 uppercase">
                          {col.type}
                        </span>
                      </div>
                    );
                  })}
                  {pos.extraColsCount > 0 && (
                    <div className="px-3 py-1 text-[10px] text-slate-400">
                      +{pos.extraColsCount} {t('more columns', 'daha sütun')}
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
