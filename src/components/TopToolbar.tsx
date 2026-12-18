import {
  BarChart3,
  Check,
  ChevronDown,
  Cloud,
  Database,
  Download,
  Eye,
  FileJson,
  FilePlus,
  FileSpreadsheet,
  FolderOpen,
  GitBranch,
  Image as ImageIcon,
  LayoutDashboard,
  LayoutGrid,
  Lightbulb,
  Loader2,
  Moon,
  Palette,
  Plus,
  Presentation,
  Redo2,
  Sun,
  Target,
  Undo2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useRechartsTheme } from '../context/RechartsThemeContext';
import { GLOBAL_COLOR_SCHEMES } from '../utils/palettes';

export type SaveStatus = 'idle' | 'saving' | 'saved';

export const MIN_ZOOM_LEVEL = 50;
export const MAX_ZOOM_LEVEL = 125;
export const ZOOM_STEP = 5;

interface TopToolbarProps {
  activeTab: 'report' | 'data' | 'model' | 'goals' | 'insights';
  onTabChange: (tab: 'report' | 'data' | 'model' | 'goals' | 'insights') => void;
  hasData: boolean;
  hasVisuals?: boolean;
  hasFilteredRows: boolean;
  isDark: boolean;
  isReadOnly?: boolean;
  isExporting: boolean;
  saveStatus?: SaveStatus;
  canUndo?: boolean;
  canRedo?: boolean;
  zoomLevel?: number;
  authUserDisplayName?: string | null;
  onZoomChange?: (zoom: number) => void;
  onToggleTheme: () => void;
  onUploadDataClick: () => void;
  onImportCsvExcelClick: () => void;
  onLoadSampleClick: () => void;
  onOpenDataPreview: () => void;
  onOpenDashboardGenerator?: () => void;
  onAddVisualClick: () => void;
  onAutoLayout?: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
  onExportCsv: () => void;
  onExportXlsx?: () => void;
  onExportPptx?: () => void;
  onExportPng: () => void;
  onExportPdf: () => void;
  onExportJson: () => void;
  onImportJsonClick: () => void;
  onOpenWorkspaceClick?: () => void;
}

export function TopToolbar({
  activeTab,
  onTabChange,
  hasData,
  hasVisuals = false,
  hasFilteredRows,
  isDark,
  isReadOnly = false,
  isExporting,
  saveStatus = 'idle',
  canUndo = false,
  canRedo = false,
  zoomLevel = 100,
  authUserDisplayName = null,
  onZoomChange,
  onToggleTheme,
  onUploadDataClick,
  onImportCsvExcelClick,
  onLoadSampleClick,
  onOpenDataPreview,
  onOpenDashboardGenerator,
  onAddVisualClick,
  onAutoLayout,
  onUndo,
  onRedo,
  onExportCsv,
  onExportXlsx,
  onExportPptx,
  onExportPng,
  onExportPdf,
  onExportJson,
  onImportJsonClick,
  onOpenWorkspaceClick,
}: TopToolbarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [paletteMenuOpen, setPaletteMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const paletteMenuRef = useRef<HTMLDivElement>(null);
  const { schemeId, scheme, setSchemeId } = useRechartsTheme();

  useEffect(() => {
    if (!menuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleClickOutside);
    return () => window.removeEventListener('mousedown', handleClickOutside);
  }, [menuOpen]);

  useEffect(() => {
    if (!paletteMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (paletteMenuRef.current && !paletteMenuRef.current.contains(e.target as Node)) {
        setPaletteMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPaletteMenuOpen(false);
    };
    window.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [paletteMenuOpen]);

  return (
    <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900">
      {/* Left: Brand + View tabs */}
      <div className="flex items-center gap-4">
        <div className="flex shrink-0 items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-md bg-blue-600 text-white">
            <BarChart3 className="h-4 w-4" aria-hidden="true" />
          </div>
          <span className="font-display text-base font-bold tracking-tight whitespace-nowrap text-slate-900 dark:text-slate-100">
            Mini BI
          </span>
        </div>

        <div
          role="tablist"
          aria-label="Workspace view"
          className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'report'}
            onClick={() => onTabChange('report')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
              activeTab === 'report'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <LayoutDashboard className="h-3.5 w-3.5" />
            Report
          </button>
          {!isReadOnly && (
            <>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'data'}
                onClick={() => onTabChange('data')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                  activeTab === 'data'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <Database className="h-3.5 w-3.5" />
                Data
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'model'}
                onClick={() => onTabChange('model')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                  activeTab === 'model'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <GitBranch className="h-3.5 w-3.5" />
                Model
              </button>
            </>
          )}
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'goals'}
            onClick={() => onTabChange('goals')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
              activeTab === 'goals'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <Target className="h-3.5 w-3.5" />
            Goals
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'insights'}
            onClick={() => onTabChange('insights')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
              activeTab === 'insights'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <Lightbulb className="h-3.5 w-3.5" />
            Insights
          </button>
        </div>

        {saveStatus !== 'idle' && (
          <div
            role="status"
            aria-live="polite"
            className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400"
          >
            {saveStatus === 'saving' ? (
              <>
                <Loader2
                  className="h-3.5 w-3.5 animate-spin text-slate-400 motion-reduce:animate-none dark:text-slate-500"
                  aria-hidden="true"
                />
                <span>Saving...</span>
              </>
            ) : (
              <>
                <Check
                  className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400"
                  aria-hidden="true"
                />
                <span>Saved</span>
              </>
            )}
          </div>
        )}
      </div>

      {/* Right: Actions */}
      <div className="flex flex-wrap items-center gap-2">
        {!isReadOnly && (
          <>
            <button
              type="button"
              onClick={onUploadDataClick}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium whitespace-nowrap text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Upload className="h-3.5 w-3.5" />
              Upload file
            </button>

            <button
              type="button"
              onClick={onImportCsvExcelClick}
              title="Import a CSV or Excel file and append it as a new page in the dashboard"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium whitespace-nowrap text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <FilePlus className="h-3.5 w-3.5" />
              Import CSV/Excel
            </button>

            <button
              type="button"
              onClick={onLoadSampleClick}
              className="hidden shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium whitespace-nowrap text-slate-700 transition-colors hover:bg-slate-50 md:inline-flex dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Load sample data
            </button>
          </>
        )}

        {hasData && (
          <button
            type="button"
            onClick={onOpenDataPreview}
            title="Preview the first 10 rows of the current dataset"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium whitespace-nowrap text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Eye className="h-3.5 w-3.5" />
            Data Preview
          </button>
        )}

        {!isReadOnly && hasData && (onUndo || onRedo) && (
          <div className="inline-flex items-center gap-1">
            {onUndo && (
              <button
                type="button"
                onClick={onUndo}
                disabled={!canUndo}
                title={canUndo ? 'Undo last change (Ctrl+Z)' : 'Nothing to undo'}
                aria-label="Undo (Ctrl+Z)"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                Undo
              </button>
            )}
            {onRedo && (
              <button
                type="button"
                onClick={onRedo}
                disabled={!canRedo}
                title={canRedo ? 'Redo last undone change (Ctrl+Y)' : 'Nothing to redo'}
                aria-label="Redo (Ctrl+Y)"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
                Redo
              </button>
            )}
          </div>
        )}

        {hasData && activeTab === 'report' && (
          <>
            {!isReadOnly && onAutoLayout && (
              <button
                type="button"
                onClick={onAutoLayout}
                disabled={!hasVisuals}
                title={
                  hasVisuals
                    ? 'Rearrange all visuals on this page to optimize space and minimize empty grid gaps'
                    : 'Add at least one visual to run auto-layout'
                }
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium whitespace-nowrap text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                Auto-layout
              </button>
            )}
            {onZoomChange && (
              <div
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 dark:border-slate-700 dark:bg-slate-800"
                title="Adjust dashboard grid zoom level"
              >
                <button
                  type="button"
                  onClick={() =>
                    onZoomChange(Math.max(MIN_ZOOM_LEVEL, zoomLevel - ZOOM_STEP * 2))
                  }
                  disabled={zoomLevel <= MIN_ZOOM_LEVEL}
                  aria-label="Zoom out dashboard grid"
                  title="Zoom out"
                  className="rounded p-0.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-100"
                >
                  <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <input
                  type="range"
                  min={MIN_ZOOM_LEVEL}
                  max={MAX_ZOOM_LEVEL}
                  step={ZOOM_STEP}
                  value={zoomLevel}
                  onChange={(e) => onZoomChange(Number(e.target.value))}
                  aria-label="Dashboard zoom level"
                  aria-valuetext={`${zoomLevel}%`}
                  className="h-1.5 w-16 cursor-pointer accent-blue-600 sm:w-20"
                />
                <button
                  type="button"
                  onClick={() =>
                    onZoomChange(Math.min(MAX_ZOOM_LEVEL, zoomLevel + ZOOM_STEP * 2))
                  }
                  disabled={zoomLevel >= MAX_ZOOM_LEVEL}
                  aria-label="Zoom in dashboard grid"
                  title="Zoom in"
                  className="rounded p-0.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-100"
                >
                  <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onZoomChange(100)}
                  disabled={zoomLevel === 100}
                  title={zoomLevel === 100 ? 'Zoom: 100%' : 'Reset zoom to 100%'}
                  aria-label={`Zoom ${zoomLevel}%, click to reset to 100%`}
                  className="w-9 rounded py-0.5 text-right font-mono text-[11px] font-medium text-slate-700 tabular-nums transition-colors hover:bg-slate-100 disabled:cursor-default disabled:hover:bg-transparent dark:text-slate-200 dark:hover:bg-slate-700 dark:disabled:hover:bg-transparent"
                >
                  {zoomLevel}%
                </button>
              </div>
            )}
            {!isReadOnly && onOpenDashboardGenerator && (
              <button
                type="button"
                onClick={onOpenDashboardGenerator}
                title="Generate a complete dashboard from a business template"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium whitespace-nowrap text-blue-700 transition-colors hover:bg-blue-100 dark:border-blue-900/70 dark:bg-blue-950/50 dark:text-blue-300 dark:hover:bg-blue-900/60"
              >
                <LayoutDashboard className="h-3.5 w-3.5" />
                Templates
              </button>
            )}
            {!isReadOnly && (
              <button
                type="button"
                onClick={onAddVisualClick}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium whitespace-nowrap text-white transition-colors hover:bg-blue-700"
              >
                <Plus className="h-3.5 w-3.5" />
                Add visual
              </button>
            )}
          </>
        )}

        {hasData && (
          <button
            type="button"
            onClick={onExportCsv}
            disabled={!hasFilteredRows}
            title={
              hasFilteredRows
                ? 'Download currently filtered rows as a CSV file'
                : 'No filtered rows available to export'
            }
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium whitespace-nowrap text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Download className="h-3.5 w-3.5" />
            Export to CSV
          </button>
        )}

        {/* Export / Report file menu */}
        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            disabled={isExporting}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium whitespace-nowrap text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{isExporting ? 'Exporting…' : 'Export'}</span>
            <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
          </button>

          {menuOpen && (
            <div
              role="menu"
              className="absolute right-0 z-40 mt-1.5 w-56 rounded-lg border border-slate-200 bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-slate-900"
            >
              {hasData && onExportXlsx && (
                <button
                  type="button"
                  role="menuitem"
                  disabled={!hasFilteredRows}
                  onClick={() => {
                    setMenuOpen(false);
                    onExportXlsx();
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  Export formatted Excel (.xlsx)
                </button>
              )}

              {hasData && activeTab === 'report' && onExportPptx && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onExportPptx();
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Presentation className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                  Export slides (.pptx)
                </button>
              )}

              {hasData && activeTab === 'report' && (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onExportPng();
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <ImageIcon className="h-3.5 w-3.5 text-slate-400" />
                    Export page as PNG
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onExportPdf();
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Download className="h-3.5 w-3.5 text-slate-400" />
                    Export page as PDF
                  </button>
                  <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                </>
              )}

              {hasData && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onExportJson();
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <FileJson className="h-3.5 w-3.5 text-slate-400" />
                  Export report (.json)
                </button>
              )}

              {!isReadOnly && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onImportJsonClick();
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <FolderOpen className="h-3.5 w-3.5 text-slate-400" />
                  Import report (.json)
                </button>
              )}
            </div>
          )}
        </div>

        {onOpenWorkspaceClick && !isReadOnly && (
          <button
            type="button"
            onClick={onOpenWorkspaceClick}
            title="Cloud workspace (SQLite), authentication, and shareable links"
            className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap transition-colors ${
              authUserDisplayName
                ? 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-200'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="max-w-[110px] truncate">
              {authUserDisplayName ? authUserDisplayName : 'Cloud & Share'}
            </span>
          </button>
        )}

        {/* Global Color Palette Selector */}
        <div className="relative" ref={paletteMenuRef}>
          <button
            type="button"
            onClick={() => setPaletteMenuOpen((prev) => !prev)}
            aria-expanded={paletteMenuOpen}
            aria-haspopup="menu"
            aria-label={`Color palette: ${scheme.label}`}
            title="Switch global Recharts color palette"
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium whitespace-nowrap text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Palette className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
            <span className="hidden sm:inline">{scheme.label}</span>
            <ChevronDown className="h-3 w-3 text-slate-400" aria-hidden="true" />
          </button>

          {paletteMenuOpen && (
            <div
              role="menu"
              aria-label="Color palette"
              className="absolute right-0 z-40 mt-1.5 w-56 rounded-lg border border-slate-200 bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-slate-900"
            >
              <div className="border-b border-slate-100 px-3 py-1.5 text-[10px] font-semibold tracking-wider text-slate-400 uppercase dark:border-slate-800 dark:text-slate-500">
                Color Palette
              </div>
              {GLOBAL_COLOR_SCHEMES.map((option) => {
                const isSelected = option.id === schemeId;
                const swatchColors = isDark && option.darkColors ? option.darkColors : option.colors;
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={isSelected}
                    onClick={() => {
                      setSchemeId(option.id);
                      setPaletteMenuOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors ${
                      isSelected
                        ? 'bg-blue-50/70 font-medium text-blue-700 dark:bg-blue-950/50 dark:text-blue-200'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate">{option.label}</span>
                        {isSelected && (
                          <Check className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                        )}
                      </div>
                      <p className="truncate text-[10px] font-normal text-slate-500 dark:text-slate-400">
                        {option.description}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-0.5" aria-hidden="true">
                      {swatchColors.slice(0, 4).map((hex) => (
                        <span
                          key={hex}
                          className="h-3 w-3 rounded-xs border border-black/10 dark:border-white/10"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
          title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-slate-100"
        >
          {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
      </div>
    </header>
  );
}
