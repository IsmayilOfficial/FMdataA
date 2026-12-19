import 'dotenv/config';
import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import {
  ALLOWED_AGGREGATIONS,
  ALLOWED_ANOMALY_METHODS,
  ALLOWED_GRANULARITIES,
  ALLOWED_SORT_MODES,
  ALLOWED_VISUAL_TYPES,
  validateAndResolveAskDataResponse,
  validateAskDataRequest,
  validateTrendAnalysisRequest,
} from './src/utils/askDataSchema.ts';
import { SlidingWindowRateLimiter } from './src/utils/rateLimiter.ts';
import { MiniBISqliteStore, type SafeUserRecord } from './src/server/sqliteStore.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const API_REQUEST_BODY_LIMIT = '128kb';
const WORKSPACE_BODY_LIMIT = '10mb';
const GEMINI_TIMEOUT_MS = 15_000;
const apiRateLimiter = new SlidingWindowRateLimiter({
  maxRequests: 20,
  windowMs: 60_000,
});
const authRateLimiter = new SlidingWindowRateLimiter({
  maxRequests: 30,
  windowMs: 60_000,
});
const workspaceRateLimiter = new SlidingWindowRateLimiter({
  maxRequests: 120,
  windowMs: 60_000,
});

interface AuthenticatedRequest extends Request {
  authUser?: SafeUserRecord;
  bearerToken?: string;
}

class RequestTimeoutError extends Error {
  constructor(message = 'Gemini request timed out.') {
    super(message);
    this.name = 'RequestTimeoutError';
  }
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new RequestTimeoutError(`Upstream model timed out after ${timeoutMs}ms.`));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

function applyLimiter(limiter: SlidingWindowRateLimiter) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = getClientIp(req);
    const check = limiter.check(ip);
    res.setHeader('X-RateLimit-Limit', String(check.limit));
    res.setHeader('X-RateLimit-Remaining', String(check.remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(check.resetAtMs / 1000)));
    if (!check.allowed) {
      res.setHeader('Retry-After', String(check.retryAfterSeconds));
      res.status(429).json({
        error: `Rate limit exceeded. Try again in ${check.retryAfterSeconds}s.`,
      });
      return;
    }
    next();
  };
}

function makeStrictJsonParser(limit: string) {
  const parser = express.json({ limit });
  return (req: Request, res: Response, next: NextFunction): void => {
    parser(req, res, (err: unknown) => {
      if (!err) {
        next();
        return;
      }
      const errObj = err as { type?: string; status?: number };
      if (errObj?.type === 'entity.too.large' || errObj?.status === 413) {
        res.status(413).json({
          error: `Request payload exceeds the ${limit} limit.`,
        });
        return;
      }
      res.status(400).json({
        error: 'Malformed JSON request body.',
      });
    });
  };
}

function parseBasicCredentials(authHeader: string): { email: string; password: string } | null {
  if (!authHeader.startsWith('Basic ')) return null;
  try {
    const decoded = Buffer.from(authHeader.slice(6).trim(), 'base64').toString('utf8');
    const sepIdx = decoded.indexOf(':');
    if (sepIdx <= 0) return null;
    return {
      email: decoded.slice(0, sepIdx),
      password: decoded.slice(sepIdx + 1),
    };
  } catch {
    return null;
  }
}

function getGenAIClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function handleGeminiError(err: unknown, res: Response, fallbackMsg: string): void {
  if (err instanceof RequestTimeoutError) {
    res.status(504).json({
      error: 'The AI analysis service timed out. Please try again.',
    });
    return;
  }

  const status =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : 500;

  if (status === 400 || status === 403) {
    res.status(status).json({
      error: 'Gemini API key was rejected or is invalid. Check your key in Settings > Secrets.',
    });
    return;
  }
  if (status === 429) {
    res.status(429).json({
      error: 'Gemini API rate limit or quota reached. Try again in a moment.',
    });
    return;
  }

  res.status(502).json({
    error: fallbackMsg,
  });
}

function validateTrendAnalysisOutput(raw: unknown): raw is {
  headline: string;
  trends: Array<{ title: string; direction: string; metricHighlight: string; detail: string }>;
  insights: Array<{ category: string; finding: string; recommendation: string }>;
  nextQuestions: string[];
} {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.headline !== 'string' || !obj.headline.trim()) return false;
  if (!Array.isArray(obj.trends) || !Array.isArray(obj.insights)) return false;
  return true;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  const store = new MiniBISqliteStore();
  const smallJson = makeStrictJsonParser(API_REQUEST_BODY_LIMIT);
  const workspaceJson = makeStrictJsonParser(WORKSPACE_BODY_LIMIT);
  const aiRateLimit = applyLimiter(apiRateLimiter);
  const authRateLimit = applyLimiter(authRateLimiter);
  const workspaceRateLimit = applyLimiter(workspaceRateLimiter);

  const requireAuth = (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): void => {
    const authHeader = req.headers.authorization;
    if (typeof authHeader !== 'string' || !authHeader.trim()) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    if (authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
      const user = store.getUserByToken(token);
      if (!user) {
        res.status(401).json({ error: 'Invalid or expired session token.' });
        return;
      }
      req.authUser = user;
      req.bearerToken = token;
      next();
      return;
    }

    const basic = parseBasicCredentials(authHeader);
    if (basic) {
      const user = store.authenticateCredentials(basic.email, basic.password);
      if (!user) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }
      req.authUser = user;
      next();
      return;
    }

    res.status(401).json({ error: 'Unsupported authorization scheme.' });
  };

  // Authentication endpoints (SQLite-backed users, scrypt hashing, Basic + Bearer support)
  app.post('/api/auth/register', smallJson, authRateLimit, (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown> | undefined;
    const email = typeof body?.email === 'string' ? body.email : '';
    const password = typeof body?.password === 'string' ? body.password : '';
    const displayName = typeof body?.displayName === 'string' ? body.displayName : undefined;

    try {
      const created = store.createUser({ email, password, displayName });
      res.status(201).json(created);
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'INVALID_EMAIL') {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      if (code === 'WEAK_PASSWORD') {
        res.status(400).json({ error: 'Password must be at least 8 characters long.' });
        return;
      }
      if (code === 'EMAIL_EXISTS') {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }
      res.status(500).json({ error: 'Could not register account.' });
    }
  });

  app.post('/api/auth/login', smallJson, authRateLimit, (req: Request, res: Response) => {
    const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
    const basic = parseBasicCredentials(authHeader);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const email = basic ? basic.email : typeof body.email === 'string' ? body.email : '';
    const password = basic
      ? basic.password
      : typeof body.password === 'string'
        ? body.password
        : '';

    const user = store.authenticateCredentials(email, password);
    if (!user) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const token = store.createSession(user.id);
    res.json({ user, token });
  });

  app.get('/api/auth/me', workspaceRateLimit, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ user: req.authUser });
  });

  app.post('/api/auth/logout', smallJson, workspaceRateLimit, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (req.bearerToken) {
      store.revokeSession(req.bearerToken);
    }
    res.json({ ok: true });
  });

  // SQLite Dataset CRUD
  app.get('/api/datasets', workspaceRateLimit, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ datasets: store.listDatasets(req.authUser!.id) });
  });

  app.post('/api/datasets', workspaceJson, workspaceRateLimit, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const name = typeof body.name === 'string' ? body.name : 'Untitled dataset';
    const id = typeof body.id === 'string' ? body.id : undefined;
    if (!Array.isArray(body.columns) || !Array.isArray(body.rows)) {
      res.status(400).json({ error: 'Dataset payload must include "columns" and "rows" arrays.' });
      return;
    }
    const dataset = store.saveDataset(req.authUser!.id, {
      id,
      name,
      columns: body.columns,
      rows: body.rows,
    });
    res.status(201).json({ dataset });
  });

  app.get('/api/datasets/:id', workspaceRateLimit, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const datasetId = String(req.params.id ?? '');
    const dataset = store.getDataset(req.authUser!.id, datasetId);
    if (!dataset) {
      res.status(404).json({ error: 'Dataset not found.' });
      return;
    }
    res.json({ dataset });
  });

  app.delete('/api/datasets/:id', workspaceRateLimit, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const datasetId = String(req.params.id ?? '');
    const deleted = store.deleteDataset(req.authUser!.id, datasetId);
    if (!deleted) {
      res.status(404).json({ error: 'Dataset not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // SQLite Report CRUD
  app.get('/api/reports', workspaceRateLimit, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ reports: store.listReports(req.authUser!.id) });
  });

  app.post('/api/reports', workspaceJson, workspaceRateLimit, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const title = typeof body.title === 'string' ? body.title : 'Untitled report';
    const id = typeof body.id === 'string' ? body.id : undefined;
    const datasetId = typeof body.datasetId === 'string' ? body.datasetId : null;
    if (!body.document || typeof body.document !== 'object' || Array.isArray(body.document)) {
      res.status(400).json({ error: 'Report payload must include a "document" object.' });
      return;
    }
    const report = store.saveReport(req.authUser!.id, {
      id,
      title,
      datasetId,
      document: body.document as Record<string, unknown>,
    });
    res.status(201).json({ report });
  });

  app.get('/api/reports/:id', workspaceRateLimit, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const reportId = String(req.params.id ?? '');
    const report = store.getReport(req.authUser!.id, reportId);
    if (!report) {
      res.status(404).json({ error: 'Report not found.' });
      return;
    }
    res.json({ report });
  });

  app.delete('/api/reports/:id', workspaceRateLimit, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const reportId = String(req.params.id ?? '');
    const deleted = store.deleteReport(req.authUser!.id, reportId);
    if (!deleted) {
      res.status(404).json({ error: 'Report not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/reports/:id/versions', workspaceRateLimit, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const reportId = String(req.params.id ?? '');
    const versions = store.listReportVersions(req.authUser!.id, reportId);
    if (versions === null) {
      res.status(404).json({ error: 'Report not found.' });
      return;
    }
    res.json({ versions });
  });

  app.post(
    '/api/reports/:id/versions/:versionId/restore',
    smallJson,
    workspaceRateLimit,
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const reportId = String(req.params.id ?? '');
      const versionId = String(req.params.versionId ?? '');
      const restored = store.restoreReportVersion(req.authUser!.id, reportId, versionId);
      if (!restored) {
        res.status(404).json({ error: 'Report or version not found.' });
        return;
      }
      res.json({ report: restored });
    }
  );

  app.get('/api/workspace/status', workspaceRateLimit, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json(store.getStorageStatus(req.authUser!.id));
  });

  // Read-only Share Links
  app.get('/api/reports/:id/shares', workspaceRateLimit, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const reportId = String(req.params.id ?? '');
    const shares = store.listShareLinks(req.authUser!.id, reportId);
    if (shares === null) {
      res.status(404).json({ error: 'Report not found.' });
      return;
    }
    res.json({ shares });
  });

  app.post('/api/reports/:id/share', smallJson, workspaceRateLimit, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const reportId = String(req.params.id ?? '');
    const body = (req.body ?? {}) as Record<string, unknown>;
    const label = typeof body.label === 'string' ? body.label : undefined;
    const expiresInDays =
      typeof body.expiresInDays === 'number' && Number.isFinite(body.expiresInDays)
        ? body.expiresInDays
        : undefined;

    const share = store.createShareLink(req.authUser!.id, reportId, { label, expiresInDays });
    if (!share) {
      res.status(404).json({ error: 'Report not found.' });
      return;
    }
    res.status(201).json({ share });
  });

  app.delete('/api/shares/:token', workspaceRateLimit, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const token = String(req.params.token ?? '');
    const revoked = store.revokeShareLink(req.authUser!.id, token);
    if (!revoked) {
      res.status(404).json({ error: 'Share link not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/shared/:token', workspaceRateLimit, (req: Request, res: Response) => {
    const token = String(req.params.token ?? '');
    const shared = store.getSharedReportByToken(token);
    if (!shared) {
      res.status(404).json({ error: 'This shared report link is invalid, expired, or revoked.' });
      return;
    }
    res.json(shared);
  });

  app.post('/api/trend-analysis', smallJson, aiRateLimit, async (req: Request, res: Response) => {
    const ai = getGenAIClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const validation = validateTrendAnalysisRequest(req.body);
    if (!validation.ok) {
      res.status(validation.status).json({ error: validation.error });
      return;
    }

    const payloadSummary = validation.data;
    const seasonalityInstruction = payloadSummary.seasonalityDetection
      ? 'Seasonality Detection is ENABLED: specifically analyze the time series for recurring seasonal cycles, periodic peaks and troughs (monthly, quarterly, or annual patterns), and seasonal variance, and explicitly highlight seasonality findings in the trends and insights.'
      : 'Seasonality Detection is DISABLED: focus on overall directional trends, shifts, anomalies, and category drivers without performing seasonal cycle decomposition.';

    try {
      const response = await withTimeout(
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `Analyze this aggregated BI dataset summary (no raw rows included) and identify the most important trends, anomalies, and actionable business insights. ${seasonalityInstruction}\n\n${JSON.stringify(
            payloadSummary,
            null,
            2
          )}`,
          config: {
            systemInstruction: `You are a concise, precise business intelligence analyst. Base every claim strictly on the provided aggregated summaries, categories, and time series. Use plain, direct language with exact numbers and percentages. ${seasonalityInstruction} Return 3-4 key trends, 3-4 actionable insights, and 2-3 follow-up exploration prompts.`,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                headline: {
                  type: Type.STRING,
                  description: 'A single clear sentence summarizing the current filtered slice.',
                },
                trends: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      title: { type: Type.STRING },
                      direction: {
                        type: Type.STRING,
                        description: 'One of: up, down, mixed, stable',
                      },
                      metricHighlight: {
                        type: Type.STRING,
                        description: 'Short quantitative value like +18.4% or $42.5K',
                      },
                      detail: { type: Type.STRING },
                    },
                    required: ['title', 'direction', 'metricHighlight', 'detail'],
                  },
                },
                insights: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      category: {
                        type: Type.STRING,
                        description: 'Short label like Performance, Margin, Risk, or Seasonality',
                      },
                      finding: { type: Type.STRING },
                      recommendation: { type: Type.STRING },
                    },
                    required: ['category', 'finding', 'recommendation'],
                  },
                },
                nextQuestions: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description: '2-3 short next slices or filters worth checking on the dashboard.',
                },
              },
              required: ['headline', 'trends', 'insights', 'nextQuestions'],
            },
          },
        }),
        GEMINI_TIMEOUT_MS
      );

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini returned an empty analysis response.' });
        return;
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        res.status(502).json({ error: 'Model returned invalid JSON for trend analysis.' });
        return;
      }

      if (!validateTrendAnalysisOutput(parsed)) {
        res.status(502).json({ error: 'Model response did not match expected trend schema.' });
        return;
      }

      res.json({
        headline: parsed.headline.slice(0, 320),
        trends: parsed.trends.slice(0, 6),
        insights: parsed.insights.slice(0, 6),
        nextQuestions: Array.isArray(parsed.nextQuestions)
          ? parsed.nextQuestions.slice(0, 5)
          : [],
      });
    } catch (err: unknown) {
      handleGeminiError(err, res, 'Could not complete trend analysis.');
    }
  });

  app.post('/api/ask-data', smallJson, aiRateLimit, async (req: Request, res: Response) => {
    const ai = getGenAIClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const validation = validateAskDataRequest(req.body);
    if (!validation.ok) {
      res.status(validation.status).json({ error: validation.error });
      return;
    }

    const payload = validation.data;

    try {
      const response = await withTimeout(
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `User question: "${payload.question}"\n\nAggregated dataset schema & summary (no raw rows):\n${JSON.stringify(
            {
              datasetName: payload.datasetName,
              filteredRowCount: payload.filteredRowCount,
              totalRowCount: payload.totalRowCount,
              columns: payload.columns,
              measures: payload.measures,
              numericSummary: payload.numericSummary,
              categoryBreakdowns: payload.categoryBreakdowns,
              timeSeries: payload.timeSeries,
              activeFilters: payload.activeFilters,
            },
            null,
            2
          )}`,
          config: {
            systemInstruction: `You translate a user's business question into a declarative Mini BI chart configuration JSON.
STRICT RULES:
1. Pick ONLY column names that appear verbatim in "columns" or measure names in "measures".
2. visual.type MUST be one of: ${ALLOWED_VISUAL_TYPES.join(', ')}.
3. visual.aggregation MUST be one of: ${ALLOWED_AGGREGATIONS.join(', ')}.
4. visual.dateGranularity MUST be one of: ${ALLOWED_GRANULARITIES.join(', ')}.
5. Optional visual.sortMode MUST be one of: ${ALLOWED_SORT_MODES.join(', ')}.
6. Use "heatmap" with heatmapMode="correlation" for correlation questions across numeric metrics; "scatter" with categoryField + valueField (X) + secondaryValueField (Y) for relationships between two metrics; "combo" with valueField (bar) + secondaryValueField (line) for comparing two metrics over categories/time; "stacked_column" with secondaryCategoryField for stacked breakdowns; "line" with showForecast=true & showConfidenceBand=true for forecasts, or anomalyMethod="zscore"/"iqr" for anomalies; "waterfall", "treemap", "funnel", "gauge" when appropriate.
7. Only include "filters" when the user explicitly narrows to specific category/date values present in the summary.
8. Never output code, formulas, or executable syntax.`,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                visual: {
                  type: Type.OBJECT,
                  properties: {
                    type: { type: Type.STRING },
                    title: { type: Type.STRING },
                    categoryField: { type: Type.STRING },
                    secondaryCategoryField: { type: Type.STRING },
                    valueField: { type: Type.STRING },
                    secondaryValueField: { type: Type.STRING },
                    aggregation: { type: Type.STRING },
                    dateGranularity: { type: Type.STRING },
                    sortMode: { type: Type.STRING },
                    showTrendLine: { type: Type.BOOLEAN },
                    showForecast: { type: Type.BOOLEAN },
                    showConfidenceBand: { type: Type.BOOLEAN },
                    anomalyMethod: { type: Type.STRING },
                    heatmapMode: { type: Type.STRING },
                    gaugeTarget: { type: Type.NUMBER },
                    enableDrillDown: { type: Type.BOOLEAN },
                    tableConditionalFormatting: { type: Type.BOOLEAN },
                  },
                  required: [
                    'type',
                    'title',
                    'categoryField',
                    'valueField',
                    'aggregation',
                    'dateGranularity',
                  ],
                },
                filters: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      field: { type: Type.STRING },
                      values: {
                        type: Type.ARRAY,
                        items: { type: Type.STRING },
                      },
                      granularity: { type: Type.STRING },
                    },
                    required: ['field', 'values'],
                  },
                },
                explanation: {
                  type: Type.STRING,
                  description: 'One concise sentence explaining how the chart answers the question.',
                },
              },
              required: ['visual', 'filters', 'explanation'],
            },
          },
        }),
        GEMINI_TIMEOUT_MS
      );

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini returned an empty response.' });
        return;
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        res.status(502).json({ error: 'Model returned invalid JSON for visual configuration.' });
        return;
      }

      const checked = validateAndResolveAskDataResponse(
        parsed,
        payload.columns,
        payload.measures
      );
      if (!checked.ok) {
        res.status(502).json({
          error: `Model response failed schema validation: ${checked.error}`,
        });
        return;
      }

      res.json(checked.result);
    } catch (err: unknown) {
      handleGeminiError(err, res, 'Could not answer your data question.');
    }
  });

  app.post('/api/analyst', smallJson, aiRateLimit, async (req: Request, res: Response) => {
    const ai = getGenAIClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const validation = validateAskDataRequest(req.body);
    if (!validation.ok) {
      res.status(validation.status).json({ error: validation.error });
      return;
    }

    const payload = validation.data;
    const rawBody = (req.body ?? {}) as Record<string, unknown>;

    const verifiedFacts = Array.isArray(rawBody.verifiedFacts)
      ? rawBody.verifiedFacts
          .filter(
            (item): item is Record<string, unknown> => Boolean(item && typeof item === 'object')
          )
          .slice(0, 10)
          .map((item) => ({
            label: String(item.label ?? '').slice(0, 100),
            value: String(item.value ?? '').slice(0, 60),
            detail: String(item.detail ?? '').slice(0, 220),
          }))
          .filter((item) => item.label && item.value)
      : [];

    const history = Array.isArray(rawBody.history)
      ? rawBody.history
          .filter(
            (item): item is Record<string, unknown> => Boolean(item && typeof item === 'object')
          )
          .slice(-4)
          .map((item) => ({
            question: String(item.question ?? '').slice(0, 300),
            answer: String(item.answer ?? '').slice(0, 500),
          }))
          .filter((item) => item.question && item.answer)
      : [];

    const activeGoals = Array.isArray(rawBody.activeGoals)
      ? rawBody.activeGoals
          .filter(
            (item): item is Record<string, unknown> => Boolean(item && typeof item === 'object')
          )
          .slice(0, 6)
          .map((item) => ({
            name: String(item.name ?? '').slice(0, 80),
            category: String(item.category ?? '').slice(0, 30),
            metricField: String(item.metricField ?? '').slice(0, 60),
            actual: String(item.actual ?? '').slice(0, 40),
            target: String(item.target ?? '').slice(0, 40),
            status: String(item.status ?? '').slice(0, 24),
            variance: String(item.variance ?? '').slice(0, 40),
          }))
          .filter((item) => item.name)
      : [];

    const localDrivers = Array.isArray(rawBody.drivers)
      ? rawBody.drivers
          .filter(
            (item): item is Record<string, unknown> => Boolean(item && typeof item === 'object')
          )
          .slice(0, 4)
          .map((item) => ({
            label: String(item.label ?? '').slice(0, 80),
            impact: String(item.impact ?? '').slice(0, 80),
            direction: String(item.direction ?? 'neutral').slice(0, 16),
          }))
          .filter((item) => item.label)
      : [];

    const localCorrelations = Array.isArray(rawBody.correlations)
      ? rawBody.correlations
          .filter(
            (item): item is Record<string, unknown> => Boolean(item && typeof item === 'object')
          )
          .slice(0, 3)
          .map((item) => ({
            pair: String(item.pair ?? '').slice(0, 80),
            r: String(item.r ?? '').slice(0, 16),
            interpretation: String(item.interpretation ?? '').slice(0, 120),
          }))
          .filter((item) => item.pair)
      : [];

    const contextPayload = {
      datasetName: payload.datasetName,
      filteredRowCount: payload.filteredRowCount,
      totalRowCount: payload.totalRowCount,
      columns: payload.columns,
      measures: payload.measures,
      verifiedFacts,
      activeGoals,
      drivers: localDrivers,
      correlations: localCorrelations,
      numericSummary: payload.numericSummary,
      categoryBreakdowns: payload.categoryBreakdowns,
      timeSeries: payload.timeSeries,
      activeFilters: payload.activeFilters,
      recentConversation: history,
    };

    try {
      const interaction = await withTimeout(
        ai.interactions.create({
          model: 'gemini-4-hydrogen',
          system_instruction: `You are Mini BI's senior AI Business Analyst.
STRICT GROUNDING RULES:
1. Answer the user's business question strictly using the provided aggregated dataset summary, active filters, "activeGoals", "drivers", "correlations", and "verifiedFacts" computed locally.
2. NEVER invent, extrapolate, or fabricate numbers that are not supported by the summary or verifiedFacts.
3. When "activeGoals" are present and relevant, explicitly evaluate progress toward those targets (on track, exceeded, at risk, or behind).
4. Include concise "drivers" and "correlations" grounded verbatim in the provided context whenever helpful.
5. Clearly distinguish verified calculations (source: "verified_calculation") from estimates/directional interpretations (source: "estimate").
6. If the dataset lacks required columns or has too few rows to answer reliably, set insufficientData: true and explain what data is missing.
7. Do NOT output code, formulas, or raw SQL.
8. Optionally provide "suggestedVisual" ONLY when a chart helps answer the question, picking column names verbatim from "columns" or measure names from "measures".
9. Allowed visual types: ${ALLOWED_VISUAL_TYPES.join(', ')}. Allowed aggregations: ${ALLOWED_AGGREGATIONS.join(', ')}. Allowed granularities: ${ALLOWED_GRANULARITIES.join(', ')}. Allowed sortModes: ${ALLOWED_SORT_MODES.join(', ')}. Allowed anomalyMethods: ${ALLOWED_ANOMALY_METHODS.join(', ')}.
10. Respect active filters and mention when results reflect a filtered subset.
11. Provide 2-3 concrete, practical recommendations and 2-3 short follow-up questions.`,
          input: `Business question: "${payload.question}"\n\nVerified aggregated dataset context (no raw rows included):\n${JSON.stringify(
            contextPayload,
            null,
            2
          )}`,
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                answer: {
                  type: 'string',
                  description: 'Direct, plain-language executive answer grounded strictly in provided data.',
                },
                evidence: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      label: { type: 'string' },
                      value: { type: 'string' },
                      detail: { type: 'string' },
                      source: {
                        type: 'string',
                        description: 'Either verified_calculation or estimate',
                      },
                    },
                    required: ['label', 'value', 'detail', 'source'],
                  },
                },
                drivers: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      label: { type: 'string' },
                      impact: { type: 'string' },
                      direction: {
                        type: 'string',
                        description: 'One of: positive, negative, neutral',
                      },
                    },
                    required: ['label', 'impact', 'direction'],
                  },
                },
                correlations: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      pair: { type: 'string' },
                      r: { type: 'string' },
                      interpretation: { type: 'string' },
                    },
                    required: ['pair', 'r', 'interpretation'],
                  },
                },
                calculationNote: {
                  type: 'string',
                  description: 'Brief note explaining the aggregation, filters, and any caveats.',
                },
                recommendations: {
                  type: 'array',
                  items: { type: 'string' },
                },
                followUpQuestions: {
                  type: 'array',
                  items: { type: 'string' },
                },
                insufficientData: { type: 'boolean' },
                suggestedVisual: {
                  type: 'object',
                  properties: {
                    type: { type: 'string' },
                    title: { type: 'string' },
                    categoryField: { type: 'string' },
                    secondaryCategoryField: { type: 'string' },
                    valueField: { type: 'string' },
                    secondaryValueField: { type: 'string' },
                    aggregation: { type: 'string' },
                    dateGranularity: { type: 'string' },
                    sortMode: { type: 'string' },
                    showTrendLine: { type: 'boolean' },
                    showForecast: { type: 'boolean' },
                    showConfidenceBand: { type: 'boolean' },
                    anomalyMethod: { type: 'string' },
                    heatmapMode: { type: 'string' },
                    tableConditionalFormatting: { type: 'boolean' },
                  },
                  required: ['type', 'title', 'categoryField', 'valueField', 'aggregation', 'dateGranularity'],
                },
              },
              required: [
                'answer',
                'evidence',
                'calculationNote',
                'recommendations',
                'followUpQuestions',
                'insufficientData',
              ],
            },
          },
        }),
        GEMINI_TIMEOUT_MS
      );

      const rawText = (interaction.output_text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini returned an empty analyst response.' });
        return;
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        res.status(502).json({ error: 'Model returned invalid JSON for analyst response.' });
        return;
      }

      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        res.status(502).json({ error: 'Model response had an unexpected format.' });
        return;
      }

      const obj = parsed as Record<string, unknown>;
      if (typeof obj.answer !== 'string' || !obj.answer.trim()) {
        res.status(502).json({ error: 'Model response did not include an answer.' });
        return;
      }

      // Validate optional suggestedVisual strictly against real schema
      let validatedSuggestedVisual: Record<string, unknown> | undefined;
      if (obj.suggestedVisual && typeof obj.suggestedVisual === 'object') {
        const check = validateAndResolveAskDataResponse(
          {
            visual: obj.suggestedVisual,
            filters: [],
            explanation: obj.answer,
          },
          payload.columns,
          payload.measures
        );
        if (check.ok) {
          validatedSuggestedVisual = check.result.visual as unknown as Record<string, unknown>;
        }
      }

      res.json({
        answer: obj.answer.trim().slice(0, 1800),
        evidence: Array.isArray(obj.evidence) ? obj.evidence.slice(0, 6) : [],
        drivers: Array.isArray(obj.drivers) ? obj.drivers.slice(0, 4) : localDrivers,
        correlations: Array.isArray(obj.correlations)
          ? obj.correlations.slice(0, 3)
          : localCorrelations,
        calculationNote:
          typeof obj.calculationNote === 'string' ? obj.calculationNote.trim().slice(0, 420) : '',
        recommendations: Array.isArray(obj.recommendations)
          ? obj.recommendations.map((r) => String(r).slice(0, 260)).filter(Boolean).slice(0, 5)
          : [],
        followUpQuestions: Array.isArray(obj.followUpQuestions)
          ? obj.followUpQuestions.map((q) => String(q).slice(0, 160)).filter(Boolean).slice(0, 4)
          : [],
        insufficientData: Boolean(obj.insufficientData),
        ...(validatedSuggestedVisual ? { suggestedVisual: validatedSuggestedVisual } : {}),
      });
    } catch (err: unknown) {
      handleGeminiError(err, res, 'Could not complete business analyst request.');
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  } else {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Mini BI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Mini BI server:', err);
  process.exit(1);
});
