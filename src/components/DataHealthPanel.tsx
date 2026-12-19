import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Info,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { ColumnSchema, DataRow } from '../types/bi';
import {
  CleaningStepDraft,
  DataHealthIssue,
  DataHealthRowSample,
  HealthSeverity,
  analyzeDataHealth,
  describeDraftFix,
} from '../utils/dataHealth';

interface DataHealthPanelProps {
  columns: ColumnSchema[];
  rows: DataRow[];
  onApplySingleFix: (steps: CleaningStepDraft[]) => void;
  onApplyBatchFixes: (steps: CleaningStepDraft[]) => void;
}

type SeverityFilter = 'all' | HealthSeverity;

const SEVERITY_STYLES: Record<
  HealthSeverity,
  {
    badge: string;
    border: string;
    icon: typeof ShieldAlert;
    labelEn: string;
    labelAz: string;
  }
> = {
  critical: {
    badge:
      'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-900/60',
    border: 'border-red-200/80 dark:border-red-900/50',
    icon: ShieldAlert,
    labelEn: 'Critical',
    labelAz: 'Kritik',
  },
  warning: {
    badge:
      'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900/60',
    border: 'border-amber-200/80 dark:border-amber-900/50',
    icon: AlertTriangle,
    labelEn: 'Warning',
    labelAz: 'Xəbərdarlıq',
  },
  info: {
    badge:
      'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-900/60',
    border: 'border-slate-200 dark:border-slate-800',
    icon: Info,
    labelEn: 'Info',
    labelAz: 'Məlumat',
  },
};

export function DataHealthPanel({
  columns,
  rows,
  onApplySingleFix,
  onApplyBatchFixes,
}: DataHealthPanelProps) {
  const { lang, t } = useLanguage();
  const [severityFilter, setSeverityFilter] = useState<SeverityFilter>('all');
  const [confirmingIssueId, setConfirmingIssueId] = useState<string | null>(null);
  const [expandedIssueIds, setExpandedIssueIds] = useState<Set<string>>(new Set());
  const [draftEdits, setDraftEdits] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<string | null>(null);

  const report = useMemo(() => analyzeDataHealth(columns, rows), [columns, rows]);

  const filteredIssues = useMemo(() => {
    if (severityFilter === 'all') return report.issues;
    return report.issues.filter((i) => i.severity === severityFilter);
  }, [report.issues, severityFilter]);

  const safeBatchSteps = useMemo(() => {
    const collected: CleaningStepDraft[] = [];
    for (const issue of report.issues) {
      if (!issue.isDestructive && issue.proposedSteps.length > 0) {
        collected.push(...issue.proposedSteps);
      }
    }
    return collected;
  }, [report.issues]);

  const scoreTone =
    report.healthScore >= 85
      ? {
          ring: 'text-emerald-600 dark:text-emerald-400',
          bar: 'bg-emerald-500',
          label: t('Healthy', 'Sağlam'),
        }
      : report.healthScore >= 65
        ? {
            ring: 'text-amber-600 dark:text-amber-400',
            bar: 'bg-amber-500',
            label: t('Needs attention', 'Diqqət tələb edir'),
          }
        : {
            ring: 'text-red-600 dark:text-red-400',
            bar: 'bg-red-500',
            label: t('Action required', 'Tədbir görülməlidir'),
          };

  const handleApplyIssue = (issue: DataHealthIssue) => {
    if (issue.proposedSteps.length === 0) return;
    if (issue.isDestructive && confirmingIssueId !== issue.id) {
      setConfirmingIssueId(issue.id);
      return;
    }
    onApplySingleFix(issue.proposedSteps);
    setConfirmingIssueId(null);
    setFeedback(
      t(
        `Applied fix for "${issue.title}" (${issue.proposedSteps.length} reversible step${issue.proposedSteps.length === 1 ? '' : 's'}). Use Undo to revert.`,
        `"${issue.title}" üçün düzəliş tətbiq edildi (${issue.proposedSteps.length} geri alına bilən addım). Geri qaytarmaq üçün Geri al istifadə edin.`
      )
    );
  };

  const handleBatchFix = () => {
    if (safeBatchSteps.length === 0) return;
    onApplyBatchFixes(safeBatchSteps);
    setConfirmingIssueId(null);
    setFeedback(
      t(
        `Applied ${safeBatchSteps.length} safe, non-destructive cleaning step${safeBatchSteps.length === 1 ? '' : 's'} as one undo point.`,
        `${safeBatchSteps.length} təhlükəsiz təmizləmə addımı vahid geri alma nöqtəsi kimi tətbiq edildi.`
      )
    );
  };

  const toggleExpanded = (issueId: string) => {
    setExpandedIssueIds((prev) => {
      const next = new Set(prev);
      if (next.has(issueId)) next.delete(issueId);
      else next.add(issueId);
      return next;
    });
  };

  const handleApplyManualReplace = (issue: DataHealthIssue, row: DataHealthRowSample) => {
    if (!issue.columnName) return;
    const key = `${issue.id}:${row.rowIndex}`;
    const replacement = (draftEdits[key] ?? '').trim();
    if (!replacement && draftEdits[key] === undefined) return;
    onApplySingleFix([
      {
        type: 'find_replace',
        columnName: issue.columnName,
        findText: row.value,
        replaceText: draftEdits[key] ?? '',
        exactMatch: true,
      },
    ]);
    setDraftEdits((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setFeedback(
      t(
        `Replaced "${row.value}" with "${draftEdits[key] ?? ''}" in "${issue.columnName}". Use Undo to revert.`,
        `"${issue.columnName}" sütununda "${row.value}" → "${draftEdits[key] ?? ''}" olaraq dəyişdirildi.`
      )
    );
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-slate-50/70 p-4 sm:p-6 dark:bg-slate-950/50">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-5">
        {/* Top summary banner */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
            <div className="flex items-start gap-4">
              <div className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800/80">
                <span className={`font-display text-xl font-bold tabular-nums ${scoreTone.ring}`}>
                  {report.healthScore}
                </span>
                <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                  / 100
                </span>
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    {t('Smart Data Health Center', 'Ağıllı Məlumat Sağlamlıq Mərkəzi')}
                  </h2>
                  <span
                    className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                      report.healthScore >= 85
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
                        : report.healthScore >= 65
                          ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300'
                          : 'border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300'
                    }`}
                  >
                    {scoreTone.label}
                  </span>
                </div>
                <p className="mt-1 max-w-2xl text-xs text-slate-600 dark:text-slate-400">
                  {t(
                    'Automatically audits missing cells, duplicates, whitespace, inconsistent labels, column types, date gaps, suspicious negatives, and statistical IQR outliers. All fixes are reversible via cleaning steps and Undo.',
                    'Boş xanaları, dublikatları, artıq boşluqları, qeyri-ardıcıl etiketləri, sütun tiplərini, tarix boşluqlarını, şübhəli mənfi dəyərləri və IQR anomaliyalarını avtomatik yoxlayır. Bütün düzəlişlər geri alına bilər.'
                  )}
                </p>
                <div className="mt-2.5 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className={`h-full transition-all duration-300 ${scoreTone.bar}`}
                    style={{ width: `${report.healthScore}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={safeBatchSteps.length === 0}
                onClick={handleBatchFix}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>
                  {t('Fix safe issues', 'Təhlükəsiz problemləri düzəlt')} ({safeBatchSteps.length})
                </span>
              </button>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-4 dark:border-slate-800">
            <div className="rounded-lg bg-slate-50 px-3 py-2.5 dark:bg-slate-800/50">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {t('Records inspected', 'Yoxlanan sətirlər')}
              </div>
              <div className="mt-0.5 text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {report.rowCount.toLocaleString()}
              </div>
            </div>
            <div className="rounded-lg bg-slate-50 px-3 py-2.5 dark:bg-slate-800/50">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {t('Missing cells', 'Boş xanalar')}
              </div>
              <div className="mt-0.5 text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {report.missingCells.toLocaleString()}
              </div>
            </div>
            <div className="rounded-lg bg-slate-50 px-3 py-2.5 dark:bg-slate-800/50">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {t('Duplicate rows', 'Dublikat sətirlər')}
              </div>
              <div className="mt-0.5 text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {report.duplicateRows.toLocaleString()}
              </div>
            </div>
            <div className="rounded-lg bg-slate-50 px-3 py-2.5 dark:bg-slate-800/50">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {t('Findings', 'Tapıntılar')}
              </div>
              <div className="mt-0.5 text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {report.issues.length}
              </div>
            </div>
          </div>
        </section>

        {feedback && (
          <div
            role="status"
            className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200"
          >
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{feedback}</span>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-[11px] font-medium underline hover:opacity-80"
            >
              {t('Dismiss', 'Bağla')}
            </button>
          </div>
        )}

        {/* Filter bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-800 dark:bg-slate-900">
            {(
              [
                { id: 'all', label: `${t('All', 'Hamısı')} (${report.issues.length})` },
                { id: 'critical', label: `${t('Critical', 'Kritik')} (${report.countsBySeverity.critical})` },
                { id: 'warning', label: `${t('Warning', 'Xəbərdarlıq')} (${report.countsBySeverity.warning})` },
                { id: 'info', label: `${t('Info', 'Məlumat')} (${report.countsBySeverity.info})` },
              ] as Array<{ id: SeverityFilter; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSeverityFilter(tab.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  severityFilter === tab.id
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            {t(
              'Destructive deduplication steps are skipped during batch auto-fix.',
              'Sətir silən dublikat təmizləmə addımları toplu düzəlişdə ötürülür.'
            )}
          </span>
        </div>

        {/* Issue cards */}
        {filteredIssues.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center dark:border-slate-700 dark:bg-slate-900">
            <ShieldCheck className="h-9 w-9 text-emerald-500" />
            <h3 className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
              {report.issues.length === 0
                ? t('No data quality issues detected', 'Məlumat keyfiyyəti problemi tapılmadı')
                : t('No issues match this severity filter', 'Bu dərəcəyə uyğun problem yoxdur')}
            </h3>
            <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
              {report.issues.length === 0
                ? t(
                    'Your active dataset looks clean across types, completeness, formatting, and statistical checks.',
                    'Aktiv məlumat dəstiniz tiplər, tamlıq, formatlama və statistik yoxlamalarda təmiz görünür.'
                  )
                : t(
                    'Try selecting another severity level to inspect the remaining findings.',
                    'Digər tapıntılara baxmaq üçün başqa dərəcə seçin.'
                  )}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {filteredIssues.map((issue) => {
              const style = SEVERITY_STYLES[issue.severity];
              const Icon = style.icon;
              const hasFix = issue.proposedSteps.length > 0;
              const isConfirming = confirmingIssueId === issue.id;
              const hasAffectedRows = Boolean(
                issue.columnName && issue.affectedRows && issue.affectedRows.length > 0
              );
              const isExpanded = expandedIssueIds.has(issue.id);

              return (
                <article
                  key={issue.id}
                  className={`flex flex-col justify-between rounded-xl border bg-white p-4 shadow-2xs transition-shadow hover:shadow-xs dark:bg-slate-900 ${style.border} ${
                    isExpanded ? 'lg:col-span-2' : ''
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-start gap-2.5">
                        <Icon
                          className={`mt-0.5 h-4 w-4 shrink-0 ${
                            issue.severity === 'critical'
                              ? 'text-red-600 dark:text-red-400'
                              : issue.severity === 'warning'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-blue-600 dark:text-blue-400'
                          }`}
                        />
                        <div className="min-w-0">
                          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {issue.title}
                          </h3>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span className={`rounded border px-1.5 py-0.5 font-medium ${style.badge}`}>
                              {lang === 'az' ? style.labelAz : style.labelEn}
                            </span>
                            {issue.columnName && (
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                {issue.columnName}
                              </span>
                            )}
                            <span className="text-slate-500 tabular-nums dark:text-slate-400">
                              {issue.affectedCount.toLocaleString()} {t('affected', 'təsirli')} (
                              {issue.affectedPct}%)
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    <p className="mt-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      {issue.description}
                    </p>

                    {(issue.previewBefore || issue.previewAfter) && (
                      <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-1.5 text-[11px] dark:border-slate-800 dark:bg-slate-800/60">
                        <span className="font-mono text-slate-600 dark:text-slate-400">
                          {issue.previewBefore}
                        </span>
                        <ArrowRight className="h-3 w-3 shrink-0 text-slate-400" />
                        <span className="font-mono font-medium text-emerald-700 dark:text-emerald-300">
                          {issue.previewAfter}
                        </span>
                      </div>
                    )}

                    <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        {t('Recommended:', 'Tövsiyə:')}{' '}
                      </span>
                      {issue.recommendation}
                    </p>

                    {/* Expandable guided row inspection & manual fix */}
                    {hasAffectedRows && isExpanded && (
                      <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-700">
                        <table className="w-full min-w-[520px] border-collapse text-left text-[11px]">
                          <thead className="bg-slate-50 text-[10px] font-semibold tracking-wide text-slate-500 uppercase dark:bg-slate-800 dark:text-slate-400">
                            <tr>
                              <th className="px-2.5 py-1.5">{t('Row #', 'Sətir #')}</th>
                              <th className="px-2.5 py-1.5">{t('Current value', 'Cari dəyər')}</th>
                              <th className="px-2.5 py-1.5">{t('Context', 'Kontekst')}</th>
                              <th className="px-2.5 py-1.5">{t('Replace with', 'Əvəz et')}</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {issue.affectedRows!.map((rowSample) => {
                              const editKey = `${issue.id}:${rowSample.rowIndex}`;
                              const draftValue = draftEdits[editKey] ?? '';
                              return (
                                <tr key={editKey} className="bg-white dark:bg-slate-900">
                                  <td className="px-2.5 py-1.5 font-mono text-slate-500 tabular-nums dark:text-slate-400">
                                    #{rowSample.rowIndex + 1}
                                  </td>
                                  <td className="px-2.5 py-1.5 font-mono font-medium text-red-700 dark:text-red-300">
                                    {rowSample.value}
                                  </td>
                                  <td className="max-w-[220px] truncate px-2.5 py-1.5 text-slate-500 dark:text-slate-400">
                                    {rowSample.context}
                                  </td>
                                  <td className="px-2.5 py-1.5">
                                    <div className="flex items-center gap-1.5">
                                      <input
                                        type="text"
                                        value={draftValue}
                                        onChange={(e) =>
                                          setDraftEdits((prev) => ({
                                            ...prev,
                                            [editKey]: e.target.value,
                                          }))
                                        }
                                        placeholder={t('New value…', 'Yeni dəyər…')}
                                        className="w-28 rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                                      />
                                      <button
                                        type="button"
                                        disabled={draftEdits[editKey] === undefined}
                                        onClick={() => handleApplyManualReplace(issue, rowSample)}
                                        className="rounded bg-blue-600 px-2 py-1 text-[10px] font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-40"
                                      >
                                        {t('Replace', 'Əvəz et')}
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  {(hasFix || hasAffectedRows) && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                      <div className="flex min-w-0 items-center gap-2">
                        {hasAffectedRows && (
                          <button
                            type="button"
                            onClick={() => toggleExpanded(issue.id)}
                            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                          >
                            {isExpanded ? (
                              <ChevronUp className="h-3 w-3" />
                            ) : (
                              <ChevronDown className="h-3 w-3" />
                            )}
                            <span>
                              {isExpanded
                                ? t('Hide rows', 'Sətirləri gizlət')
                                : `${t('Inspect & fix rows', 'Sətirləri yoxla və düzəlt')} (${issue.affectedRows!.length})`}
                            </span>
                          </button>
                        )}
                        {hasFix && (
                          <span className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                            {issue.proposedSteps.length === 1
                              ? describeDraftFix(issue.proposedSteps[0])
                              : `${issue.proposedSteps.length} ${t('cleaning steps', 'təmizləmə addımı')}`}
                          </span>
                        )}
                      </div>

                      {hasFix && (
                        <div className="flex items-center gap-1.5">
                          {isConfirming && (
                            <button
                              type="button"
                              onClick={() => setConfirmingIssueId(null)}
                              className="rounded-md px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              {t('Cancel', 'Ləğv et')}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleApplyIssue(issue)}
                            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                              issue.isDestructive
                                ? isConfirming
                                  ? 'bg-red-600 text-white hover:bg-red-700'
                                  : 'border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200 dark:hover:bg-amber-900/60'
                                : 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700'
                            }`}
                          >
                            <Wrench className="h-3 w-3" />
                            <span>
                              {isConfirming
                                ? t('Confirm remove', 'Silməyi təsdiqlə')
                                : issue.isDestructive
                                  ? t('Apply (review)', 'Tətbiq et (baxış)')
                                  : t('Apply fix', 'Düzəlişi tətbiq et')}
                            </span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
