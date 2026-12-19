import {
  Check,
  LayoutTemplate,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { ColumnSchema, DataRow, MeasureDef, VisualConfig } from '../types/bi';
import {
  DashboardTemplateId,
  SemanticRole,
  SemanticRoleMapping,
  buildVisualsForTemplate,
  detectSemanticRoles,
  recommendDashboardTemplates,
} from '../utils/dashboardGenerator';

interface DashboardGeneratorModalProps {
  open: boolean;
  columns: ColumnSchema[];
  rows: DataRow[];
  measures: MeasureDef[];
  onClose: () => void;
  onGenerate: (params: {
    templateName: string;
    visuals: VisualConfig[];
    mode: 'new_page' | 'replace_current';
  }) => void;
}

const ROLE_LABELS: Record<SemanticRole, string> = {
  date: 'Date / Time',
  revenue: 'Revenue / Sales',
  profit: 'Profit / Margin',
  cost: 'Cost / Expense',
  quantity: 'Quantity / Units',
  inventory: 'Inventory / Stock',
  category: 'Category / Segment',
  product: 'Product / SKU',
  region: 'Region / Location',
  customer: 'Customer / Client',
  channel: 'Channel / Campaign',
  orderId: 'Order / Record ID',
};

const ALL_ROLES: SemanticRole[] = [
  'revenue',
  'profit',
  'cost',
  'date',
  'category',
  'product',
  'region',
  'customer',
  'channel',
  'quantity',
  'inventory',
  'orderId',
];

export function DashboardGeneratorModal({
  open,
  columns,
  rows,
  measures,
  onClose,
  onGenerate,
}: DashboardGeneratorModalProps) {
  const { t } = useLanguage();
  const detectedRoles = useMemo(() => detectSemanticRoles(columns, rows), [columns, rows]);
  const [mapping, setMapping] = useState<SemanticRoleMapping>(detectedRoles);
  const [selectedTemplateId, setSelectedTemplateId] = useState<DashboardTemplateId>('sales');
  const [mode, setMode] = useState<'new_page' | 'replace_current'>('new_page');

  useEffect(() => {
    if (!open) return;
    setMapping(detectedRoles);
    const ranked = recommendDashboardTemplates(columns, detectedRoles);
    if (ranked[0]) {
      setSelectedTemplateId(ranked[0].template.id);
    }
  }, [open, detectedRoles, columns]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const rankedTemplates = useMemo(
    () => recommendDashboardTemplates(columns, mapping),
    [columns, mapping]
  );

  const selectedTemplate = useMemo(
    () =>
      rankedTemplates.find((t) => t.template.id === selectedTemplateId)?.template ??
      rankedTemplates[0]?.template,
    [rankedTemplates, selectedTemplateId]
  );

  const previewVisuals = useMemo(
    () => buildVisualsForTemplate(selectedTemplateId, mapping, columns, measures),
    [selectedTemplateId, mapping, columns, measures]
  );

  if (!open) return null;

  const handleRoleChange = (role: SemanticRole, colName: string) => {
    setMapping((prev) => {
      const next = { ...prev };
      if (!colName) delete next[role];
      else next[role] = colName;
      return next;
    });
  };

  const handleConfirm = () => {
    if (!selectedTemplate || previewVisuals.length === 0) return;
    onGenerate({
      templateName: selectedTemplate.name,
      visuals: previewVisuals,
      mode,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Intelligent Dashboard Generator"
        className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
              <LayoutTemplate className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t('Intelligent Dashboard Generator', 'Ağıllı Panel Generatoru')}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {t(
                  'Choose a business template, confirm column mappings, and generate visuals backed by your actual schema.',
                  'Biznes şablonu seçin, sütun uyğunluğunu təsdiqləyin və faktiki sxeminizə əsaslanan vizuallar yaradın.'
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Close generator', 'Generatoru bağla')}
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-12">
          {/* Templates column */}
          <div className="border-b border-slate-200 p-4 lg:col-span-5 lg:border-r lg:border-b-0 dark:border-slate-800">
            <div className="mb-2.5 text-[11px] font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
              {t('Recommended templates', 'Tövsiyə edilən şablonlar')}
            </div>
            <div className="flex flex-col gap-2">
              {rankedTemplates.map(({ template, score, matchedRoles, visualCountPreview }) => {
                const isSelected = template.id === selectedTemplateId;
                return (
                  <button
                    key={template.id}
                    type="button"
                    onClick={() => setSelectedTemplateId(template.id)}
                    className={`rounded-xl border p-3 text-left transition-colors ${
                      isSelected
                        ? 'border-blue-500 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/30'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {template.name}
                      </span>
                      <span
                        className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                          score >= 80
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : score >= 55
                              ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                        }`}
                      >
                        {score}% match
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] leading-snug text-slate-600 dark:text-slate-400">
                      {template.description}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-[10px] text-slate-500 dark:text-slate-400">
                      <span>{matchedRoles.length} matched fields</span>
                      <span>{visualCountPreview} visuals</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Mapping + Preview column */}
          <div className="flex flex-col gap-4 p-4 lg:col-span-7">
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                  Confirm field mappings
                </span>
                <button
                  type="button"
                  onClick={() => setMapping(detectedRoles)}
                  className="text-[11px] font-medium text-blue-600 hover:underline dark:text-blue-400"
                >
                  Auto-detect again
                </button>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {ALL_ROLES.map((role) => {
                  const isPreferred = selectedTemplate?.preferredRoles.includes(role);
                  return (
                    <label
                      key={role}
                      className={`flex flex-col gap-1 rounded-lg border px-2.5 py-2 text-xs ${
                        isPreferred
                          ? 'border-blue-200 bg-blue-50/30 dark:border-blue-900/60 dark:bg-blue-950/15'
                          : 'border-slate-200 bg-slate-50/50 dark:border-slate-800 dark:bg-slate-800/30'
                      }`}
                    >
                      <span className="flex items-center justify-between text-[11px] font-medium text-slate-700 dark:text-slate-300">
                        <span>{ROLE_LABELS[role]}</span>
                        {isPreferred && (
                          <span className="text-[10px] text-blue-600 dark:text-blue-400">Used</span>
                        )}
                      </span>
                      <select
                        value={mapping[role] ?? ''}
                        onChange={(e) => handleRoleChange(role, e.target.value)}
                        className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      >
                        <option value="">Not mapped</option>
                        {columns.map((c) => (
                          <option key={c.id} value={c.name}>
                            {c.name} ({c.type})
                          </option>
                        ))}
                      </select>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
              <div className="mb-2 text-[11px] font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                Visuals to generate ({previewVisuals.length})
              </div>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {previewVisuals.map((v) => (
                  <div
                    key={v.id}
                    className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] dark:border-slate-700 dark:bg-slate-900"
                  >
                    <Check className="h-3 w-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                      {v.title}
                    </span>
                    <span className="ml-auto shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500 uppercase dark:bg-slate-800 dark:text-slate-400">
                      {v.type}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3 dark:border-slate-800 dark:bg-slate-900/90">
          <div className="flex items-center gap-3 text-xs">
            <label className="flex cursor-pointer items-center gap-1.5 text-slate-700 dark:text-slate-300">
              <input
                type="radio"
                name="gen-mode"
                checked={mode === 'new_page'}
                onChange={() => setMode('new_page')}
                className="accent-blue-600"
              />
              <span>Create as new page</span>
            </label>
            <label className="flex cursor-pointer items-center gap-1.5 text-slate-700 dark:text-slate-300">
              <input
                type="radio"
                name="gen-mode"
                checked={mode === 'replace_current'}
                onChange={() => setMode('replace_current')}
                className="accent-blue-600"
              />
              <span>Replace current page</span>
            </label>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={previewVisuals.length === 0}
              onClick={handleConfirm}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-45"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Generate {previewVisuals.length} visuals</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
