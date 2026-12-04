import { AlertCircle, BarChart3, FileSpreadsheet, Plus, Upload, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AddVisualModal } from './components/AddVisualModal';
import { DataTab } from './components/DataTab';
import { FieldsPanel } from './components/FieldsPanel';
import { FilterBar } from './components/FilterBar';
import { InsightsTab } from './components/InsightsTab';
import { PageTabs } from './components/PageTabs';
import { SettingsPanel } from './components/SettingsPanel';
import { TopToolbar } from './components/TopToolbar';
import { TrendInsightsDrawer } from './components/TrendInsightsDrawer';
import { VisualCard } from './components/VisualCard';
import {
  ActiveFilter,
  ColumnSchema,
  ColumnType,
  DateGranularity,
  ReportDocument,
  ReportPage,
  VisualConfig,
  VisualType,
} from './types/bi';
import { filterRows } from './utils/aggregator';
import { parseUploadedFile } from './utils/dataParser';
import {
  exportCanvasPdf,
  exportCanvasPng,
  exportFilteredCsv,
  exportReportJson,
  importReportJson,
} from './utils/exporters';
import { GRID_COLUMNS, calculateSnappedColumn } from './utils/gridSnapping';
import { getSampleDataset } from './utils/sampleData';
import {
  GeminiTrendAnalysisResult,
  runGeminiTrendAnalysis,
} from './utils/trendAnalysisClient';

const REPORT_STORAGE_KEY = 'mini_bi_report_v1';
const THEME_STORAGE_KEY = 'mini_bi_theme_v1';

const EMPTY_REPORT: ReportDocument = {
  version: 1,
  datasetName: '',
  columns: [],
  rows: [],
  pages: [{ id: 'page_1', name: 'Page 1', visuals: [] }],
  activePageId: 'page_1',
  filters: [],
};

function loadInitialReport(): ReportDocument {
  try {
    const raw = localStorage.getItem(REPORT_STORAGE_KEY);
    if (!raw) return EMPTY_REPORT;
    const parsed = JSON.parse(raw) as Partial<ReportDocument>;
    if (
      parsed &&
      Array.isArray(parsed.columns) &&
      Array.isArray(parsed.rows) &&
      Array.isArray(parsed.pages) &&
      parsed.pages.length > 0
    ) {
      return {
        version: 1,
        datasetName: parsed.datasetName ?? 'Saved dataset',
        columns: parsed.columns,
        rows: parsed.rows,
        pages: parsed.pages,
        activePageId: parsed.activePageId ?? parsed.pages[0].id,
        filters: Array.isArray(parsed.filters) ? parsed.filters : [],
      };
    }
  } catch {
    // Ignore malformed storage
  }
  return EMPTY_REPORT;
}

function loadInitialTheme(): boolean {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
  } catch {
    // Ignore storage errors
  }
  return false;
}

export default function App() {
  const [report, setReport] = useState<ReportDocument>(loadInitialReport);
  const [isDark, setIsDark] = useState<boolean>(loadInitialTheme);
  const [activeTab, setActiveTab] = useState<'report' | 'data' | 'insights'>('report');
  const [selectedVisualId, setSelectedVisualId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  const [addModalConfig, setAddModalConfig] = useState<{
    open: boolean;
    initialType?: VisualType;
    initialCategoryField?: string;
    initialValueField?: string;
  }>({ open: false });

  const [draggedVisualId, setDraggedVisualId] = useState<string | null>(null);
  const [dragOverVisualId, setDragOverVisualId] = useState<string | null>(null);
  const [dragGrabOffsetX, setDragGrabOffsetX] = useState(0);
  const [dragSnapColStart, setDragSnapColStart] = useState<number | null>(null);
  const [gridWidth, setGridWidth] = useState(960);

  const [trendDrawerOpen, setTrendDrawerOpen] = useState(false);
  const [trendLoading, setTrendLoading] = useState(false);
  const [trendError, setTrendError] = useState<string | null>(null);
  const [trendResult, setTrendResult] = useState<GeminiTrendAnalysisResult | null>(null);
  const [lastAnalyzedSignature, setLastAnalyzedSignature] = useState<string>('');

  const dataFileInputRef = useRef<HTMLInputElement>(null);
  const appendFileInputRef = useRef<HTMLInputElement>(null);
  const jsonFileInputRef = useRef<HTMLInputElement>(null);
  const canvasGridRef = useRef<HTMLDivElement>(null);

  // Sync dark mode class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage write errors
    }
  }, [isDark]);

  // Persist entire report to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(REPORT_STORAGE_KEY, JSON.stringify(report));
    } catch {
      // Ignore quota exceeded on huge datasets
    }
  }, [report]);

  const activePage: ReportPage = useMemo(() => {
    return (
      report.pages.find((p) => p.id === report.activePageId) ??
      report.pages[0] ?? { id: 'page_1', name: 'Page 1', visuals: [] }
    );
  }, [report.pages, report.activePageId]);

  const activeDatasetName = activePage.datasetName ?? report.datasetName;
  const activeColumns = activePage.columns ?? report.columns;
  const activeRows = activePage.rows ?? report.rows;

  // Track grid container width for responsive drag-to-resize column snapping
  useEffect(() => {
    const el = canvasGridRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0) {
          setGridWidth(entry.contentRect.width);
        }
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [activeTab, activeColumns.length, activePage.id]);

  const selectedVisual = useMemo(
    () => activePage.visuals.find((v) => v.id === selectedVisualId) ?? null,
    [activePage.visuals, selectedVisualId]
  );

  const draggedVisual = useMemo(
    () => activePage.visuals.find((v) => v.id === draggedVisualId) ?? null,
    [activePage.visuals, draggedVisualId]
  );

  const activePageFilters = useMemo(
    () =>
      report.filters.filter(
        (f) => f.isGlobal || !f.pageId || f.pageId === activePage.id
      ),
    [report.filters, activePage.id]
  );

  const filteredRowsList = useMemo(
    () => filterRows(activeRows, activeColumns, activePageFilters),
    [activeRows, activeColumns, activePageFilters]
  );

  const filteredRowCount = filteredRowsList.length;

  const hasData = activeColumns.length > 0 && activeRows.length > 0;

  const slicerVisualIds = useMemo(
    () =>
      report.pages.flatMap((p) =>
        p.visuals.filter((v) => v.type === 'slicer').map((v) => v.id)
      ),
    [report.pages]
  );

  const seasonalityDetectionEnabled = useMemo(() => {
    if (selectedVisual?.type === 'line') {
      return Boolean(selectedVisual.seasonalityDetection);
    }
    return activePage.visuals.some(
      (v) => v.type === 'line' && Boolean(v.seasonalityDetection)
    );
  }, [selectedVisual, activePage.visuals]);

  const currentSliceSignature = useMemo(
    () =>
      JSON.stringify({
        datasetName: activeDatasetName,
        rowCount: activeRows.length,
        filters: activePageFilters,
        seasonalityDetection: seasonalityDetectionEnabled,
      }),
    [activeDatasetName, activeRows.length, activePageFilters, seasonalityDetectionEnabled]
  );

  const isTrendStale =
    Boolean(trendResult) &&
    lastAnalyzedSignature !== '' &&
    lastAnalyzedSignature !== currentSliceSignature;

  const buildStarterVisuals = (columns: ColumnSchema[]): VisualConfig[] => {
    const firstCat = columns.find((c) => c.type !== 'number')?.name ?? columns[0].name;
    const firstVal = columns.find((c) => c.type === 'number')?.name ?? columns[0].name;
    const hasNumeric = columns.some((c) => c.type === 'number');
    const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;

    return [
      {
        id: `vis_${stamp}_1`,
        type: 'kpi',
        title: hasNumeric ? `Total ${firstVal}` : 'Total rows',
        categoryField: firstCat,
        valueField: firstVal,
        aggregation: hasNumeric ? 'sum' : 'count',
        dateGranularity: 'month',
        colorPalette: 'blue',
        colSpan: 4,
        height: 180,
      },
      {
        id: `vis_${stamp}_2`,
        type: 'column',
        title: `${hasNumeric ? firstVal : 'Count'} by ${firstCat}`,
        categoryField: firstCat,
        valueField: firstVal,
        aggregation: hasNumeric ? 'sum' : 'count',
        dateGranularity: 'month',
        colorPalette: 'blue',
        sortMode:
          columns.find((c) => c.name === firstCat)?.type === 'date'
            ? 'label-asc'
            : 'value-desc',
        colSpan: 8,
        height: 320,
      },
    ];
  };

  // Data loading handlers
  const handleFileUpload = async (file: File) => {
    setErrorMessage(null);
    try {
      const parsed = await parseUploadedFile(file);
      const starterVisuals = buildStarterVisuals(parsed.columns);

      const pageId = `page_${Date.now()}`;
      setReport({
        version: 1,
        datasetName: parsed.datasetName,
        columns: parsed.columns,
        rows: parsed.rows,
        pages: [{ id: pageId, name: 'Page 1', visuals: starterVisuals }],
        activePageId: pageId,
        filters: [],
      });
      setSelectedVisualId(starterVisuals[1].id);
      setActiveTab('report');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not parse this file. Check that it is valid.'
      );
    }
  };

  const handleImportDatasetFile = async (file: File) => {
    setErrorMessage(null);
    try {
      const parsed = await parseUploadedFile(file);
      const starterVisuals = buildStarterVisuals(parsed.columns);
      const hasExistingData =
        report.columns.length > 0 || report.pages.some((p) => (p.columns?.length ?? 0) > 0);

      if (!hasExistingData) {
        const pageId = `page_${Date.now()}`;
        setReport({
          version: 1,
          datasetName: parsed.datasetName,
          columns: parsed.columns,
          rows: parsed.rows,
          pages: [
            {
              id: pageId,
              name: parsed.datasetName || 'Page 1',
              visuals: starterVisuals,
            },
          ],
          activePageId: pageId,
          filters: [],
        });
        setSelectedVisualId(starterVisuals[1].id);
        setActiveTab('report');
        return;
      }

      const newPageId = `page_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
      setReport((prev) => {
        const existingNames = new Set(prev.pages.map((p) => p.name.toLowerCase()));
        const baseName = parsed.datasetName || `Page ${prev.pages.length + 1}`;
        let uniqueName = baseName;
        let suffix = 2;
        while (existingNames.has(uniqueName.toLowerCase())) {
          uniqueName = `${baseName} (${suffix})`;
          suffix++;
        }

        const newPage: ReportPage = {
          id: newPageId,
          name: uniqueName,
          visuals: starterVisuals,
          datasetName: parsed.datasetName,
          columns: parsed.columns,
          rows: parsed.rows,
        };

        return {
          ...prev,
          pages: [...prev.pages, newPage],
          activePageId: newPageId,
        };
      });
      setSelectedVisualId(starterVisuals[1].id);
      setActiveTab('report');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not parse this file. Check that it is valid.'
      );
    }
  };

  const handleLoadSample = () => {
    setErrorMessage(null);
    const sample = getSampleDataset();
    setReport({
      version: 1,
      datasetName: sample.datasetName,
      columns: sample.columns,
      rows: sample.rows,
      pages: sample.pages,
      activePageId: sample.pages[0].id,
      filters: [],
    });
    setSelectedVisualId(null);
    setActiveTab('report');
  };

  // Clean data actions
  const handleRenameColumn = (columnId: string, newName: string) => {
    setReport((prev) => {
      const currentPage = prev.pages.find((p) => p.id === activePage.id);
      const isPageDataset = Boolean(currentPage?.columns && currentPage?.rows);
      const sourceCols = isPageDataset ? currentPage!.columns! : prev.columns;
      const target = sourceCols.find((c) => c.id === columnId);
      if (!target || target.name === newName) return prev;
      const oldName = target.name;

      const renameCols = (cols: ColumnSchema[]) =>
        cols.map((c) => (c.id === columnId ? { ...c, name: newName } : c));
      const renameRows = (rowsList: typeof prev.rows) =>
        rowsList.map((row) => {
          const nextRow = { ...row };
          nextRow[newName] = nextRow[oldName];
          delete nextRow[oldName];
          return nextRow;
        });
      const renameVisuals = (visuals: VisualConfig[]) =>
        visuals.map((v) => ({
          ...v,
          categoryField: v.categoryField === oldName ? newName : v.categoryField,
          valueField: v.valueField === oldName ? newName : v.valueField,
        }));

      if (isPageDataset) {
        const pages = prev.pages.map((p) =>
          p.id === activePage.id && p.columns && p.rows
            ? {
                ...p,
                columns: renameCols(p.columns),
                rows: renameRows(p.rows),
                visuals: renameVisuals(p.visuals),
              }
            : p
        );
        const filters = prev.filters.map((f) =>
          f.field === oldName && (f.pageId === activePage.id || f.isGlobal)
            ? { ...f, field: newName }
            : f
        );
        return { ...prev, pages, filters };
      }

      const columns = renameCols(prev.columns);
      const rows = renameRows(prev.rows);
      const pages = prev.pages.map((p) =>
        p.columns ? p : { ...p, visuals: renameVisuals(p.visuals) }
      );
      const filters = prev.filters.map((f) =>
        f.field === oldName ? { ...f, field: newName } : f
      );

      return { ...prev, columns, rows, pages, filters };
    });
  };

  const handleChangeColumnType = (columnId: string, newType: ColumnType) => {
    setReport((prev) => {
      const currentPage = prev.pages.find((p) => p.id === activePage.id);
      if (currentPage?.columns && currentPage?.rows) {
        return {
          ...prev,
          pages: prev.pages.map((p) =>
            p.id === activePage.id && p.columns
              ? {
                  ...p,
                  columns: p.columns.map((c) => (c.id === columnId ? { ...c, type: newType } : c)),
                }
              : p
          ),
        };
      }
      return {
        ...prev,
        columns: prev.columns.map((c) => (c.id === columnId ? { ...c, type: newType } : c)),
      };
    });
  };

  const handleRemoveColumn = (columnId: string) => {
    setReport((prev) => {
      const currentPage = prev.pages.find((p) => p.id === activePage.id);
      const isPageDataset = Boolean(currentPage?.columns && currentPage?.rows);
      const sourceCols = isPageDataset ? currentPage!.columns! : prev.columns;
      if (sourceCols.length <= 1) return prev;
      const target = sourceCols.find((c) => c.id === columnId);
      if (!target) return prev;

      const remainingCols = sourceCols.filter((c) => c.id !== columnId);
      const fallbackText =
        remainingCols.find((c) => c.type !== 'number')?.name ?? remainingCols[0].name;
      const fallbackNum =
        remainingCols.find((c) => c.type === 'number')?.name ?? remainingCols[0].name;

      const stripRows = (rowsList: typeof prev.rows) =>
        rowsList.map((row) => {
          const next = { ...row };
          delete next[target.name];
          return next;
        });

      const remapVisuals = (visuals: VisualConfig[]) =>
        visuals.map((v) => ({
          ...v,
          categoryField: v.categoryField === target.name ? fallbackText : v.categoryField,
          valueField: v.valueField === target.name ? fallbackNum : v.valueField,
        }));

      if (isPageDataset) {
        const pages = prev.pages.map((p) =>
          p.id === activePage.id && p.columns && p.rows
            ? {
                ...p,
                columns: remainingCols,
                rows: stripRows(p.rows),
                visuals: remapVisuals(p.visuals),
              }
            : p
        );
        const filters = prev.filters.filter(
          (f) => !(f.field === target.name && (f.pageId === activePage.id || f.isGlobal))
        );
        return { ...prev, pages, filters };
      }

      const rows = stripRows(prev.rows);
      const pages = prev.pages.map((p) =>
        p.columns ? p : { ...p, visuals: remapVisuals(p.visuals) }
      );
      const filters = prev.filters.filter((f) => f.field !== target.name);

      return { ...prev, columns: remainingCols, rows, pages, filters };
    });
  };

  const handleReplaceValues = (
    columnName: string,
    findText: string,
    replaceText: string,
    exactMatch: boolean
  ): number => {
    let replacedCount = 0;
    const nextRows = activeRows.map((row) => {
      const current = row[columnName];
      const str = current === null || current === undefined ? '' : String(current);
      if (exactMatch) {
        if (str === findText) {
          replacedCount++;
          return { ...row, [columnName]: replaceText };
        }
      } else if (str.includes(findText)) {
        replacedCount++;
        return { ...row, [columnName]: str.split(findText).join(replaceText) };
      }
      return row;
    });

    if (replacedCount > 0) {
      setReport((prev) => {
        const currentPage = prev.pages.find((p) => p.id === activePage.id);
        if (currentPage?.columns && currentPage?.rows) {
          return {
            ...prev,
            pages: prev.pages.map((p) =>
              p.id === activePage.id ? { ...p, rows: nextRows } : p
            ),
            filters: prev.filters.filter(
              (f) => !(f.field === columnName && (f.pageId === activePage.id || f.isGlobal))
            ),
          };
        }
        return {
          ...prev,
          rows: nextRows,
          // Clear filters on modified column so stale value filters don't hide everything
          filters: prev.filters.filter((f) => f.field !== columnName),
        };
      });
    }
    return replacedCount;
  };

  // Visual CRUD & Grid Reordering
  const handleAddVisual = (config: Omit<VisualConfig, 'id'>) => {
    const newVisual: VisualConfig = {
      ...config,
      id: `vis_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    };
    setReport((prev) => ({
      ...prev,
      pages: prev.pages.map((p) =>
        p.id === activePage.id ? { ...p, visuals: [...p.visuals, newVisual] } : p
      ),
    }));
    setSelectedVisualId(newVisual.id);
    setAddModalConfig({ open: false });
  };

  const handleQuickCreateVisual = (type: VisualType) => {
    if (activeColumns.length === 0) return;
    const catField =
      activeColumns.find((c) => c.type !== 'number')?.name ?? activeColumns[0].name;
    const valCol = activeColumns.find((c) => c.type === 'number');
    const valField = valCol?.name ?? activeColumns[0].name;
    const agg = valCol ? 'sum' : 'count';

    const titleMap: Record<VisualType, string> = {
      kpi: `${agg === 'sum' ? 'Total' : 'Count of'} ${valField}`,
      column: `${valField} by ${catField}`,
      bar: `${valField} by ${catField}`,
      line: `${valField} over ${catField}`,
      pie: `${valField} share by ${catField}`,
      table: `${catField} summary`,
      slicer: `Filter by ${catField}`,
    };

    handleAddVisual({
      type,
      title: titleMap[type],
      categoryField: catField,
      valueField: valField,
      aggregation: agg,
      dateGranularity: 'month',
      colorPalette: type === 'pie' ? 'classic' : 'blue',
      donut: type === 'pie',
      sortMode:
        activeColumns.find((c) => c.name === catField)?.type === 'date'
          ? 'label-asc'
          : 'value-desc',
      colSpan: type === 'kpi' ? 3 : type === 'slicer' ? 4 : 6,
      height: type === 'kpi' ? 180 : 320,
    });
  };

  const handleQuickAddField = (column: ColumnSchema) => {
    if (column.type === 'number') {
      setAddModalConfig({
        open: true,
        initialType: 'column',
        initialValueField: column.name,
      });
    } else if (column.type === 'date') {
      setAddModalConfig({
        open: true,
        initialType: 'line',
        initialCategoryField: column.name,
      });
    } else {
      setAddModalConfig({
        open: true,
        initialType: 'bar',
        initialCategoryField: column.name,
      });
    }
    setActiveTab('report');
  };

  const handleUpdateVisual = (visualId: string, patch: Partial<VisualConfig>) => {
    setReport((prev) => ({
      ...prev,
      pages: prev.pages.map((p) =>
        p.id === activePage.id
          ? {
              ...p,
              visuals: p.visuals.map((v) => (v.id === visualId ? { ...v, ...patch } : v)),
            }
          : p
      ),
    }));
  };

  const handleRemoveVisual = (visualId: string) => {
    setReport((prev) => ({
      ...prev,
      pages: prev.pages.map((p) =>
        p.id === activePage.id
          ? { ...p, visuals: p.visuals.filter((v) => v.id !== visualId) }
          : p
      ),
      filters: prev.filters.filter((f) => f.sourceVisualId !== visualId),
    }));
    if (selectedVisualId === visualId) setSelectedVisualId(null);
  };

  const handleDuplicateVisual = (visualId: string) => {
    const source = activePage.visuals.find((v) => v.id === visualId);
    if (!source) return;

    const cloned = JSON.parse(JSON.stringify(source)) as VisualConfig;
    const newId = `vis_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const duplicated: VisualConfig = {
      ...cloned,
      id: newId,
      title: `${source.title} (Copy)`,
      colStart: undefined,
    };

    setReport((prev) => ({
      ...prev,
      pages: prev.pages.map((p) => {
        if (p.id !== activePage.id) return p;
        const idx = p.visuals.findIndex((v) => v.id === visualId);
        const nextVisuals = [...p.visuals];
        if (idx === -1) {
          nextVisuals.push(duplicated);
        } else {
          nextVisuals.splice(idx + 1, 0, duplicated);
        }
        return { ...p, visuals: nextVisuals };
      }),
    }));
    setSelectedVisualId(newId);
  };

  const clearDragState = () => {
    setDraggedVisualId(null);
    setDragOverVisualId(null);
    setDragGrabOffsetX(0);
    setDragSnapColStart(null);
  };

  const computeSnappedColForPointer = (clientX: number, colSpan: number): number => {
    const gridLeft = canvasGridRef.current?.getBoundingClientRect().left ?? 0;
    return calculateSnappedColumn(clientX - dragGrabOffsetX, gridLeft, gridWidth, colSpan);
  };

  const handleDragStartCard = (visualId: string, grabOffsetX: number) => {
    setDraggedVisualId(visualId);
    setDragGrabOffsetX(grabOffsetX);
    const vis = activePage.visuals.find((v) => v.id === visualId);
    if (vis) {
      setDragSnapColStart(vis.colStart ?? 1);
    }
  };

  const handleGridDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!draggedVisual) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const nextCol = computeSnappedColForPointer(e.clientX, draggedVisual.colSpan);
    if (nextCol !== dragSnapColStart) {
      setDragSnapColStart(nextCol);
    }
  };

  const handleDropOnCard = (targetVisualId: string, clientX: number) => {
    if (!draggedVisualId) {
      clearDragState();
      return;
    }

    const activeDragVisual = activePage.visuals.find((v) => v.id === draggedVisualId);
    if (!activeDragVisual) {
      clearDragState();
      return;
    }

    const snappedCol = computeSnappedColForPointer(clientX, activeDragVisual.colSpan);

    setReport((prev) => ({
      ...prev,
      pages: prev.pages.map((p) => {
        if (p.id !== activePage.id) return p;
        const list = p.visuals.map((v) =>
          v.id === draggedVisualId ? { ...v, colStart: snappedCol } : v
        );
        if (draggedVisualId === targetVisualId) {
          return { ...p, visuals: list };
        }
        const fromIdx = list.findIndex((v) => v.id === draggedVisualId);
        const toIdx = list.findIndex((v) => v.id === targetVisualId);
        if (fromIdx === -1 || toIdx === -1) return { ...p, visuals: list };
        const [moved] = list.splice(fromIdx, 1);
        list.splice(toIdx, 0, moved);
        return { ...p, visuals: list };
      }),
    }));

    clearDragState();
  };

  const handleDropOnGrid = (e: React.DragEvent<HTMLDivElement>) => {
    if (!draggedVisualId) {
      clearDragState();
      return;
    }
    e.preventDefault();
    const activeDragVisual = activePage.visuals.find((v) => v.id === draggedVisualId);
    if (!activeDragVisual) {
      clearDragState();
      return;
    }
    const snappedCol = computeSnappedColForPointer(e.clientX, activeDragVisual.colSpan);
    handleUpdateVisual(draggedVisualId, { colStart: snappedCol });
    clearDragState();
  };

  // Cross-filtering
  const handleToggleFilter = (
    sourceVisualId: string,
    field: string,
    granularity: DateGranularity,
    key: string
  ) => {
    setReport((prev) => {
      const existing = prev.filters.find((f) => f.sourceVisualId === sourceVisualId);
      let nextFilters: ActiveFilter[];

      if (!existing) {
        nextFilters = [
          ...prev.filters,
          {
            id: `flt_${sourceVisualId}`,
            sourceVisualId,
            pageId: activePage.id,
            isGlobal: false,
            field,
            granularity,
            values: [key],
          },
        ];
      } else {
        const isSameField = existing.field === field && existing.granularity === granularity;
        const currentValues = isSameField ? existing.values : [];
        const hasKey = currentValues.includes(key);
        const updatedValues = hasKey
          ? currentValues.filter((v) => v !== key)
          : [...currentValues, key];

        if (updatedValues.length === 0) {
          nextFilters = prev.filters.filter((f) => f.sourceVisualId !== sourceVisualId);
        } else {
          nextFilters = prev.filters.map((f) =>
            f.sourceVisualId === sourceVisualId
              ? {
                  ...f,
                  pageId: f.pageId ?? activePage.id,
                  field,
                  granularity,
                  values: updatedValues,
                }
              : f
          );
        }
      }

      return { ...prev, filters: nextFilters };
    });
  };

  const handleClearVisualFilter = (sourceVisualId: string) => {
    setReport((prev) => ({
      ...prev,
      filters: prev.filters.filter((f) => f.sourceVisualId !== sourceVisualId),
    }));
  };

  const handleRemoveFilterValue = (filterId: string, value: string) => {
    setReport((prev) => ({
      ...prev,
      filters: prev.filters
        .map((f) =>
          f.id === filterId ? { ...f, values: f.values.filter((v) => v !== value) } : f
        )
        .filter((f) => f.values.length > 0),
    }));
  };

  const handleToggleFilterGlobal = (filterId: string) => {
    setReport((prev) => ({
      ...prev,
      filters: prev.filters.map((f) =>
        f.id === filterId
          ? { ...f, isGlobal: !f.isGlobal, pageId: f.pageId ?? activePage.id }
          : f
      ),
    }));
  };

  const handleToggleAllGlobal = (isGlobal: boolean) => {
    setReport((prev) => ({
      ...prev,
      filters: prev.filters.map((f) =>
        f.isGlobal || !f.pageId || f.pageId === activePage.id
          ? { ...f, isGlobal, pageId: f.pageId ?? activePage.id }
          : f
      ),
    }));
  };

  const handleClearAllFilters = () => {
    setReport((prev) => ({
      ...prev,
      filters: prev.filters.filter(
        (f) => !(f.isGlobal || !f.pageId || f.pageId === activePage.id)
      ),
    }));
  };

  // Page management
  const handleAddPage = () => {
    const newId = `page_${Date.now()}`;
    const nextNum = report.pages.length + 1;
    setReport((prev) => {
      const current = prev.pages.find((p) => p.id === prev.activePageId);
      const inheritedDataset =
        current?.columns && current?.rows
          ? {
              datasetName: current.datasetName,
              columns: current.columns,
              rows: current.rows,
            }
          : {};
      return {
        ...prev,
        pages: [
          ...prev.pages,
          { id: newId, name: `Page ${nextNum}`, visuals: [], ...inheritedDataset },
        ],
        activePageId: newId,
      };
    });
    setSelectedVisualId(null);
  };

  const handleRenamePage = (pageId: string, name: string) => {
    setReport((prev) => ({
      ...prev,
      pages: prev.pages.map((p) => (p.id === pageId ? { ...p, name } : p)),
    }));
  };

  const handleRemovePage = (pageId: string) => {
    setReport((prev) => {
      if (prev.pages.length <= 1) return prev;
      const nextPages = prev.pages.filter((p) => p.id !== pageId);
      const nextActive =
        prev.activePageId === pageId ? nextPages[0].id : prev.activePageId;
      const nextFilters = prev.filters.filter((f) => f.isGlobal || f.pageId !== pageId);
      return { ...prev, pages: nextPages, activePageId: nextActive, filters: nextFilters };
    });
    setSelectedVisualId(null);
  };

  // Exports & JSON import
  const handleExportCsv = () => {
    if (!hasData || filteredRowsList.length === 0) return;
    setErrorMessage(null);
    exportFilteredCsv(activeColumns, filteredRowsList, activeDatasetName);
  };

  const handleExportPng = async () => {
    if (!canvasGridRef.current) return;
    setErrorMessage(null);
    setIsExporting(true);
    try {
      await exportCanvasPng(canvasGridRef.current, activePage.name, isDark);
    } catch {
      setErrorMessage('Could not export this page as a PNG image.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportPdf = async () => {
    if (!canvasGridRef.current) return;
    setErrorMessage(null);
    setIsExporting(true);
    try {
      await exportCanvasPdf(canvasGridRef.current, activePage.name, isDark);
    } catch {
      setErrorMessage('Could not export this page as a PDF.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleImportJson = async (file: File) => {
    setErrorMessage(null);
    try {
      const imported = await importReportJson(file);
      setReport(imported);
      setSelectedVisualId(null);
      setActiveTab('report');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not import this report file.'
      );
    }
  };

  const handleRunTrendAnalysis = async () => {
    setTrendDrawerOpen(true);
    if (!hasData || filteredRowsList.length === 0) {
      setTrendError(null);
      return;
    }

    setTrendLoading(true);
    setTrendError(null);
    const sig = currentSliceSignature;
    try {
      const analysis = await runGeminiTrendAnalysis({
        datasetName: activeDatasetName,
        columns: activeColumns,
        filteredRows: filteredRowsList,
        totalRowCount: activeRows.length,
        filters: activePageFilters,
        seasonalityDetection: seasonalityDetectionEnabled,
      });
      setTrendResult(analysis);
      setLastAnalyzedSignature(sig);
    } catch (err) {
      setTrendError(
        err instanceof Error ? err.message : 'Could not complete Gemini trend analysis.'
      );
    } finally {
      setTrendLoading(false);
    }
  };

  return (
    <div
      className="flex h-screen flex-col overflow-hidden bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100"
      onDragEnd={clearDragState}
    >
      {/* Hidden file inputs */}
      <input
        ref={dataFileInputRef}
        type="file"
        accept=".csv,.xlsx,.xls"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleFileUpload(file);
          e.target.value = '';
        }}
      />
      <input
        ref={appendFileInputRef}
        type="file"
        accept=".csv,.tsv,.txt,.xlsx,.xls"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleImportDatasetFile(file);
          e.target.value = '';
        }}
      />
      <input
        ref={jsonFileInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleImportJson(file);
          e.target.value = '';
        }}
      />

      <TopToolbar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        hasData={hasData}
        hasFilteredRows={filteredRowCount > 0}
        isDark={isDark}
        isExporting={isExporting}
        onToggleTheme={() => setIsDark((d) => !d)}
        onUploadDataClick={() => dataFileInputRef.current?.click()}
        onImportCsvExcelClick={() => appendFileInputRef.current?.click()}
        onLoadSampleClick={handleLoadSample}
        onAddVisualClick={() => setAddModalConfig({ open: true })}
        onExportCsv={handleExportCsv}
        onExportPng={handleExportPng}
        onExportPdf={handleExportPdf}
        onExportJson={() => exportReportJson(report)}
        onImportJsonClick={() => jsonFileInputRef.current?.click()}
      />

      {errorMessage && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 border-b border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-800 dark:border-red-900 dark:bg-red-950/60 dark:text-red-200"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
            <span>{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            aria-label="Dismiss error"
            className="rounded p-1 hover:bg-red-100 dark:hover:bg-red-900/50"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Main 3-pane workspace */}
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <FieldsPanel
          datasetName={activeDatasetName}
          columns={activeColumns}
          rowCount={activeRows.length}
          onQuickAddField={handleQuickAddField}
          onUploadClick={() => dataFileInputRef.current?.click()}
          onLoadSample={handleLoadSample}
        />

        {activeTab === 'data' ? (
          <DataTab
            datasetName={activeDatasetName}
            columns={activeColumns}
            rows={activeRows}
            onRenameColumn={handleRenameColumn}
            onChangeColumnType={handleChangeColumnType}
            onRemoveColumn={handleRemoveColumn}
            onReplaceValues={handleReplaceValues}
            onUploadClick={() => dataFileInputRef.current?.click()}
            onLoadSample={handleLoadSample}
          />
        ) : activeTab === 'insights' ? (
          <InsightsTab
            datasetName={activeDatasetName}
            columns={activeColumns}
            rows={filteredRowsList}
            totalRowsCount={activeRows.length}
            isFiltered={activePageFilters.length > 0}
            onAddVisualFromInsight={handleAddVisual}
            onUploadClick={() => dataFileInputRef.current?.click()}
            onLoadSample={handleLoadSample}
          />
        ) : (
          <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
            {hasData && (
              <FilterBar
                filters={activePageFilters}
                columns={activeColumns}
                totalRows={activeRows.length}
                filteredRowsCount={filteredRowCount}
                onRemoveFilterValue={handleRemoveFilterValue}
                onToggleFilterGlobal={handleToggleFilterGlobal}
                onToggleAllGlobal={handleToggleAllGlobal}
                onClearAll={handleClearAllFilters}
                onRunTrendAnalysis={handleRunTrendAnalysis}
              />
            )}

            {/* Center canvas + Right settings split */}
            <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
              <main
                className="scrollbar-thin min-w-0 flex-1 overflow-y-auto p-4 sm:p-5"
                onClick={(e) => {
                  if (e.target === e.currentTarget) setSelectedVisualId(null);
                }}
              >
                {!hasData ? (
                  <div className="flex h-full min-h-[380px] items-center justify-center">
                    <div className="max-w-md rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
                      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
                        <BarChart3 className="h-6 w-6" />
                      </div>
                      <h1 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                        Build your dashboard in the browser
                      </h1>
                      <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                        Upload a CSV or Excel (.xlsx) file to analyze your data locally, or start with our sample sales dataset.
                      </p>
                      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                        <button
                          type="button"
                          onClick={() => dataFileInputRef.current?.click()}
                          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700"
                        >
                          <Upload className="h-4 w-4" />
                          Upload CSV or Excel
                        </button>
                        <button
                          type="button"
                          onClick={handleLoadSample}
                          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                        >
                          <FileSpreadsheet className="h-4 w-4" />
                          Load sample data
                        </button>
                      </div>
                    </div>
                  </div>
                ) : activePage.visuals.length === 0 ? (
                  <div className="flex h-full min-h-[340px] items-center justify-center">
                    <div className="max-w-sm rounded-xl border border-dashed border-slate-300 bg-white/80 p-7 text-center dark:border-slate-700 dark:bg-slate-900/60">
                      <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                        This page is empty
                      </h2>
                      <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                        Add a KPI card, chart, table, or slicer, or click any field in the left panel to begin.
                      </p>
                      <button
                        type="button"
                        onClick={() => setAddModalConfig({ open: true })}
                        className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add visual
                      </button>
                    </div>
                  </div>
                ) : (
                  <div
                    ref={canvasGridRef}
                    onDragOver={handleGridDragOver}
                    onDrop={handleDropOnGrid}
                    className="relative grid grid-flow-dense grid-cols-12 gap-4 rounded-xl p-1"
                  >
                    {draggedVisual && dragSnapColStart !== null && (
                      <>
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 z-10 hidden grid-cols-12 gap-4 p-1 lg:grid"
                        >
                          {Array.from({ length: GRID_COLUMNS }, (_, idx) => (
                            <div
                              key={idx}
                              className="h-full rounded-lg border border-dashed border-slate-300/70 bg-slate-200/15 dark:border-slate-700/70 dark:bg-slate-800/20"
                            />
                          ))}
                        </div>
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 z-20 hidden grid-cols-12 gap-4 p-1 lg:grid"
                        >
                          <div
                            className="flex h-full items-start justify-center rounded-xl border-2 border-dashed border-blue-500 bg-blue-500/10 pt-2 transition-all duration-75 dark:border-blue-400 dark:bg-blue-400/10"
                            style={{
                              gridColumn: `${dragSnapColStart} / span ${draggedVisual.colSpan}`,
                            }}
                          >
                            <span className="rounded bg-blue-600 px-2 py-0.5 font-mono text-[11px] font-medium text-white shadow-xs tabular-nums dark:bg-blue-500">
                              Col {dragSnapColStart} · {draggedVisual.colSpan} cols
                            </span>
                          </div>
                        </div>
                      </>
                    )}
                    {activePage.visuals.map((visual, index) => (
                      <VisualCard
                        key={`${activePage.id}-${visual.id}`}
                        visual={visual}
                        columns={activeColumns}
                        rows={activeRows}
                        filters={activePageFilters}
                        slicerVisualIds={slicerVisualIds}
                        isSelected={selectedVisualId === visual.id}
                        isDark={isDark}
                        gridContainerWidth={gridWidth}
                        onSelect={setSelectedVisualId}
                        onUpdate={handleUpdateVisual}
                        onRemove={handleRemoveVisual}
                        onToggleFilter={handleToggleFilter}
                        onClearVisualFilter={handleClearVisualFilter}
                        onDragStartCard={handleDragStartCard}
                        onDropOnCard={handleDropOnCard}
                        isDragTarget={
                          dragOverVisualId === visual.id &&
                          draggedVisualId !== null &&
                          draggedVisualId !== visual.id
                        }
                        isBeingDragged={draggedVisualId === visual.id}
                        entranceDelayMs={Math.min(index, 5) * 25}
                        onDragEnterCard={setDragOverVisualId}
                      />
                    ))}
                  </div>
                )}
              </main>

              <SettingsPanel
                selectedVisual={selectedVisual}
                columns={activeColumns}
                onUpdateVisual={handleUpdateVisual}
                onQuickCreateVisual={handleQuickCreateVisual}
                onDuplicateVisual={handleDuplicateVisual}
              />
            </div>

            {hasData && (
              <PageTabs
                pages={report.pages}
                activePageId={activePage.id}
                onSelectPage={(id) => {
                  setReport((prev) => ({ ...prev, activePageId: id }));
                  setSelectedVisualId(null);
                }}
                onAddPage={handleAddPage}
                onRenamePage={handleRenamePage}
                onRemovePage={handleRemovePage}
              />
            )}
          </div>
        )}
      </div>

      {addModalConfig.open && hasData && (
        <AddVisualModal
          columns={activeColumns}
          initialType={addModalConfig.initialType}
          initialCategoryField={addModalConfig.initialCategoryField}
          initialValueField={addModalConfig.initialValueField}
          onClose={() => setAddModalConfig({ open: false })}
          onAdd={handleAddVisual}
        />
      )}

      <TrendInsightsDrawer
        isOpen={trendDrawerOpen}
        datasetName={activeDatasetName}
        filteredRowCount={filteredRowCount}
        totalRowCount={activeRows.length}
        filters={activePageFilters}
        seasonalityDetection={seasonalityDetectionEnabled}
        isLoading={trendLoading}
        error={trendError}
        result={trendResult}
        isStale={isTrendStale}
        onClose={() => setTrendDrawerOpen(false)}
        onRunAnalysis={handleRunTrendAnalysis}
      />
    </div>
  );
}
