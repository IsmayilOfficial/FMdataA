import {
  Check,
  Cloud,
  Copy,
  Database,
  Download,
  FileSpreadsheet,
  History,
  Link2,
  Loader2,
  LogOut,
  RotateCcw,
  Save,
  Share2,
  ShieldCheck,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { ColumnSchema, DataRow, ReportDocument } from '../types/bi';
import { exportReportJson } from '../utils/exporters';
import {
  AuthUser,
  CloudDatasetSummary,
  CloudReportSummary,
  CloudReportVersionSummary,
  CloudShareLink,
  WorkspaceStatus,
  createShareLink,
  deleteDatasetFromCloud,
  deleteReportFromCloud,
  fetchReportVersions,
  fetchSavedDatasets,
  fetchSavedReports,
  fetchWorkspaceStatus,
  listShareLinks,
  loadDatasetFromCloud,
  loadReportFromCloud,
  loginWithBasicAuth,
  loginWithPassword,
  registerUser,
  restoreReportVersion,
  revokeShareLink,
  saveDatasetToCloud,
  saveReportToCloud,
} from '../utils/cloudApiClient';

interface WorkspaceCloudModalProps {
  isOpen: boolean;
  authUser: AuthUser | null;
  authToken: string | null;
  currentReportId: string | null;
  currentReport: ReportDocument;
  activeDatasetName: string;
  activeColumns: ColumnSchema[];
  activeRows: DataRow[];
  hasData: boolean;
  onClose: () => void;
  onAuthenticated: (user: AuthUser, token: string) => void;
  onSignOut: () => void;
  onLoadedCloudReport: (reportId: string, doc: ReportDocument) => void;
  onLoadedCloudDataset: (name: string, columns: ColumnSchema[], rows: DataRow[]) => void;
  onLinkedReportIdChange: (reportId: string | null) => void;
}

export function WorkspaceCloudModal({
  isOpen,
  authUser,
  authToken,
  currentReportId,
  currentReport,
  activeDatasetName,
  activeColumns,
  activeRows,
  hasData,
  onClose,
  onAuthenticated,
  onSignOut,
  onLoadedCloudReport,
  onLoadedCloudDataset,
  onLinkedReportIdChange,
}: WorkspaceCloudModalProps) {
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [useBasicHeader, setUseBasicHeader] = useState(false);

  const [sectionTab, setSectionTab] = useState<'reports' | 'datasets' | 'share'>('reports');
  const [reports, setReports] = useState<CloudReportSummary[]>([]);
  const [datasets, setDatasets] = useState<CloudDatasetSummary[]>([]);
  const [shares, setShares] = useState<CloudShareLink[]>([]);
  const [workspaceStatus, setWorkspaceStatus] = useState<WorkspaceStatus | null>(null);
  const [historyReportId, setHistoryReportId] = useState<string | null>(null);
  const [versions, setVersions] = useState<CloudReportVersionSummary[]>([]);

  const [reportTitleDraft, setReportTitleDraft] = useState('');
  const [shareLabelDraft, setShareLabelDraft] = useState('Executive read-only link');
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setStatusMsg(null);
    setHistoryReportId(null);
    setVersions([]);
    setReportTitleDraft(currentReport.datasetName || 'Executive Dashboard');
  }, [isOpen, currentReport.datasetName]);

  const refreshWorkspace = async (token: string) => {
    setBusy(true);
    setError(null);
    try {
      const [rptList, dsList, status] = await Promise.all([
        fetchSavedReports(token),
        fetchSavedDatasets(token),
        fetchWorkspaceStatus(token).catch(() => null),
      ]);
      setReports(rptList);
      setDatasets(dsList);
      setWorkspaceStatus(status);
      if (currentReportId && rptList.some((r) => r.id === currentReportId)) {
        const shareList = await listShareLinks(token, currentReportId);
        setShares(shareList);
      } else {
        setShares([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load cloud workspace.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleHistory = async (reportId: string) => {
    if (!authToken) return;
    if (historyReportId === reportId) {
      setHistoryReportId(null);
      setVersions([]);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const list = await fetchReportVersions(authToken, reportId);
      setHistoryReportId(reportId);
      setVersions(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load version history.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (isOpen && authToken) {
      refreshWorkspace(authToken);
    }
  }, [isOpen, authToken, currentReportId]);

  if (!isOpen) return null;

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setStatusMsg(null);
    try {
      const res =
        authMode === 'register'
          ? await registerUser({ email, password, displayName })
          : useBasicHeader
            ? await loginWithBasicAuth(email, password)
            : await loginWithPassword({ email, password });
      setPassword('');
      onAuthenticated(res.user, res.token);
      setStatusMsg(`Signed in as ${res.user.displayName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCurrentReport = async (asNew: boolean) => {
    if (!authToken || !hasData) return;
    setBusy(true);
    setError(null);
    setStatusMsg(null);
    try {
      const saved = await saveReportToCloud(authToken, {
        id: asNew ? undefined : (currentReportId ?? undefined),
        title: reportTitleDraft.trim() || currentReport.datasetName || 'Untitled report',
        report: currentReport,
      });
      onLinkedReportIdChange(saved.id);
      await refreshWorkspace(authToken);
      setStatusMsg(`Saved report "${saved.title}" to SQLite workspace.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save report.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCurrentDataset = async () => {
    if (!authToken || !hasData) return;
    setBusy(true);
    setError(null);
    setStatusMsg(null);
    try {
      const saved = await saveDatasetToCloud(authToken, {
        name: activeDatasetName || 'Current dataset',
        columns: activeColumns,
        rows: activeRows,
      });
      await refreshWorkspace(authToken);
      setStatusMsg(`Saved dataset "${saved.name}" (${saved.rowCount.toLocaleString()} rows).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save dataset.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateShareLink = async () => {
    if (!authToken) return;
    setBusy(true);
    setError(null);
    setStatusMsg(null);
    try {
      let targetReportId = currentReportId;
      if (!targetReportId) {
        const saved = await saveReportToCloud(authToken, {
          title: reportTitleDraft.trim() || currentReport.datasetName || 'Shared report',
          report: currentReport,
        });
        targetReportId = saved.id;
        onLinkedReportIdChange(saved.id);
      }
      const created = await createShareLink(authToken, targetReportId, {
        label: shareLabelDraft.trim() || 'Read-only link',
        expiresInDays: 30,
      });
      await refreshWorkspace(authToken);
      setSectionTab('share');
      setStatusMsg('Created read-only share link.');
      const url = buildShareUrl(created.token);
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url).catch(() => {});
        setCopiedToken(created.token);
        setTimeout(() => setCopiedToken(null), 2000);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate share link.');
    } finally {
      setBusy(false);
    }
  };

  const buildShareUrl = (token: string) => {
    const url = new URL(window.location.href);
    url.searchParams.set('share', token);
    return url.toString();
  };

  const handleCopyShareUrl = async (token: string) => {
    const url = buildShareUrl(token);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedToken(token);
      setTimeout(() => setCopiedToken(null), 2000);
    } catch {
      setStatusMsg(`Share URL: ${url}`);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="SQLite Cloud Workspace and Sharing"
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
              <Cloud className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Workspace & Shareable Links
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Persist reports & datasets to SQLite and manage read-only share links
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close workspace dialog"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="scrollbar-thin flex-1 overflow-y-auto p-5">
          {error && (
            <div
              role="alert"
              className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200"
            >
              {error}
            </div>
          )}
          {statusMsg && (
            <div
              role="status"
              className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200"
            >
              {statusMsg}
            </div>
          )}

          {!authUser || !authToken ? (
            <div className="mx-auto max-w-md space-y-4">
              <div className="flex rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setError(null);
                  }}
                  className={`flex-1 rounded-md py-1.5 text-xs font-medium transition-colors ${
                    authMode === 'login'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Sign in
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('register');
                    setError(null);
                  }}
                  className={`flex-1 rounded-md py-1.5 text-xs font-medium transition-colors ${
                    authMode === 'register'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Create account
                </button>
              </div>

              <form onSubmit={handleAuthSubmit} className="space-y-3">
                {authMode === 'register' && (
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Display name
                    </label>
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Alex Morgan"
                      maxLength={80}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Email address
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="analyst@company.com"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Password (8+ characters)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                {authMode === 'login' && (
                  <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                    <input
                      type="checkbox"
                      checked={useBasicHeader}
                      onChange={(e) => setUseBasicHeader(e.target.checked)}
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    Authenticate using HTTP Basic Authorization header
                  </label>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
                >
                  {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {authMode === 'register' ? 'Create account & sign in' : 'Sign in'}
                </button>
              </form>

              <p className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                Passwords are salted & hashed on the server; sessions live strictly in memory.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Signed-in header */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950">
                <div className="flex items-center gap-2">
                  <User className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  <div className="text-xs">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {authUser.displayName}
                    </span>{' '}
                    <span className="text-slate-500 dark:text-slate-400">
                      ({authUser.email})
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <LogOut className="h-3 w-3" />
                  Sign out
                </button>
              </div>

              {workspaceStatus && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                  <span className="min-w-0 flex-1">
                    {workspaceStatus.durabilityNote} ({workspaceStatus.versionCount} version snapshot
                    {workspaceStatus.versionCount === 1 ? '' : 's'})
                  </span>
                  {hasData && (
                    <button
                      type="button"
                      onClick={() => exportReportJson(currentReport)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <Download className="h-3 w-3" />
                      Export Backup (.json)
                    </button>
                  )}
                </div>
              )}

              {/* Section tabs */}
              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setSectionTab('reports')}
                  className={`flex-1 rounded-md py-1.5 text-xs font-medium ${
                    sectionTab === 'reports'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Reports ({reports.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSectionTab('datasets')}
                  className={`flex-1 rounded-md py-1.5 text-xs font-medium ${
                    sectionTab === 'datasets'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Datasets ({datasets.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSectionTab('share')}
                  className={`flex-1 rounded-md py-1.5 text-xs font-medium ${
                    sectionTab === 'share'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Share Links ({shares.length})
                </button>
              </div>

              {sectionTab === 'reports' && (
                <div className="space-y-3">
                  {hasData && (
                    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
                      <input
                        type="text"
                        value={reportTitleDraft}
                        onChange={(e) => setReportTitleDraft(e.target.value)}
                        placeholder="Report title"
                        aria-label="Cloud report title"
                        className="min-w-[180px] flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleSaveCurrentReport(false)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                      >
                        <Save className="h-3.5 w-3.5" />
                        {currentReportId ? 'Update saved' : 'Save report'}
                      </button>
                      {currentReportId && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleSaveCurrentReport(true)}
                          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                        >
                          Save copy
                        </button>
                      )}
                    </div>
                  )}

                  {reports.length === 0 ? (
                    <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                      No reports saved to SQLite yet.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {reports.map((rpt) => {
                        const isHistoryOpen = historyReportId === rpt.id;
                        return (
                          <div
                            key={rpt.id}
                            className="rounded-xl border border-slate-200 px-3.5 py-2.5 dark:border-slate-800"
                          >
                            <div className="flex items-center justify-between gap-3">
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                                    {rpt.title}
                                  </span>
                                  {currentReportId === rpt.id && (
                                    <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                                      Active
                                    </span>
                                  )}
                                </div>
                                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                  {rpt.pageCount} page{rpt.pageCount === 1 ? '' : 's'} ·{' '}
                                  {rpt.snapshotCount} snapshot{rpt.snapshotCount === 1 ? '' : 's'} · Updated{' '}
                                  {new Date(rpt.updatedAt).toLocaleString()}
                                </p>
                              </div>
                              <div className="flex shrink-0 items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleToggleHistory(rpt.id)}
                                  title="View version history"
                                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium ${
                                    isHistoryOpen
                                      ? 'border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                                  }`}
                                >
                                  <History className="h-3 w-3" />
                                  History
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={async () => {
                                    setBusy(true);
                                    setError(null);
                                    try {
                                      const loaded = await loadReportFromCloud(authToken, rpt.id);
                                      onLoadedCloudReport(rpt.id, loaded.document);
                                      onClose();
                                    } catch (err) {
                                      setError(err instanceof Error ? err.message : 'Load failed.');
                                    } finally {
                                      setBusy(false);
                                    }
                                  }}
                                  className="rounded-md bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
                                >
                                  Open
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={async () => {
                                    setBusy(true);
                                    try {
                                      await deleteReportFromCloud(authToken, rpt.id);
                                      if (currentReportId === rpt.id) onLinkedReportIdChange(null);
                                      if (historyReportId === rpt.id) {
                                        setHistoryReportId(null);
                                        setVersions([]);
                                      }
                                      await refreshWorkspace(authToken);
                                    } finally {
                                      setBusy(false);
                                    }
                                  }}
                                  aria-label={`Delete report ${rpt.title}`}
                                  className="rounded-md border border-slate-200 p-1.5 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-red-950/50"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>

                            {isHistoryOpen && (
                              <div className="mt-2.5 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                                {versions.length === 0 ? (
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                    No prior versions yet. Saving an update to this report automatically snapshots the previous version.
                                  </p>
                                ) : (
                                  <div className="space-y-1.5">
                                    {versions.map((ver) => (
                                      <div
                                        key={ver.id}
                                        className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] dark:bg-slate-800/60"
                                      >
                                        <span className="truncate text-slate-700 dark:text-slate-300">
                                          <span className="font-semibold">v{ver.versionNumber}</span> · {ver.title} · {new Date(ver.createdAt).toLocaleString()}
                                        </span>
                                        <button
                                          type="button"
                                          disabled={busy}
                                          onClick={async () => {
                                            setBusy(true);
                                            setError(null);
                                            try {
                                              const restored = await restoreReportVersion(
                                                authToken,
                                                rpt.id,
                                                ver.id
                                              );
                                              onLoadedCloudReport(rpt.id, restored.document);
                                              await refreshWorkspace(authToken);
                                              setStatusMsg(`Restored "${rpt.title}" to version v${ver.versionNumber}.`);
                                            } catch (err) {
                                              setError(
                                                err instanceof Error
                                                  ? err.message
                                                  : 'Could not restore version.'
                                              );
                                            } finally {
                                              setBusy(false);
                                            }
                                          }}
                                          className="inline-flex shrink-0 items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                                        >
                                          <RotateCcw className="h-3 w-3" />
                                          Restore
                                        </button>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {sectionTab === 'datasets' && (
                <div className="space-y-3">
                  {hasData && (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
                      <div className="text-xs">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {activeDatasetName}
                        </span>{' '}
                        <span className="text-slate-500 dark:text-slate-400">
                          ({activeColumns.length} cols · {activeRows.length.toLocaleString()} rows)
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleSaveCurrentDataset}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                      >
                        <Database className="h-3.5 w-3.5" />
                        Save dataset
                      </button>
                    </div>
                  )}

                  {datasets.length === 0 ? (
                    <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                      No datasets saved to SQLite yet.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {datasets.map((ds) => (
                        <div
                          key={ds.id}
                          className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-3.5 py-2.5 dark:border-slate-800"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <FileSpreadsheet className="h-3.5 w-3.5 text-slate-400" />
                              <span className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                                {ds.name}
                              </span>
                            </div>
                            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                              {ds.columnCount} columns · {ds.rowCount.toLocaleString()} rows
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                setBusy(true);
                                try {
                                  const loaded = await loadDatasetFromCloud(authToken, ds.id);
                                  onLoadedCloudDataset(loaded.name, loaded.columns, loaded.rows);
                                  onClose();
                                } finally {
                                  setBusy(false);
                                }
                              }}
                              className="rounded-md bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
                            >
                              Load
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                setBusy(true);
                                try {
                                  await deleteDatasetFromCloud(authToken, ds.id);
                                  await refreshWorkspace(authToken);
                                } finally {
                                  setBusy(false);
                                }
                              }}
                              aria-label={`Delete dataset ${ds.name}`}
                              className="rounded-md border border-slate-200 p-1.5 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:text-slate-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {sectionTab === 'share' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
                    <input
                      type="text"
                      value={shareLabelDraft}
                      onChange={(e) => setShareLabelDraft(e.target.value)}
                      placeholder="Link label"
                      aria-label="Share link label"
                      className="min-w-[180px] flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      disabled={busy || !hasData}
                      onClick={handleCreateShareLink}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                      <Share2 className="h-3.5 w-3.5" />
                      Create read-only link
                    </button>
                  </div>

                  {!currentReportId ? (
                    <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                      Click “Create read-only link” to save this report and generate a share URL.
                    </p>
                  ) : shares.length === 0 ? (
                    <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                      No share links created for this report yet.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {shares.map((s) => (
                        <div
                          key={s.token}
                          className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 ${
                            s.revoked
                              ? 'border-slate-200 bg-slate-50 opacity-60 dark:border-slate-800 dark:bg-slate-950'
                              : 'border-slate-200 dark:border-slate-800'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <Link2 className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
                              <span className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                                {s.label || 'Read-only link'}
                              </span>
                              {s.revoked && (
                                <span className="rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-700 dark:bg-red-950/60 dark:text-red-300">
                                  Revoked
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 truncate font-mono text-[10px] text-slate-500 dark:text-slate-400">
                              ?share={s.token}
                            </p>
                          </div>
                          {!s.revoked && (
                            <div className="flex shrink-0 items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleCopyShareUrl(s.token)}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                              >
                                {copiedToken === s.token ? (
                                  <>
                                    <Check className="h-3 w-3 text-emerald-600" />
                                    Copied
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3 w-3" />
                                    Copy URL
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  setBusy(true);
                                  try {
                                    await revokeShareLink(authToken, s.token);
                                    await refreshWorkspace(authToken);
                                  } finally {
                                    setBusy(false);
                                  }
                                }}
                                className="rounded-md border border-slate-200 px-2 py-1 text-xs text-red-600 hover:bg-red-50 dark:border-slate-700 dark:text-red-400 dark:hover:bg-red-950/50"
                              >
                                Revoke
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
