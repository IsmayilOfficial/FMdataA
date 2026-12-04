import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

interface TrendAnalysisRequestBody {
  datasetName?: unknown;
  filteredRowCount?: unknown;
  totalRowCount?: unknown;
  activeFilters?: unknown;
  columns?: unknown;
  numericSummary?: unknown;
  categoryBreakdowns?: unknown;
  timeSeries?: unknown;
  sampleRows?: unknown;
  seasonalityDetection?: unknown;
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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.post('/api/trend-analysis', async (req: Request, res: Response) => {
    const ai = getGenAIClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const body = (req.body ?? {}) as TrendAnalysisRequestBody;
    const datasetName =
      typeof body.datasetName === 'string' && body.datasetName.trim()
        ? body.datasetName.trim().slice(0, 120)
        : 'Current dataset';
    const filteredRowCount =
      typeof body.filteredRowCount === 'number' && Number.isFinite(body.filteredRowCount)
        ? body.filteredRowCount
        : 0;
    const totalRowCount =
      typeof body.totalRowCount === 'number' && Number.isFinite(body.totalRowCount)
        ? body.totalRowCount
        : filteredRowCount;

    if (filteredRowCount <= 0) {
      res.status(400).json({
        error: 'There are no rows in the current filtered dataset to analyze.',
      });
      return;
    }

    const seasonalityDetection = Boolean(body.seasonalityDetection);

    const payloadSummary = {
      datasetName,
      filteredRowCount,
      totalRowCount,
      seasonalityDetection,
      activeFilters: Array.isArray(body.activeFilters) ? body.activeFilters.slice(0, 20) : [],
      columns: Array.isArray(body.columns) ? body.columns.slice(0, 50) : [],
      numericSummary: Array.isArray(body.numericSummary) ? body.numericSummary.slice(0, 20) : [],
      categoryBreakdowns: Array.isArray(body.categoryBreakdowns)
        ? body.categoryBreakdowns.slice(0, 6)
        : [],
      timeSeries: Array.isArray(body.timeSeries) ? body.timeSeries.slice(0, 36) : [],
      sampleRows: Array.isArray(body.sampleRows) ? body.sampleRows.slice(0, 12) : [],
    };

    const seasonalityInstruction = seasonalityDetection
      ? 'Seasonality Detection is ENABLED: specifically analyze the time series for recurring seasonal cycles, periodic peaks and troughs (monthly, quarterly, or annual patterns), and seasonal variance, and explicitly highlight seasonality findings in the trends and insights.'
      : 'Seasonality Detection is DISABLED: focus on overall directional trends, shifts, anomalies, and category drivers without performing seasonal cycle decomposition.';

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Analyze this filtered BI dataset summary and identify the most important trends, anomalies, and actionable business insights. ${seasonalityInstruction}\n\n${JSON.stringify(
          payloadSummary,
          null,
          2
        )}`,
        config: {
          systemInstruction:
            `You are a concise, precise business intelligence analyst. Base every claim strictly on the provided numbers, categories, and time series. Use plain, direct language with exact numbers and percentages. ${seasonalityInstruction} Return 3-4 key trends, 3-4 actionable insights, and 2-3 follow-up exploration prompts.`,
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
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini returned an empty analysis response.' });
        return;
      }

      const parsed = JSON.parse(rawText) as Record<string, unknown>;
      res.json(parsed);
    } catch (err: unknown) {
      const status =
        typeof err === 'object' && err !== null && 'status' in err
          ? Number((err as { status?: unknown }).status)
          : 500;
      const message = err instanceof Error ? err.message : 'Failed to run Gemini trend analysis.';

      if (status === 400 || status === 403) {
        res.status(status).json({
          error:
            'Gemini API key was rejected or is invalid. Check your key in Settings > Secrets.',
        });
        return;
      }
      if (status === 429) {
        res.status(429).json({
          error: 'Gemini API rate limit or quota reached. Try again in a moment.',
        });
        return;
      }

      res.status(500).json({
        error: message || 'Could not complete trend analysis.',
      });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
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

startServer();
