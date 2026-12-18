import { ColumnSchema, DataRow, ReportDocument } from '../types/bi';
import { normalizeReportDocument } from './storage';

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  role: string;
  createdAt: string;
}

export interface CloudDatasetSummary {
  id: string;
  name: string;
  rowCount: number;
  columnCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CloudReportSummary {
  id: string;
  title: string;
  datasetId: string | null;
  datasetName: string;
  pageCount: number;
  snapshotCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CloudShareLink {
  token: string;
  reportId: string;
  label: string;
  revoked: boolean;
  expiresAt: string | null;
  createdAt: string;
}

export interface CloudReportVersionSummary {
  id: string;
  reportId: string;
  versionNumber: number;
  title: string;
  pageCount: number;
  snapshotCount: number;
  createdAt: string;
}

export interface WorkspaceStatus {
  engine: 'sqlite';
  persistentPath: boolean;
  journalMode: string;
  reportCount: number;
  datasetCount: number;
  versionCount: number;
  durabilityNote: string;
}

function authHeaders(token: string | null): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function readJsonOrThrow<T>(res: Response, fallbackMsg: string): Promise<T> {
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok) {
    throw new Error(data?.error || `${fallbackMsg} (${res.status}).`);
  }
  if (!data) {
    throw new Error('Unexpected empty response from server.');
  }
  return data;
}

export async function registerUser(params: {
  email: string;
  password: string;
  displayName?: string;
}): Promise<{ user: AuthUser; token: string }> {
  const res = await fetch('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return readJsonOrThrow(res, 'Registration failed');
}

export async function loginWithPassword(params: {
  email: string;
  password: string;
}): Promise<{ user: AuthUser; token: string }> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return readJsonOrThrow(res, 'Sign in failed');
}

export async function loginWithBasicAuth(
  email: string,
  password: string
): Promise<{ user: AuthUser; token: string }> {
  const encoded = btoa(
    unescape(encodeURIComponent(`${email}:${password}`))
  );
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Basic ${encoded}`,
    },
    body: JSON.stringify({}),
  });
  return readJsonOrThrow(res, 'Basic authentication failed');
}

export async function logoutSession(token: string): Promise<void> {
  await fetch('/api/auth/logout', {
    method: 'POST',
    headers: authHeaders(token),
  }).catch(() => {
    // Ignore network failures during sign out
  });
}

export async function fetchSavedReports(token: string): Promise<CloudReportSummary[]> {
  const res = await fetch('/api/reports', {
    headers: authHeaders(token),
  });
  const data = await readJsonOrThrow<{ reports: CloudReportSummary[] }>(
    res,
    'Could not load reports'
  );
  return data.reports;
}

export async function saveReportToCloud(
  token: string,
  params: {
    id?: string;
    title: string;
    report: ReportDocument;
  }
): Promise<CloudReportSummary> {
  const res = await fetch('/api/reports', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({
      id: params.id,
      title: params.title,
      document: params.report,
    }),
  });
  const data = await readJsonOrThrow<{ report: CloudReportSummary }>(
    res,
    'Could not save report'
  );
  return data.report;
}

export async function loadReportFromCloud(
  token: string,
  reportId: string
): Promise<{ summary: CloudReportSummary; document: ReportDocument }> {
  const res = await fetch(`/api/reports/${encodeURIComponent(reportId)}`, {
    headers: authHeaders(token),
  });
  const data = await readJsonOrThrow<{
    report: CloudReportSummary & { document: Partial<ReportDocument> };
  }>(res, 'Could not load report');
  return {
    summary: data.report,
    document: normalizeReportDocument(data.report.document),
  };
}

export async function deleteReportFromCloud(token: string, reportId: string): Promise<void> {
  const res = await fetch(`/api/reports/${encodeURIComponent(reportId)}`, {
    method: 'DELETE',
    headers: authHeaders(token),
  });
  await readJsonOrThrow<{ ok: boolean }>(res, 'Could not delete report');
}

export async function fetchReportVersions(
  token: string,
  reportId: string
): Promise<CloudReportVersionSummary[]> {
  const res = await fetch(`/api/reports/${encodeURIComponent(reportId)}/versions`, {
    headers: authHeaders(token),
  });
  const data = await readJsonOrThrow<{ versions: CloudReportVersionSummary[] }>(
    res,
    'Could not load report version history'
  );
  return data.versions;
}

export async function restoreReportVersion(
  token: string,
  reportId: string,
  versionId: string
): Promise<{ summary: CloudReportSummary; document: ReportDocument }> {
  const res = await fetch(
    `/api/reports/${encodeURIComponent(reportId)}/versions/${encodeURIComponent(versionId)}/restore`,
    {
      method: 'POST',
      headers: authHeaders(token),
    }
  );
  const data = await readJsonOrThrow<{
    report: CloudReportSummary & { document: Partial<ReportDocument> };
  }>(res, 'Could not restore report version');
  return {
    summary: data.report,
    document: normalizeReportDocument(data.report.document),
  };
}

export async function fetchWorkspaceStatus(token: string): Promise<WorkspaceStatus> {
  const res = await fetch('/api/workspace/status', {
    headers: authHeaders(token),
  });
  return readJsonOrThrow<WorkspaceStatus>(res, 'Could not fetch workspace status');
}

export async function fetchSavedDatasets(token: string): Promise<CloudDatasetSummary[]> {
  const res = await fetch('/api/datasets', {
    headers: authHeaders(token),
  });
  const data = await readJsonOrThrow<{ datasets: CloudDatasetSummary[] }>(
    res,
    'Could not load datasets'
  );
  return data.datasets;
}

export async function saveDatasetToCloud(
  token: string,
  params: { id?: string; name: string; columns: ColumnSchema[]; rows: DataRow[] }
): Promise<CloudDatasetSummary> {
  const res = await fetch('/api/datasets', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify(params),
  });
  const data = await readJsonOrThrow<{ dataset: CloudDatasetSummary }>(
    res,
    'Could not save dataset'
  );
  return data.dataset;
}

export async function loadDatasetFromCloud(
  token: string,
  datasetId: string
): Promise<{ name: string; columns: ColumnSchema[]; rows: DataRow[] }> {
  const res = await fetch(`/api/datasets/${encodeURIComponent(datasetId)}`, {
    headers: authHeaders(token),
  });
  const data = await readJsonOrThrow<{
    dataset: { name: string; columns: ColumnSchema[]; rows: DataRow[] };
  }>(res, 'Could not load dataset');
  return data.dataset;
}

export async function deleteDatasetFromCloud(token: string, datasetId: string): Promise<void> {
  const res = await fetch(`/api/datasets/${encodeURIComponent(datasetId)}`, {
    method: 'DELETE',
    headers: authHeaders(token),
  });
  await readJsonOrThrow<{ ok: boolean }>(res, 'Could not delete dataset');
}

export async function createShareLink(
  token: string,
  reportId: string,
  options?: { label?: string; expiresInDays?: number }
): Promise<CloudShareLink> {
  const res = await fetch(`/api/reports/${encodeURIComponent(reportId)}/share`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify(options ?? {}),
  });
  const data = await readJsonOrThrow<{ share: CloudShareLink }>(
    res,
    'Could not create share link'
  );
  return data.share;
}

export async function listShareLinks(
  token: string,
  reportId: string
): Promise<CloudShareLink[]> {
  const res = await fetch(`/api/reports/${encodeURIComponent(reportId)}/shares`, {
    headers: authHeaders(token),
  });
  const data = await readJsonOrThrow<{ shares: CloudShareLink[] }>(
    res,
    'Could not load share links'
  );
  return data.shares;
}

export async function revokeShareLink(token: string, shareToken: string): Promise<void> {
  const res = await fetch(`/api/shares/${encodeURIComponent(shareToken)}`, {
    method: 'DELETE',
    headers: authHeaders(token),
  });
  await readJsonOrThrow<{ ok: boolean }>(res, 'Could not revoke share link');
}

export async function fetchSharedReport(shareToken: string): Promise<{
  title: string;
  label: string;
  createdAt: string;
  expiresAt: string | null;
  document: ReportDocument;
}> {
  const res = await fetch(`/api/shared/${encodeURIComponent(shareToken)}`);
  const data = await readJsonOrThrow<{
    title: string;
    label: string;
    createdAt: string;
    expiresAt: string | null;
    document: Partial<ReportDocument>;
  }>(res, 'Could not open shared report');
  return {
    title: data.title,
    label: data.label,
    createdAt: data.createdAt,
    expiresAt: data.expiresAt,
    document: normalizeReportDocument(data.document),
  };
}
