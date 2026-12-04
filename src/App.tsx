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
  exportReportJson,
  importReportJson,
} from './utils/exporters';
import { getSampleDataset } from './utils/sampleData';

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
  const [gridWidth, setGridWidth] = useState(960);

  const dataFileInputRef = useRef<HTMLInputElement>(null);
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
  }, [activeTab, report.columns.length]);

  const activePage: ReportPage = useMemo(() => {
    return (
      report.pages.find((p) => p.id === report.activePageId) ??
      report.pages[0] ?? { id: 'page_1', name: 'Page 1', visuals: [] }
    );
  }, [report.pages, report.activePageId]);

  const selectedVisual = useMemo(
    () => activePage.visuals.find((v) => v.id === selectedVisualId) ?? null,
    [activePage.visuals, selectedVisualId]
  );

  const filteredRowsList = useMemo(
    () => filterRows(report.rows, report.columns, report.filters),
    [report.rows, report.columns, report.filters]
  );

  const filteredRowCount = filteredRowsList.length;

  const hasData = report.columns.length > 0 && report.rows.length > 0;

  // Data loading handlers
  const handleFileUpload = async (file: File) => {
    setErrorMessage(null);
    try {
      const parsed = await parseUploadedFile(file);
      const firstCat =
        parsed.columns.find((c) => c.type !== 'number')?.name ?? parsed.columns[0].name;
      const firstVal =
        parsed.columns.find((c) => c.type === 'number')?.name ?? parsed.columns[0].name;
      const hasNumeric = parsed.columns.some((c) => c.type === 'number');

      // Seed one helpful starter visual when uploading a fresh dataset
      const starterVisuals: VisualConfig[] = [
        {
          id: `vis_${Date.now()}_1`,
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
          id: `vis_${Date.now()}_2`,
          type: 'column',
          title: `${hasNumeric ? firstVal : 'Count'} by ${firstCat}`,
          categoryField: firstCat,
          valueField: firstVal,
          aggregation: hasNumeric ? 'sum' : 'count',
          dateGranularity: 'month',
          colorPalette: 'blue',
          sortMode:
            parsed.columns.find((c) => c.name === firstCat)?.type === 'date'
              ? 'label-asc'
              : 'value-desc',
          colSpan: 8,
          height: 320,
        },
      ];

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
      const target = prev.columns.find((c) => c.id === columnId);
      if (!target || target.name === newName) return prev;
      const oldName = target.name;

      const columns = prev.columns.map((c) => (c.id === columnId ? { ...c, name: newName } : c));
      const rows = prev.rows.map((row) => {
        const nextRow = { ...row };
        nextRow[newName] = nextRow[oldName];
        delete nextRow[oldName];
        return nextRow;
      });
      const pages = prev.pages.map((p) => ({
        ...p,
        visuals: p.visuals.map((v) => ({
          ...v,
          categoryField: v.categoryField === oldName ? newName : v.categoryField,
          valueField: v.valueField === oldName ? newName : v.valueField,
        })),
      }));
      const filters = prev.filters.map((f) =>
        f.field === oldName ? { ...f, field: newName } : f
      );

      return { ...prev, columns, rows, pages, filters };
    });
  };

  const handleChangeColumnType = (columnId: string, newType: ColumnType) => {
    setReport((prev) => ({
      ...prev,
      columns: prev.columns.map((c) => (c.id === columnId ? { ...c, type: newType } : c)),
    }));
  };

  const handleRemoveColumn = (columnId: string) => {
    setReport((prev) => {
      if (prev.columns.length <= 1) return prev;
      const target = prev.columns.find((c) => c.id === columnId);
      if (!target) return prev;

      const remainingCols = prev.columns.filter((c) => c.id !== columnId);
      const fallbackText =
        remainingCols.find((c) => c.type !== 'number')?.name ?? remainingCols[0].name;
      const fallbackNum =
        remainingCols.find((c) => c.type === 'number')?.name ?? remainingCols[0].name;

      const rows = prev.rows.map((row) => {
        const next = { ...row };
        delete next[target.name];
        return next;
      });

      const pages = prev.pages.map((p) => ({
        ...p,
        visuals: p.visuals.map((v) => ({
          ...v,
          categoryField: v.categoryField === target.name ? fallbackText : v.categoryField,
          valueField: v.valueField === target.name ? fallbackNum : v.valueField,
        })),
      }));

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
    const nextRows = report.rows.map((row) => {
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
      setReport((prev) => ({
        ...prev,
        rows: nextRows,
        // Clear filters on modified column so stale value filters don't hide everything
        filters: prev.filters.filter((f) => f.field !== columnName),
      }));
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
    if (report.columns.length === 0) return;
    const catField =
      report.columns.find((c) => c.type !== 'number')?.name ?? report.columns[0].name;
    const valCol = report.columns.find((c) => c.type === 'number');
    const valField = valCol?.name ?? report.columns[0].name;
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
        report.columns.find((c) => c.name === catField)?.type === 'date'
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

  const handleDropOnCard = (targetVisualId: string) => {
    if (!draggedVisualId || draggedVisualId === targetVisualId) {
      setDraggedVisualId(null);
      setDragOverVisualId(null);
      return;
    }

    setReport((prev) => ({
      ...prev,
      pages: prev.pages.map((p) => {
        if (p.id !== activePage.id) return p;
        const list = [...p.visuals];
        const fromIdx = list.findIndex((v) => v.id === draggedVisualId);
        const toIdx = list.findIndex((v) => v.id === targetVisualId);
        if (fromIdx === -1 || toIdx === -1) return p;
        const [moved] = list.splice(fromIdx, 1);
        list.splice(toIdx, 0, moved);
        return { ...p, visuals: list };
      }),
    }));

    setDraggedVisualId(null);
    setDragOverVisualId(null);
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
              ? { ...f, field, granularity, values: updatedValues }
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

  const handleClearAllFilters = () => {
    setReport((prev) => ({ ...prev, filters: [] }));
  };

  // Page management
  const handleAddPage = () => {
    const newId = `page_${Date.now()}`;
    const nextNum = report.pages.length + 1;
    setReport((prev) => ({
      ...prev,
      pages: [...prev.pages, { id: newId, name: `Page ${nextNum}`, visuals: [] }],
      activePageId: newId,
    }));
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
      return { ...prev, pages: nextPages, activePageId: nextActive };
    });
    setSelectedVisualId(null);
  };

  // Exports & JSON import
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

  return (
    <div
      className="flex h-screen flex-col overflow-hidden bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100"
      onDragEnd={() => {
        setDraggedVisualId(null);
        setDragOverVisualId(null);
      }}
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
        isDark={isDark}
        isExporting={isExporting}
        onToggleTheme={() => setIsDark((d) => !d)}
        onUploadDataClick={() => dataFileInputRef.current?.click()}
        onLoadSampleClick={handleLoadSample}
        onAddVisualClick={() => setAddModalConfig({ open: true })}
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
          datasetName={report.datasetName}
          columns={report.columns}
          rowCount={report.rows.length}
          onQuickAddField={handleQuickAddField}
          onUploadClick={() => dataFileInputRef.current?.click()}
          onLoadSample={handleLoadSample}
        />

        {activeTab === 'data' ? (
          <DataTab
            datasetName={report.datasetName}
            columns={report.columns}
            rows={report.rows}
            onRenameColumn={handleRenameColumn}
            onChangeColumnType={handleChangeColumnType}
            onRemoveColumn={handleRemoveColumn}
            onReplaceValues={handleReplaceValues}
            onUploadClick={() => dataFileInputRef.current?.click()}
            onLoadSample={handleLoadSample}
          />
        ) : activeTab === 'insights' ? (
          <InsightsTab
            datasetName={report.datasetName}
            columns={report.columns}
            rows={filteredRowsList}
            totalRowsCount={report.rows.length}
            isFiltered={report.filters.length > 0}
            onAddVisualFromInsight={handleAddVisual}
            onUploadClick={() => dataFileInputRef.current?.click()}
            onLoadSample={handleLoadSample}
          />
        ) : (
          <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
            {hasData && (
              <FilterBar
                filters={report.filters}
                columns={report.columns}
                totalRows={report.rows.length}
                filteredRowsCount={filteredRowCount}
                onRemoveFilterValue={handleRemoveFilterValue}
                onClearAll={handleClearAllFilters}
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
                    className="grid grid-cols-12 gap-4 rounded-xl p-1"
                  >
                    {activePage.visuals.map((visual) => (
                      <VisualCard
                        key={visual.id}
                        visual={visual}
                        columns={report.columns}
                        rows={report.rows}
                        filters={report.filters}
                        isSelected={selectedVisualId === visual.id}
                        isDark={isDark}
                        gridContainerWidth={gridWidth}
                        onSelect={setSelectedVisualId}
                        onUpdate={handleUpdateVisual}
                        onRemove={handleRemoveVisual}
                        onToggleFilter={handleToggleFilter}
                        onClearVisualFilter={handleClearVisualFilter}
                        onDragStartCard={setDraggedVisualId}
                        onDropOnCard={handleDropOnCard}
                        isDragTarget={
                          dragOverVisualId === visual.id &&
                          draggedVisualId !== null &&
                          draggedVisualId !== visual.id
                        }
                        onDragEnterCard={setDragOverVisualId}
                      />
                    ))}
                  </div>
                )}
              </main>

              <SettingsPanel
                selectedVisual={selectedVisual}
                columns={report.columns}
                onUpdateVisual={handleUpdateVisual}
                onQuickCreateVisual={handleQuickCreateVisual}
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
          columns={report.columns}
          initialType={addModalConfig.initialType}
          initialCategoryField={addModalConfig.initialCategoryField}
          initialValueField={addModalConfig.initialValueField}
          onClose={() => setAddModalConfig({ open: false })}
          onAdd={handleAddVisual}
        />
      )}
    </div>
  );
}
