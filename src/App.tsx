import {
  AlertCircle,
  BarChart3,
  ClipboardPaste,
  Database,
  Download,
  FileSpreadsheet,
  GitBranch,
  LayoutDashboard,
  LayoutGrid,
  Lightbulb,
  Lock,
  Moon,
  PanelLeft,
  PanelRight,
  Play,
  Plus,
  Presentation,
  Redo2,
  Sparkles,
  Sun,
  Target,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AddVisualModal } from './components/AddVisualModal';
import { AnalystDrawer } from './components/AnalystDrawer';
import { AskDataBar } from './components/AskDataBar';
import { CommandPaletteItem, CommandPaletteModal } from './components/CommandPaletteModal';
import { DashboardGeneratorModal } from './components/DashboardGeneratorModal';
import { DataPreviewModal } from './components/DataPreviewModal';
import { DataTab } from './components/DataTab';
import { DrillThroughModal } from './components/DrillThroughModal';
import { ExecutiveBriefBanner } from './components/ExecutiveBriefBanner';
import { FieldsPanel } from './components/FieldsPanel';
import { FilterBar } from './components/FilterBar';
import { GoalsTab } from './components/GoalsTab';
import { InsightsTab } from './components/InsightsTab';
import { ModelPageEntry, ModelTab } from './components/ModelTab';
import { PageTabs } from './components/PageTabs';
import { PasteDataModal } from './components/PasteDataModal';
import { PresentationMode } from './components/PresentationMode';
import { ReportHeaderBanner } from './components/ReportHeaderBanner';
import { SettingsPanel } from './components/SettingsPanel';
import { SnapshotsDrawer } from './components/SnapshotsDrawer';
import {
  MAX_ZOOM_LEVEL,
  MIN_ZOOM_LEVEL,
  SaveStatus,
  TopToolbar,
} from './components/TopToolbar';
import { TrendInsightsDrawer } from './components/TrendInsightsDrawer';
import { VisualCard } from './components/VisualCard';
import { WorkspaceCloudModal } from './components/WorkspaceCloudModal';
import {
  ActiveFilter,
  AnalystHistoryTurn,
  CalculatedColumnDef,
  CardSurfaceStyle,
  CleaningStep,
  ColumnNumberFormat,
  ColumnSchema,
  ColumnType,
  DataRow,
  DatasetRelationship,
  DateGranularity,
  FilterSnapshotBookmark,
  JoinType,
  MeasureDef,
  MetricGoalDef,
  ParseProgress,
  RelativeDatePreset,
  ReportDocument,
  ReportPage,
  SnapshotCadence,
  VisualConfig,
  VisualType,
  isNumericColumnType,
} from './types/bi';
import { LanguageProvider } from './context/LanguageContext';
import { RechartsThemeProvider } from './context/RechartsThemeContext';
import {
  computeKpiValue,
  computeVisualAggregation,
  filterRows,
  formatMetricValue,
} from './utils/aggregator';
import { computeExecutiveBrief } from './utils/analystClient';
import { computeTrendRegression } from './utils/analyticsMath';
import { AuthUser, fetchSharedReport, logoutSession } from './utils/cloudApiClient';
import { dataEngineClient } from './utils/dataEngineClient';
import type { ParsedDatasetResult } from './utils/dataParser';
import {
  executeDatasetJoin,
  materializeCalculatedColumns,
  replayCleaningPipeline,
} from './utils/dataModeling';
import {
  buildPageMarkdownSummary,
  exportCanvasPdf,
  exportCanvasPng,
  exportFilteredCsv,
  exportFilteredXlsx,
  exportPageMarkdownSummary,
  exportReportJson,
  exportReportPptx,
  importReportJson,
} from './utils/exporters';
import { GRID_COLUMNS, autoLayoutVisuals, calculateSnappedColumn } from './utils/gridSnapping';
import { duplicateReportPage, moveReportPage } from './utils/pageOps';
import {
  PAGE_LAYOUT_TEMPLATES,
  PageLayoutTemplateId,
  buildPageVisualsFromTemplate,
} from './utils/pageTemplates';
import { GlobalColorSchemeId, isGlobalColorSchemeId } from './utils/palettes';
import { getSampleDataset } from './utils/sampleData';
import {
  EMPTY_REPORT,
  loadReportFromStorage,
  saveReportToStorage,
} from './utils/storage';
import { buildDefaultVisualLayoutForType } from './utils/askDataSchema';
import {
  GeminiTrendAnalysisResult,
  askDataForVisual,
  runGeminiTrendAnalysis,
} from './utils/trendAnalysisClient';
import {
  EMPTY_UNDO_HISTORY,
  UndoHistoryState,
  captureUndoSnapshot,
  pushUndoSnapshot,
  redoSnapshot,
  restoreUndoSnapshot,
  undoSnapshot,
} from './utils/undoHistory';

const THEME_STORAGE_KEY = 'mini_bi_theme_v1';
const PALETTE_STORAGE_KEY = 'mini_bi_palette_v1';
const ZOOM_STORAGE_KEY = 'mini_bi_zoom_v1';
const FIELDS_COLLAPSED_STORAGE_KEY = 'mini_bi_fields_collapsed_v1';
const SETTINGS_COLLAPSED_STORAGE_KEY = 'mini_bi_settings_collapsed_v1';
const WORKER_FILTER_THRESHOLD = 5_000;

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

function loadInitialColorScheme(): GlobalColorSchemeId {
  try {
    const saved = localStorage.getItem(PALETTE_STORAGE_KEY);
    if (saved && isGlobalColorSchemeId(saved)) {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return 'modern';
}

function clampZoomLevel(value: number): number {
  if (!Number.isFinite(value)) return 100;
  return Math.max(MIN_ZOOM_LEVEL, Math.min(MAX_ZOOM_LEVEL, Math.round(value / 5) * 5));
}

function loadInitialZoomLevel(): number {
  try {
    const raw = localStorage.getItem(ZOOM_STORAGE_KEY);
    if (raw !== null) {
      return clampZoomLevel(Number(raw));
    }
  } catch {
    // Ignore storage errors
  }
  return 100;
}

export default function App() {
  const [report, setReport] = useState<ReportDocument>(EMPTY_REPORT);
  const [hasHydrated, setHasHydrated] = useState(false);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [undoHistory, setUndoHistory] = useState<UndoHistoryState>(EMPTY_UNDO_HISTORY);
  const [isDark, setIsDark] = useState<boolean>(loadInitialTheme);
  const [colorSchemeId, setColorSchemeId] = useState<GlobalColorSchemeId>(loadInitialColorScheme);
  const [zoomLevel, setZoomLevel] = useState<number>(loadInitialZoomLevel);
  const [activeTab, setActiveTab] = useState<'report' | 'data' | 'model' | 'goals' | 'insights'>('report');
  const [selectedVisualId, setSelectedVisualId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [importState, setImportState] = useState<{
    fileName: string;
    progress: ParseProgress;
  } | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  const [addModalConfig, setAddModalConfig] = useState<{
    open: boolean;
    initialType?: VisualType;
    initialCategoryField?: string;
    initialValueField?: string;
  }>({ open: false });
  const [dataPreviewOpen, setDataPreviewOpen] = useState(false);

  const [draggedVisualId, setDraggedVisualId] = useState<string | null>(null);
  const [dragOverVisualId, setDragOverVisualId] = useState<string | null>(null);
  const [dragGrabOffsetX, setDragGrabOffsetX] = useState(0);
  const [dragSnapColStart, setDragSnapColStart] = useState<number | null>(null);
  const [gridWidth, setGridWidth] = useState(960);
  const [gridHeight, setGridHeight] = useState(0);

  const [trendDrawerOpen, setTrendDrawerOpen] = useState(false);
  const [trendLoading, setTrendLoading] = useState(false);
  const [trendError, setTrendError] = useState<string | null>(null);
  const [trendResult, setTrendResult] = useState<GeminiTrendAnalysisResult | null>(null);
  const [lastAnalyzedSignature, setLastAnalyzedSignature] = useState<string>('');
  const [askDataLoading, setAskDataLoading] = useState(false);
  const [askDataError, setAskDataError] = useState<string | null>(null);
  const [askDataExplanation, setAskDataExplanation] = useState<string | null>(null);

  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [cloudReportId, setCloudReportId] = useState<string | null>(null);
  const [workspaceModalOpen, setWorkspaceModalOpen] = useState(false);
  const [snapshotsDrawerOpen, setSnapshotsDrawerOpen] = useState(false);
  const [generatorModalOpen, setGeneratorModalOpen] = useState(false);
  const [analystDrawerOpen, setAnalystDrawerOpen] = useState(false);
  const [analystPendingQuestion, setAnalystPendingQuestion] = useState<{
    text: string;
    nonce: number;
  } | null>(null);
  const [focusedVisual, setFocusedVisual] = useState<VisualConfig | null>(null);
  const [drillVisual, setDrillVisual] = useState<VisualConfig | null>(null);
  const [presentationOpen, setPresentationOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [pasteDataModalOpen, setPasteDataModalOpen] = useState(false);
  const [fieldsCollapsed, setFieldsCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(FIELDS_COLLAPSED_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [settingsCollapsed, setSettingsCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SETTINGS_COLLAPSED_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [settingsDrawerOpen, setSettingsDrawerOpen] = useState<boolean>(false);
  const [dataTabRequestedView, setDataTabRequestedView] = useState<
    { view: 'grid' | 'health'; nonce: number } | undefined
  >(undefined);
  const [sharedView, setSharedView] = useState<{
    token: string;
    title: string;
    label: string;
  } | null>(null);
  const isReadOnly = Boolean(sharedView);

  const dataFileInputRef = useRef<HTMLInputElement>(null);
  const appendFileInputRef = useRef<HTMLInputElement>(null);
  const jsonFileInputRef = useRef<HTMLInputElement>(null);
  const canvasGridRef = useRef<HTMLDivElement>(null);
  const userMutatedBeforeHydrationRef = useRef(false);
  const lastHydratedReportRef = useRef<ReportDocument | null>(null);
  const saveSeqRef = useRef(0);
  const reportRef = useRef<ReportDocument>(report);
  reportRef.current = report;
  const selectedVisualIdRef = useRef<string | null>(selectedVisualId);
  selectedVisualIdRef.current = selectedVisualId;
  const undoHistoryRef = useRef<UndoHistoryState>(undoHistory);
  undoHistoryRef.current = undoHistory;
  const isReadOnlyRef = useRef<boolean>(isReadOnly);
  isReadOnlyRef.current = isReadOnly;
  const activePageIdRef = useRef<string>(report.activePageId);
  const slicerVisualIdsRef = useRef<string[]>([]);
  const hasOpenOverlayRef = useRef<boolean>(false);
  hasOpenOverlayRef.current =
    addModalConfig.open ||
    dataPreviewOpen ||
    pasteDataModalOpen ||
    trendDrawerOpen ||
    snapshotsDrawerOpen ||
    workspaceModalOpen ||
    generatorModalOpen ||
    analystDrawerOpen;
  const [workerFilteredRows, setWorkerFilteredRows] = useState<DataRow[] | null>(null);

  // Sync dark mode class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage write errors
    }
  }, [isDark]);

  // Persist global color palette scheme
  useEffect(() => {
    try {
      localStorage.setItem(PALETTE_STORAGE_KEY, colorSchemeId);
    } catch {
      // Ignore storage write errors
    }
  }, [colorSchemeId]);

  // Persist dashboard zoom level
  useEffect(() => {
    try {
      localStorage.setItem(ZOOM_STORAGE_KEY, String(zoomLevel));
    } catch {
      // Ignore storage write errors
    }
  }, [zoomLevel]);

  // One-time load: check ?share=<token> first, otherwise load from IndexedDB
  useEffect(() => {
    let cancelled = false;
    const shareToken = new URLSearchParams(window.location.search).get('share')?.trim();

    if (shareToken) {
      fetchSharedReport(shareToken)
        .then((loaded) => {
          if (cancelled) return;
          lastHydratedReportRef.current = loaded.document;
          setSharedView({
            token: shareToken,
            title: loaded.title,
            label: loaded.label,
          });
          setReport(loaded.document);
          setSaveStatus('idle');
          setActiveTab('report');
          setHasHydrated(true);
        })
        .catch((err) => {
          if (cancelled) return;
          setErrorMessage(
            err instanceof Error
              ? err.message
              : 'This shared report link is invalid, revoked, or expired.'
          );
          loadReportFromStorage()
            .then((localDoc) => {
              if (!cancelled) {
                lastHydratedReportRef.current = localDoc;
                setReport(localDoc);
                setSaveStatus('saved');
                setHasHydrated(true);
              }
            })
            .catch(() => {
              if (!cancelled) setHasHydrated(true);
            });
        });

      return () => {
        cancelled = true;
      };
    }

    loadReportFromStorage()
      .then((loaded) => {
        if (!cancelled) {
          if (!userMutatedBeforeHydrationRef.current) {
            lastHydratedReportRef.current = loaded;
            setReport(loaded);
            setSaveStatus('saved');
          }
          setHasHydrated(true);
        }
      })
      .catch(() => {
        if (!cancelled) setHasHydrated(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist entire report to IndexedDB after initial hydration (disabled in read-only shared view)
  useEffect(() => {
    if (!hasHydrated || isReadOnly) return;
    if (lastHydratedReportRef.current === report) {
      return;
    }
    lastHydratedReportRef.current = null;
    setSaveStatus('saving');

    let cancelled = false;
    const seq = ++saveSeqRef.current;
    const timer = window.setTimeout(() => {
      saveReportToStorage(report)
        .then(() => {
          if (!cancelled && seq === saveSeqRef.current) {
            setSaveStatus('saved');
          }
        })
        .catch(() => {
          // Ignore IndexedDB quota or private-mode errors
          if (!cancelled && seq === saveSeqRef.current) {
            setSaveStatus('idle');
          }
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [report, hasHydrated, isReadOnly]);

  const activePage: ReportPage = useMemo(() => {
    return (
      report.pages.find((p) => p.id === report.activePageId) ??
      report.pages[0] ?? { id: 'page_1', name: 'Page 1', visuals: [] }
    );
  }, [report.pages, report.activePageId]);

  const isActivePageOwnDataset = Boolean(activePage.columns && activePage.rows);
  const activeDatasetKey = isActivePageOwnDataset ? `page_${activePage.id}` : 'root';
  const activeDatasetName = activePage.datasetName ?? report.datasetName;
  const activeColumns = activePage.columns ?? report.columns;
  const activeRows = activePage.rows ?? report.rows;
  const activeCleaningSteps = isActivePageOwnDataset
    ? (activePage.cleaningSteps ?? [])
    : (report.cleaningSteps ?? []);
  const activeCalculatedColumns = isActivePageOwnDataset
    ? (activePage.calculatedColumns ?? [])
    : (report.calculatedColumns ?? []);
  const activeMeasures = isActivePageOwnDataset
    ? (activePage.measures ?? [])
    : (report.measures ?? []);
  const activeRelationships = report.relationships ?? [];

  const modelDatasets: ModelPageEntry[] = useMemo(() => {
    return report.pages
      .map((p) => {
        const hasOwn = Boolean(p.columns && p.rows);
        const cols = hasOwn ? p.columns! : report.columns;
        const rws = hasOwn ? p.rows! : report.rows;
        return {
          pageId: p.id,
          pageName: p.name,
          datasetName: hasOwn ? (p.datasetName ?? p.name) : report.datasetName,
          columns: cols,
          rows: rws,
          calculatedColumns: hasOwn
            ? (p.calculatedColumns ?? [])
            : (report.calculatedColumns ?? []),
          measures: hasOwn ? (p.measures ?? []) : (report.measures ?? []),
        };
      })
      .filter((entry) => entry.columns.length > 0);
  }, [report]);

  // Keep the Web Worker dataset cache in sync with the active dataset
  useEffect(() => {
    if (activeColumns.length === 0 && activeRows.length === 0) return;
    dataEngineClient.syncDataset(activeDatasetKey, activeColumns, activeRows).catch(() => {
      // Worker fallback handled cleanly on demand
    });
  }, [activeDatasetKey, activeColumns, activeRows]);

  // Track grid container dimensions for column snapping & zoom height compensation
  useEffect(() => {
    const el = canvasGridRef.current;
    if (!el) return;
    const syncDimensions = () => {
      if (el.offsetWidth > 0) setGridWidth(el.offsetWidth);
      if (el.offsetHeight > 0) setGridHeight(el.offsetHeight);
    };
    syncDimensions();
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0) {
          setGridWidth(entry.contentRect.width);
        }
        if (el.offsetHeight > 0) {
          setGridHeight(el.offsetHeight);
        }
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [activeTab, activeColumns.length, activePage.id, activePage.visuals.length, zoomLevel]);

  const selectedVisual = useMemo(
    () => activePage.visuals.find((v) => v.id === selectedVisualId) ?? null,
    [activePage.visuals, selectedVisualId]
  );

  const draggedVisual = useMemo(
    () => activePage.visuals.find((v) => v.id === draggedVisualId) ?? null,
    [activePage.visuals, draggedVisualId]
  );

  const activePageFilters = useMemo(() => {
    const colNameSet = new Set(activeColumns.map((c) => c.name));
    const result: ActiveFilter[] = [];
    const seen = new Set<string>();

    for (const f of report.filters) {
      if (f.isGlobal || !f.pageId || f.pageId === activePage.id) {
        if (colNameSet.has(f.field)) {
          result.push(f);
          seen.add(`${f.sourceVisualId}:${f.field}`);
        }
      }

      if (f.isGlobal && f.pageId && f.pageId !== activePage.id) {
        for (const rel of activeRelationships) {
          let mappedField: string | null = null;
          if (rel.fromPageId === f.pageId && rel.toPageId === activePage.id && rel.fromColumn === f.field) {
            mappedField = rel.toColumn;
          } else if (
            rel.toPageId === f.pageId &&
            rel.fromPageId === activePage.id &&
            rel.toColumn === f.field
          ) {
            mappedField = rel.fromColumn;
          }
          if (mappedField && colNameSet.has(mappedField)) {
            const key = `${f.sourceVisualId}:${mappedField}`;
            if (!seen.has(key)) {
              seen.add(key);
              result.push({
                ...f,
                id: `${f.id}__rel_${rel.id}`,
                field: mappedField,
              });
            }
          }
        }
      }
    }

    return result;
  }, [report.filters, activePage.id, activeColumns, activeRelationships]);

  const shouldUseWorkerFilter =
    activePageFilters.length > 0 && activeRows.length >= WORKER_FILTER_THRESHOLD;

  const syncFilteredRowsList = useMemo(() => {
    if (shouldUseWorkerFilter) return null;
    return filterRows(activeRows, activeColumns, activePageFilters);
  }, [shouldUseWorkerFilter, activeRows, activeColumns, activePageFilters]);

  useEffect(() => {
    if (!shouldUseWorkerFilter) {
      setWorkerFilteredRows(null);
      return;
    }

    let cancelled = false;
    dataEngineClient
      .filterDataset(activeDatasetKey, activeColumns, activeRows, activePageFilters, true)
      .then((res) => {
        if (!cancelled && res.rows) {
          setWorkerFilteredRows(res.rows);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setWorkerFilteredRows(filterRows(activeRows, activeColumns, activePageFilters));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [shouldUseWorkerFilter, activeDatasetKey, activeColumns, activeRows, activePageFilters]);

  const filteredRowsList = shouldUseWorkerFilter
    ? (workerFilteredRows ?? activeRows)
    : (syncFilteredRowsList ?? activeRows);

  const filteredRowCount = filteredRowsList.length;

  const hasData = activeColumns.length > 0 && activeRows.length > 0;

  const executiveBrief = useMemo(
    () =>
      hasData
        ? computeExecutiveBrief({
            datasetName: activeDatasetName,
            columns: activeColumns,
            rows: filteredRowsList,
            goals: report.metricGoals ?? [],
            columnFormats: report.columnFormats,
          })
        : null,
    [hasData, activeDatasetName, activeColumns, filteredRowsList, report.metricGoals, report.columnFormats]
  );

  useEffect(() => {
    try {
      localStorage.setItem(FIELDS_COLLAPSED_STORAGE_KEY, String(fieldsCollapsed));
    } catch {
      // Ignore storage errors
    }
  }, [fieldsCollapsed]);

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_COLLAPSED_STORAGE_KEY, String(settingsCollapsed));
    } catch {
      // Ignore storage errors
    }
  }, [settingsCollapsed]);

  useEffect(() => {
    if (!focusedVisual) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFocusedVisual(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [focusedVisual]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (presentationOpen) setPresentationOpen(false);
        setCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [presentationOpen]);

  const activeFocusedVisual = useMemo(() => {
    if (!focusedVisual) return null;
    return activePage.visuals.find((v) => v.id === focusedVisual.id) ?? focusedVisual;
  }, [focusedVisual, activePage.visuals]);

  const handleExplainChart = (visual: VisualConfig) => {
    const metricLabel = visual.valueField || 'records';
    const categoryLabel = visual.categoryField ? ` by ${visual.categoryField}` : '';
    const text = `Explain the "${visual.title}" (${visual.type} chart showing ${visual.aggregation} of ${metricLabel}${categoryLabel}). Highlight key drivers, outliers, and actionable takeaways.`;
    setAnalystPendingQuestion({ text, nonce: Date.now() });
    setAnalystDrawerOpen(true);
  };

  const highlightOnClick = report.highlightOnClick ?? true;

  const slicerVisualIds = useMemo(
    () => [
      ...report.pages.flatMap((p) =>
        p.visuals.filter((v) => v.type === 'slicer').map((v) => v.id)
      ),
      ...report.filters
        .map((f) => f.sourceVisualId)
        .filter(
          (id) =>
            id.startsWith('filterbar:') || id.startsWith('filterbar_rel:')
        ),
    ],
    [report.pages, report.filters]
  );
  activePageIdRef.current = activePage.id;
  slicerVisualIdsRef.current = slicerVisualIds;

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
    const firstCat =
      columns.find((c) => !isNumericColumnType(c.type) && c.type !== 'id')?.name ??
      columns.find((c) => !isNumericColumnType(c.type))?.name ??
      columns[0].name;
    const firstVal =
      columns.find((c) => isNumericColumnType(c.type))?.name ?? columns[0].name;
    const hasNumeric = columns.some((c) => isNumericColumnType(c.type));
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
        colorPalette: 'theme',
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
        colorPalette: 'theme',
        sortMode:
          columns.find((c) => c.name === firstCat)?.type === 'date'
            ? 'label-asc'
            : 'value-desc',
        colSpan: 8,
        height: 320,
      },
    ];
  };

  // Data loading handlers (parsed off-thread via Web Worker)
  const handleFileUpload = async (file: File) => {
    setErrorMessage(null);
    setImportState({
      fileName: file.name,
      progress: { phase: 'reading', percent: 5, message: `Reading ${file.name}…` },
    });
    try {
      const parsed = await dataEngineClient.parseFile(file, (progress) => {
        setImportState({ fileName: file.name, progress });
      });
      userMutatedBeforeHydrationRef.current = true;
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
        columnFormats: {},
      });
      setUndoHistory(EMPTY_UNDO_HISTORY);
      setSelectedVisualId(starterVisuals[1].id);
      setActiveTab('report');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not parse this file. Check that it is valid.'
      );
    } finally {
      setImportState(null);
    }
  };

  const handleImportDatasetFile = async (file: File) => {
    setErrorMessage(null);
    setImportState({
      fileName: file.name,
      progress: { phase: 'reading', percent: 5, message: `Reading ${file.name}…` },
    });
    try {
      const parsed = await dataEngineClient.parseFile(file, (progress) => {
        setImportState({ fileName: file.name, progress });
      });
      userMutatedBeforeHydrationRef.current = true;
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
          columnFormats: {},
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
    } finally {
      setImportState(null);
    }
  };

  const handleImportParsedDataset = (
    parsed: ParsedDatasetResult,
    mode: 'replace' | 'new_page'
  ) => {
    setErrorMessage(null);
    userMutatedBeforeHydrationRef.current = true;
    const starterVisuals = buildStarterVisuals(parsed.columns);
    const hasExistingData =
      report.columns.length > 0 || report.pages.some((p) => (p.columns?.length ?? 0) > 0);

    if (mode === 'replace' || !hasExistingData) {
      const pageId = `page_${Date.now()}`;
      setReport({
        version: 1,
        datasetName: parsed.datasetName,
        columns: parsed.columns,
        rows: parsed.rows,
        pages: [{ id: pageId, name: 'Page 1', visuals: starterVisuals }],
        activePageId: pageId,
        filters: [],
        columnFormats: {},
      });
      setUndoHistory(EMPTY_UNDO_HISTORY);
      setSelectedVisualId(starterVisuals[1]?.id ?? null);
      setActiveTab('report');
      return;
    }

    const newPageId = `page_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
    recordUndoPoint();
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
    setSelectedVisualId(starterVisuals[1]?.id ?? null);
    setActiveTab('report');
  };

  const handleLoadSample = () => {
    setErrorMessage(null);
    userMutatedBeforeHydrationRef.current = true;
    const sample = getSampleDataset();
    setReport({
      version: 1,
      datasetName: sample.datasetName,
      columns: sample.columns,
      rows: sample.rows,
      pages: sample.pages,
      activePageId: sample.pages[0].id,
      filters: [],
      columnFormats: {},
    });
    setUndoHistory(EMPTY_UNDO_HISTORY);
    setSelectedVisualId(null);
    setActiveTab('report');
  };

  const recordUndoPoint = (coalesceKey?: string) => {
    const snapshot = captureUndoSnapshot(
      reportRef.current,
      selectedVisualIdRef.current
    );
    setUndoHistory((prev) => pushUndoSnapshot(prev, snapshot, { coalesceKey }));
  };

  const handleUndo = () => {
    const currentSnapshot = captureUndoSnapshot(
      reportRef.current,
      selectedVisualIdRef.current
    );
    const { snapshot, nextState } = undoSnapshot(
      undoHistoryRef.current,
      currentSnapshot
    );
    if (!snapshot) return;
    setUndoHistory(nextState);
    setReport((prev) => restoreUndoSnapshot(prev, snapshot));
    setSelectedVisualId(snapshot.selectedVisualId);
  };

  const handleRedo = () => {
    const currentSnapshot = captureUndoSnapshot(
      reportRef.current,
      selectedVisualIdRef.current
    );
    const { snapshot, nextState } = redoSnapshot(
      undoHistoryRef.current,
      currentSnapshot
    );
    if (!snapshot) return;
    setUndoHistory(nextState);
    setReport((prev) => restoreUndoSnapshot(prev, snapshot));
    setSelectedVisualId(snapshot.selectedVisualId);
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isReadOnlyRef.current) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      // Global Presentation mode shortcut (Alt+P or F5)
      const keyLower = e.key.toLowerCase();
      if ((e.altKey && (keyLower === 'p' || e.code === 'KeyP')) || e.key === 'F5') {
        e.preventDefault();
        setPresentationOpen((prev) => !prev);
        return;
      }

      if (e.key === 'Escape' && !hasOpenOverlayRef.current) {
        const slicerSet = new Set(slicerVisualIdsRef.current);
        const pageId = activePageIdRef.current;
        const hasChartClickHighlights = reportRef.current.filters.some(
          (f) =>
            !slicerSet.has(f.sourceVisualId) &&
            (f.isGlobal || !f.pageId || f.pageId === pageId)
        );
        if (hasChartClickHighlights) {
          e.preventDefault();
          recordUndoPoint();
          setReport((prev) => ({
            ...prev,
            filters: prev.filters.filter(
              (f) =>
                slicerSet.has(f.sourceVisualId) ||
                !(f.isGlobal || !f.pageId || f.pageId === pageId)
            ),
          }));
        }
        return;
      }

      const hasModifier = (e.ctrlKey || e.metaKey) && !e.altKey;
      if (!hasModifier) return;

      const isDuplicate = !e.shiftKey && keyLower === 'd';
      const isUndo = !e.shiftKey && keyLower === 'z';
      const isRedo =
        (!e.shiftKey && keyLower === 'y') || (e.shiftKey && keyLower === 'z');

      if (isDuplicate && selectedVisualId) {
        e.preventDefault();
        handleDuplicateVisual(selectedVisualId);
      } else if (isUndo && undoHistoryRef.current.past.length > 0) {
        e.preventDefault();
        handleUndo();
      } else if (isRedo && undoHistoryRef.current.future.length > 0) {
        e.preventDefault();
        handleRedo();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Replayable cleaning pipeline helper
  const updateCleaningPipeline = (
    buildNextSteps: (currentSteps: CleaningStep[]) => CleaningStep[],
    options?: {
      renamed?: { oldName: string; newName: string };
      removedColumnName?: string;
      clearedFilterColumn?: string;
    }
  ) => {
    recordUndoPoint();
    setReport((prev) => {
      const currentPage = prev.pages.find((p) => p.id === activePage.id);
      const isPageDataset = Boolean(currentPage?.columns && currentPage?.rows);

      const currentCols = isPageDataset ? currentPage!.columns! : prev.columns;
      const currentRows = isPageDataset ? currentPage!.rows! : prev.rows;
      const currentSteps = isPageDataset
        ? (currentPage!.cleaningSteps ?? [])
        : (prev.cleaningSteps ?? []);
      const calcCols = isPageDataset
        ? (currentPage!.calculatedColumns ?? [])
        : (prev.calculatedColumns ?? []);

      const baseRawCols = isPageDataset
        ? (currentPage!.rawColumns ?? currentCols.filter((c) => !c.isCalculated))
        : (prev.rawColumns ?? currentCols.filter((c) => !c.isCalculated));
      const baseRawRows = isPageDataset
        ? (currentPage!.rawRows ?? currentRows)
        : (prev.rawRows ?? currentRows);

      const nextSteps = buildNextSteps(currentSteps);
      const { columns: nextCols, rows: nextRows } =
        nextSteps.length === 0
          ? materializeCalculatedColumns(baseRawCols, baseRawRows, calcCols)
          : replayCleaningPipeline(baseRawCols, baseRawRows, nextSteps, calcCols);

      const nextColNames = new Set(nextCols.map((c) => c.name));
      const fallbackText =
        nextCols.find((c) => !isNumericColumnType(c.type) && c.type !== 'id')?.name ??
        nextCols.find((c) => !isNumericColumnType(c.type))?.name ??
        nextCols[0]?.name ??
        '';
      const fallbackNum =
        nextCols.find((c) => isNumericColumnType(c.type))?.name ??
        nextCols[0]?.name ??
        '';

      const syncVisuals = (visuals: VisualConfig[]): VisualConfig[] =>
        visuals.map((v) => {
          let cat = v.categoryField;
          let sec = v.secondaryCategoryField;
          let val = v.valueField;

          if (options?.renamed) {
            if (cat === options.renamed.oldName) cat = options.renamed.newName;
            if (sec === options.renamed.oldName) sec = options.renamed.newName;
            if (val === options.renamed.oldName) val = options.renamed.newName;
          }

          if (!nextColNames.has(cat)) cat = fallbackText;
          if (sec && !nextColNames.has(sec)) sec = fallbackText;
          const measureNames = new Set(
            (isPageDataset ? (currentPage!.measures ?? []) : (prev.measures ?? [])).map(
              (m) => m.name
            )
          );
          if (!nextColNames.has(val) && !measureNames.has(val)) {
            val = fallbackNum;
          }

          return {
            ...v,
            categoryField: cat,
            secondaryCategoryField: sec,
            valueField: val,
          };
        });

      const nextFilters = prev.filters
        .map((f) => {
          const scopeMatches = isPageDataset
            ? f.pageId === activePage.id || f.isGlobal
            : !f.pageId || !prev.pages.find((p) => p.id === f.pageId)?.columns;
          if (!scopeMatches) return f;
          if (options?.renamed && f.field === options.renamed.oldName) {
            return { ...f, field: options.renamed.newName };
          }
          return f;
        })
        .filter((f) => {
          const scopeMatches = isPageDataset
            ? f.pageId === activePage.id || f.isGlobal
            : !f.pageId || !prev.pages.find((p) => p.id === f.pageId)?.columns;
          if (!scopeMatches) return true;
          if (options?.clearedFilterColumn && f.field === options.clearedFilterColumn) {
            return false;
          }
          return nextColNames.has(f.field);
        });

      let nextColumnFormats = prev.columnFormats;
      if (options?.renamed && prev.columnFormats?.[options.renamed.oldName]) {
        const cloned = { ...prev.columnFormats };
        cloned[options.renamed.newName] = cloned[options.renamed.oldName];
        delete cloned[options.renamed.oldName];
        nextColumnFormats = cloned;
      }

      let nextColumnDescriptions = prev.columnDescriptions;
      if (options?.renamed && prev.columnDescriptions?.[options.renamed.oldName]) {
        const cloned = { ...prev.columnDescriptions };
        cloned[options.renamed.newName] = cloned[options.renamed.oldName];
        delete cloned[options.renamed.oldName];
        nextColumnDescriptions = cloned;
      }

      if (isPageDataset) {
        const pages = prev.pages.map((p) =>
          p.id === activePage.id
            ? {
                ...p,
                columns: nextCols,
                rows: nextRows,
                rawColumns: nextSteps.length > 0 ? baseRawCols : undefined,
                rawRows: nextSteps.length > 0 ? baseRawRows : undefined,
                cleaningSteps: nextSteps.length > 0 ? nextSteps : undefined,
                visuals: syncVisuals(p.visuals),
              }
            : p
        );
        return {
          ...prev,
          pages,
          filters: nextFilters,
          columnFormats: nextColumnFormats,
          columnDescriptions: nextColumnDescriptions,
        };
      }

      const pages = prev.pages.map((p) =>
        p.columns ? p : { ...p, visuals: syncVisuals(p.visuals) }
      );
      return {
        ...prev,
        columns: nextCols,
        rows: nextRows,
        rawColumns: nextSteps.length > 0 ? baseRawCols : undefined,
        rawRows: nextSteps.length > 0 ? baseRawRows : undefined,
        cleaningSteps: nextSteps.length > 0 ? nextSteps : undefined,
        pages,
        filters: nextFilters,
        columnFormats: nextColumnFormats,
        columnDescriptions: nextColumnDescriptions,
      };
    });
  };

  type CleaningStepDraft =
    | { type: 'remove_duplicates'; columnName?: string }
    | {
        type: 'fill_missing';
        columnName: string;
        strategy: 'custom' | 'forward_fill' | 'mean_or_zero';
        fillValue?: string;
      }
    | { type: 'drop_missing'; columnName?: string }
    | {
        type: 'find_replace';
        columnName: string;
        findText: string;
        replaceText: string;
        exactMatch: boolean;
      }
    | {
        type: 'split_column';
        columnName: string;
        delimiter: string;
        removeOriginal?: boolean;
      }
    | { type: 'change_type'; columnName: string; newType: ColumnType }
    | { type: 'trim_whitespace'; columnName?: string }
    | { type: 'rename_column'; oldName: string; newName: string }
    | { type: 'remove_column'; columnName: string };

  const handleApplyCleaningStep = (draft: CleaningStepDraft) => {
    const newStep: CleaningStep = {
      ...draft,
      id: `step_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    } as CleaningStep;
    updateCleaningPipeline((steps) => [...steps, newStep]);
  };

  const handleApplyCleaningStepsBatch = (drafts: CleaningStepDraft[]) => {
    if (drafts.length === 0) return;
    const batchTs = Date.now();
    const newSteps: CleaningStep[] = drafts.map(
      (draft, idx) =>
        ({
          ...draft,
          id: `step_${batchTs}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
        }) as CleaningStep
    );
    updateCleaningPipeline((steps) => [...steps, ...newSteps]);
  };

  const handleMoveCleaningStep = (stepId: string, direction: 'up' | 'down') => {
    updateCleaningPipeline((steps) => {
      const idx = steps.findIndex((s) => s.id === stepId);
      if (idx === -1) return steps;
      const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= steps.length) return steps;
      const copy = [...steps];
      const [moved] = copy.splice(idx, 1);
      copy.splice(targetIdx, 0, moved);
      return copy;
    });
  };

  const handleRemoveCleaningStep = (stepId: string) => {
    updateCleaningPipeline((steps) => steps.filter((s) => s.id !== stepId));
  };

  const handleClearCleaningSteps = () => {
    updateCleaningPipeline(() => []);
  };

  // Clean data actions routed through the replayable pipeline
  const handleRenameColumn = (columnId: string, newName: string) => {
    const target = activeColumns.find((c) => c.id === columnId);
    if (!target || target.name === newName) return;

    if (target.isCalculated) {
      const calcCol = activeCalculatedColumns.find((c) => c.id === columnId);
      if (calcCol) {
        handleSaveCalculatedColumn(
          activePage.id,
          { name: newName, expression: calcCol.expression, type: calcCol.type },
          calcCol.id
        );
      }
      return;
    }

    const step: CleaningStep = {
      id: `step_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type: 'rename_column',
      oldName: target.name,
      newName,
    };
    updateCleaningPipeline((steps) => [...steps, step], {
      renamed: { oldName: target.name, newName },
    });
  };

  const handleChangeColumnType = (columnId: string, newType: ColumnType) => {
    const target = activeColumns.find((c) => c.id === columnId);
    if (!target || target.type === newType || target.isCalculated) return;
    const step: CleaningStep = {
      id: `step_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type: 'change_type',
      columnName: target.name,
      newType,
    };
    updateCleaningPipeline((steps) => [...steps, step]);
  };

  const handleRemoveColumn = (columnId: string) => {
    if (activeColumns.length <= 1) return;
    const target = activeColumns.find((c) => c.id === columnId);
    if (!target || target.isCalculated) return;
    const step: CleaningStep = {
      id: `step_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type: 'remove_column',
      columnName: target.name,
    };
    updateCleaningPipeline((steps) => [...steps, step], {
      removedColumnName: target.name,
    });
  };

  const handleUpdateColumnFormat = (
    columnName: string,
    format: ColumnNumberFormat | null
  ) => {
    recordUndoPoint();
    setReport((prev) => {
      const nextFormats = { ...(prev.columnFormats ?? {}) };
      const hasFormat =
        format !== null &&
        (format.decimals !== undefined ||
          (format.prefix !== undefined && format.prefix !== '') ||
          (format.suffix !== undefined && format.suffix !== '') ||
          Boolean(format.compact));

      if (!hasFormat) {
        delete nextFormats[columnName];
      } else {
        const cleaned: ColumnNumberFormat = {};
        if (typeof format.decimals === 'number' && Number.isFinite(format.decimals)) {
          cleaned.decimals = Math.max(0, Math.min(6, Math.round(format.decimals)));
        }
        if (format.prefix) cleaned.prefix = format.prefix.slice(0, 12);
        if (format.suffix) cleaned.suffix = format.suffix.slice(0, 12);
        if (format.compact) cleaned.compact = true;
        nextFormats[columnName] = cleaned;
      }

      return {
        ...prev,
        columnFormats: nextFormats,
      };
    });
  };

  const handleUpdateColumnDescription = (
    columnName: string,
    description: string | null
  ) => {
    recordUndoPoint();
    setReport((prev) => {
      const nextDescriptions = { ...(prev.columnDescriptions ?? {}) };
      const trimmed = description?.trim() ?? '';
      if (!trimmed) {
        delete nextDescriptions[columnName];
      } else {
        nextDescriptions[columnName] = trimmed.slice(0, 300);
      }
      return {
        ...prev,
        columnDescriptions: nextDescriptions,
      };
    });
  };

  const handleReplaceValues = (
    columnName: string,
    findText: string,
    replaceText: string,
    exactMatch: boolean
  ): number => {
    let replacedCount = 0;
    for (let i = 0; i < activeRows.length; i++) {
      const current = activeRows[i][columnName];
      const str = current === null || current === undefined ? '' : String(current);
      if (exactMatch ? str === findText : str.includes(findText)) {
        replacedCount++;
      }
    }

    if (replacedCount > 0) {
      const step: CleaningStep = {
        id: `step_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        type: 'find_replace',
        columnName,
        findText,
        replaceText,
        exactMatch,
      };
      updateCleaningPipeline((steps) => [...steps, step], {
        clearedFilterColumn: columnName,
      });
    }
    return replacedCount;
  };

  // Data modeling: calculated columns, measures, relationships, joins
  const handleSaveCalculatedColumn = (
    pageId: string,
    colDraft: Omit<CalculatedColumnDef, 'id'>,
    editingId?: string
  ) => {
    recordUndoPoint();
    setReport((prev) => {
      const targetPage = prev.pages.find((p) => p.id === pageId);
      const isPageDataset = Boolean(targetPage?.columns && targetPage?.rows);
      const existingCalcs = isPageDataset
        ? (targetPage!.calculatedColumns ?? [])
        : (prev.calculatedColumns ?? []);
      const prevCalc = editingId
        ? existingCalcs.find((c) => c.id === editingId)
        : undefined;

      const updatedDef: CalculatedColumnDef = {
        id: editingId ?? `calc_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        ...colDraft,
      };
      const nextCalcs = editingId
        ? existingCalcs.map((c) => (c.id === editingId ? updatedDef : c))
        : [...existingCalcs, updatedDef];

      const currentCols = isPageDataset ? targetPage!.columns! : prev.columns;
      const currentRows = isPageDataset ? targetPage!.rows! : prev.rows;
      const baseCols = (
        isPageDataset ? (targetPage!.rawColumns ?? currentCols) : (prev.rawColumns ?? currentCols)
      ).filter((c) => !c.isCalculated);
      const baseRows = isPageDataset
        ? (targetPage!.rawRows ?? currentRows)
        : (prev.rawRows ?? currentRows);
      const steps = isPageDataset
        ? (targetPage!.cleaningSteps ?? [])
        : (prev.cleaningSteps ?? []);

      const { columns: nextCols, rows: nextRows } =
        steps.length > 0
          ? replayCleaningPipeline(baseCols, baseRows, steps, nextCalcs)
          : materializeCalculatedColumns(baseCols, baseRows, nextCalcs);

      const remapRenamedCalc = (visuals: VisualConfig[]) =>
        prevCalc && prevCalc.name !== updatedDef.name
          ? visuals.map((v) => ({
              ...v,
              categoryField:
                v.categoryField === prevCalc.name ? updatedDef.name : v.categoryField,
              secondaryCategoryField:
                v.secondaryCategoryField === prevCalc.name
                  ? updatedDef.name
                  : v.secondaryCategoryField,
              valueField:
                v.valueField === prevCalc.name ? updatedDef.name : v.valueField,
            }))
          : visuals;

      if (isPageDataset) {
        return {
          ...prev,
          pages: prev.pages.map((p) =>
            p.id === pageId
              ? {
                  ...p,
                  columns: nextCols,
                  rows: nextRows,
                  calculatedColumns: nextCalcs,
                  visuals: remapRenamedCalc(p.visuals),
                }
              : p
          ),
        };
      }

      return {
        ...prev,
        columns: nextCols,
        rows: nextRows,
        calculatedColumns: nextCalcs,
        pages: prev.pages.map((p) =>
          p.columns ? p : { ...p, visuals: remapRenamedCalc(p.visuals) }
        ),
      };
    });
  };

  const handleDeleteCalculatedColumn = (pageId: string, calcId: string) => {
    recordUndoPoint();
    setReport((prev) => {
      const targetPage = prev.pages.find((p) => p.id === pageId);
      const isPageDataset = Boolean(targetPage?.columns && targetPage?.rows);
      const existingCalcs = isPageDataset
        ? (targetPage!.calculatedColumns ?? [])
        : (prev.calculatedColumns ?? []);
      const removed = existingCalcs.find((c) => c.id === calcId);
      if (!removed) return prev;

      const nextCalcs = existingCalcs.filter((c) => c.id !== calcId);
      const currentCols = isPageDataset ? targetPage!.columns! : prev.columns;
      const currentRows = isPageDataset ? targetPage!.rows! : prev.rows;
      const baseCols = (
        isPageDataset ? (targetPage!.rawColumns ?? currentCols) : (prev.rawColumns ?? currentCols)
      ).filter((c) => !c.isCalculated && c.name !== removed.name);
      const baseRows = (
        isPageDataset ? (targetPage!.rawRows ?? currentRows) : (prev.rawRows ?? currentRows)
      ).map((r) => {
        if (!(removed.name in r)) return r;
        const copy = { ...r };
        delete copy[removed.name];
        return copy;
      });
      const steps = isPageDataset
        ? (targetPage!.cleaningSteps ?? [])
        : (prev.cleaningSteps ?? []);

      const { columns: nextCols, rows: nextRows } =
        steps.length > 0
          ? replayCleaningPipeline(baseCols, baseRows, steps, nextCalcs)
          : materializeCalculatedColumns(baseCols, baseRows, nextCalcs);

      const fallbackText =
        nextCols.find((c) => !isNumericColumnType(c.type))?.name ?? nextCols[0]?.name ?? '';
      const fallbackNum =
        nextCols.find((c) => isNumericColumnType(c.type))?.name ?? nextCols[0]?.name ?? '';
      const remapVisuals = (visuals: VisualConfig[]) =>
        visuals.map((v) => ({
          ...v,
          categoryField: v.categoryField === removed.name ? fallbackText : v.categoryField,
          secondaryCategoryField:
            v.secondaryCategoryField === removed.name
              ? fallbackText
              : v.secondaryCategoryField,
          valueField: v.valueField === removed.name ? fallbackNum : v.valueField,
        }));

      if (isPageDataset) {
        return {
          ...prev,
          pages: prev.pages.map((p) =>
            p.id === pageId
              ? {
                  ...p,
                  columns: nextCols,
                  rows: nextRows,
                  calculatedColumns: nextCalcs,
                  visuals: remapVisuals(p.visuals),
                }
              : p
          ),
        };
      }

      return {
        ...prev,
        columns: nextCols,
        rows: nextRows,
        calculatedColumns: nextCalcs,
        pages: prev.pages.map((p) =>
          p.columns ? p : { ...p, visuals: remapVisuals(p.visuals) }
        ),
      };
    });
  };

  const handleSaveMeasure = (
    pageId: string,
    measureDraft: Omit<MeasureDef, 'id'>,
    editingId?: string
  ) => {
    recordUndoPoint();
    setReport((prev) => {
      const targetPage = prev.pages.find((p) => p.id === pageId);
      const isPageDataset = Boolean(targetPage?.columns && targetPage?.rows);
      const existingMeasures = isPageDataset
        ? (targetPage!.measures ?? [])
        : (prev.measures ?? []);
      const prevMeasure = editingId
        ? existingMeasures.find((m) => m.id === editingId)
        : undefined;

      const updated: MeasureDef = {
        id: editingId ?? `msr_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        ...measureDraft,
      };
      const nextMeasures = editingId
        ? existingMeasures.map((m) => (m.id === editingId ? updated : m))
        : [...existingMeasures, updated];

      const remapMeasureName = (visuals: VisualConfig[]) =>
        prevMeasure && prevMeasure.name !== updated.name
          ? visuals.map((v) =>
              v.valueField === prevMeasure.name ? { ...v, valueField: updated.name } : v
            )
          : visuals;

      if (isPageDataset) {
        return {
          ...prev,
          pages: prev.pages.map((p) =>
            p.id === pageId
              ? { ...p, measures: nextMeasures, visuals: remapMeasureName(p.visuals) }
              : p
          ),
        };
      }

      return {
        ...prev,
        measures: nextMeasures,
        pages: prev.pages.map((p) =>
          p.columns ? p : { ...p, visuals: remapMeasureName(p.visuals) }
        ),
      };
    });
  };

  const handleDeleteMeasure = (pageId: string, measureId: string) => {
    recordUndoPoint();
    setReport((prev) => {
      const targetPage = prev.pages.find((p) => p.id === pageId);
      const isPageDataset = Boolean(targetPage?.columns && targetPage?.rows);
      const existingMeasures = isPageDataset
        ? (targetPage!.measures ?? [])
        : (prev.measures ?? []);
      const removed = existingMeasures.find((m) => m.id === measureId);
      if (!removed) return prev;
      const nextMeasures = existingMeasures.filter((m) => m.id !== measureId);

      const cols = isPageDataset ? targetPage!.columns! : prev.columns;
      const fallbackVal =
        cols.find((c) => isNumericColumnType(c.type))?.name ?? cols[0]?.name ?? '';
      const remapVisuals = (visuals: VisualConfig[]) =>
        visuals.map((v) =>
          v.valueField === removed.name ? { ...v, valueField: fallbackVal } : v
        );

      if (isPageDataset) {
        return {
          ...prev,
          pages: prev.pages.map((p) =>
            p.id === pageId
              ? { ...p, measures: nextMeasures, visuals: remapVisuals(p.visuals) }
              : p
          ),
        };
      }

      return {
        ...prev,
        measures: nextMeasures,
        pages: prev.pages.map((p) =>
          p.columns ? p : { ...p, visuals: remapVisuals(p.visuals) }
        ),
      };
    });
  };

  const handleAddRelationship = (rel: Omit<DatasetRelationship, 'id'>) => {
    recordUndoPoint();
    const created: DatasetRelationship = {
      ...rel,
      id: `rel_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    };
    setReport((prev) => ({
      ...prev,
      relationships: [...(prev.relationships ?? []), created],
    }));
  };

  const handleRemoveRelationship = (relId: string) => {
    recordUndoPoint();
    setReport((prev) => ({
      ...prev,
      relationships: (prev.relationships ?? []).filter((r) => r.id !== relId),
    }));
  };

  const handleExecuteJoin = (params: {
    leftPageId: string;
    rightPageId: string;
    joinType: JoinType;
    leftKey: string;
    rightKey: string;
    outputMode: 'new_page' | 'update_left';
    outputName: string;
  }) => {
    const leftEntry = modelDatasets.find((d) => d.pageId === params.leftPageId);
    const rightEntry = modelDatasets.find((d) => d.pageId === params.rightPageId);
    if (!leftEntry || !rightEntry) return;

    const joined = executeDatasetJoin({
      leftName: leftEntry.datasetName,
      leftColumns: leftEntry.columns,
      leftRows: leftEntry.rows,
      rightName: rightEntry.datasetName,
      rightColumns: rightEntry.columns,
      rightRows: rightEntry.rows,
      joinType: params.joinType,
      leftKey: params.leftKey,
      rightKey: params.rightKey,
    });

    recordUndoPoint();
    const starterVisuals = buildStarterVisuals(joined.columns);

    if (params.outputMode === 'new_page') {
      const newPageId = `page_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
      setReport((prev) => {
        const existingNames = new Set(prev.pages.map((p) => p.name.toLowerCase()));
        let uniqueName = params.outputName;
        let suffix = 2;
        while (existingNames.has(uniqueName.toLowerCase())) {
          uniqueName = `${params.outputName} (${suffix})`;
          suffix++;
        }
        const newPage: ReportPage = {
          id: newPageId,
          name: uniqueName,
          datasetName: params.outputName,
          columns: joined.columns,
          rows: joined.rows,
          visuals: starterVisuals,
        };
        return {
          ...prev,
          pages: [...prev.pages, newPage],
          activePageId: newPageId,
        };
      });
      setSelectedVisualId(starterVisuals[1]?.id ?? null);
      setActiveTab('report');
      return;
    }

    // update_left
    setReport((prev) => {
      const targetPage = prev.pages.find((p) => p.id === params.leftPageId);
      const isPageDataset = Boolean(targetPage?.columns && targetPage?.rows);
      const colNames = new Set(joined.columns.map((c) => c.name));
      const fallbackCat =
        joined.columns.find((c) => !isNumericColumnType(c.type))?.name ??
        joined.columns[0]?.name ??
        '';
      const fallbackNum =
        joined.columns.find((c) => isNumericColumnType(c.type))?.name ??
        joined.columns[0]?.name ??
        '';

      const sanitizeVisuals = (visuals: VisualConfig[]) =>
        visuals.map((v) => ({
          ...v,
          categoryField: colNames.has(v.categoryField) ? v.categoryField : fallbackCat,
          secondaryCategoryField:
            v.secondaryCategoryField && colNames.has(v.secondaryCategoryField)
              ? v.secondaryCategoryField
              : v.secondaryCategoryField
                ? fallbackCat
                : undefined,
          valueField: colNames.has(v.valueField) ? v.valueField : fallbackNum,
          secondaryValueField:
            v.secondaryValueField && colNames.has(v.secondaryValueField)
              ? v.secondaryValueField
              : undefined,
        }));

      if (isPageDataset) {
        return {
          ...prev,
          pages: prev.pages.map((p) =>
            p.id === params.leftPageId
              ? {
                  ...p,
                  datasetName: params.outputName,
                  columns: joined.columns,
                  rows: joined.rows,
                  rawColumns: undefined,
                  rawRows: undefined,
                  cleaningSteps: undefined,
                  calculatedColumns: undefined,
                  visuals: sanitizeVisuals(p.visuals),
                }
              : p
          ),
          filters: prev.filters.filter(
            (f) => f.pageId !== params.leftPageId || colNames.has(f.field)
          ),
        };
      }

      return {
        ...prev,
        datasetName: params.outputName,
        columns: joined.columns,
        rows: joined.rows,
        rawColumns: undefined,
        rawRows: undefined,
        cleaningSteps: undefined,
        calculatedColumns: undefined,
        pages: prev.pages.map((p) =>
          p.columns ? p : { ...p, visuals: sanitizeVisuals(p.visuals) }
        ),
        filters: prev.filters.filter((f) => colNames.has(f.field)),
      };
    });
  };

  // Visual CRUD & Grid Reordering
  const handleAddVisual = (config: Omit<VisualConfig, 'id'>) => {
    recordUndoPoint();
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

  const handleGenerateDashboard = (params: {
    templateName: string;
    visuals: VisualConfig[];
    mode: 'new_page' | 'replace_current';
  }) => {
    if (isReadOnly || params.visuals.length === 0) return;
    recordUndoPoint();
    if (params.mode === 'new_page') {
      const newPageId = `page_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setReport((prev) => ({
        ...prev,
        pages: [
          ...prev.pages,
          {
            id: newPageId,
            name: params.templateName,
            visuals: params.visuals,
          },
        ],
        activePageId: newPageId,
      }));
    } else {
      setReport((prev) => ({
        ...prev,
        pages: prev.pages.map((p) =>
          p.id === activePage.id ? { ...p, visuals: params.visuals } : p
        ),
      }));
    }
    setSelectedVisualId(params.visuals[0]?.id ?? null);
    setActiveTab('report');
  };

  const handleSaveGoal = (goal: MetricGoalDef) => {
    if (isReadOnly) return;
    recordUndoPoint();
    setReport((prev) => {
      const existing = prev.metricGoals ?? [];
      const idx = existing.findIndex((g) => g.id === goal.id);
      const next =
        idx >= 0
          ? existing.map((g, i) => (i === idx ? goal : g))
          : [...existing, goal];
      return { ...prev, metricGoals: next };
    });
  };

  const handleDeleteGoal = (goalId: string) => {
    if (isReadOnly) return;
    recordUndoPoint();
    setReport((prev) => ({
      ...prev,
      metricGoals: (prev.metricGoals ?? []).filter((g) => g.id !== goalId),
    }));
  };

  const handlePinGoalAsGauge = (goal: MetricGoalDef) => {
    if (isReadOnly) return;
    handleAddVisual({
      type: 'gauge',
      title: goal.name,
      categoryField: goal.dateField ?? activeColumns[0]?.name ?? goal.metricField,
      valueField: goal.metricField,
      aggregation: goal.aggregation,
      dateGranularity: 'month',
      colorPalette: 'theme',
      gaugeTarget: goal.targetValue,
      gaugeMin: 0,
      gaugeMax: Math.max(goal.targetValue * 1.25, 1),
      colSpan: 4,
      height: 260,
    });
    setActiveTab('report');
  };

  const handleQuickCreateVisual = (type: VisualType) => {
    if (activeColumns.length === 0) return;
    const catField =
      activeColumns.find((c) => !isNumericColumnType(c.type) && c.type !== 'id')?.name ??
      activeColumns.find((c) => !isNumericColumnType(c.type))?.name ??
      activeColumns[0].name;
    const secondCatField =
      activeColumns.find(
        (c) => c.name !== catField && !isNumericColumnType(c.type) && c.type !== 'id'
      )?.name ??
      activeColumns.find((c) => c.name !== catField)?.name ??
      catField;
    const numericCols = activeColumns.filter((c) => isNumericColumnType(c.type));
    const valCol = numericCols[0];
    const valField = valCol?.name ?? activeColumns[0].name;
    const secondValField = numericCols[1]?.name ?? valField;
    const agg = valCol ? 'sum' : 'count';

    const titleMap: Record<VisualType, string> = {
      kpi: `${agg === 'sum' ? 'Total' : 'Count of'} ${valField}`,
      column: `${valField} by ${catField}`,
      stacked_column: `${valField} by ${catField} & ${secondCatField}`,
      bar: `${valField} by ${catField}`,
      combo: `${valField} & ${secondValField} by ${catField}`,
      line: `${valField} over ${catField}`,
      scatter: `${valField} vs ${secondValField}`,
      pie: `${valField} share by ${catField}`,
      table: `${catField} summary`,
      slicer: `Filter by ${catField}`,
      heatmap: `${valField} (${catField} × ${secondCatField})`,
      treemap: `${valField} hierarchy by ${catField}`,
      waterfall: `${valField} waterfall bridge`,
      funnel: `${valField} funnel by ${catField}`,
      gauge: `${valField} vs target`,
    };

    const layout = buildDefaultVisualLayoutForType(type);

    handleAddVisual({
      type,
      title: titleMap[type],
      categoryField: catField,
      secondaryCategoryField:
        type === 'heatmap' || type === 'stacked_column' ? secondCatField : undefined,
      valueField: valField,
      secondaryValueField:
        type === 'combo' || type === 'scatter' ? secondValField : undefined,
      aggregation: agg,
      dateGranularity: 'month',
      colorPalette: 'theme',
      donut: type === 'pie',
      sortMode:
        activeColumns.find((c) => c.name === catField)?.type === 'date' || type === 'waterfall'
          ? 'label-asc'
          : 'value-desc',
      colSpan: layout.colSpan,
      height: layout.height,
    });
  };

  const handleQuickAddField = (column: ColumnSchema) => {
    if (isReadOnly) return;
    if (isNumericColumnType(column.type)) {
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

  const handleQuickAddMeasure = (measure: MeasureDef) => {
    if (isReadOnly) return;
    setAddModalConfig({
      open: true,
      initialType: 'kpi',
      initialValueField: measure.name,
    });
    setActiveTab('report');
  };

  const handleUpdateVisual = (visualId: string, patch: Partial<VisualConfig>) => {
    const currentReport = reportRef.current;
    const currentPage =
      currentReport.pages.find((p) => p.id === currentReport.activePageId) ?? currentReport.pages[0];
    const target = currentPage?.visuals.find((v) => v.id === visualId);
    if (!target) return;

    const patchEntries = Object.entries(patch) as Array<
      [keyof VisualConfig, VisualConfig[keyof VisualConfig]]
    >;
    const hasActualChange = patchEntries.some(([key, value]) => target[key] !== value);
    if (!hasActualChange) return;

    const patchKeys = Object.keys(patch).sort().join(',');
    recordUndoPoint(`update:${visualId}:${patchKeys}`);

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
      filters:
        patch.highlightOnClick === false && target.type !== 'slicer'
          ? prev.filters.filter((f) => f.sourceVisualId !== visualId)
          : prev.filters,
    }));
  };

  const handleApplySurfaceStyleToPage = (cardSurfaceStyle: CardSurfaceStyle) => {
    recordUndoPoint(`surface-style:${cardSurfaceStyle}`);
    setReport((prev) => ({
      ...prev,
      pages: prev.pages.map((p) =>
        p.id === activePage.id
          ? {
              ...p,
              visuals: p.visuals.map((v) => ({ ...v, cardSurfaceStyle })),
            }
          : p
      ),
    }));
  };

  const handleRemoveVisual = (visualId: string) => {
    recordUndoPoint();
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

    recordUndoPoint();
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

  const handleCopyVisualToPage = (visualId: string, targetPageId: string) => {
    if (targetPageId === activePage.id) return;
    const source = activePage.visuals.find((v) => v.id === visualId);
    const targetExists = report.pages.some((p) => p.id === targetPageId);
    if (!source || !targetExists) return;

    recordUndoPoint();
    const cloned = JSON.parse(JSON.stringify(source)) as VisualConfig;
    const newId = `vis_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const copied: VisualConfig = {
      ...cloned,
      id: newId,
      colStart: undefined,
      drillPath: undefined,
    };

    setReport((prev) => ({
      ...prev,
      pages: prev.pages.map((p) =>
        p.id === targetPageId ? { ...p, visuals: [...p.visuals, copied] } : p
      ),
    }));
  };

  const handleMoveVisualToPage = (visualId: string, targetPageId: string) => {
    if (targetPageId === activePage.id) return;
    const source = activePage.visuals.find((v) => v.id === visualId);
    const targetExists = report.pages.some((p) => p.id === targetPageId);
    if (!source || !targetExists) return;

    recordUndoPoint();
    const movedVisual: VisualConfig = {
      ...source,
      colStart: undefined,
    };

    setReport((prev) => ({
      ...prev,
      activePageId: targetPageId,
      pages: prev.pages.map((p) => {
        if (p.id === activePage.id) {
          return { ...p, visuals: p.visuals.filter((v) => v.id !== visualId) };
        }
        if (p.id === targetPageId) {
          return { ...p, visuals: [...p.visuals, movedVisual] };
        }
        return p;
      }),
      filters: prev.filters.map((f) =>
        f.sourceVisualId === visualId && !f.isGlobal ? { ...f, pageId: targetPageId } : f
      ),
    }));
    setSelectedVisualId(visualId);
  };

  const handleLogTrendSlope = (visual: VisualConfig) => {
    const aggResult = computeVisualAggregation(
      activeRows,
      activeColumns,
      visual,
      activePageFilters,
      slicerVisualIds,
      activeMeasures
    );
    const trendType = visual.trendLineType ?? 'linear';
    const regression = computeTrendRegression(
      aggResult.chartData,
      trendType,
      visual.aggregation,
      report.columnFormats?.[visual.valueField],
      {
        forecastSteps: visual.showForecast
          ? Math.max(1, Math.min(12, visual.forecastSteps ?? 3))
          : 0,
        excludeOutliersIQR: Boolean(visual.autoDetectOutliers),
      }
    );

    const payload = {
      visualId: visual.id,
      title: visual.title,
      trendLineType: trendType,
      trendLineActive: Boolean(visual.showTrendLine || visual.showForecast),
      slope: regression.slope,
      intercept: regression.intercept,
      rSquared: regression.rSquared,
      equation: regression.equation,
      pointCount: aggResult.chartData.length,
      excludedOutlierCount: regression.excludedOutlierCount,
    };

    console.log(`[Mini BI] Regression debug (${visual.title}):`, payload);
    return payload;
  };

  const handleMoveVisualOrder = (visualId: string, direction: -1 | 1) => {
    if (isReadOnly) return;
    const idx = activePage.visuals.findIndex((v) => v.id === visualId);
    if (idx === -1) return;
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= activePage.visuals.length) return;
    recordUndoPoint(`reorder:${visualId}`);
    setReport((prev) => ({
      ...prev,
      pages: prev.pages.map((p) => {
        if (p.id !== activePage.id) return p;
        const nextVisuals = [...p.visuals];
        const [moved] = nextVisuals.splice(idx, 1);
        nextVisuals.splice(targetIdx, 0, moved);
        return { ...p, visuals: nextVisuals };
      }),
    }));
  };

  const clearDragState = () => {
    setDraggedVisualId(null);
    setDragOverVisualId(null);
    setDragGrabOffsetX(0);
    setDragSnapColStart(null);
  };

  const zoomScale = zoomLevel / 100;

  const computeSnappedColForPointer = (clientX: number, colSpan: number): number => {
    const gridLeft = canvasGridRef.current?.getBoundingClientRect().left ?? 0;
    const unscaledLeftOffset = (clientX - dragGrabOffsetX - gridLeft) / zoomScale;
    return calculateSnappedColumn(unscaledLeftOffset, 0, gridWidth, colSpan);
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
    if (draggedVisualId === targetVisualId && activeDragVisual.colStart === snappedCol) {
      clearDragState();
      return;
    }

    recordUndoPoint();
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

  const handleAutoLayout = () => {
    const nextVisuals = autoLayoutVisuals(activePage.visuals);
    const changed =
      nextVisuals.length !== activePage.visuals.length ||
      nextVisuals.some((v, idx) => {
        const prevVis = activePage.visuals[idx];
        return (
          v.id !== prevVis.id ||
          v.colSpan !== prevVis.colSpan ||
          v.colStart !== prevVis.colStart ||
          v.height !== prevVis.height
        );
      });
    if (!changed) return;

    recordUndoPoint();
    setReport((prev) => ({
      ...prev,
      pages: prev.pages.map((p) =>
        p.id === activePage.id ? { ...p, visuals: nextVisuals } : p
      ),
    }));
  };

  const handleToggleHighlightOnClick = () => {
    const nextEnabled = !(reportRef.current.highlightOnClick ?? true);
    recordUndoPoint();
    setReport((prev) => {
      if (nextEnabled) {
        return { ...prev, highlightOnClick: true };
      }
      const slicerSet = new Set(
        prev.pages.flatMap((p) =>
          p.visuals.filter((v) => v.type === 'slicer').map((v) => v.id)
        )
      );
      return {
        ...prev,
        highlightOnClick: false,
        filters: prev.filters.filter(
          (f) =>
            slicerSet.has(f.sourceVisualId) ||
            f.sourceVisualId.startsWith('filterbar:') ||
            f.sourceVisualId.startsWith('filterbar_rel:')
        ),
      };
    });
  };

  // Cross-filtering (recorded in undo/redo stack)
  const handleToggleFilter = (
    sourceVisualId: string,
    field: string,
    granularity: DateGranularity,
    key: string,
    options?: { multiSelect?: boolean }
  ) => {
    if (!activeColumns.some((c) => c.name === field)) return;
    const isSlicerOrFilterBar =
      slicerVisualIds.includes(sourceVisualId) ||
      sourceVisualId.startsWith('filterbar:') ||
      sourceVisualId.startsWith('filterbar_rel:');
    if (!isSlicerOrFilterBar) {
      if (!(reportRef.current.highlightOnClick ?? true)) return;
      const sourceVisual = activePage.visuals.find((v) => v.id === sourceVisualId);
      if (sourceVisual && sourceVisual.highlightOnClick === false) return;
    }

    const multiSelect = options?.multiSelect ?? true;
    recordUndoPoint();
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
        let updatedValues: string[];

        if (!multiSelect) {
          updatedValues =
            hasKey && currentValues.length === 1 ? [] : [key];
        } else {
          updatedValues = hasKey
            ? currentValues.filter((v) => v !== key)
            : [...currentValues, key];
        }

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

  const handleSetVisualFilterValues = (
    sourceVisualId: string,
    field: string,
    granularity: DateGranularity,
    values: string[]
  ) => {
    if (!activeColumns.some((c) => c.name === field)) return;
    const cleaned = Array.from(new Set(values));
    recordUndoPoint();
    setReport((prev) => {
      if (cleaned.length === 0) {
        return {
          ...prev,
          filters: prev.filters.filter((f) => f.sourceVisualId !== sourceVisualId),
        };
      }
      const existing = prev.filters.find((f) => f.sourceVisualId === sourceVisualId);
      if (!existing) {
        return {
          ...prev,
          filters: [
            ...prev.filters,
            {
              id: `flt_${sourceVisualId}`,
              sourceVisualId,
              pageId: activePage.id,
              isGlobal: false,
              field,
              granularity,
              values: cleaned,
            },
          ],
        };
      }
      return {
        ...prev,
        filters: prev.filters.map((f) =>
          f.sourceVisualId === sourceVisualId
            ? {
                ...f,
                pageId: f.pageId ?? activePage.id,
                field,
                granularity,
                values: cleaned,
              }
            : f
        ),
      };
    });
  };

  const handleClearVisualFilter = (sourceVisualId: string) => {
    if (!reportRef.current.filters.some((f) => f.sourceVisualId === sourceVisualId)) return;
    recordUndoPoint();
    setReport((prev) => ({
      ...prev,
      filters: prev.filters.filter((f) => f.sourceVisualId !== sourceVisualId),
    }));
  };

  const handleApplyRelativeDateFilter = (
    field: string,
    preset: RelativeDatePreset | null,
    anchorDate?: string
  ) => {
    if (!field) return;
    const sourceVisualId = `filterbar_rel:${field}`;
    const customDateSourceId = `filterbar_daterange:${field}`;
    const filterId = `flt_rel_${field}`;
    recordUndoPoint();
    setReport((prev) => {
      const remaining = prev.filters.filter((f) => f.sourceVisualId !== customDateSourceId);
      const existing = remaining.find((f) => f.sourceVisualId === sourceVisualId);
      if (preset === null) {
        return {
          ...prev,
          filters: remaining.filter((f) => f.sourceVisualId !== sourceVisualId),
        };
      }
      const nextFilter: ActiveFilter = {
        id: existing?.id ?? filterId,
        sourceVisualId,
        pageId: existing?.pageId ?? activePage.id,
        isGlobal: existing?.isGlobal ?? false,
        field,
        granularity: 'full',
        values: [preset],
        relativePreset: preset,
        anchorDate,
      };
      if (existing) {
        return {
          ...prev,
          filters: remaining.map((f) =>
            f.sourceVisualId === sourceVisualId ? nextFilter : f
          ),
        };
      }
      return {
        ...prev,
        filters: [...remaining, nextFilter],
      };
    });
  };

  const handleApplyCustomDateRangeFilter = (
    field: string,
    range: { start: string; end: string } | null
  ) => {
    if (!field) return;
    const sourceVisualId = `filterbar_daterange:${field}`;
    const relSourceId = `filterbar_rel:${field}`;
    const filterId = `flt_daterange_${field}`;
    recordUndoPoint();
    setReport((prev) => {
      const remaining = prev.filters.filter((f) => f.sourceVisualId !== relSourceId);
      const existing = remaining.find((f) => f.sourceVisualId === sourceVisualId);
      if (!range || (!range.start && !range.end)) {
        return {
          ...prev,
          filters: remaining.filter((f) => f.sourceVisualId !== sourceVisualId),
        };
      }
      const nextFilter: ActiveFilter = {
        id: existing?.id ?? filterId,
        sourceVisualId,
        pageId: existing?.pageId ?? activePage.id,
        isGlobal: existing?.isGlobal ?? false,
        field,
        granularity: 'full',
        values: [],
        dateRange: { start: range.start, end: range.end },
      };
      if (existing) {
        return {
          ...prev,
          filters: remaining.map((f) =>
            f.sourceVisualId === sourceVisualId ? nextFilter : f
          ),
        };
      }
      return {
        ...prev,
        filters: [...remaining, nextFilter],
      };
    });
  };

  const handleApplyNumericRangeFilter = (
    field: string,
    range: { min: number; max: number } | null
  ) => {
    if (!field) return;
    const sourceVisualId = `filterbar_num:${field}`;
    const filterId = `flt_num_${field}`;
    recordUndoPoint();
    setReport((prev) => {
      const existing = prev.filters.find((f) => f.sourceVisualId === sourceVisualId);
      if (!range) {
        return {
          ...prev,
          filters: prev.filters.filter((f) => f.sourceVisualId !== sourceVisualId),
        };
      }
      const nextFilter: ActiveFilter = {
        id: existing?.id ?? filterId,
        sourceVisualId,
        pageId: existing?.pageId ?? activePage.id,
        isGlobal: existing?.isGlobal ?? false,
        field,
        granularity: 'full',
        values: [],
        numericRange: {
          min: Math.min(range.min, range.max),
          max: Math.max(range.min, range.max),
        },
      };
      if (existing) {
        return {
          ...prev,
          filters: prev.filters.map((f) =>
            f.sourceVisualId === sourceVisualId ? nextFilter : f
          ),
        };
      }
      return {
        ...prev,
        filters: [...prev.filters, nextFilter],
      };
    });
  };

  const handleRemoveFilterValue = (filterId: string, value: string) => {
    const baseFilterId = filterId.split('__rel_')[0];
    recordUndoPoint();
    setReport((prev) => ({
      ...prev,
      filters: prev.filters
        .map((f) => {
          if (f.id !== filterId && f.id !== baseFilterId) return f;
          if (f.relativePreset || value.startsWith('__rel:')) {
            return { ...f, values: [], relativePreset: undefined };
          }
          if (f.dateRange || value === '__daterange__') {
            return { ...f, values: [], dateRange: undefined };
          }
          if (f.numericRange || value === '__numrange__') {
            return { ...f, values: [], numericRange: undefined };
          }
          return { ...f, values: f.values.filter((v) => v !== value) };
        })
        .filter(
          (f) =>
            f.values.length > 0 ||
            Boolean(f.relativePreset) ||
            Boolean(f.dateRange) ||
            Boolean(f.numericRange)
        ),
    }));
  };

  const handleToggleFilterGlobal = (filterId: string) => {
    const baseFilterId = filterId.split('__rel_')[0];
    recordUndoPoint();
    setReport((prev) => ({
      ...prev,
      filters: prev.filters.map((f) =>
        f.id === filterId || f.id === baseFilterId
          ? { ...f, isGlobal: !f.isGlobal, pageId: f.pageId ?? activePage.id }
          : f
      ),
    }));
  };

  const handleToggleFilterExclude = (filterId: string) => {
    const baseFilterId = filterId.split('__rel_')[0];
    recordUndoPoint();
    setReport((prev) => ({
      ...prev,
      filters: prev.filters.map((f) =>
        f.id === filterId || f.id === baseFilterId
          ? { ...f, exclude: !f.exclude }
          : f
      ),
    }));
  };

  const handleToggleAllGlobal = (isGlobal: boolean) => {
    if (activePageFilters.length === 0) return;
    recordUndoPoint();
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
    if (activePageFilters.length === 0) return;
    recordUndoPoint();
    setReport((prev) => ({
      ...prev,
      filters: prev.filters.filter(
        (f) => !(f.isGlobal || !f.pageId || f.pageId === activePage.id)
      ),
    }));
  };

  // Scheduled-style filter snapshot bookmarks
  const computeSnapshotMetricPreview = (
    page: ReportPage,
    cols: ColumnSchema[],
    rows: DataRow[],
    filtersForScope: ActiveFilter[]
  ): { rowCount: number; metricPreview?: string } => {
    const sliced = filterRows(rows, cols, filtersForScope);
    const kpiVisual = page.visuals.find((v) => v.type === 'kpi');
    const targetVisual = kpiVisual ?? page.visuals[0];
    if (targetVisual) {
      const valField = targetVisual.valueField;
      const agg = targetVisual.aggregation;
      const kpi = computeKpiValue(sliced, valField, agg);
      const formatted = formatMetricValue(
        kpi.value,
        agg,
        true,
        reportRef.current.columnFormats?.[valField]
      );
      return {
        rowCount: sliced.length,
        metricPreview: `${targetVisual.title}: ${formatted}`,
      };
    }
    const firstNumCol = cols.find((c) => isNumericColumnType(c.type));
    if (firstNumCol) {
      const kpi = computeKpiValue(sliced, firstNumCol.name, 'sum');
      const formatted = formatMetricValue(
        kpi.value,
        'sum',
        true,
        reportRef.current.columnFormats?.[firstNumCol.name]
      );
      return {
        rowCount: sliced.length,
        metricPreview: `${firstNumCol.name}: ${formatted}`,
      };
    }
    return { rowCount: sliced.length };
  };

  const handleCreateSnapshot = (params: {
    name: string;
    cadence: SnapshotCadence;
    scheduleLabel: string;
  }) => {
    if (isReadOnly) return;
    recordUndoPoint();
    const scopedFilters = report.filters
      .filter((f) => f.isGlobal || !f.pageId || f.pageId === activePage.id)
      .map((f) => ({
        ...f,
        values: [...f.values],
      }));
    const nowIso = new Date().toISOString();
    const preview = computeSnapshotMetricPreview(
      activePage,
      activeColumns,
      activeRows,
      activePageFilters
    );

    const bookmark: FilterSnapshotBookmark = {
      id: `snap_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: params.name,
      pageId: activePage.id,
      filters: scopedFilters,
      cadence: params.cadence,
      scheduleLabel: params.scheduleLabel,
      createdAt: nowIso,
      lastRunAt: nowIso,
      rowCountAtCapture: preview.rowCount,
      metricPreview: preview.metricPreview,
    };

    setReport((prev) => ({
      ...prev,
      snapshots: [bookmark, ...(prev.snapshots ?? [])],
    }));
  };

  const handleApplySnapshot = (snapshot: FilterSnapshotBookmark) => {
    if (!isReadOnly) {
      recordUndoPoint();
    }
    const nowIso = new Date().toISOString();
    setReport((prev) => {
      const pageExists = prev.pages.some((p) => p.id === snapshot.pageId);
      const targetPageId = pageExists ? snapshot.pageId : prev.activePageId;
      const clonedFilters = snapshot.filters.map((f) => ({
        ...f,
        pageId: f.pageId ?? targetPageId,
        values: [...f.values],
      }));
      const remainingFilters = prev.filters.filter(
        (f) => !(f.isGlobal || !f.pageId || f.pageId === targetPageId)
      );

      return {
        ...prev,
        activePageId: targetPageId,
        filters: [...remainingFilters, ...clonedFilters],
        snapshots: isReadOnly
          ? prev.snapshots
          : (prev.snapshots ?? []).map((s) =>
              s.id === snapshot.id ? { ...s, lastRunAt: nowIso } : s
            ),
      };
    });
    setSelectedVisualId(null);
  };

  const handleRefreshSnapshot = (snapshotId: string) => {
    if (isReadOnly) return;
    const snap = (report.snapshots ?? []).find((s) => s.id === snapshotId);
    if (!snap) return;
    const targetPage =
      report.pages.find((p) => p.id === snap.pageId) ?? activePage;
    const cols = targetPage.columns ?? report.columns;
    const rows = targetPage.rows ?? report.rows;
    const preview = computeSnapshotMetricPreview(
      targetPage,
      cols,
      rows,
      snap.filters
    );
    const nowIso = new Date().toISOString();

    recordUndoPoint();
    setReport((prev) => ({
      ...prev,
      snapshots: (prev.snapshots ?? []).map((s) =>
        s.id === snapshotId
          ? {
              ...s,
              lastRunAt: nowIso,
              rowCountAtCapture: preview.rowCount,
              metricPreview: preview.metricPreview,
            }
          : s
      ),
    }));
  };

  const handleDeleteSnapshot = (snapshotId: string) => {
    if (isReadOnly) return;
    recordUndoPoint();
    setReport((prev) => ({
      ...prev,
      snapshots: (prev.snapshots ?? []).filter((s) => s.id !== snapshotId),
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
              rawColumns: current.rawColumns,
              rawRows: current.rawRows,
              cleaningSteps: current.cleaningSteps,
              calculatedColumns: current.calculatedColumns,
              measures: current.measures,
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

  const handleUpdatePageSpeakerNotes = (pageId: string, speakerNotes: string) => {
    if (isReadOnly) return;
    recordUndoPoint();
    const cleaned = speakerNotes.trim();
    setReport((prev) => ({
      ...prev,
      pages: prev.pages.map((p) =>
        p.id === pageId ? { ...p, speakerNotes: cleaned ? speakerNotes : undefined } : p
      ),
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

  const handleDuplicatePage = (pageId: string) => {
    recordUndoPoint();
    setReport((prev) => {
      const { pages: nextPages, duplicatedPageId } = duplicateReportPage(prev.pages, pageId);
      if (!duplicatedPageId) return prev;
      return {
        ...prev,
        pages: nextPages,
        activePageId: duplicatedPageId,
      };
    });
    setSelectedVisualId(null);
  };

  const handleMovePage = (pageId: string, direction: -1 | 1) => {
    recordUndoPoint();
    setReport((prev) => ({
      ...prev,
      pages: moveReportPage(prev.pages, pageId, direction),
    }));
  };

  const handleUpdateReportHeader = (patch: {
    reportTitle?: string;
    reportSubtitle?: string;
  }) => {
    if (isReadOnly) return;
    recordUndoPoint();
    setReport((prev) => ({
      ...prev,
      ...(patch.reportTitle !== undefined ? { reportTitle: patch.reportTitle } : {}),
      ...(patch.reportSubtitle !== undefined ? { reportSubtitle: patch.reportSubtitle } : {}),
    }));
  };

  const handleAddPageFromTemplate = (templateId: PageLayoutTemplateId) => {
    if (isReadOnly) return;
    const nowMs = Date.now();
    const newId = `page_${nowMs}_${Math.random().toString(36).slice(2, 5)}`;
    const templateMeta = PAGE_LAYOUT_TEMPLATES.find((t) => t.id === templateId);
    recordUndoPoint();
    setReport((prev) => {
      const current = prev.pages.find((p) => p.id === prev.activePageId);
      const inheritedDataset =
        current?.columns && current?.rows
          ? {
              datasetName: current.datasetName,
              columns: current.columns,
              rows: current.rows,
              rawColumns: current.rawColumns,
              rawRows: current.rawRows,
              cleaningSteps: current.cleaningSteps,
              calculatedColumns: current.calculatedColumns,
              measures: current.measures,
            }
          : {};
      const targetCols = current?.columns ?? prev.columns;
      const targetMeasures = current?.measures ?? prev.measures ?? [];
      const visuals = buildPageVisualsFromTemplate(
        templateId,
        targetCols,
        targetMeasures,
        nowMs
      );
      const baseName =
        templateId === 'blank'
          ? `Page ${prev.pages.length + 1}`
          : templateMeta?.defaultPageName ?? `Page ${prev.pages.length + 1}`;
      const existingNames = new Set(prev.pages.map((p) => p.name.toLowerCase()));
      let uniqueName = baseName;
      let suffix = 2;
      while (existingNames.has(uniqueName.toLowerCase())) {
        uniqueName = `${baseName} (${suffix})`;
        suffix++;
      }

      return {
        ...prev,
        pages: [
          ...prev.pages,
          { id: newId, name: uniqueName, visuals, ...inheritedDataset },
        ],
        activePageId: newId,
      };
    });
    setSelectedVisualId(null);
  };

  const handleApplyTemplateToActivePage = (templateId: PageLayoutTemplateId) => {
    if (isReadOnly) return;
    const nowMs = Date.now();
    recordUndoPoint();
    setReport((prev) => {
      const current = prev.pages.find((p) => p.id === prev.activePageId);
      if (!current) return prev;
      const targetCols = current.columns ?? prev.columns;
      const targetMeasures = current.measures ?? prev.measures ?? [];
      const visuals = buildPageVisualsFromTemplate(
        templateId,
        targetCols,
        targetMeasures,
        nowMs
      );
      return {
        ...prev,
        pages: prev.pages.map((p) =>
          p.id === prev.activePageId ? { ...p, visuals } : p
        ),
      };
    });
    setSelectedVisualId(null);
  };

  // Exports & JSON import
  const handleExportCsv = () => {
    if (!hasData || filteredRowsList.length === 0) return;
    setErrorMessage(null);
    exportFilteredCsv(activeColumns, filteredRowsList, activeDatasetName);
  };

  const buildActivePageMarkdownParams = () => {
    const formats = report.columnFormats ?? {};
    const filterLabels = activePageFilters.map((f) => {
      const op = f.exclude ? '≠' : '=';
      if (f.values.length > 0) return `${f.field} ${op} ${f.values.join(', ')}`;
      if (f.numericRange) return `${f.field} in [${f.numericRange.min}, ${f.numericRange.max}]`;
      if (f.dateRange) return `${f.field} from ${f.dateRange.start} to ${f.dateRange.end}`;
      return f.field;
    });
    const visuals = activePage.visuals
      .filter((v) => v.type !== 'slicer')
      .map((v) => {
        const agg = computeVisualAggregation(
          activeRows,
          activeColumns,
          v,
          activePageFilters,
          slicerVisualIds,
          activeMeasures
        );
        const colFmt = v.numberFormatOverride ?? formats[v.valueField];
        if (v.type === 'kpi' || v.type === 'gauge') {
          return {
            title: v.title,
            subtitle: v.subtitle,
            type: v.type,
            kpiValue: formatMetricValue(agg.kpiResult.value, v.aggregation, false, colFmt),
            note: v.note,
          };
        }
        return {
          title: v.title,
          subtitle: v.subtitle,
          type: v.type,
          rows: agg.chartData.slice(0, 12).map((d) => ({
            label: d.label,
            value: formatMetricValue(d.value, v.aggregation, false, colFmt),
          })),
          note: v.note,
        };
      });

    return {
      reportTitle: report.reportTitle,
      reportSubtitle: report.reportSubtitle,
      pageName: activePage.name,
      datasetName: activeDatasetName,
      totalRowCount: activeRows.length,
      filteredRowCount: filteredRowsList.length,
      filterLabels,
      speakerNotes: activePage.speakerNotes,
      visuals,
    };
  };

  const handleExportMarkdown = () => {
    if (!hasData) return;
    exportPageMarkdownSummary(buildActivePageMarkdownParams());
  };

  const handleCopyMarkdown = async () => {
    if (!hasData) return;
    const markdown = buildPageMarkdownSummary({
      ...buildActivePageMarkdownParams(),
      generatedDate: new Date().toLocaleDateString(),
    });
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(markdown);
        return;
      }
    } catch {
      // Fallback below when Clipboard API is blocked inside iframes
    }
    const ta = document.createElement('textarea');
    ta.value = markdown;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
    } finally {
      document.body.removeChild(ta);
    }
  };

  const handleExportXlsx = async () => {
    if (!hasData || filteredRowsList.length === 0) return;
    setErrorMessage(null);
    setIsExporting(true);
    try {
      await exportFilteredXlsx({
        datasetName: activeDatasetName,
        columns: activeColumns,
        rows: filteredRowsList,
        totalRowCount: activeRows.length,
        columnFormats: report.columnFormats,
        filters: activePageFilters,
        pageName: activePage.name,
      });
    } catch {
      setErrorMessage('Could not export this dataset as a formatted Excel (.xlsx) workbook.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportPptx = async () => {
    if (!hasData || report.pages.length === 0) return;
    setErrorMessage(null);
    setIsExporting(true);
    try {
      await exportReportPptx({
        report,
        activePageId: activePage.id,
        switchToPage: (pageId) => {
          setReport((prev) => ({ ...prev, activePageId: pageId }));
          setSelectedVisualId(null);
        },
        getCanvasElement: () => canvasGridRef.current,
        isDark,
        executiveBrief,
      });
    } catch {
      setErrorMessage('Could not export the report to PowerPoint (.pptx).');
    } finally {
      setIsExporting(false);
    }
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
      await exportCanvasPdf(
        canvasGridRef.current,
        activePage.name,
        isDark,
        executiveBrief,
        activeDatasetName
      );
    } catch {
      setErrorMessage('Could not export this page as a PDF.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExitSharedView = () => {
    setSharedView(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('share');
    window.history.replaceState({}, '', url.toString());
    loadReportFromStorage()
      .then((localDoc) => {
        lastHydratedReportRef.current = localDoc;
        setReport(localDoc);
        setSaveStatus('saved');
        setUndoHistory(EMPTY_UNDO_HISTORY);
        setSelectedVisualId(null);
      })
      .catch(() => {
        setReport(EMPTY_REPORT);
      });
  };

  const handleImportJson = async (file: File) => {
    setErrorMessage(null);
    try {
      const imported = await importReportJson(file);
      userMutatedBeforeHydrationRef.current = true;
      setReport(imported);
      setUndoHistory(EMPTY_UNDO_HISTORY);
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

  const handleAskDataQuestion = async (question: string) => {
    if (!hasData || activeColumns.length === 0) return;
    setAskDataLoading(true);
    setAskDataError(null);
    setAskDataExplanation(null);

    try {
      const plan = await askDataForVisual({
        question,
        datasetName: activeDatasetName,
        columns: activeColumns,
        measures: activeMeasures,
        filteredRows: filteredRowsList,
        totalRowCount: activeRows.length,
        filters: activePageFilters,
      });

      recordUndoPoint();
      const newVisual: VisualConfig = {
        ...plan.visualConfig,
        id: `vis_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      };

      const colMap = new Map(activeColumns.map((c) => [c.name, c]));
      const generatedFilters: ActiveFilter[] = plan.filters.map((flt, idx) => {
        const col = colMap.get(flt.field);
        const granularity: DateGranularity =
          col?.type === 'date' ? (plan.visualConfig.dateGranularity ?? 'month') : 'full';
        return {
          id: `flt_ask_${Date.now()}_${idx}`,
          sourceVisualId: `askdata:${newVisual.id}:${idx}`,
          pageId: activePage.id,
          isGlobal: false,
          field: flt.field,
          granularity,
          values: flt.values,
        };
      });

      setReport((prev) => ({
        ...prev,
        pages: prev.pages.map((p) =>
          p.id === activePage.id ? { ...p, visuals: [...p.visuals, newVisual] } : p
        ),
        filters: generatedFilters.length > 0 ? [...prev.filters, ...generatedFilters] : prev.filters,
      }));
      setSelectedVisualId(newVisual.id);
      setAskDataExplanation(plan.explanation);
    } catch (err) {
      setAskDataError(
        err instanceof Error ? err.message : 'Could not build a visual from that question.'
      );
    } finally {
      setAskDataLoading(false);
    }
  };

  const handleChangeColorScheme = (nextSchemeId: GlobalColorSchemeId) => {
    setColorSchemeId(nextSchemeId);
    const hasCustomPalettes = reportRef.current.pages.some((p) =>
      p.visuals.some((v) => v.colorPalette !== 'theme')
    );
    if (hasCustomPalettes) {
      recordUndoPoint();
      setReport((prev) => ({
        ...prev,
        pages: prev.pages.map((p) => ({
          ...p,
          visuals: p.visuals.map((v) =>
            v.colorPalette === 'theme' ? v : { ...v, colorPalette: 'theme' }
          ),
        })),
      }));
    }
  };

  const handleAnalystHistoryChange = (turns: AnalystHistoryTurn[]) => {
    setReport((prev) => ({
      ...prev,
      analystHistory: turns.slice(-40),
    }));
  };

  const commandPaletteItems = useMemo<CommandPaletteItem[]>(() => {
    const list: CommandPaletteItem[] = [];

    // Navigation
    list.push({
      id: 'nav-report',
      group: 'Navigation',
      label: 'Go to Report',
      description: 'Interactive dashboard canvas',
      keywords: 'dashboard canvas home charts',
      icon: <BarChart3 className="h-4 w-4" />,
      onSelect: () => setActiveTab('report'),
    });
    if (!isReadOnly) {
      list.push(
        {
          id: 'nav-data',
          group: 'Navigation',
          label: 'Go to Data',
          description: 'Grid preview, cleaning pipeline, and Data Health',
          keywords: 'table spreadsheet health clean',
          icon: <Database className="h-4 w-4" />,
          onSelect: () => setActiveTab('data'),
        },
        {
          id: 'nav-model',
          group: 'Navigation',
          label: 'Go to Model',
          description: 'Schema diagram, joins, calculated columns, and measures',
          keywords: 'schema er diagram relationship join formula',
          icon: <GitBranch className="h-4 w-4" />,
          onSelect: () => setActiveTab('model'),
        }
      );
    }
    list.push(
      {
        id: 'nav-goals',
        group: 'Navigation',
        label: 'Go to Goals',
        description: 'Metric targets and attainment tracking',
        keywords: 'kpi targets okr budget reference line',
        icon: <Target className="h-4 w-4" />,
        onSelect: () => setActiveTab('goals'),
      },
      {
        id: 'nav-insights',
        group: 'Navigation',
        label: 'Go to Insights',
        description: 'Automated trend summaries and anomalies',
        keywords: 'ai summary anomaly trends',
        icon: <Lightbulb className="h-4 w-4" />,
        onSelect: () => setActiveTab('insights'),
      }
    );

    // Quick actions
    if (hasData) {
      list.push({
        id: 'act-present',
        group: 'Actions',
        label: 'Start Presentation Mode',
        description: 'Full-screen slideshow with page cycling',
        keywords: 'present slideshow executive fullscreen tv',
        icon: <Play className="h-4 w-4" />,
        onSelect: () => {
          setActiveTab('report');
          setPresentationOpen(true);
        },
      });
    }
    if (!isReadOnly && hasData) {
      list.push(
        {
          id: 'act-add-visual',
          group: 'Actions',
          label: 'Add visual',
          description: 'Create a chart, KPI card, table, or slicer',
          keywords: 'new chart graph card kpi',
          icon: <Plus className="h-4 w-4" />,
          onSelect: () => {
            setActiveTab('report');
            setAddModalConfig({ open: true });
          },
        },
        {
          id: 'act-analyst',
          group: 'Actions',
          label: 'Open AI Business Analyst',
          description: 'Ask questions about your active dataset and goals',
          keywords: 'ai chat explain insights assistant',
          icon: <Sparkles className="h-4 w-4" />,
          onSelect: () => setAnalystDrawerOpen(true),
        },
        {
          id: 'act-templates',
          group: 'Actions',
          label: 'Generate dashboard from template',
          description: 'Auto-build a curated executive layout',
          keywords: 'template generator auto build',
          icon: <LayoutDashboard className="h-4 w-4" />,
          onSelect: () => setGeneratorModalOpen(true),
        },
        {
          id: 'act-autolayout',
          group: 'Actions',
          label: 'Auto-layout visuals',
          description: 'Snap all visuals on this page cleanly',
          keywords: 'align grid arrange snap',
          icon: <LayoutGrid className="h-4 w-4" />,
          onSelect: handleAutoLayout,
        }
      );
    }
    if (!isReadOnly && undoHistory.past.length > 0) {
      list.push({
        id: 'act-undo',
        group: 'Actions',
        label: 'Undo',
        shortcut: 'Ctrl+Z',
        icon: <Undo2 className="h-4 w-4" />,
        onSelect: handleUndo,
      });
    }
    if (!isReadOnly && undoHistory.future.length > 0) {
      list.push({
        id: 'act-redo',
        group: 'Actions',
        label: 'Redo',
        shortcut: 'Ctrl+Y',
        icon: <Redo2 className="h-4 w-4" />,
        onSelect: handleRedo,
      });
    }
    list.push(
      {
        id: 'act-theme',
        group: 'Actions',
        label: isDark ? 'Switch to light theme' : 'Switch to dark theme',
        keywords: 'dark light mode appearance',
        icon: isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />,
        onSelect: () => setIsDark((d) => !d),
      },
      {
        id: 'act-fields-sidebar',
        group: 'Actions',
        label: fieldsCollapsed ? 'Expand Fields sidebar' : 'Collapse Fields sidebar',
        keywords: 'panel hide show fields',
        icon: <PanelLeft className="h-4 w-4" />,
        onSelect: () => setFieldsCollapsed((prev) => !prev),
      }
    );
    if (!isReadOnly) {
      list.push(
        {
          id: 'act-settings-sidebar',
          group: 'Actions',
          label:
            selectedVisual || settingsDrawerOpen
              ? settingsCollapsed
                ? 'Expand Settings sidebar'
                : 'Hide Settings sidebar'
              : 'Show Visualizations & Number Format panel',
          keywords: 'panel hide show settings inspector visualizations format',
          icon: <PanelRight className="h-4 w-4" />,
          onSelect: () => {
            if (!selectedVisual && !settingsDrawerOpen) {
              setSettingsCollapsed(false);
              setSettingsDrawerOpen(true);
            } else if (!selectedVisual && settingsDrawerOpen) {
              setSettingsDrawerOpen(false);
            } else {
              setSettingsCollapsed((prev) => !prev);
            }
          },
        },
        {
          id: 'act-upload',
          group: 'Actions',
          label: 'Upload CSV or Excel file',
          keywords: 'import file data load',
          icon: <Upload className="h-4 w-4" />,
          onSelect: () => dataFileInputRef.current?.click(),
        },
        {
          id: 'act-paste',
          group: 'Actions',
          label: 'Paste raw CSV / TSV data',
          keywords: 'clipboard paste tsv csv excel sheets',
          icon: <ClipboardPaste className="h-4 w-4" />,
          onSelect: () => setPasteDataModalOpen(true),
        },
        {
          id: 'act-sample',
          group: 'Actions',
          label: 'Load sample dataset',
          keywords: 'demo example sales data',
          icon: <FileSpreadsheet className="h-4 w-4" />,
          onSelect: handleLoadSample,
        }
      );
    }
    if (hasData) {
      list.push(
        {
          id: 'act-export-pptx',
          group: 'Exports',
          label: 'Export slides (.pptx)',
          description: 'Includes Executive Brief cover slide',
          keywords: 'powerpoint deck presentation',
          icon: <Presentation className="h-4 w-4" />,
          onSelect: () => {
            setActiveTab('report');
            void handleExportPptx();
          },
        },
        {
          id: 'act-export-pdf',
          group: 'Exports',
          label: 'Export page as PDF',
          description: 'Includes Executive Brief cover page',
          keywords: 'pdf print document',
          icon: <Download className="h-4 w-4" />,
          onSelect: () => {
            setActiveTab('report');
            void handleExportPdf();
          },
        },
        {
          id: 'act-export-xlsx',
          group: 'Exports',
          label: 'Export formatted Excel (.xlsx)',
          keywords: 'excel spreadsheet workbook',
          icon: <FileSpreadsheet className="h-4 w-4" />,
          onSelect: () => void handleExportXlsx(),
        },
        {
          id: 'act-export-csv',
          group: 'Exports',
          label: 'Export filtered CSV (.csv)',
          keywords: 'csv raw data download',
          icon: <Download className="h-4 w-4" />,
          onSelect: handleExportCsv,
        }
      );
    }

    // Pages
    report.pages.forEach((p, idx) => {
      list.push({
        id: `page-${p.id}`,
        group: 'Pages',
        label: p.name,
        description: `Page ${idx + 1} · ${p.visuals.length} ${p.visuals.length === 1 ? 'visual' : 'visuals'}`,
        keywords: `page slide tab ${p.name}`,
        icon: <LayoutDashboard className="h-4 w-4" />,
        onSelect: () => {
          setReport((prev) => ({ ...prev, activePageId: p.id }));
          setActiveTab('report');
          setSelectedVisualId(null);
        },
      });
    });

    // Visuals across all pages
    report.pages.forEach((p) => {
      p.visuals.forEach((v) => {
        list.push({
          id: `visual-${p.id}-${v.id}`,
          group: 'Visuals',
          label: v.title,
          description: `${v.type} on ${p.name}`,
          keywords: `chart visual ${v.type} ${v.valueField ?? ''} ${v.categoryField ?? ''}`,
          icon: <BarChart3 className="h-4 w-4" />,
          onSelect: () => {
            setReport((prev) => ({ ...prev, activePageId: p.id }));
            setActiveTab('report');
            setSelectedVisualId(v.id);
            setFocusedVisual(v);
          },
        });
      });
    });

    // Fields quick-add
    if (!isReadOnly && hasData) {
      activeColumns.slice(0, 25).forEach((col) => {
        list.push({
          id: `field-${col.id}`,
          group: 'Fields (quick add)',
          label: col.name,
          description: `Add ${col.type} column to current page`,
          keywords: `column field add ${col.type}`,
          icon: <Plus className="h-3.5 w-3.5" />,
          onSelect: () => {
            setActiveTab('report');
            handleQuickAddField(col);
          },
        });
      });
    }

    return list;
  }, [
    isReadOnly,
    hasData,
    isDark,
    fieldsCollapsed,
    settingsCollapsed,
    undoHistory.past.length,
    undoHistory.future.length,
    report.pages,
    activeColumns,
  ]);

  return (
    <LanguageProvider>
    <RechartsThemeProvider
      schemeId={colorSchemeId}
      isDark={isDark}
      onChangeSchemeId={handleChangeColorScheme}
    >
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
        activeTab={isReadOnly && (activeTab === 'data' || activeTab === 'model') ? 'report' : activeTab}
        onTabChange={setActiveTab}
        hasData={hasData}
        hasVisuals={activePage.visuals.length > 0}
        hasFilteredRows={filteredRowCount > 0}
        isDark={isDark}
        isReadOnly={isReadOnly}
        isExporting={isExporting}
        saveStatus={isReadOnly ? 'idle' : saveStatus}
        canUndo={!isReadOnly && undoHistory.past.length > 0}
        canRedo={!isReadOnly && undoHistory.future.length > 0}
        zoomLevel={zoomLevel}
        authUserDisplayName={authUser?.displayName ?? null}
        onZoomChange={(nextZoom) => setZoomLevel(clampZoomLevel(nextZoom))}
        onToggleTheme={() => setIsDark((d) => !d)}
        onUploadDataClick={() => dataFileInputRef.current?.click()}
        onPasteDataClick={() => setPasteDataModalOpen(true)}
        onImportCsvExcelClick={() => appendFileInputRef.current?.click()}
        onLoadSampleClick={handleLoadSample}
        onOpenDataPreview={() => setDataPreviewOpen(true)}
        onOpenDashboardGenerator={hasData && !isReadOnly ? () => setGeneratorModalOpen(true) : undefined}
        onAddVisualClick={() => setAddModalConfig({ open: true })}
        onAutoLayout={handleAutoLayout}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onExportCsv={handleExportCsv}
        onExportXlsx={handleExportXlsx}
        onExportPptx={handleExportPptx}
        onExportPng={handleExportPng}
        onExportPdf={handleExportPdf}
        onExportMarkdown={handleExportMarkdown}
        onCopyMarkdown={handleCopyMarkdown}
        onExportJson={() => exportReportJson(report)}
        onImportJsonClick={() => jsonFileInputRef.current?.click()}
        onOpenWorkspaceClick={() => setWorkspaceModalOpen(true)}
        onOpenCommandPalette={() => setCommandPaletteOpen(true)}
        onOpenPresentationMode={() => {
          setActiveTab('report');
          setPresentationOpen(true);
        }}
        isSettingsPanelOpen={
          Boolean(selectedVisual && !settingsCollapsed) || settingsDrawerOpen
        }
        onToggleSettingsPanel={() => {
          if (selectedVisual) {
            if (settingsCollapsed) {
              setSettingsCollapsed(false);
            } else {
              setSelectedVisualId(null);
              setSettingsDrawerOpen(false);
            }
          } else {
            setSettingsCollapsed(false);
            setSettingsDrawerOpen((prev) => !prev);
          }
        }}
      />

      {sharedView && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-200 bg-indigo-50 px-4 py-2 text-xs text-indigo-900 dark:border-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-100"
        >
          <div className="flex items-center gap-2">
            <Lock className="h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-300" />
            <span>
              <strong>Shared read-only link</strong> — viewing{' '}
              <span className="font-medium">{sharedView.title}</span>
              {sharedView.label ? ` (${sharedView.label})` : ''}. Interactive filtering and exports remain enabled; edits are locked.
            </span>
          </div>
          <button
            type="button"
            onClick={handleExitSharedView}
            className="rounded-md border border-indigo-300 bg-white px-2.5 py-1 text-[11px] font-medium text-indigo-700 transition-colors hover:bg-indigo-100 dark:border-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-200 dark:hover:bg-indigo-900"
          >
            Exit shared view
          </button>
        </div>
      )}

      {importState && (
        <div
          role="status"
          aria-live="polite"
          className="border-b border-blue-200 bg-blue-50/90 px-4 py-2.5 dark:border-blue-900 dark:bg-blue-950/50"
        >
          <div className="mx-auto flex max-w-5xl flex-col gap-1.5">
            <div className="flex items-center justify-between gap-3 text-xs font-medium text-blue-900 dark:text-blue-100">
              <span className="truncate">
                Importing <span className="font-semibold">{importState.fileName}</span>
                {importState.progress.message ? ` — ${importState.progress.message}` : ''}
              </span>
              <span className="shrink-0 font-mono tabular-nums">
                {Math.round(importState.progress.percent)}%
              </span>
            </div>
            <div
              role="progressbar"
              aria-label={`Import progress for ${importState.fileName}`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(importState.progress.percent)}
              className="h-1.5 w-full overflow-hidden rounded-full bg-blue-200 dark:bg-blue-900"
            >
              <div
                className="h-full rounded-full bg-blue-600 transition-[width] duration-150 motion-reduce:transition-none dark:bg-blue-400"
                style={{
                  width: `${Math.max(4, Math.min(100, importState.progress.percent))}%`,
                }}
              />
            </div>
          </div>
        </div>
      )}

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
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
        <FieldsPanel
          datasetName={activeDatasetName}
          columns={activeColumns}
          measures={activeMeasures}
          rows={activeRows}
          rowCount={activeRows.length}
          columnFormats={report.columnFormats ?? {}}
          columnDescriptions={report.columnDescriptions ?? {}}
          isReadOnly={isReadOnly}
          isCollapsed={fieldsCollapsed}
          onToggleCollapse={() => setFieldsCollapsed((prev) => !prev)}
          onUpdateColumnDescription={handleUpdateColumnDescription}
          onQuickAddField={handleQuickAddField}
          onQuickAddMeasure={handleQuickAddMeasure}
          onUploadClick={() => dataFileInputRef.current?.click()}
          onLoadSample={handleLoadSample}
        />

        {!isReadOnly && activeTab === 'data' ? (
          <DataTab
            datasetName={activeDatasetName}
            columns={activeColumns}
            rows={activeRows}
            cleaningSteps={activeCleaningSteps}
            onApplyCleaningStep={handleApplyCleaningStep}
            onApplyCleaningStepsBatch={handleApplyCleaningStepsBatch}
            onMoveCleaningStep={handleMoveCleaningStep}
            onRemoveCleaningStep={handleRemoveCleaningStep}
            onClearCleaningSteps={handleClearCleaningSteps}
            onRenameColumn={handleRenameColumn}
            onChangeColumnType={handleChangeColumnType}
            onRemoveColumn={handleRemoveColumn}
            onReplaceValues={handleReplaceValues}
            onUploadClick={() => dataFileInputRef.current?.click()}
            onLoadSample={handleLoadSample}
            requestedView={dataTabRequestedView}
          />
        ) : !isReadOnly && activeTab === 'model' ? (
          <ModelTab
            datasets={modelDatasets}
            activePageId={activePage.id}
            relationships={activeRelationships}
            onAddRelationship={handleAddRelationship}
            onRemoveRelationship={handleRemoveRelationship}
            onSaveCalculatedColumn={handleSaveCalculatedColumn}
            onDeleteCalculatedColumn={handleDeleteCalculatedColumn}
            onSaveMeasure={handleSaveMeasure}
            onDeleteMeasure={handleDeleteMeasure}
            onExecuteJoin={handleExecuteJoin}
            onUploadClick={() => dataFileInputRef.current?.click()}
            onLoadSample={handleLoadSample}
          />
        ) : activeTab === 'goals' ? (
          <GoalsTab
            goals={report.metricGoals ?? []}
            columns={activeColumns}
            rows={filteredRowsList}
            measures={activeMeasures}
            columnFormats={report.columnFormats}
            isReadOnly={isReadOnly}
            onSaveGoal={handleSaveGoal}
            onDeleteGoal={handleDeleteGoal}
            onPinGoalAsGauge={handlePinGoalAsGauge}
          />
        ) : activeTab === 'insights' ? (
          <InsightsTab
            datasetName={activeDatasetName}
            columns={activeColumns}
            rows={filteredRowsList}
            totalRowsCount={activeRows.length}
            isFiltered={activePageFilters.length > 0}
            onAddVisualFromInsight={isReadOnly ? () => {} : handleAddVisual}
            onUploadClick={() => dataFileInputRef.current?.click()}
            onLoadSample={handleLoadSample}
          />
        ) : (
          <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
            {hasData && (
              <>
                <FilterBar
                  filters={activePageFilters}
                  columns={activeColumns}
                  rows={activeRows}
                  totalRows={activeRows.length}
                  filteredRowsCount={filteredRowCount}
                  snapshotsCount={(report.snapshots ?? []).length}
                  highlightOnClick={highlightOnClick}
                  onToggleFilterValue={(field, value) =>
                    handleToggleFilter(`filterbar:${field}`, field, 'full', value)
                  }
                  onApplyRelativeDateFilter={handleApplyRelativeDateFilter}
                  onApplyCustomDateRangeFilter={handleApplyCustomDateRangeFilter}
                  onApplyNumericRangeFilter={handleApplyNumericRangeFilter}
                  onRemoveFilterValue={handleRemoveFilterValue}
                  onToggleFilterGlobal={handleToggleFilterGlobal}
                  onToggleFilterExclude={handleToggleFilterExclude}
                  onToggleAllGlobal={handleToggleAllGlobal}
                  onToggleHighlightOnClick={
                    isReadOnly ? undefined : handleToggleHighlightOnClick
                  }
                  onClearAll={handleClearAllFilters}
                  onOpenSnapshots={() => setSnapshotsDrawerOpen(true)}
                  onRunTrendAnalysis={handleRunTrendAnalysis}
                />
                {!isReadOnly && (
                  <AskDataBar
                    columns={activeColumns}
                    isLoading={askDataLoading}
                    error={askDataError}
                    lastExplanation={askDataExplanation}
                    onSubmitQuestion={handleAskDataQuestion}
                    onDismissFeedback={() => {
                      setAskDataError(null);
                      setAskDataExplanation(null);
                    }}
                    onOpenAnalyst={() => setAnalystDrawerOpen(true)}
                  />
                )}
              </>
            )}

            {/* Center canvas + Right settings split */}
            <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
              <main
                className="scrollbar-thin min-w-0 flex-1 overflow-x-hidden overflow-y-auto p-3 sm:p-5"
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
                          onClick={() => setPasteDataModalOpen(true)}
                          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                        >
                          <ClipboardPaste className="h-4 w-4" />
                          Paste CSV / TSV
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
                ) : (
                  <>
                    <ReportHeaderBanner
                      reportTitle={report.reportTitle?.trim() || activeDatasetName || 'Untitled Report'}
                      reportSubtitle={report.reportSubtitle ?? ''}
                      pageName={activePage.name}
                      filteredRowsCount={filteredRowCount}
                      totalRowsCount={activeRows.length}
                      isReadOnly={isReadOnly}
                      onUpdateReportHeader={handleUpdateReportHeader}
                    />
                    <ExecutiveBriefBanner
                      datasetName={activeDatasetName}
                      columns={activeColumns}
                      rows={filteredRowsList}
                      goals={report.metricGoals ?? []}
                      columnFormats={report.columnFormats}
                      isReadOnly={isReadOnly}
                      onOpenAnalyst={() => setAnalystDrawerOpen(true)}
                      onOpenTemplates={() => setGeneratorModalOpen(true)}
                      onOpenHealth={() => {
                        setDataTabRequestedView({ view: 'health', nonce: Date.now() });
                        setActiveTab('data');
                      }}
                      onOpenGoals={() => setActiveTab('goals')}
                    />
                    {activePage.visuals.length === 0 ? (
                  <div className="flex h-full min-h-[340px] items-center justify-center">
                    <div className="max-w-lg rounded-xl border border-dashed border-slate-300 bg-white/80 p-7 text-center dark:border-slate-700 dark:bg-slate-900/60">
                      <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                        This page is empty
                      </h2>
                      <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                        {isReadOnly
                          ? 'No visuals were configured on this page.'
                          : 'Add a KPI card, chart, table, or slicer, click any field in the left panel, or apply a starter layout template.'}
                      </p>
                      {!isReadOnly && (
                        <>
                          <button
                            type="button"
                            onClick={() => setAddModalConfig({ open: true })}
                            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            Add visual
                          </button>
                          <div className="mt-5 border-t border-slate-200/80 pt-4 dark:border-slate-800">
                            <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                              Or start from a layout template
                            </p>
                            <div className="grid grid-cols-1 gap-2 text-left sm:grid-cols-3">
                              {PAGE_LAYOUT_TEMPLATES.filter((t) => t.id !== 'blank').map((tpl) => (
                                <button
                                  key={tpl.id}
                                  type="button"
                                  onClick={() => handleApplyTemplateToActivePage(tpl.id)}
                                  className="rounded-lg border border-slate-200 bg-white p-2.5 transition-colors hover:border-blue-400 hover:bg-blue-50/40 dark:border-slate-700 dark:bg-slate-800/70 dark:hover:border-blue-500 dark:hover:bg-blue-950/30"
                                >
                                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                                    {tpl.name}
                                  </div>
                                  <div className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-slate-500 dark:text-slate-400">
                                    {tpl.description}
                                  </div>
                                </button>
                              ))}
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                    ) : (
                  <div
                    style={
                      zoomScale !== 1 && gridHeight > 0
                        ? { height: `${Math.ceil(gridHeight * zoomScale)}px` }
                        : undefined
                    }
                    className="relative w-full"
                  >
                    <div
                      style={
                        zoomScale !== 1
                          ? {
                              width: `${(100 / zoomScale).toFixed(4)}%`,
                              transform: `scale(${zoomScale})`,
                              transformOrigin: 'top left',
                            }
                          : undefined
                      }
                    >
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
                            datasetKey={activeDatasetKey}
                            columns={activeColumns}
                            measures={activeMeasures}
                            rows={activeRows}
                            filters={activePageFilters}
                            columnFormats={report.columnFormats ?? {}}
                            metricGoals={report.metricGoals ?? []}
                            slicerVisualIds={slicerVisualIds}
                            isSelected={selectedVisualId === visual.id}
                            isDark={isDark}
                            isReadOnly={isReadOnly}
                            disableCountUp={isExporting}
                            highlightOnClick={highlightOnClick}
                            gridContainerWidth={gridWidth}
                            zoomScale={zoomScale}
                            onSelect={setSelectedVisualId}
                            onUpdate={handleUpdateVisual}
                            onMoveOrder={handleMoveVisualOrder}
                            onDuplicate={handleDuplicateVisual}
                            otherPages={report.pages
                              .filter((p) => p.id !== activePage.id)
                              .map((p) => ({ id: p.id, name: p.name }))}
                            onCopyToPage={handleCopyVisualToPage}
                            onMoveToPage={handleMoveVisualToPage}
                            onRemove={handleRemoveVisual}
                            onFocus={setFocusedVisual}
                            onInspectRows={setDrillVisual}
                            onExplainChart={isReadOnly ? undefined : handleExplainChart}
                            onToggleFilter={handleToggleFilter}
                            onSetFilterValues={handleSetVisualFilterValues}
                            onToggleFilterGlobal={handleToggleFilterGlobal}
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
                    </div>
                  </div>
                    )}
                  </>
                )}
              </main>

              {!isReadOnly && (selectedVisual !== null || settingsDrawerOpen) && (
                <>
                  {!settingsCollapsed && (
                    <div
                      aria-hidden="true"
                      onClick={() => {
                        setSettingsDrawerOpen(false);
                        setSelectedVisualId(null);
                      }}
                      className="fixed inset-0 z-30 bg-slate-950/25 lg:hidden"
                    />
                  )}
                  <SettingsPanel
                    selectedVisual={selectedVisual}
                    columns={activeColumns}
                    measures={activeMeasures}
                    columnFormats={report.columnFormats ?? {}}
                    isCollapsed={Boolean(selectedVisual) && settingsCollapsed}
                    onToggleCollapse={() => {
                      if (!selectedVisual) {
                        setSettingsDrawerOpen(false);
                      } else {
                        setSettingsCollapsed((prev) => !prev);
                      }
                    }}
                    onCloseDrawer={() => {
                      setSettingsDrawerOpen(false);
                      setSelectedVisualId(null);
                    }}
                    onUpdateColumnFormat={handleUpdateColumnFormat}
                    onUpdateVisual={handleUpdateVisual}
                    onApplySurfaceStyleToPage={handleApplySurfaceStyleToPage}
                    onQuickCreateVisual={(type) => {
                      setSettingsDrawerOpen(false);
                      handleQuickCreateVisual(type);
                    }}
                    onDuplicateVisual={handleDuplicateVisual}
                    onLogTrendSlope={handleLogTrendSlope}
                  />
                </>
              )}
            </div>

            {hasData && (
              <PageTabs
                pages={report.pages}
                activePageId={activePage.id}
                isReadOnly={isReadOnly}
                onSelectPage={(id) => {
                  setReport((prev) => ({ ...prev, activePageId: id }));
                  setSelectedVisualId(null);
                }}
                onAddPage={handleAddPage}
                onAddPageFromTemplate={handleAddPageFromTemplate}
                onDuplicatePage={handleDuplicatePage}
                onMovePage={handleMovePage}
                onRenamePage={handleRenamePage}
                onRemovePage={handleRemovePage}
              />
            )}
          </div>
        )}
      </div>

      {!isReadOnly && addModalConfig.open && hasData && (
        <AddVisualModal
          columns={activeColumns}
          measures={activeMeasures}
          initialType={addModalConfig.initialType}
          initialCategoryField={addModalConfig.initialCategoryField}
          initialValueField={addModalConfig.initialValueField}
          onClose={() => setAddModalConfig({ open: false })}
          onAdd={handleAddVisual}
        />
      )}

      {dataPreviewOpen && hasData && (
        <DataPreviewModal
          datasetName={activeDatasetName}
          columns={activeColumns}
          rows={activeRows}
          onClose={() => setDataPreviewOpen(false)}
          onCreateVisual={() => {
            setDataPreviewOpen(false);
            if (!isReadOnly) {
              setAddModalConfig({ open: true });
            }
          }}
        />
      )}

      {!isReadOnly && (
        <PasteDataModal
          isOpen={pasteDataModalOpen}
          hasExistingData={hasData}
          onClose={() => setPasteDataModalOpen(false)}
          onImportParsed={handleImportParsedDataset}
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

      <SnapshotsDrawer
        isOpen={snapshotsDrawerOpen}
        isReadOnly={isReadOnly}
        snapshots={report.snapshots ?? []}
        activeFilterCount={activePageFilters.length}
        activePageName={activePage.name}
        pageNameById={Object.fromEntries(report.pages.map((p) => [p.id, p.name]))}
        onClose={() => setSnapshotsDrawerOpen(false)}
        onCreateSnapshot={handleCreateSnapshot}
        onApplySnapshot={handleApplySnapshot}
        onRefreshSnapshot={handleRefreshSnapshot}
        onDeleteSnapshot={handleDeleteSnapshot}
      />

      <WorkspaceCloudModal
        isOpen={workspaceModalOpen}
        authUser={authUser}
        authToken={authToken}
        currentReportId={cloudReportId}
        currentReport={report}
        activeDatasetName={activeDatasetName}
        activeColumns={activeColumns}
        activeRows={activeRows}
        hasData={hasData}
        onClose={() => setWorkspaceModalOpen(false)}
        onAuthenticated={(user, token) => {
          setAuthUser(user);
          setAuthToken(token);
        }}
        onSignOut={() => {
          if (authToken) {
            void logoutSession(authToken);
          }
          setAuthUser(null);
          setAuthToken(null);
          setCloudReportId(null);
        }}
        onLoadedCloudReport={(reportId, doc) => {
          if (isReadOnly) return;
          userMutatedBeforeHydrationRef.current = true;
          setCloudReportId(reportId);
          setReport(doc);
          setUndoHistory(EMPTY_UNDO_HISTORY);
          setSelectedVisualId(null);
          setActiveTab('report');
          setWorkspaceModalOpen(false);
        }}
        onLoadedCloudDataset={(name, columns, rows) => {
          if (isReadOnly) return;
          userMutatedBeforeHydrationRef.current = true;
          const starterVisuals = buildStarterVisuals(columns);
          const pageId = `page_${Date.now()}`;
          setReport({
            version: 1,
            datasetName: name,
            columns,
            rows,
            pages: [{ id: pageId, name: 'Page 1', visuals: starterVisuals }],
            activePageId: pageId,
            filters: [],
            columnFormats: {},
            snapshots: [],
          });
          setCloudReportId(null);
          setUndoHistory(EMPTY_UNDO_HISTORY);
          setSelectedVisualId(starterVisuals[1]?.id ?? null);
          setActiveTab('report');
          setWorkspaceModalOpen(false);
        }}
        onLinkedReportIdChange={setCloudReportId}
      />

      <DashboardGeneratorModal
        open={generatorModalOpen}
        columns={activeColumns}
        rows={activeRows}
        measures={activeMeasures}
        onClose={() => setGeneratorModalOpen(false)}
        onGenerate={handleGenerateDashboard}
      />

      <AnalystDrawer
        open={analystDrawerOpen}
        datasetName={activeDatasetName}
        columns={activeColumns}
        measures={activeMeasures}
        goals={report.metricGoals ?? []}
        columnFormats={report.columnFormats}
        historyTurns={report.analystHistory ?? []}
        onHistoryChange={handleAnalystHistoryChange}
        filteredRows={filteredRowsList}
        totalRowCount={activeRows.length}
        filters={activePageFilters}
        pendingQuestion={analystPendingQuestion}
        onClose={() => setAnalystDrawerOpen(false)}
        onAddVisual={(visual) => {
          handleAddVisual(visual);
          setActiveTab('report');
        }}
      />

      {drillVisual && (
        <DrillThroughModal
          visual={drillVisual}
          columns={activeColumns}
          rows={filteredRowsList}
          onClose={() => setDrillVisual(null)}
        />
      )}

      {activeFocusedVisual && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs md:p-8"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setFocusedVisual(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Focus mode: ${activeFocusedVisual.title}`}
            className="flex max-h-full w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3 dark:border-slate-800">
              <div className="min-w-0">
                <h2 className="font-display truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {activeFocusedVisual.title}
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Focus mode · Press Esc to exit
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFocusedVisual(null)}
                aria-label="Exit focus mode"
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100"
              >
                <span className="inline-flex items-center gap-1">
                  <X className="h-3.5 w-3.5" />
                  Close
                </span>
              </button>
            </div>
            <div className="flex-1 overflow-auto p-4">
              <VisualCard
                visual={{
                  ...activeFocusedVisual,
                  colSpan: 12,
                  height: Math.max(460, Math.min(640, (typeof window !== 'undefined' ? window.innerHeight : 800) - 220)),
                }}
                datasetKey={activeDatasetKey}
                columns={activeColumns}
                measures={activeMeasures}
                rows={activeRows}
                filters={activePageFilters}
                columnFormats={report.columnFormats ?? {}}
                metricGoals={report.metricGoals ?? []}
                slicerVisualIds={slicerVisualIds}
                isSelected={false}
                isDark={isDark}
                isReadOnly={isReadOnly}
                isFocused
                highlightOnClick={highlightOnClick}
                gridContainerWidth={Math.min(1100, (typeof window !== 'undefined' ? window.innerWidth : 1200) - 96)}
                zoomScale={1}
                onSelect={() => {}}
                onUpdate={handleUpdateVisual}
                onRemove={handleRemoveVisual}
                onInspectRows={setDrillVisual}
                onExplainChart={isReadOnly ? undefined : handleExplainChart}
                onToggleFilter={handleToggleFilter}
                onSetFilterValues={handleSetVisualFilterValues}
                onToggleFilterGlobal={handleToggleFilterGlobal}
                onClearVisualFilter={handleClearVisualFilter}
                onDragStartCard={() => {}}
                onDropOnCard={() => {}}
                isDragTarget={false}
                onDragEnterCard={() => {}}
              />
            </div>
          </div>
        </div>
      )}

      <PresentationMode
        open={presentationOpen}
        reportTitle={report.reportTitle?.trim() || activeDatasetName || 'Mini BI Report'}
        pages={report.pages}
        activePageId={activePage.id}
        datasetKey={activeDatasetKey}
        columns={activeColumns}
        measures={activeMeasures}
        rows={activeRows}
        filters={activePageFilters}
        columnFormats={report.columnFormats ?? {}}
        metricGoals={report.metricGoals ?? []}
        slicerVisualIds={slicerVisualIds}
        executiveBrief={executiveBrief}
        highlightOnClick={highlightOnClick}
        isDark={isDark}
        isReadOnly={isReadOnly}
        onSelectPage={(id) => {
          setReport((prev) => ({ ...prev, activePageId: id }));
          setSelectedVisualId(null);
        }}
        onUpdatePageSpeakerNotes={handleUpdatePageSpeakerNotes}
        onToggleFilter={handleToggleFilter}
        onClearVisualFilter={handleClearVisualFilter}
        onClearAllFilters={handleClearAllFilters}
        onClose={() => setPresentationOpen(false)}
      />

      <CommandPaletteModal
        open={commandPaletteOpen}
        items={commandPaletteItems}
        onClose={() => setCommandPaletteOpen(false)}
      />
    </div>
    </RechartsThemeProvider>
    </LanguageProvider>
  );
}
