import {
  BarChart3,
  Check,
  ChevronDown,
  ClipboardPaste,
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
  Play,
  Plus,
  Presentation,
  Redo2,
  Search,
  SlidersHorizontal,
  Sun,
  Target,
  Undo2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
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
  onPasteDataClick?: () => void;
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
  onExportMarkdown?: () => void;
  onCopyMarkdown?: () => void;
  onExportJson: () => void;
  onImportJsonClick: () => void;
  onOpenWorkspaceClick?: () => void;
  onOpenCommandPalette?: () => void;
  onOpenPresentationMode?: () => void;
  isSettingsPanelOpen?: boolean;
  onToggleSettingsPanel?: () => void;
}

type OpenMenu = 'data' | 'layout' | 'export' | 'palette' | null;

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
  onPasteDataClick,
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
  onExportMarkdown,
  onCopyMarkdown,
  onExportJson,
  onImportJsonClick,
  onOpenWorkspaceClick,
  onOpenCommandPalette,
  onOpenPresentationMode,
  isSettingsPanelOpen = false,
  onToggleSettingsPanel,
}: TopToolbarProps) {
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const dataMenuRef = useRef<HTMLDivElement>(null);
  const layoutMenuRef = useRef<HTMLDivElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const paletteMenuRef = useRef<HTMLDivElement>(null);
  const { schemeId, scheme, setSchemeId } = useRechartsTheme();
  const { lang, setLang, t } = useLanguage();

  useEffect(() => {
    if (!openMenu) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        openMenu === 'data' &&
        dataMenuRef.current &&
        !dataMenuRef.current.contains(target)
      ) {
        setOpenMenu(null);
      } else if (
        openMenu === 'layout' &&
        layoutMenuRef.current &&
        !layoutMenuRef.current.contains(target)
      ) {
        setOpenMenu(null);
      } else if (
        openMenu === 'export' &&
        exportMenuRef.current &&
        !exportMenuRef.current.contains(target)
      ) {
        setOpenMenu(null);
      } else if (
        openMenu === 'palette' &&
        paletteMenuRef.current &&
        !paletteMenuRef.current.contains(target)
      ) {
        setOpenMenu(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    window.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenu]);

  const showDataMenu = !isReadOnly || hasData;
  const showLayoutMenu =
    hasData && activeTab === 'report' && ((!isReadOnly && Boolean(onAutoLayout)) || Boolean(onZoomChange));

  return (
    <header className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-slate-200 bg-white px-3 py-2 sm:px-4 dark:border-slate-800 dark:bg-slate-900">
      {/* Left: Brand + View tabs */}
      <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-3">
        <div className="flex shrink-0 items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-md bg-blue-600 text-white shadow-xs">
            <BarChart3 className="h-4 w-4" aria-hidden="true" />
          </div>
          <span className="font-display text-sm font-bold tracking-tight whitespace-nowrap text-slate-900 sm:text-base dark:text-slate-100">
            Mini BI
          </span>
        </div>

        <div
          role="tablist"
          aria-label={t('Workspace view', 'İş sahəsi görünüşü')}
          className="flex flex-wrap items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'report'}
            onClick={() => onTabChange('report')}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium whitespace-nowrap transition-colors sm:px-2.5 ${
              activeTab === 'report'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <LayoutDashboard className="h-3.5 w-3.5" />
            <span>{t('Report', 'Hesabat')}</span>
          </button>
          {!isReadOnly && (
            <>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'data'}
                onClick={() => onTabChange('data')}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium whitespace-nowrap transition-colors sm:px-2.5 ${
                  activeTab === 'data'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <Database className="h-3.5 w-3.5" />
                <span>{t('Data', 'Məlumat')}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'model'}
                onClick={() => onTabChange('model')}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium whitespace-nowrap transition-colors sm:px-2.5 ${
                  activeTab === 'model'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <GitBranch className="h-3.5 w-3.5" />
                <span>{t('Model', 'Model')}</span>
              </button>
            </>
          )}
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'goals'}
            onClick={() => onTabChange('goals')}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium whitespace-nowrap transition-colors sm:px-2.5 ${
              activeTab === 'goals'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <Target className="h-3.5 w-3.5" />
            <span>{t('Goals', 'Hədəflər')}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'insights'}
            onClick={() => onTabChange('insights')}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium whitespace-nowrap transition-colors sm:px-2.5 ${
              activeTab === 'insights'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <Lightbulb className="h-3.5 w-3.5" />
            <span>{t('Insights', 'Məsləhətlər')}</span>
          </button>
        </div>

        {saveStatus !== 'idle' && (
          <div
            role="status"
            aria-live="polite"
            className="hidden shrink-0 items-center gap-1 text-xs whitespace-nowrap text-slate-500 xl:inline-flex dark:text-slate-400"
          >
            {saveStatus === 'saving' ? (
              <>
                <Loader2
                  className="h-3.5 w-3.5 animate-spin text-slate-400 motion-reduce:animate-none dark:text-slate-500"
                  aria-hidden="true"
                />
                <span>{t('Saving...', 'Saxlanılır...')}</span>
              </>
            ) : (
              <>
                <Check
                  className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400"
                  aria-hidden="true"
                />
                <span>{t('Saved', 'Saxlandı')}</span>
              </>
            )}
          </div>
        )}
      </div>

      {/* Right: Streamlined grouped controls */}
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        {/* Quick command palette trigger */}
        {onOpenCommandPalette && (
          <button
            type="button"
            onClick={onOpenCommandPalette}
            title={t('Command palette (Ctrl/Cmd+K)', 'Əmr paneli (Ctrl/Cmd+K)')}
            aria-label={t('Open command palette', 'Əmr panelini aç')}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium whitespace-nowrap text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-100"
          >
            <Search className="h-3.5 w-3.5" aria-hidden="true" />
            <kbd className="hidden rounded bg-slate-100 px-1 py-0.5 font-mono text-[10px] font-semibold text-slate-500 xl:inline dark:bg-slate-700/80 dark:text-slate-300">
              ⌘K
            </kbd>
          </button>
        )}

        {/* Presentation mode button */}
        {hasData && activeTab === 'report' && onOpenPresentationMode && (
          <button
            type="button"
            onClick={onOpenPresentationMode}
            title={`${t('Start full-screen presentation mode', 'Tam ekran təqdimat rejimini başlat')} (Alt+P, F5)`}
            aria-label={`${t('Start full-screen presentation mode', 'Tam ekran təqdimat rejimini başlat')} (Alt+P, F5)`}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium whitespace-nowrap text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Play className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <span className="hidden sm:inline">{t('Present', 'Təqdimat')}</span>
            <kbd className="hidden rounded bg-slate-100 px-1 py-0.5 font-mono text-[10px] font-semibold text-slate-500 xl:inline dark:bg-slate-700/80 dark:text-slate-300">
              Alt+P
            </kbd>
          </button>
        )}

        {/* Data dropdown */}
        {showDataMenu && (
          <div className="relative" ref={dataMenuRef}>
            <button
              type="button"
              onClick={() => setOpenMenu((prev) => (prev === 'data' ? null : 'data'))}
              aria-expanded={openMenu === 'data'}
              aria-haspopup="menu"
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium whitespace-nowrap text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{t('Data', 'Məlumat')}</span>
              <ChevronDown className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            </button>

            {openMenu === 'data' && (
              <div
                role="menu"
                className="absolute right-0 z-40 mt-1.5 w-56 rounded-lg border border-slate-200 bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-slate-900"
              >
                {!isReadOnly && (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOpenMenu(null);
                        onUploadDataClick();
                      }}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <Upload className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                      {t('Upload file', 'Fayl yüklə')}
                    </button>
                    {onPasteDataClick && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setOpenMenu(null);
                          onPasteDataClick();
                        }}
                        className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <ClipboardPaste className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                        {t('Paste CSV / TSV data', 'CSV / TSV mətni yapışdır')}
                      </button>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOpenMenu(null);
                        onImportCsvExcelClick();
                      }}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <FilePlus className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                      {t('Import CSV/Excel as page', 'CSV/Excel yeni səhifə kimi')}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOpenMenu(null);
                        onLoadSampleClick();
                      }}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      {t('Load sample data', 'Nümunə məlumat yüklə')}
                    </button>
                  </>
                )}
                {hasData && (
                  <>
                    {!isReadOnly && <div className="my-1 border-t border-slate-100 dark:border-slate-800" />}
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOpenMenu(null);
                        onOpenDataPreview();
                      }}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <Eye className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                      {t('Data preview (first 10 rows)', 'Məlumat önizləməsi (10 sətir)')}
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {/* Compact Undo / Redo icon buttons */}
        {!isReadOnly && hasData && (onUndo || onRedo) && (
          <div className="inline-flex items-center overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800">
            {onUndo && (
              <button
                type="button"
                onClick={onUndo}
                disabled={!canUndo}
                title={canUndo ? t('Undo last change (Ctrl+Z)', 'Son dəyişikliyi geri al (Ctrl+Z)') : t('Nothing to undo', 'Geri qaytarılacaq heç nə yoxdur')}
                aria-label="Undo (Ctrl+Z)"
                className="flex h-8 w-8 items-center justify-center text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-slate-100"
              >
                <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
            {onRedo && (
              <button
                type="button"
                onClick={onRedo}
                disabled={!canRedo}
                title={canRedo ? t('Redo last undone change (Ctrl+Y)', 'Geri alınanı təkrarla (Ctrl+Y)') : t('Nothing to redo', 'Təkrarlanacaq heç nə yoxdur')}
                aria-label="Redo (Ctrl+Y)"
                className="flex h-8 w-8 items-center justify-center border-l border-slate-200 text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-slate-100"
              >
                <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        {/* Layout dropdown (Auto-layout + Zoom) */}
        {showLayoutMenu && (
          <div className="relative" ref={layoutMenuRef}>
            <button
              type="button"
              onClick={() => setOpenMenu((prev) => (prev === 'layout' ? null : 'layout'))}
              aria-expanded={openMenu === 'layout'}
              aria-haspopup="menu"
              title={t('Canvas layout and zoom', 'Səhifə düzülüşü və miqyas')}
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium whitespace-nowrap text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden md:inline">{t('Layout', 'Düzülüş')}</span>
              {zoomLevel !== 100 && (
                <span className="font-mono text-[10px] text-blue-600 tabular-nums dark:text-blue-400">
                  {zoomLevel}%
                </span>
              )}
              <ChevronDown className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            </button>

            {openMenu === 'layout' && (
              <div
                role="menu"
                className="absolute right-0 z-40 mt-1.5 w-60 rounded-lg border border-slate-200 bg-white p-2 shadow-lg dark:border-slate-700 dark:bg-slate-900"
              >
                {!isReadOnly && onAutoLayout && (
                  <button
                    type="button"
                    role="menuitem"
                    disabled={!hasVisuals}
                    onClick={() => {
                      setOpenMenu(null);
                      onAutoLayout();
                    }}
                    className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <LayoutGrid className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                    <span>{t('Auto-layout visuals', 'Vizual elementləri düz')}</span>
                  </button>
                )}

                {!isReadOnly && hasData && onToggleSettingsPanel && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpenMenu(null);
                      onToggleSettingsPanel();
                    }}
                    className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <LayoutDashboard className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                    <span>
                      {isSettingsPanelOpen
                        ? t('Hide visualizations & format panel', 'Vizual və format panelini gizlət')
                        : t('Visualizations & number format', 'Vizuallar və rəqəm formatı')}
                    </span>
                  </button>
                )}

                {onZoomChange && (
                  <div className="mt-1 border-t border-slate-100 px-2 pt-2.5 pb-1 dark:border-slate-800">
                    <div className="mb-1.5 flex items-center justify-between text-[11px]">
                      <span className="font-medium text-slate-600 dark:text-slate-300">
                        {t('Canvas zoom', 'Miqyas')}
                      </span>
                      <button
                        type="button"
                        onClick={() => onZoomChange(100)}
                        disabled={zoomLevel === 100}
                        className="font-mono text-[11px] font-medium text-blue-600 tabular-nums hover:underline disabled:text-slate-400 disabled:no-underline dark:text-blue-400"
                      >
                        {zoomLevel}%
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          onZoomChange(Math.max(MIN_ZOOM_LEVEL, zoomLevel - ZOOM_STEP * 2))
                        }
                        disabled={zoomLevel <= MIN_ZOOM_LEVEL}
                        aria-label="Zoom out dashboard grid"
                        className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-40 dark:text-slate-400 dark:hover:bg-slate-800"
                      >
                        <ZoomOut className="h-3.5 w-3.5" />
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
                        className="h-1.5 flex-1 cursor-pointer accent-blue-600"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          onZoomChange(Math.min(MAX_ZOOM_LEVEL, zoomLevel + ZOOM_STEP * 2))
                        }
                        disabled={zoomLevel >= MAX_ZOOM_LEVEL}
                        aria-label="Zoom in dashboard grid"
                        className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-40 dark:text-slate-400 dark:hover:bg-slate-800"
                      >
                        <ZoomIn className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Templates button */}
        {hasData && activeTab === 'report' && !isReadOnly && onOpenDashboardGenerator && (
          <button
            type="button"
            onClick={onOpenDashboardGenerator}
            title={t('Generate a complete dashboard from a business template', 'Biznes şablonundan tam panel yarat')}
            className="hidden h-8 shrink-0 items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-2.5 text-xs font-medium whitespace-nowrap text-blue-700 transition-colors hover:bg-blue-100 lg:inline-flex dark:border-blue-900/70 dark:bg-blue-950/50 dark:text-blue-300 dark:hover:bg-blue-900/60"
          >
            <LayoutDashboard className="h-3.5 w-3.5" />
            <span>{t('Templates', 'Şablonlar')}</span>
          </button>
        )}

        {/* Primary CTA: Add visual */}
        {hasData && activeTab === 'report' && !isReadOnly && (
          <button
            type="button"
            onClick={onAddVisualClick}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-xs font-medium whitespace-nowrap text-white shadow-2xs transition-colors hover:bg-blue-700"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{t('Add visual', 'Vizual əlavə et')}</span>
          </button>
        )}

        {/* Export dropdown (now includes CSV!) */}
        <div className="relative" ref={exportMenuRef}>
          <button
            type="button"
            onClick={() => setOpenMenu((prev) => (prev === 'export' ? null : 'export'))}
            aria-expanded={openMenu === 'export'}
            aria-haspopup="menu"
            disabled={isExporting}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium whitespace-nowrap text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden md:inline">
              {isExporting ? t('Exporting…', 'İxrac olunur…') : t('Export', 'İxrac')}
            </span>
            <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
          </button>

          {openMenu === 'export' && (
            <div
              role="menu"
              className="absolute right-0 z-40 mt-1.5 w-56 rounded-lg border border-slate-200 bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-slate-900"
            >
              {hasData && (
                <button
                  type="button"
                  role="menuitem"
                  disabled={!hasFilteredRows}
                  onClick={() => {
                    setOpenMenu(null);
                    onExportCsv();
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5 text-slate-400" />
                  {t('Export filtered CSV (.csv)', 'Filtrli CSV ixrac et (.csv)')}
                </button>
              )}

              {hasData && onExportXlsx && (
                <button
                  type="button"
                  role="menuitem"
                  disabled={!hasFilteredRows}
                  onClick={() => {
                    setOpenMenu(null);
                    onExportXlsx();
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  {t('Export formatted Excel (.xlsx)', 'Formatlı Excel (.xlsx)')}
                </button>
              )}

              {hasData && activeTab === 'report' && onExportPptx && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpenMenu(null);
                    onExportPptx();
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Presentation className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                  {t('Export slides (.pptx)', 'Slaydlar (.pptx)')}
                </button>
              )}

              {hasData && activeTab === 'report' && (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpenMenu(null);
                      onExportPng();
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <ImageIcon className="h-3.5 w-3.5 text-slate-400" />
                    {t('Export page as PNG', 'Səhifəni PNG kimi')}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpenMenu(null);
                      onExportPdf();
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Download className="h-3.5 w-3.5 text-slate-400" />
                    {t('Export page as PDF', 'Səhifəni PDF kimi')}
                  </button>
                  {onExportMarkdown && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOpenMenu(null);
                        onExportMarkdown();
                      }}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <Download className="h-3.5 w-3.5 text-slate-400" />
                      {t('Export summary (.md)', 'Xülasəni ixrac et (.md)')}
                    </button>
                  )}
                  {onCopyMarkdown && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOpenMenu(null);
                        onCopyMarkdown();
                      }}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <Check className="h-3.5 w-3.5 text-slate-400" />
                      {t('Copy summary (Markdown)', 'Xülasəni kopyala (Markdown)')}
                    </button>
                  )}
                  <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                </>
              )}

              {hasData && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpenMenu(null);
                    onExportJson();
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <FileJson className="h-3.5 w-3.5 text-slate-400" />
                  {t('Export report (.json)', 'Hesabatı ixrac et (.json)')}
                </button>
              )}

              {!isReadOnly && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpenMenu(null);
                    onImportJsonClick();
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <FolderOpen className="h-3.5 w-3.5 text-slate-400" />
                  {t('Import report (.json)', 'Hesabatı idxal et (.json)')}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Cloud & Share */}
        {onOpenWorkspaceClick && !isReadOnly && (
          <button
            type="button"
            onClick={onOpenWorkspaceClick}
            title={t('Cloud workspace (SQLite), authentication, and shareable links', 'Bulud iş sahəsi, hesab və paylaşım linkləri')}
            className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap transition-colors ${
              authUserDisplayName
                ? 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-200'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden max-w-[96px] truncate xl:inline">
              {authUserDisplayName ? authUserDisplayName : t('Cloud', 'Bulud')}
            </span>
          </button>
        )}

        {/* Language switch (EN / AZ) */}
        <div
          role="group"
          aria-label="Language"
          className="inline-flex h-8 shrink-0 items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800"
        >
          <button
            type="button"
            onClick={() => setLang('en')}
            aria-pressed={lang === 'en'}
            className={`rounded-md px-1.5 py-1 text-[10px] font-semibold tracking-wide transition-colors ${
              lang === 'en'
                ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-slate-100'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            EN
          </button>
          <button
            type="button"
            onClick={() => setLang('az')}
            aria-pressed={lang === 'az'}
            className={`rounded-md px-1.5 py-1 text-[10px] font-semibold tracking-wide transition-colors ${
              lang === 'az'
                ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-slate-100'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            AZ
          </button>
        </div>

        {/* Global Color Palette Selector (compact icon trigger) */}
        <div className="relative" ref={paletteMenuRef}>
          <button
            type="button"
            onClick={() => setOpenMenu((prev) => (prev === 'palette' ? null : 'palette'))}
            aria-expanded={openMenu === 'palette'}
            aria-haspopup="menu"
            aria-label={`Color palette: ${scheme.label}`}
            title={`${t('Color palette', 'Rəng palitrası')}: ${scheme.label}`}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-slate-100"
          >
            <Palette className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          {openMenu === 'palette' && (
            <div
              role="menu"
              aria-label={t('Color palette', 'Rəng palitrası')}
              className="absolute right-0 z-40 mt-1.5 w-56 rounded-lg border border-slate-200 bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-slate-900"
            >
              <div className="border-b border-slate-100 px-3 py-1.5 text-[10px] font-semibold tracking-wider text-slate-400 uppercase dark:border-slate-800 dark:text-slate-500">
                {t('Color Palette', 'Rəng Palitrası')}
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
                      setOpenMenu(null);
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

        {/* Theme toggle */}
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={isDark ? t('Switch to light theme', 'İşıqlı temaya keç') : t('Switch to dark theme', 'Qaranlıq temaya keç')}
          title={isDark ? t('Switch to light theme', 'İşıqlı temaya keç') : t('Switch to dark theme', 'Qaranlıq temaya keç')}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-slate-100"
        >
          {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
      </div>
    </header>
  );
}
