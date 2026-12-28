import {
  type AggregatedDatum,
  type AggregationType,
  type ColumnNumberFormat,
  type ColumnSchema,
  type DataRow,
  type DateGranularity,
  type TrendLineType,
  isNumericColumnType,
} from '../types/bi.ts';
import { detectDateOrderForValues, parseDateValue, parseNumericValue } from './dataParser.ts';

export interface TrendConfidenceBandPoint {
  lower: number;
  upper: number;
}

export interface ForecastBandPoint {
  index: number;
  label: string;
  predicted: number;
  lower: number;
  upper: number;
}

export interface TrendRegressionOutput {
  values: number[];
  slopes: number[];
  slope: number | null;
  intercept: number | null;
  meanValue: number;
  rSquared: number;
  equation: string;
  formulaLabel: string;
  seriesName: string;
  standardError: number;
  confidenceBands: TrendConfidenceBandPoint[];
  forecastPoints: ForecastBandPoint[];
  outlierIndices: number[];
  excludedOutlierCount: number;
}

export type AnomalyMethod = 'none' | 'zscore' | 'iqr';

export interface AnomalyPointResult {
  index: number;
  value: number;
  isAnomaly: boolean;
  score: number;
  lowerBound: number;
  upperBound: number;
  direction: 'high' | 'low' | 'normal';
}

export interface CorrelationCell {
  rowField: string;
  colField: string;
  r: number | null;
  pairCount: number;
}

export interface CorrelationMatrixOutput {
  fields: string[];
  cells: CorrelationCell[];
}

export interface DrillPath {
  year?: string;
  quarter?: string;
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatCompactNumber(val: number): string {
  if (!Number.isFinite(val)) return '0';
  const abs = Math.abs(val);
  if (abs === 0 || abs < 1e-12) return '0';
  if (abs < 0.01) return val.toExponential(2);
  if (abs < 1) return val.toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
  if (abs >= 1_000_000) return `${(val / 1_000_000).toFixed(2)}M`;
  if (abs >= 10_000) return `${(val / 1_000).toFixed(1)}K`;
  return Number(val.toFixed(2)).toLocaleString();
}

/**
 * 97.5th percentile critical value of Student's t-distribution (two-sided 95% confidence).
 */
export function getTCritical95(df: number): number {
  if (!Number.isFinite(df) || df <= 1) return 4.303;
  if (df === 2) return 4.303;
  if (df === 3) return 3.182;
  if (df === 4) return 2.776;
  if (df === 5) return 2.571;
  if (df <= 8) return 2.365;
  if (df <= 12) return 2.201;
  if (df <= 20) return 2.086;
  if (df <= 30) return 2.042;
  if (df <= 60) return 2.000;
  return 1.96;
}

/**
 * Householder QR least-squares solver for A (n x p) and b (n), with n >= p.
 * Avoids squaring the condition number as normal equations (A^T A) do.
 * Returns { coeffs, R } where R is upper triangular (p x p).
 */
export function householderQR(
  A: number[][],
  b: number[]
): { coeffs: number[]; R: number[][] } | null {
  const n = A.length;
  if (n === 0) return null;
  const p = A[0].length;
  if (p === 0 || n < p) return null;

  const M = A.map((row) => [...row]);
  const y = [...b];

  for (let k = 0; k < p; k++) {
    let normSq = 0;
    for (let i = k; i < n; i++) {
      normSq += M[i][k] * M[i][k];
    }
    const norm = Math.sqrt(normSq);
    if (!Number.isFinite(norm) || norm < 1e-12) {
      return null;
    }

    const alpha = M[k][k] >= 0 ? -norm : norm;
    const v = new Array<number>(n - k).fill(0);
    v[0] = M[k][k] - alpha;
    for (let i = k + 1; i < n; i++) {
      v[i - k] = M[i][k];
    }

    let vDotV = 0;
    for (let i = 0; i < v.length; i++) {
      vDotV += v[i] * v[i];
    }
    if (vDotV < 1e-18) continue;

    // Apply reflection H = I - 2 * v v^T / (v^T v) to remaining columns of M
    for (let j = k; j < p; j++) {
      let vDotCol = 0;
      for (let i = 0; i < v.length; i++) {
        vDotCol += v[i] * M[k + i][j];
      }
      const scale = (2 * vDotCol) / vDotV;
      for (let i = 0; i < v.length; i++) {
        M[k + i][j] -= scale * v[i];
      }
    }

    // Apply reflection to rhs y
    let vDotY = 0;
    for (let i = 0; i < v.length; i++) {
      vDotY += v[i] * y[k + i];
    }
    const scaleY = (2 * vDotY) / vDotV;
    for (let i = 0; i < v.length; i++) {
      y[k + i] -= scaleY * v[i];
    }
  }

  // Extract upper triangular R (p x p) and back-substitute R * coeffs = y[0..p-1]
  const R: number[][] = Array.from({ length: p }, (_, r) =>
    Array.from({ length: p }, (_, c) => (c >= r ? M[r][c] : 0))
  );
  const coeffs = new Array<number>(p).fill(0);
  for (let i = p - 1; i >= 0; i--) {
    if (Math.abs(R[i][i]) < 1e-12) return null;
    let sum = y[i];
    for (let j = i + 1; j < p; j++) {
      sum -= R[i][j] * coeffs[j];
    }
    const val = sum / R[i][i];
    if (!Number.isFinite(val)) return null;
    coeffs[i] = val;
  }

  return { coeffs, R };
}

/**
 * Computes leverage h_0 = z_0^T (R^T R)^(-1) z_0 by solving R^T u = z_0 via forward substitution
 * and returning ||u||^2. Numerically stable without ever forming (A^T A)^(-1).
 */
function computeLeverageFromR(R: number[][], z0: number[]): number {
  const p = R.length;
  const u = new Array<number>(p).fill(0);
  for (let i = 0; i < p; i++) {
    let sum = z0[i];
    for (let j = 0; j < i; j++) {
      // (R^T)[i][j] === R[j][i]
      sum -= R[j][i] * u[j];
    }
    const diag = R[i][i];
    if (Math.abs(diag) < 1e-12) return 1;
    u[i] = sum / diag;
  }
  let h = 0;
  for (let i = 0; i < p; i++) {
    h += u[i] * u[i];
  }
  return Number.isFinite(h) ? Math.max(0, h) : 1;
}

export function computeRSquared(actual: number[], predicted: number[]): number {
  const n = Math.min(actual.length, predicted.length);
  if (n < 2) return 1;
  const mean = actual.slice(0, n).reduce((a, b) => a + b, 0) / n;
  let ssTot = 0;
  let ssRes = 0;
  for (let i = 0; i < n; i++) {
    const da = actual[i] - mean;
    const dr = actual[i] - predicted[i];
    ssTot += da * da;
    ssRes += dr * dr;
  }
  if (ssTot < 1e-12) return ssRes < 1e-12 ? 1 : 0;
  const r2 = 1 - ssRes / ssTot;
  return Number.isFinite(r2) ? Math.max(0, Math.min(1, r2)) : 0;
}

function buildForecastStepLabel(lastLabel: string, step: number): string {
  const isoDateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(lastLabel);
  if (isoDateMatch) {
    const dt = new Date(
      Number(isoDateMatch[1]),
      Number(isoDateMatch[2]) - 1,
      Number(isoDateMatch[3]) + step
    );
    const yyyy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  const monthNamesMatch = /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{4})$/.exec(
    lastLabel
  );
  if (monthNamesMatch) {
    const monthIdx = MONTH_NAMES.indexOf(monthNamesMatch[1]);
    const year = Number(monthNamesMatch[2]);
    if (monthIdx >= 0) {
      const dt = new Date(year, monthIdx + step, 1);
      return `${MONTH_NAMES[dt.getMonth()]} ${dt.getFullYear()}`;
    }
  }

  const quarterMatch = /^(\d{4})\s+Q([1-4])$/.exec(lastLabel);
  if (quarterMatch) {
    const baseYear = Number(quarterMatch[1]);
    const baseQ = Number(quarterMatch[2]) - 1;
    const totalQ = baseYear * 4 + baseQ + step;
    const nextYear = Math.floor(totalQ / 4);
    const nextQ = (totalQ % 4) + 1;
    return `${nextYear} Q${nextQ}`;
  }

  const yearMatch = /^(\d{4})$/.exec(lastLabel);
  if (yearMatch) {
    return String(Number(yearMatch[1]) + step);
  }

  return `Forecast +${step}`;
}

export function computeTrendRegression(
  chartData: AggregatedDatum[],
  trendType: TrendLineType,
  _aggregation: AggregationType = 'sum',
  _columnFormat?: ColumnNumberFormat,
  options?: {
    forecastSteps?: number;
    excludeOutliersIQR?: boolean;
    iqrMultiplier?: number;
  }
): TrendRegressionOutput {
  const n = chartData.length;
  const forecastSteps = Math.max(0, Math.min(12, Math.round(options?.forecastSteps ?? 0)));

  if (n === 0) {
    return {
      values: [],
      slopes: [],
      slope: null,
      intercept: null,
      meanValue: 0,
      rSquared: 0,
      equation: '',
      formulaLabel: '',
      seriesName: 'Linear trend',
      standardError: 0,
      confidenceBands: [],
      forecastPoints: [],
      outlierIndices: [],
      excludedOutlierCount: 0,
    };
  }

  const yValues = chartData.map((d) => d.value);
  const lastLabel = chartData[n - 1].label;

  let outlierIndices: number[] = [];
  if (options?.excludeOutliersIQR && n >= 4) {
    const iqrResults = detectAnomaliesIQR(yValues, options.iqrMultiplier ?? 1.5);
    const candidateOutliers = iqrResults.filter((r) => r.isAnomaly).map((r) => r.index);
    if (n - candidateOutliers.length >= 2) {
      outlierIndices = candidateOutliers;
    }
  }
  const outlierSet = new Set(outlierIndices);
  const excludedOutlierCount = outlierIndices.length;

  const inliers = chartData
    .map((d, idx) => ({ x: idx, y: d.value }))
    .filter((pt) => !outlierSet.has(pt.x));
  const mInliers = inliers.length;
  const inlierX = inliers.map((pt) => pt.x);
  const inlierY = inliers.map((pt) => pt.y);

  const meanX = inlierX.reduce((acc, x) => acc + x, 0) / mInliers;
  const meanValue = inlierY.reduce((acc, y) => acc + y, 0) / mInliers;

  let varX = 0;
  for (let i = 0; i < mInliers; i++) {
    const dx = inlierX[i] - meanX;
    varX += dx * dx;
  }
  const stdX = varX > 0 ? Math.sqrt(varX / mInliers) : 1;
  const toZ = (x: number) => (x - meanX) / stdX;

  const computeLinearResult = (): TrendRegressionOutput => {
    let num = 0;
    let den = 0;
    for (let i = 0; i < mInliers; i++) {
      const dx = inlierX[i] - meanX;
      num += dx * (inlierY[i] - meanValue);
      den += dx * dx;
    }
    const slope = den > 0 ? num / den : 0;
    const intercept = meanValue - slope * meanX;
    const predicted = chartData.map((_, idx) => intercept + slope * idx);
    const inlierPredicted = inliers.map((pt) => intercept + slope * pt.x);
    const rSquared = computeRSquared(inlierY, inlierPredicted);

    // Centered QR matrix for accurate leverage on confidence & forecast bands
    const A = inliers.map((pt) => [1, toZ(pt.x)]);
    const qr = householderQR(A, inlierY);
    const df = Math.max(1, mInliers - 2);
    let ssRes = 0;
    for (let i = 0; i < mInliers; i++) {
      const err = inlierY[i] - inlierPredicted[i];
      ssRes += err * err;
    }
    const standardError = mInliers > 2 ? Math.sqrt(ssRes / df) : 0;
    const tCrit = getTCritical95(df);

    const confidenceBands: TrendConfidenceBandPoint[] = chartData.map((_, idx) => {
      const leverage = qr
        ? computeLeverageFromR(qr.R, [1, toZ(idx)])
        : 1 / Math.max(1, mInliers);
      const margin = mInliers >= 3 ? tCrit * standardError * Math.sqrt(Math.max(0, leverage)) : 0;
      const pred = predicted[idx];
      return {
        lower: pred - margin,
        upper: pred + margin,
      };
    });

    const forecastPoints: ForecastBandPoint[] = [];
    for (let s = 1; s <= forecastSteps; s++) {
      const xNew = n - 1 + s;
      const yPred = intercept + slope * xNew;
      const leverage = qr ? computeLeverageFromR(qr.R, [1, toZ(xNew)]) : 1 + (s * s) / Math.max(1, mInliers);
      const margin = mInliers >= 3 ? tCrit * standardError * Math.sqrt(1 + leverage) : 0;
      forecastPoints.push({
        index: xNew,
        label: buildForecastStepLabel(lastLabel, s),
        predicted: yPred,
        lower: yPred - margin,
        upper: yPred + margin,
      });
    }

    const slopeSign = slope < 0 ? '-' : '';
    const intOp = intercept < 0 ? '-' : '+';
    const equation = `y = ${slopeSign}${formatCompactNumber(Math.abs(slope))}x ${intOp} ${formatCompactNumber(Math.abs(intercept))}`;
    return {
      values: predicted,
      slopes: chartData.map(() => slope),
      slope,
      intercept,
      meanValue,
      rSquared,
      equation,
      formulaLabel: `${equation} (R² = ${rSquared.toFixed(3)})`,
      seriesName: 'Linear trend',
      standardError,
      confidenceBands,
      forecastPoints,
      outlierIndices,
      excludedOutlierCount,
    };
  };

  if (trendType === 'exponential') {
    const positivePoints = inliers.filter((p) => p.y > 0);
    if (positivePoints.length >= 2) {
      const m = positivePoints.length;
      const avgX = positivePoints.reduce((acc, p) => acc + p.x, 0) / m;
      const avgLnY = positivePoints.reduce((acc, p) => acc + Math.log(p.y), 0) / m;
      let num = 0;
      let den = 0;
      for (const p of positivePoints) {
        const dx = p.x - avgX;
        num += dx * (Math.log(p.y) - avgLnY);
        den += dx * dx;
      }
      const b = den > 0 ? num / den : 0;
      const lnA = avgLnY - b * avgX;
      const a = Math.exp(lnA);
      const predicted = chartData.map((_, idx) => a * Math.exp(b * idx));
      const inlierPredicted = positivePoints.map((pt) => a * Math.exp(b * pt.x));
      const inlierPosY = positivePoints.map((pt) => pt.y);

      if (Number.isFinite(a) && Number.isFinite(b) && predicted.every(Number.isFinite)) {
        const rSquared = computeRSquared(inlierPosY, inlierPredicted);
        const A = positivePoints.map((p) => [1, toZ(p.x)]);
        const lnY = positivePoints.map((p) => Math.log(p.y));
        const qr = householderQR(A, lnY);
        const df = Math.max(1, m - 2);
        let ssResLn = 0;
        for (const p of positivePoints) {
          const errLn = Math.log(p.y) - (lnA + b * p.x);
          ssResLn += errLn * errLn;
        }
        const seLn = m > 2 ? Math.sqrt(ssResLn / df) : 0;
        const tCrit = getTCritical95(df);

        let ssRes = 0;
        for (let i = 0; i < m; i++) {
          const err = inlierPosY[i] - inlierPredicted[i];
          ssRes += err * err;
        }
        const standardError = m > 2 ? Math.sqrt(ssRes / Math.max(1, m - 2)) : 0;

        const confidenceBands: TrendConfidenceBandPoint[] = chartData.map((_, idx) => {
          const logPred = lnA + b * idx;
          const leverage = qr ? computeLeverageFromR(qr.R, [1, toZ(idx)]) : 1 / Math.max(1, m);
          const marginLn = m >= 3 ? tCrit * seLn * Math.sqrt(Math.max(0, leverage)) : 0;
          return {
            lower: Math.exp(Math.max(-50, logPred - marginLn)),
            upper: Math.exp(Math.min(50, logPred + marginLn)),
          };
        });

        const forecastPoints: ForecastBandPoint[] = [];
        for (let s = 1; s <= forecastSteps; s++) {
          const xNew = n - 1 + s;
          const logPred = lnA + b * xNew;
          const yPred = Math.exp(Math.min(50, logPred));
          const leverage = qr ? computeLeverageFromR(qr.R, [1, toZ(xNew)]) : 1;
          const marginLn = m >= 3 ? tCrit * seLn * Math.sqrt(1 + leverage) : 0;
          forecastPoints.push({
            index: xNew,
            label: buildForecastStepLabel(lastLabel, s),
            predicted: yPred,
            lower: Math.exp(Math.max(-50, logPred - marginLn)),
            upper: Math.exp(Math.min(50, logPred + marginLn)),
          });
        }

        const slopes = predicted.map((yVal) => b * yVal);
        const equation = `y = ${formatCompactNumber(a)}e^(${b.toFixed(3)}x)`;
        return {
          values: predicted,
          slopes,
          slope: slopes[Math.floor(n / 2)] ?? null,
          intercept: a,
          meanValue,
          rSquared,
          equation,
          formulaLabel: `${equation} (R² = ${rSquared.toFixed(3)})`,
          seriesName: 'Exponential trend',
          standardError,
          confidenceBands,
          forecastPoints,
          outlierIndices,
          excludedOutlierCount,
        };
      }
    }
    return computeLinearResult();
  }

  if (trendType === 'polynomial' && mInliers >= 3) {
    // Centered & scaled QR design matrix [1, z, z^2] avoids ill-conditioning for large indices
    const A = inliers.map((pt) => {
      const z = toZ(pt.x);
      return [1, z, z * z];
    });
    const qr = householderQR(A, inlierY);
    if (qr) {
      const [c0, c1, c2] = qr.coeffs;
      // Convert polynomial in z = (x - meanX) / stdX back to x:
      // y(x) = c0 + c1*(x-m)/s + c2*(x-m)^2/s^2 = a*x^2 + b*x + c
      const invS = 1 / stdX;
      const invS2 = invS * invS;
      const a = c2 * invS2;
      const b = c1 * invS - 2 * c2 * meanX * invS2;
      const c = c0 - c1 * meanX * invS + c2 * meanX * meanX * invS2;

      const evalInZ = (x: number) => {
        const z = toZ(x);
        return c0 + c1 * z + c2 * z * z;
      };
      const predicted = chartData.map((_, idx) => evalInZ(idx));
      const inlierPredicted = inliers.map((pt) => evalInZ(pt.x));
      if (predicted.every(Number.isFinite)) {
        const rSquared = computeRSquared(inlierY, inlierPredicted);
        const df = Math.max(1, mInliers - 3);
        let ssRes = 0;
        for (let i = 0; i < mInliers; i++) {
          const err = inlierY[i] - inlierPredicted[i];
          ssRes += err * err;
        }
        const standardError = mInliers > 3 ? Math.sqrt(ssRes / df) : 0;
        const tCrit = getTCritical95(df);

        const confidenceBands: TrendConfidenceBandPoint[] = chartData.map((_, idx) => {
          const z = toZ(idx);
          const leverage = computeLeverageFromR(qr.R, [1, z, z * z]);
          const margin = mInliers >= 4 ? tCrit * standardError * Math.sqrt(Math.max(0, leverage)) : 0;
          const pred = predicted[idx];
          return {
            lower: pred - margin,
            upper: pred + margin,
          };
        });

        const forecastPoints: ForecastBandPoint[] = [];
        for (let s = 1; s <= forecastSteps; s++) {
          const xNew = n - 1 + s;
          const zNew = toZ(xNew);
          const yPred = evalInZ(xNew);
          const leverage = computeLeverageFromR(qr.R, [1, zNew, zNew * zNew]);
          const margin = mInliers >= 4 ? tCrit * standardError * Math.sqrt(1 + leverage) : 0;
          forecastPoints.push({
            index: xNew,
            label: buildForecastStepLabel(lastLabel, s),
            predicted: yPred,
            lower: yPred - margin,
            upper: yPred + margin,
          });
        }

        const slopes = chartData.map((_, idx) => (c1 + 2 * c2 * toZ(idx)) / stdX);
        const aSign = a < 0 ? '-' : '';
        const bOp = b < 0 ? '-' : '+';
        const cOp = c < 0 ? '-' : '+';
        const equation = `y = ${aSign}${formatCompactNumber(Math.abs(a))}x² ${bOp} ${formatCompactNumber(Math.abs(b))}x ${cOp} ${formatCompactNumber(Math.abs(c))}`;
        return {
          values: predicted,
          slopes,
          slope: slopes[Math.floor(n / 2)] ?? null,
          intercept: c,
          meanValue,
          rSquared,
          equation,
          formulaLabel: `${equation} (R² = ${rSquared.toFixed(3)})`,
          seriesName: 'Polynomial trend',
          standardError,
          confidenceBands,
          forecastPoints,
          outlierIndices,
          excludedOutlierCount,
        };
      }
    }
  }

  return computeLinearResult();
}

export function detectAnomaliesZScore(
  values: number[],
  threshold = 2.0
): AnomalyPointResult[] {
  const n = values.length;
  if (n < 3) {
    return values.map((v, i) => ({
      index: i,
      value: v,
      isAnomaly: false,
      score: 0,
      lowerBound: v,
      upperBound: v,
      direction: 'normal',
    }));
  }

  const safeThreshold = Number.isFinite(threshold) && threshold > 0 ? threshold : 2.0;
  const mean = values.reduce((a, b) => a + b, 0) / n;
  const variance = values.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) / (n - 1);
  const stdDev = Math.sqrt(Math.max(0, variance));

  if (stdDev < 1e-12) {
    return values.map((v, i) => ({
      index: i,
      value: v,
      isAnomaly: false,
      score: 0,
      lowerBound: mean,
      upperBound: mean,
      direction: 'normal',
    }));
  }

  const lowerBound = mean - safeThreshold * stdDev;
  const upperBound = mean + safeThreshold * stdDev;

  return values.map((v, index) => {
    const z = (v - mean) / stdDev;
    const isAnomaly = Math.abs(z) >= safeThreshold;
    return {
      index,
      value: v,
      isAnomaly,
      score: z,
      lowerBound,
      upperBound,
      direction: !isAnomaly ? 'normal' : z > 0 ? 'high' : 'low',
    };
  });
}

function quantileSorted(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0];
  const pos = (sorted.length - 1) * p;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  const frac = pos - lo;
  return sorted[lo] * (1 - frac) + sorted[hi] * frac;
}

export function detectAnomaliesIQR(
  values: number[],
  multiplier = 1.5
): AnomalyPointResult[] {
  const n = values.length;
  if (n < 4) {
    return values.map((v, i) => ({
      index: i,
      value: v,
      isAnomaly: false,
      score: 0,
      lowerBound: v,
      upperBound: v,
      direction: 'normal',
    }));
  }

  const k = Number.isFinite(multiplier) && multiplier > 0 ? multiplier : 1.5;
  const sorted = [...values].sort((a, b) => a - b);
  const q1 = quantileSorted(sorted, 0.25);
  const q3 = quantileSorted(sorted, 0.75);
  const iqr = q3 - q1;
  const lowerBound = q1 - k * iqr;
  const upperBound = q3 + k * iqr;

  return values.map((v, index) => {
    const isLow = v < lowerBound - 1e-12;
    const isHigh = v > upperBound + 1e-12;
    const isAnomaly = iqr > 1e-12 ? isLow || isHigh : false;
    const score =
      iqr > 1e-12
        ? isHigh
          ? (v - q3) / iqr
          : isLow
            ? (v - q1) / iqr
            : 0
        : 0;
    return {
      index,
      value: v,
      isAnomaly,
      score,
      lowerBound,
      upperBound,
      direction: isHigh && isAnomaly ? 'high' : isLow && isAnomaly ? 'low' : 'normal',
    };
  });
}

export function detectLineAnomalies(
  values: number[],
  method: AnomalyMethod,
  threshold?: number
): AnomalyPointResult[] {
  if (method === 'zscore') {
    return detectAnomaliesZScore(values, threshold ?? 2.0);
  }
  if (method === 'iqr') {
    return detectAnomaliesIQR(values, threshold ?? 1.5);
  }
  return values.map((v, index) => ({
    index,
    value: v,
    isAnomaly: false,
    score: 0,
    lowerBound: v,
    upperBound: v,
    direction: 'normal',
  }));
}

export function computeCorrelationMatrix(
  rows: DataRow[],
  columns: ColumnSchema[]
): CorrelationMatrixOutput {
  const numericCols = columns.filter((c) => isNumericColumnType(c.type)).slice(0, 12);
  const fields = numericCols.map((c) => c.name);
  if (fields.length === 0) {
    return { fields: [], cells: [] };
  }

  const parsedVectors = fields.map((field) =>
    rows.map((row) => parseNumericValue(row[field]))
  );

  const cells: CorrelationCell[] = [];
  for (let i = 0; i < fields.length; i++) {
    const vecA = parsedVectors[i];
    for (let j = 0; j < fields.length; j++) {
      const vecB = parsedVectors[j];
      if (i === j) {
        let validCount = 0;
        for (let k = 0; k < vecA.length; k++) {
          if (vecA[k] !== null) validCount++;
        }
        cells.push({
          rowField: fields[i],
          colField: fields[j],
          r: validCount > 0 ? 1 : null,
          pairCount: validCount,
        });
        continue;
      }

      let count = 0;
      let sumA = 0;
      let sumB = 0;
      for (let k = 0; k < rows.length; k++) {
        const a = vecA[k];
        const b = vecB[k];
        if (a !== null && b !== null) {
          count++;
          sumA += a;
          sumB += b;
        }
      }

      if (count < 2) {
        cells.push({
          rowField: fields[i],
          colField: fields[j],
          r: null,
          pairCount: count,
        });
        continue;
      }

      const meanA = sumA / count;
      const meanB = sumB / count;
      let num = 0;
      let denA = 0;
      let denB = 0;
      for (let k = 0; k < rows.length; k++) {
        const a = vecA[k];
        const b = vecB[k];
        if (a !== null && b !== null) {
          const da = a - meanA;
          const db = b - meanB;
          num += da * db;
          denA += da * da;
          denB += db * db;
        }
      }
      const denom = Math.sqrt(denA * denB);
      const r =
        denom > 1e-12
          ? Math.max(-1, Math.min(1, num / denom))
          : null;

      cells.push({
        rowField: fields[i],
        colField: fields[j],
        r,
        pairCount: count,
      });
    }
  }

  return { fields, cells };
}

export function resolveEffectiveDrillGranularity(
  baseGranularity: DateGranularity,
  drillPath: DrillPath | undefined,
  enableDrillDown: boolean
): DateGranularity {
  if (!enableDrillDown) return baseGranularity;
  if (drillPath?.quarter) return 'month';
  if (drillPath?.year) return 'quarter';
  return 'year';
}

export function advanceDrillPath(
  current: DrillPath | undefined,
  clickedBucketKey: string,
  currentGranularity: DateGranularity
): DrillPath | null {
  if (currentGranularity === 'year') {
    if (!/^\d{4}$/.test(clickedBucketKey)) return null;
    return { year: clickedBucketKey };
  }
  if (currentGranularity === 'quarter') {
    const match = /^(\d{4})-Q([1-4])$/.exec(clickedBucketKey);
    if (!match) return null;
    return {
      year: current?.year ?? match[1],
      quarter: clickedBucketKey,
    };
  }
  return null;
}

export function filterRowsByDrillPath(
  rows: DataRow[],
  columns: ColumnSchema[],
  dateField: string,
  drillPath: DrillPath | undefined
): DataRow[] {
  if (!drillPath || (!drillPath.year && !drillPath.quarter)) return rows;
  const col = columns.find((c) => c.name === dateField);
  if (!col || col.type !== 'date') return rows;

  const samples = rows.slice(0, 250).map((r) => r[dateField]);
  const dayFirst = detectDateOrderForValues(samples);

  return rows.filter((row) => {
    const parsed = parseDateValue(row[dateField], dayFirst);
    if (!parsed) return false;
    const yearStr = String(parsed.getFullYear());
    if (drillPath.year && yearStr !== drillPath.year) {
      return false;
    }
    if (drillPath.quarter) {
      const q = Math.floor(parsed.getMonth() / 3) + 1;
      if (`${yearStr}-Q${q}` !== drillPath.quarter) {
        return false;
      }
    }
    return true;
  });
}

export interface TrendlineIntersectionPoint {
  isIntersection: boolean;
  kind: 'exact' | 'crossing' | 'none';
  residual: number;
}

/**
 * Identifies data points that intersect with a regression trendline:
 * - 'exact': point falls within a tight tolerance (<= 2% of value spread) of the trendline
 * - 'crossing': segment residual changes sign between adjacent points, highlighting the nearest endpoint
 */
export function detectTrendlineIntersections(
  actualValues: number[],
  trendValues: number[]
): TrendlineIntersectionPoint[] {
  const n = actualValues.length;
  if (n === 0 || trendValues.length !== n) {
    return actualValues.map(() => ({
      isIntersection: false,
      kind: 'none',
      residual: 0,
    }));
  }

  let minVal = Infinity;
  let maxVal = -Infinity;
  const residuals: number[] = new Array(n);

  for (let i = 0; i < n; i++) {
    const y = actualValues[i];
    const t = trendValues[i];
    if (Number.isFinite(y)) {
      if (y < minVal) minVal = y;
      if (y > maxVal) maxVal = y;
    }
    residuals[i] = Number.isFinite(y) && Number.isFinite(t) ? y - t : NaN;
  }

  const spread = Number.isFinite(minVal) && Number.isFinite(maxVal) ? maxVal - minVal : 0;
  const tolerance = spread > 0 ? Math.max(1e-6, spread * 0.025) : 1e-6;

  const result: TrendlineIntersectionPoint[] = residuals.map((res) => {
    if (!Number.isFinite(res)) {
      return { isIntersection: false, kind: 'none', residual: 0 };
    }
    if (Math.abs(res) <= tolerance) {
      return { isIntersection: true, kind: 'exact', residual: res };
    }
    return { isIntersection: false, kind: 'none', residual: res };
  });

  // Check sign crossings between consecutive points when neither endpoint is already an exact hit
  for (let i = 1; i < n; i++) {
    const rPrev = residuals[i - 1];
    const rCurr = residuals[i];
    if (!Number.isFinite(rPrev) || !Number.isFinite(rCurr)) continue;
    if ((rPrev < 0 && rCurr > 0) || (rPrev > 0 && rCurr < 0)) {
      if (result[i - 1].isIntersection || result[i].isIntersection) continue;
      const targetIdx = Math.abs(rPrev) <= Math.abs(rCurr) ? i - 1 : i;
      result[targetIdx] = {
        isIntersection: true,
        kind: 'crossing',
        residual: residuals[targetIdx],
      };
    }
  }

  return result;
}

export interface KpiPeriodComparisonResult {
  currentLabel: string;
  previousLabel: string;
  currentValue: number;
  previousValue: number;
  deltaValue: number;
  deltaPercent: number | null;
  direction: 'up' | 'down' | 'flat';
}

/**
 * Compares the latest chronological time bucket against the immediately preceding bucket
 * for KPI period-over-period indicators, ignoring '(Blank)' or forecast buckets.
 */
export function computeKpiPeriodComparison(
  series: Array<{ label: string; sortOrder: string | number; value: number }>
): KpiPeriodComparisonResult | null {
  if (!series || series.length < 2) return null;
  const valid = series.filter(
    (item) =>
      !String(item.sortOrder).startsWith('zzz_') &&
      item.label !== '(Blank)' &&
      Number.isFinite(item.value)
  );
  if (valid.length < 2) return null;

  const previous = valid[valid.length - 2];
  const current = valid[valid.length - 1];
  const deltaValue = current.value - previous.value;
  const denom = Math.abs(previous.value);
  const deltaPercent = denom > 1e-9 ? (deltaValue / denom) * 100 : null;
  const direction: 'up' | 'down' | 'flat' =
    Math.abs(deltaValue) <= 1e-9 ? 'flat' : deltaValue > 0 ? 'up' : 'down';

  return {
    currentLabel: current.label,
    previousLabel: previous.label,
    currentValue: current.value,
    previousValue: previous.value,
    deltaValue,
    deltaPercent,
    direction,
  };
}

/**
 * Computes a trailing simple moving average over up to `windowSize` consecutive points.
 * Uses available leading points during warm-up so lines connect smoothly from index 0.
 */
export function computeMovingAverage(
  values: number[],
  windowSize: number
): Array<number | null> {
  const w = Math.floor(windowSize);
  if (!Array.isArray(values) || values.length === 0 || !Number.isFinite(w) || w < 2) {
    return [];
  }

  const out: Array<number | null> = new Array(values.length).fill(null);
  for (let i = 0; i < values.length; i++) {
    const start = Math.max(0, i - w + 1);
    let sum = 0;
    let count = 0;
    for (let j = start; j <= i; j++) {
      const v = values[j];
      if (Number.isFinite(v)) {
        sum += v;
        count += 1;
      }
    }
    out[i] = count > 0 ? sum / count : null;
  }
  return out;
}

