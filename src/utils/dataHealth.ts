import {
  CellValue,
  CleaningStep,
  ColumnSchema,
  ColumnType,
  DataRow,
  MissingFillStrategy,
  isNumericColumnType,
} from '../types/bi';
import {
  detectDateOrderForValues,
  parseDateValue,
  parseNumericValue,
} from './dataParser';

export type HealthSeverity = 'critical' | 'warning' | 'info';

export type HealthIssueKind =
  | 'missing_values'
  | 'predominantly_empty'
  | 'duplicate_rows'
  | 'duplicate_ids'
  | 'whitespace'
  | 'inconsistent_categories'
  | 'invalid_dates'
  | 'wrong_type'
  | 'suspicious_numeric'
  | 'outliers'
  | 'date_gaps';

export type CleaningStepDraft =
  | { type: 'remove_duplicates'; columnName?: string }
  | {
      type: 'fill_missing';
      columnName: string;
      strategy: MissingFillStrategy;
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

export interface DataHealthRowSample {
  rowIndex: number; // 0-based index in current rows array
  value: string;
  context: string;
}

export interface DataHealthIssue {
  id: string;
  kind: HealthIssueKind;
  severity: HealthSeverity;
  columnName?: string;
  title: string;
  description: string;
  affectedCount: number;
  affectedPct: number;
  recommendation: string;
  previewBefore?: string;
  previewAfter?: string;
  /** True when the suggested fix could remove user data rows/columns */
  isDestructive?: boolean;
  /** Sample rows for guided inspection & manual fix workflows */
  affectedRows?: DataHealthRowSample[];
  /** Reversible cleaning step(s) that can be applied individually or in batch */
  proposedSteps: CleaningStepDraft[];
}

export interface DataHealthReport {
  healthScore: number; // 0..100
  rowCount: number;
  columnCount: number;
  totalCells: number;
  missingCells: number;
  duplicateRows: number;
  issues: DataHealthIssue[];
  countsBySeverity: {
    critical: number;
    warning: number;
    info: number;
  };
}

function isBlank(val: CellValue): boolean {
  return val === null || val === undefined || (typeof val === 'string' && val.trim() === '');
}

function pct(count: number, total: number): number {
  if (total <= 0) return 0;
  return Number(((count / total) * 100).toFixed(1));
}

function computeIqrOutliers(values: number[]): {
  count: number;
  low: number;
  high: number;
  samples: number[];
} {
  if (values.length < 8) return { count: 0, low: 0, high: 0, samples: [] };
  const sorted = [...values].sort((a, b) => a - b);
  const q1Idx = Math.floor(sorted.length * 0.25);
  const q3Idx = Math.floor(sorted.length * 0.75);
  const q1 = sorted[q1Idx];
  const q3 = sorted[q3Idx];
  const iqr = q3 - q1;
  if (iqr <= 0) return { count: 0, low: q1, high: q3, samples: [] };
  const low = q1 - 1.5 * iqr;
  const high = q3 + 1.5 * iqr;
  const outliers = sorted.filter((v) => v < low || v > high);
  return {
    count: outliers.length,
    low,
    high,
    samples: outliers.slice(0, 3),
  };
}

const SUSPICIOUS_NON_NEGATIVE_RE =
  /\b(revenue|sales|price|cost|expense|amount|qty|quantity|units?|orders?|stock|inventory|count|fee|tax|discount)\b/i;

const MAX_AFFECTED_ROW_SAMPLES = 40;

function formatRowContext(row: DataRow, columns: ColumnSchema[], excludeCol: string): string {
  const parts: string[] = [];
  for (let i = 0; i < columns.length && parts.length < 2; i++) {
    const col = columns[i];
    if (col.name === excludeCol) continue;
    const val = row[col.name];
    if (val === null || val === undefined || val === '') continue;
    parts.push(`${col.name}: ${String(val).slice(0, 28)}`);
  }
  return parts.join(' · ') || '—';
}

export function analyzeDataHealth(
  columns: ColumnSchema[],
  rows: DataRow[]
): DataHealthReport {
  const rowCount = rows.length;
  const columnCount = columns.length;
  const totalCells = rowCount * columnCount;

  if (columnCount === 0 || rowCount === 0) {
    return {
      healthScore: 100,
      rowCount,
      columnCount,
      totalCells,
      missingCells: 0,
      duplicateRows: 0,
      issues: [],
      countsBySeverity: { critical: 0, warning: 0, info: 0 },
    };
  }

  const issues: DataHealthIssue[] = [];
  let missingCells = 0;

  // 1. Exact duplicate rows
  const seenRowSigs = new Set<string>();
  let duplicateRows = 0;
  for (let r = 0; r < rowCount; r++) {
    const row = rows[r];
    const sig = columns
      .map((c) => {
        const v = row[c.name];
        return v === null || v === undefined ? '' : String(v);
      })
      .join('\u0001');
    if (seenRowSigs.has(sig)) {
      duplicateRows++;
    } else {
      seenRowSigs.add(sig);
    }
  }

  if (duplicateRows > 0) {
    issues.push({
      id: 'dup_rows_all',
      kind: 'duplicate_rows',
      severity: pct(duplicateRows, rowCount) >= 5 ? 'critical' : 'warning',
      title: 'Exact duplicate records detected',
      description: `${duplicateRows.toLocaleString()} row${duplicateRows === 1 ? '' : 's'} appear more than once across all columns.`,
      affectedCount: duplicateRows,
      affectedPct: pct(duplicateRows, rowCount),
      recommendation: 'Remove duplicate rows (reversible via cleaning steps & Undo).',
      previewBefore: `${rowCount.toLocaleString()} rows`,
      previewAfter: `${(rowCount - duplicateRows).toLocaleString()} unique rows`,
      isDestructive: true,
      proposedSteps: [{ type: 'remove_duplicates' }],
    });
  }

  // Per-column inspection
  for (let cIdx = 0; cIdx < columns.length; cIdx++) {
    const col = columns[cIdx];
    const colName = col.name;
    let blankCount = 0;
    let whitespaceCount = 0;
    let sampleWhitespace = '';

    const nonBlankStrings: string[] = [];
    const numericVals: number[] = [];
    const negativeVals: number[] = [];
    let nonNumericCount = 0;

    for (let r = 0; r < rowCount; r++) {
      const raw = rows[r][colName];
      if (isBlank(raw)) {
        blankCount++;
        missingCells++;
        continue;
      }

      if (typeof raw === 'string') {
        if (raw.trim() !== raw) {
          whitespaceCount++;
          if (!sampleWhitespace) sampleWhitespace = raw;
        }
        nonBlankStrings.push(raw);
      } else {
        nonBlankStrings.push(String(raw));
      }

      const n = parseNumericValue(raw);
      if (n !== null && Number.isFinite(n)) {
        numericVals.push(n);
        if (n < 0) negativeVals.push(n);
      } else {
        nonNumericCount++;
      }
    }

    const nonBlankCount = rowCount - blankCount;
    const blankPct = pct(blankCount, rowCount);

    // 2. Predominantly empty column (>= 70% blank) vs normal missing values
    if (blankCount > 0 && blankPct >= 70) {
      issues.push({
        id: `empty_col_${col.id}`,
        kind: 'predominantly_empty',
        severity: 'warning',
        columnName: colName,
        title: `"${colName}" is mostly empty`,
        description: `${blankCount.toLocaleString()} of ${rowCount.toLocaleString()} rows (${blankPct}%) are missing or blank.`,
        affectedCount: blankCount,
        affectedPct: blankPct,
        recommendation:
          'Review whether this column is still needed before removing it, or fill missing entries.',
        previewBefore: `${blankPct}% blank`,
        previewAfter: isNumericColumnType(col.type) ? 'Fill blanks with mean/0' : 'Remove or review column',
        isDestructive: false,
        proposedSteps: isNumericColumnType(col.type)
          ? [{ type: 'fill_missing', columnName: colName, strategy: 'mean_or_zero' }]
          : [],
      });
    } else if (blankCount > 0) {
      const fillStrategy: MissingFillStrategy = isNumericColumnType(col.type)
        ? 'mean_or_zero'
        : 'forward_fill';
      issues.push({
        id: `missing_${col.id}`,
        kind: 'missing_values',
        severity: blankPct >= 15 ? 'critical' : 'warning',
        columnName: colName,
        title: `Missing values in "${colName}"`,
        description: `${blankCount.toLocaleString()} blank or null cell${blankCount === 1 ? '' : 's'} found in "${colName}".`,
        affectedCount: blankCount,
        affectedPct: blankPct,
        recommendation: isNumericColumnType(col.type)
          ? 'Fill blanks with the column mean (or 0 when empty) to stabilize aggregations.'
          : 'Forward-fill from the previous non-empty value or leave blank if meaningful.',
        previewBefore: '"" / null',
        previewAfter: isNumericColumnType(col.type) ? 'Column mean / 0' : 'Previous value',
        proposedSteps: [
          {
            type: 'fill_missing',
            columnName: colName,
            strategy: fillStrategy,
          },
        ],
      });
    }

    // 3. Leading / trailing whitespace
    if (whitespaceCount > 0) {
      issues.push({
        id: `ws_${col.id}`,
        kind: 'whitespace',
        severity: 'warning',
        columnName: colName,
        title: `Extra whitespace in "${colName}"`,
        description: `${whitespaceCount.toLocaleString()} value${whitespaceCount === 1 ? '' : 's'} have leading or trailing spaces that break grouping & joins.`,
        affectedCount: whitespaceCount,
        affectedPct: pct(whitespaceCount, rowCount),
        recommendation: `Trim leading and trailing spaces in "${colName}".`,
        previewBefore: `"${sampleWhitespace}"`,
        previewAfter: `"${sampleWhitespace.trim()}"`,
        proposedSteps: [{ type: 'trim_whitespace', columnName: colName }],
      });
    }

    // 4. Duplicate IDs
    if (col.type === 'id' || /\b(id|sku|code|uuid|order_?no|invoice_?no)\b/i.test(colName)) {
      const seenIds = new Set<string>();
      let dupIdCount = 0;
      let sampleDup = '';
      for (let i = 0; i < nonBlankStrings.length; i++) {
        const key = nonBlankStrings[i].trim();
        if (!key) continue;
        if (seenIds.has(key)) {
          dupIdCount++;
          if (!sampleDup) sampleDup = key;
        } else {
          seenIds.add(key);
        }
      }
      if (dupIdCount > 0 && col.type === 'id') {
        issues.push({
          id: `dup_id_${col.id}`,
          kind: 'duplicate_ids',
          severity: 'warning',
          columnName: colName,
          title: `Duplicate identifiers in "${colName}"`,
          description: `${dupIdCount.toLocaleString()} repeated ID value${dupIdCount === 1 ? '' : 's'} detected (e.g. "${sampleDup}"). Verify whether this column should be unique.`,
          affectedCount: dupIdCount,
          affectedPct: pct(dupIdCount, Math.max(1, nonBlankCount)),
          recommendation:
            'Only deduplicate if each row is supposed to represent a distinct entity (e.g. skip for multi-line orders).',
          previewBefore: `Duplicate "${sampleDup}"`,
          previewAfter: 'One row per unique ID',
          isDestructive: true,
          proposedSteps: [{ type: 'remove_duplicates', columnName: colName }],
        });
      }
    }

    // 5. Inconsistent category naming (case / internal space variants)
    if (col.type === 'text' && nonBlankStrings.length >= 2) {
      const variantsByNorm = new Map<string, Map<string, number>>();
      for (let i = 0; i < nonBlankStrings.length; i++) {
        const raw = nonBlankStrings[i];
        const norm = raw.trim().replace(/\s+/g, ' ').toLowerCase();
        if (!norm) continue;
        let vMap = variantsByNorm.get(norm);
        if (!vMap) {
          vMap = new Map<string, number>();
          variantsByNorm.set(norm, vMap);
        }
        vMap.set(raw, (vMap.get(raw) ?? 0) + 1);
      }

      if (variantsByNorm.size <= 150) {
        const fixSteps: CleaningStepDraft[] = [];
        let affectedCount = 0;
        let previewBefore = '';
        let previewAfter = '';

        for (const [, vMap] of variantsByNorm) {
          if (vMap.size <= 1) continue;
          const sortedVariants = Array.from(vMap.entries()).sort((a, b) => b[1] - a[1]);
          const canonical = sortedVariants[0][0].trim().replace(/\s+/g, ' ');
          for (let v = 1; v < sortedVariants.length; v++) {
            const [variant, count] = sortedVariants[v];
            if (variant === canonical) continue;
            affectedCount += count;
            if (!previewBefore) {
              previewBefore = `"${variant}"`;
              previewAfter = `"${canonical}"`;
            }
            fixSteps.push({
              type: 'find_replace',
              columnName: colName,
              findText: variant,
              replaceText: canonical,
              exactMatch: true,
            });
          }
        }

        if (affectedCount > 0 && fixSteps.length > 0 && fixSteps.length <= 25) {
          issues.push({
            id: `cat_inconsistent_${col.id}`,
            kind: 'inconsistent_categories',
            severity: 'warning',
            columnName: colName,
            title: `Inconsistent category labels in "${colName}"`,
            description: `${affectedCount.toLocaleString()} row${affectedCount === 1 ? '' : 's'} use conflicting capitalization or spacing for the same category.`,
            affectedCount,
            affectedPct: pct(affectedCount, Math.max(1, nonBlankCount)),
            recommendation: 'Standardize each variant to the most frequent spelling.',
            previewBefore,
            previewAfter,
            proposedSteps: fixSteps,
          });
        }
      }
    }

    // 6. Incorrect column types (text storing mostly numbers or dates)
    if (col.type === 'text' && nonBlankCount >= 3) {
      const numericRatio = numericVals.length / nonBlankCount;
      if (numericRatio >= 0.85) {
        const sample = nonBlankStrings[0] ?? '';
        const newType: ColumnType = sample.includes('%')
          ? 'percentage'
          : /[$€£₼¥]/.test(sample)
            ? 'currency'
            : 'number';
        issues.push({
          id: `type_num_${col.id}`,
          kind: 'wrong_type',
          severity: 'info',
          columnName: colName,
          title: `"${colName}" looks numeric (${newType})`,
          description: `${Math.round(numericRatio * 100)}% of non-empty values parse as numbers, but the column is typed as text.`,
          affectedCount: numericVals.length,
          affectedPct: pct(numericVals.length, nonBlankCount),
          recommendation: `Convert "${colName}" to ${newType} to enable charts, KPIs, and statistical analysis.`,
          previewBefore: `type: text`,
          previewAfter: `type: ${newType}`,
          proposedSteps: [{ type: 'change_type', columnName: colName, newType }],
        });
      } else {
        const dayFirst = detectDateOrderForValues(nonBlankStrings.slice(0, 200));
        let dateValid = 0;
        for (let i = 0; i < nonBlankStrings.length; i++) {
          if (parseDateValue(nonBlankStrings[i], dayFirst)) dateValid++;
        }
        const dateRatio = dateValid / nonBlankCount;
        if (dateRatio >= 0.85) {
          issues.push({
            id: `type_date_${col.id}`,
            kind: 'wrong_type',
            severity: 'info',
            columnName: colName,
            title: `"${colName}" looks like dates`,
            description: `${Math.round(dateRatio * 100)}% of non-empty values parse as valid dates, but the column is typed as text.`,
            affectedCount: dateValid,
            affectedPct: pct(dateValid, nonBlankCount),
            recommendation: `Convert "${colName}" to date to unlock time-series, drill-down, and forecasting.`,
            previewBefore: 'type: text',
            previewAfter: 'type: date',
            proposedSteps: [{ type: 'change_type', columnName: colName, newType: 'date' }],
          });
        }
      }
    }

    // 7. Invalid dates & unusual date gaps
    if (col.type === 'date' && nonBlankCount > 0) {
      const dayFirst = detectDateOrderForValues(nonBlankStrings.slice(0, 200));
      const timestamps: number[] = [];
      const invalidSamples: DataHealthRowSample[] = [];
      let invalidCount = 0;
      let sampleInvalid = '';
      for (let r = 0; r < rowCount; r++) {
        const raw = rows[r][colName];
        if (isBlank(raw)) continue;
        const text = typeof raw === 'string' ? raw : String(raw);
        const parsed = parseDateValue(text, dayFirst);
        if (!parsed) {
          invalidCount++;
          if (!sampleInvalid) sampleInvalid = text;
          if (invalidSamples.length < MAX_AFFECTED_ROW_SAMPLES) {
            invalidSamples.push({
              rowIndex: r,
              value: text,
              context: formatRowContext(rows[r], columns, colName),
            });
          }
        } else {
          timestamps.push(parsed.getTime());
        }
      }

      if (invalidCount > 0) {
        issues.push({
          id: `inv_date_${col.id}`,
          kind: 'invalid_dates',
          severity: pct(invalidCount, nonBlankCount) >= 10 ? 'critical' : 'warning',
          columnName: colName,
          title: `Unparseable dates in "${colName}"`,
          description: `${invalidCount.toLocaleString()} value${invalidCount === 1 ? '' : 's'} (e.g. "${sampleInvalid}") could not be parsed as dates.`,
          affectedCount: invalidCount,
          affectedPct: pct(invalidCount, nonBlankCount),
          recommendation:
            'Inspect the affected rows below and replace malformed dates with standard YYYY-MM-DD values.',
          previewBefore: `"${sampleInvalid}"`,
          previewAfter: 'Standard YYYY-MM-DD',
          affectedRows: invalidSamples,
          proposedSteps: [],
        });
      }

      if (timestamps.length >= 6) {
        const uniqueSorted = Array.from(new Set(timestamps)).sort((a, b) => a - b);
        if (uniqueSorted.length >= 6) {
          const dayDiffs: number[] = [];
          for (let i = 1; i < uniqueSorted.length; i++) {
            const diffDays = (uniqueSorted[i] - uniqueSorted[i - 1]) / 86_400_000;
            if (diffDays > 0) dayDiffs.push(diffDays);
          }
          if (dayDiffs.length >= 5) {
            const sortedDiffs = [...dayDiffs].sort((a, b) => a - b);
            const medianGap = sortedDiffs[Math.floor(sortedDiffs.length / 2)];
            const threshold = Math.max(medianGap * 4, 14);
            let gapCount = 0;
            let maxGap = 0;
            for (const d of dayDiffs) {
              if (d > threshold) {
                gapCount++;
                if (d > maxGap) maxGap = d;
              }
            }
            if (gapCount > 0) {
              issues.push({
                id: `date_gap_${col.id}`,
                kind: 'date_gaps',
                severity: 'info',
                columnName: colName,
                title: `Unusual timeline gaps in "${colName}"`,
                description: `Found ${gapCount} gap${gapCount === 1 ? '' : 's'} larger than ${Math.round(threshold)} days (max gap: ${Math.round(maxGap)} days vs median ${Math.round(medianGap)} days).`,
                affectedCount: gapCount,
                affectedPct: pct(gapCount, dayDiffs.length),
                recommendation:
                  'Verify whether these periods had genuinely zero activity or missing export files.',
                proposedSteps: [],
              });
            }
          }
        }
      }
    }

    // 8. Suspicious numeric values & IQR outliers
    if (isNumericColumnType(col.type) && numericVals.length > 0) {
      if (nonNumericCount > 0) {
        const badSamples: DataHealthRowSample[] = [];
        for (let r = 0; r < rowCount && badSamples.length < MAX_AFFECTED_ROW_SAMPLES; r++) {
          const raw = rows[r][colName];
          if (isBlank(raw)) continue;
          const n = parseNumericValue(raw);
          if (n === null || !Number.isFinite(n)) {
            badSamples.push({
              rowIndex: r,
              value: String(raw),
              context: formatRowContext(rows[r], columns, colName),
            });
          }
        }
        issues.push({
          id: `non_num_${col.id}`,
          kind: 'suspicious_numeric',
          severity: 'warning',
          columnName: colName,
          title: `Non-numeric text in "${colName}"`,
          description: `${nonNumericCount.toLocaleString()} non-empty value${nonNumericCount === 1 ? '' : 's'} cannot be parsed as numbers in this numeric column.`,
          affectedCount: nonNumericCount,
          affectedPct: pct(nonNumericCount, Math.max(1, nonBlankCount)),
          recommendation: 'Inspect and replace non-numeric tokens (e.g. "N/A", "TBD") with blanks or valid numbers.',
          affectedRows: badSamples,
          proposedSteps: [],
        });
      }

      if (negativeVals.length > 0 && SUSPICIOUS_NON_NEGATIVE_RE.test(colName)) {
        const negSamples: DataHealthRowSample[] = [];
        for (let r = 0; r < rowCount && negSamples.length < MAX_AFFECTED_ROW_SAMPLES; r++) {
          const raw = rows[r][colName];
          if (isBlank(raw)) continue;
          const n = parseNumericValue(raw);
          if (n !== null && Number.isFinite(n) && n < 0) {
            negSamples.push({
              rowIndex: r,
              value: String(raw),
              context: formatRowContext(rows[r], columns, colName),
            });
          }
        }
        issues.push({
          id: `neg_num_${col.id}`,
          kind: 'suspicious_numeric',
          severity: 'warning',
          columnName: colName,
          title: `Negative values in "${colName}"`,
          description: `${negativeVals.length.toLocaleString()} negative value${negativeVals.length === 1 ? '' : 's'} found (min: ${Math.min(...negativeVals).toLocaleString()}).`,
          affectedCount: negativeVals.length,
          affectedPct: pct(negativeVals.length, numericVals.length),
          recommendation:
            'Inspect each row below to confirm valid refunds/credits or replace erroneous negative values.',
          affectedRows: negSamples,
          proposedSteps: [],
        });
      }

      const iqr = computeIqrOutliers(numericVals);
      if (iqr.count > 0) {
        const outlierSamples: DataHealthRowSample[] = [];
        for (let r = 0; r < rowCount && outlierSamples.length < MAX_AFFECTED_ROW_SAMPLES; r++) {
          const raw = rows[r][colName];
          if (isBlank(raw)) continue;
          const n = parseNumericValue(raw);
          if (n !== null && Number.isFinite(n) && (n < iqr.low || n > iqr.high)) {
            outlierSamples.push({
              rowIndex: r,
              value: String(raw),
              context: formatRowContext(rows[r], columns, colName),
            });
          }
        }
        issues.push({
          id: `outlier_${col.id}`,
          kind: 'outliers',
          severity: 'info',
          columnName: colName,
          title: `Statistical outliers in "${colName}"`,
          description: `${iqr.count.toLocaleString()} value${iqr.count === 1 ? '' : 's'} fall outside the 1.5× IQR fence [${iqr.low.toFixed(1)}, ${iqr.high.toFixed(1)}] (e.g. ${iqr.samples.map((v) => v.toLocaleString()).join(', ')}).`,
          affectedCount: iqr.count,
          affectedPct: pct(iqr.count, numericVals.length),
          recommendation:
            'Keep valid extreme deals, or enable "Auto-detect outliers" on line charts to prevent skewing trendlines.',
          affectedRows: outlierSamples,
          proposedSteps: [],
        });
      }
    }
  }

  // Sort issues: critical -> warning -> info, then by affectedCount desc
  const severityRank: Record<HealthSeverity, number> = {
    critical: 0,
    warning: 1,
    info: 2,
  };
  issues.sort((a, b) => {
    if (severityRank[a.severity] !== severityRank[b.severity]) {
      return severityRank[a.severity] - severityRank[b.severity];
    }
    return b.affectedCount - a.affectedCount;
  });

  const countsBySeverity = {
    critical: issues.filter((i) => i.severity === 'critical').length,
    warning: issues.filter((i) => i.severity === 'warning').length,
    info: issues.filter((i) => i.severity === 'info').length,
  };

  // Weighted health score (0..100)
  const rawPenalty =
    countsBySeverity.critical * 14 +
    countsBySeverity.warning * 6 +
    countsBySeverity.info * 2;
  const completenessBonus = totalCells > 0 ? Math.min(10, (missingCells / totalCells) * 40) : 0;
  const healthScore = Math.max(0, Math.min(100, Math.round(100 - rawPenalty - completenessBonus)));

  return {
    healthScore,
    rowCount,
    columnCount,
    totalCells,
    missingCells,
    duplicateRows,
    issues,
    countsBySeverity,
  };
}

export function describeDraftFix(step: CleaningStepDraft): string {
  const withId: CleaningStep = { id: 'preview', ...step };
  switch (withId.type) {
    case 'remove_duplicates':
      return withId.columnName ? `Deduplicate by ${withId.columnName}` : 'Remove duplicate rows';
    case 'fill_missing':
      return `Fill missing in ${withId.columnName} (${withId.strategy})`;
    case 'trim_whitespace':
      return withId.columnName ? `Trim spaces in ${withId.columnName}` : 'Trim all spaces';
    case 'find_replace':
      return `Replace "${withId.findText}" → "${withId.replaceText}"`;
    case 'change_type':
      return `Convert ${withId.columnName} to ${withId.newType}`;
    default:
      return withId.type;
  }
}
