import {
  CalculatedColumnDef,
  CellValue,
  CleaningStep,
  ColumnSchema,
  DataRow,
  JoinType,
} from '../types/bi';
import { detectColumnType, detectDateOrderForValues, parseNumericValue } from './dataParser';
import { evaluateRowNode, validateExpression } from './expressionParser';

export interface RelationshipAnalysis {
  oneSideUnique: boolean;
  oneSideDuplicateCount: number;
  oneSideNonBlankCount: number;
  manySideNonBlankCount: number;
  matchedManyRowCount: number;
  matchCoveragePct: number;
}

function normalizeKey(val: CellValue): string {
  if (val === null || val === undefined) return '';
  return String(val).trim();
}

export function analyzeRelationship(
  fromRows: DataRow[],
  fromColumn: string,
  toRows: DataRow[],
  toColumn: string
): RelationshipAnalysis {
  const fromKeys = new Set<string>();
  let oneSideNonBlankCount = 0;
  let oneSideDuplicateCount = 0;

  for (let i = 0; i < fromRows.length; i++) {
    const key = normalizeKey(fromRows[i][fromColumn]);
    if (!key) continue;
    oneSideNonBlankCount++;
    if (fromKeys.has(key)) {
      oneSideDuplicateCount++;
    } else {
      fromKeys.add(key);
    }
  }

  let manySideNonBlankCount = 0;
  let matchedManyRowCount = 0;
  for (let i = 0; i < toRows.length; i++) {
    const key = normalizeKey(toRows[i][toColumn]);
    if (!key) continue;
    manySideNonBlankCount++;
    if (fromKeys.has(key)) {
      matchedManyRowCount++;
    }
  }

  return {
    oneSideUnique: oneSideDuplicateCount === 0,
    oneSideDuplicateCount,
    oneSideNonBlankCount,
    manySideNonBlankCount,
    matchedManyRowCount,
    matchCoveragePct:
      manySideNonBlankCount > 0 ? (matchedManyRowCount / manySideNonBlankCount) * 100 : 0,
  };
}

export interface JoinDatasetsOptions {
  leftName: string;
  leftColumns: ColumnSchema[];
  leftRows: DataRow[];
  rightName: string;
  rightColumns: ColumnSchema[];
  rightRows: DataRow[];
  joinType: JoinType;
  leftKey?: string;
  rightKey?: string;
}

export interface JoinDatasetsResult {
  columns: ColumnSchema[];
  rows: DataRow[];
  matchedLeftRows: number;
  unmatchedLeftRows: number;
}

function createUniqueColName(baseName: string, usedNames: Set<string>, rightSuffix: string): string {
  if (!usedNames.has(baseName)) return baseName;
  const candidate = `${baseName} (${rightSuffix})`;
  if (!usedNames.has(candidate)) return candidate;
  let n = 2;
  while (usedNames.has(`${candidate} ${n}`)) {
    n++;
  }
  return `${candidate} ${n}`;
}

export function executeDatasetJoin(options: JoinDatasetsOptions): JoinDatasetsResult {
  const {
    leftColumns,
    leftRows,
    rightName,
    rightColumns,
    rightRows,
    joinType,
    leftKey = '',
    rightKey = '',
  } = options;

  if (joinType === 'append') {
    const colMap = new Map<string, ColumnSchema>();
    const orderedCols: ColumnSchema[] = [];

    for (let i = 0; i < leftColumns.length; i++) {
      const c = leftColumns[i];
      if (!colMap.has(c.name)) {
        const schema: ColumnSchema = { id: `col_${orderedCols.length + 1}`, name: c.name, type: c.type };
        colMap.set(c.name, schema);
        orderedCols.push(schema);
      }
    }
    for (let i = 0; i < rightColumns.length; i++) {
      const c = rightColumns[i];
      if (!colMap.has(c.name)) {
        const schema: ColumnSchema = { id: `col_${orderedCols.length + 1}`, name: c.name, type: c.type };
        colMap.set(c.name, schema);
        orderedCols.push(schema);
      }
    }

    const rows: DataRow[] = [];
    const buildAppendedRow = (src: DataRow): DataRow => {
      const out: DataRow = {};
      for (let c = 0; c < orderedCols.length; c++) {
        const name = orderedCols[c].name;
        out[name] = name in src ? src[name] : null;
      }
      return out;
    };

    for (let i = 0; i < leftRows.length; i++) rows.push(buildAppendedRow(leftRows[i]));
    for (let i = 0; i < rightRows.length; i++) rows.push(buildAppendedRow(rightRows[i]));

    return {
      columns: orderedCols,
      rows,
      matchedLeftRows: leftRows.length,
      unmatchedLeftRows: 0,
    };
  }

  // Inner or Left join
  const usedColNames = new Set<string>(leftColumns.map((c) => c.name));
  const mergedColumns: ColumnSchema[] = leftColumns.map((c, idx) => ({
    ...c,
    id: `col_${idx + 1}`,
  }));

  const rightColMappings: Array<{ srcName: string; destName: string }> = [];
  const rightLabel = rightName.trim() || 'Right';

  for (let i = 0; i < rightColumns.length; i++) {
    const rc = rightColumns[i];
    // Avoid redundant duplicate join key column if left and right keys share the same name
    if (rc.name === rightKey && rightKey === leftKey) {
      continue;
    }
    const destName = createUniqueColName(rc.name, usedColNames, rightLabel);
    usedColNames.add(destName);
    mergedColumns.push({
      id: `col_${mergedColumns.length + 1}`,
      name: destName,
      type: rc.type,
    });
    rightColMappings.push({ srcName: rc.name, destName });
  }

  // Index rightRows by normalized key
  const rightIndex = new Map<string, DataRow[]>();
  for (let i = 0; i < rightRows.length; i++) {
    const row = rightRows[i];
    const key = normalizeKey(row[rightKey]);
    if (!key) continue;
    const list = rightIndex.get(key);
    if (list) {
      list.push(row);
    } else {
      rightIndex.set(key, [row]);
    }
  }

  const mergedRows: DataRow[] = [];
  let matchedLeftRows = 0;
  let unmatchedLeftRows = 0;

  for (let i = 0; i < leftRows.length; i++) {
    const lRow = leftRows[i];
    const key = normalizeKey(lRow[leftKey]);
    const matches = key ? rightIndex.get(key) : undefined;

    if (matches && matches.length > 0) {
      matchedLeftRows++;
      for (let m = 0; m < matches.length; m++) {
        const rRow = matches[m];
        const combined: DataRow = { ...lRow };
        for (let k = 0; k < rightColMappings.length; k++) {
          const map = rightColMappings[k];
          combined[map.destName] = rRow[map.srcName] ?? null;
        }
        mergedRows.push(combined);
      }
    } else {
      unmatchedLeftRows++;
      if (joinType === 'left') {
        const combined: DataRow = { ...lRow };
        for (let k = 0; k < rightColMappings.length; k++) {
          combined[rightColMappings[k].destName] = null;
        }
        mergedRows.push(combined);
      }
    }
  }

  return {
    columns: mergedColumns,
    rows: mergedRows,
    matchedLeftRows,
    unmatchedLeftRows,
  };
}

function isMissingCell(val: CellValue): boolean {
  return val === null || val === undefined || (typeof val === 'string' && val.trim() === '');
}

function cloneColumns(columns: ColumnSchema[]): ColumnSchema[] {
  return columns.map((c) => ({ ...c }));
}

export function applyCleaningStep(
  columns: ColumnSchema[],
  rows: DataRow[],
  step: CleaningStep
): { columns: ColumnSchema[]; rows: DataRow[] } {
  switch (step.type) {
    case 'remove_duplicates': {
      const keyCols = step.columnName
        ? columns.filter((c) => c.name === step.columnName).map((c) => c.name)
        : columns.map((c) => c.name);
      if (keyCols.length === 0) return { columns, rows };

      const seen = new Set<string>();
      const out: DataRow[] = [];
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        const sig = keyCols
          .map((k) => {
            const v = r[k];
            return v === null || v === undefined ? '' : String(v);
          })
          .join('\u0001');
        if (!seen.has(sig)) {
          seen.add(sig);
          out.push(r);
        }
      }
      return { columns, rows: out };
    }

    case 'drop_missing': {
      const checkCols = step.columnName
        ? columns.filter((c) => c.name === step.columnName).map((c) => c.name)
        : columns.map((c) => c.name);
      if (checkCols.length === 0) return { columns, rows };

      const out = rows.filter((r) => {
        for (let i = 0; i < checkCols.length; i++) {
          if (isMissingCell(r[checkCols[i]])) return false;
        }
        return true;
      });
      return { columns, rows: out };
    }

    case 'fill_missing': {
      const col = columns.find((c) => c.name === step.columnName);
      if (!col) return { columns, rows };

      if (step.strategy === 'forward_fill') {
        let lastValid: CellValue = null;
        const out = rows.map((r) => {
          const cur = r[col.name];
          if (!isMissingCell(cur)) {
            lastValid = cur;
            return r;
          }
          if (lastValid !== null && lastValid !== undefined) {
            return { ...r, [col.name]: lastValid };
          }
          return r;
        });
        return { columns, rows: out };
      }

      let fillVal: CellValue = step.fillValue ?? '';
      if (step.strategy === 'mean_or_zero') {
        let sum = 0;
        let count = 0;
        for (let i = 0; i < rows.length; i++) {
          const n = parseNumericValue(rows[i][col.name]);
          if (n !== null) {
            sum += n;
            count++;
          }
        }
        fillVal = count > 0 ? Number((sum / count).toFixed(2)) : 0;
      }

      const out = rows.map((r) =>
        isMissingCell(r[col.name]) ? { ...r, [col.name]: fillVal } : r
      );
      return { columns, rows: out };
    }

    case 'find_replace': {
      const col = columns.find((c) => c.name === step.columnName);
      if (!col || step.findText === '') return { columns, rows };

      const out = rows.map((r) => {
        const cur = r[col.name];
        const str = cur === null || cur === undefined ? '' : String(cur);
        if (step.exactMatch) {
          return str === step.findText ? { ...r, [col.name]: step.replaceText } : r;
        }
        if (str.includes(step.findText)) {
          return { ...r, [col.name]: str.split(step.findText).join(step.replaceText) };
        }
        return r;
      });
      return { columns, rows: out };
    }

    case 'trim_whitespace': {
      const targetCols = step.columnName
        ? columns.filter((c) => c.name === step.columnName).map((c) => c.name)
        : columns.map((c) => c.name);
      if (targetCols.length === 0) return { columns, rows };

      const out = rows.map((r) => {
        let changed = false;
        const next = { ...r };
        for (let i = 0; i < targetCols.length; i++) {
          const colName = targetCols[i];
          const val = next[colName];
          if (typeof val === 'string') {
            const trimmed = val.trim();
            if (trimmed !== val) {
              next[colName] = trimmed;
              changed = true;
            }
          }
        }
        return changed ? next : r;
      });
      return { columns, rows: out };
    }

    case 'split_column': {
      const colIdx = columns.findIndex((c) => c.name === step.columnName);
      if (colIdx === -1 || step.delimiter === '') return { columns, rows };

      const splitPartsPerRow: string[][] = [];
      let maxParts = 1;
      for (let i = 0; i < rows.length; i++) {
        const raw = rows[i][step.columnName];
        const str = raw === null || raw === undefined ? '' : String(raw);
        const parts = str.split(step.delimiter).map((p) => p.trim());
        if (parts.length > maxParts) maxParts = Math.min(8, parts.length);
        splitPartsPerRow.push(parts);
      }

      if (maxParts <= 1) return { columns, rows };

      const usedNames = new Set(columns.map((c) => c.name));
      const newColNames: string[] = [];
      for (let p = 1; p <= maxParts; p++) {
        const candidateBase = `${step.columnName} ${p}`;
        let candidate = candidateBase;
        let suffix = 2;
        while (usedNames.has(candidate)) {
          candidate = `${candidateBase}_${suffix}`;
          suffix++;
        }
        usedNames.add(candidate);
        newColNames.push(candidate);
      }

      const nextRows = rows.map((r, idx) => {
        const next: DataRow = { ...r };
        const parts = splitPartsPerRow[idx];
        for (let p = 0; p < newColNames.length; p++) {
          next[newColNames[p]] = parts[p] ?? '';
        }
        if (step.removeOriginal) {
          delete next[step.columnName];
        }
        return next;
      });

      const newSchemas: ColumnSchema[] = newColNames.map((name, idx) => ({
        id: `col_split_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
        name,
        type: detectColumnType(nextRows, name),
      }));

      const nextCols = cloneColumns(columns);
      if (step.removeOriginal) {
        nextCols.splice(colIdx, 1, ...newSchemas);
      } else {
        nextCols.splice(colIdx + 1, 0, ...newSchemas);
      }

      return { columns: nextCols, rows: nextRows };
    }

    case 'change_type': {
      const exists = columns.some((c) => c.name === step.columnName);
      if (!exists) return { columns, rows };
      const nextCols = columns.map((c) =>
        c.name === step.columnName ? { ...c, type: step.newType } : c
      );
      return { columns: nextCols, rows };
    }

    case 'rename_column': {
      if (!step.newName || step.oldName === step.newName) return { columns, rows };
      if (!columns.some((c) => c.name === step.oldName)) return { columns, rows };
      if (columns.some((c) => c.name === step.newName)) return { columns, rows };

      const nextCols = columns.map((c) =>
        c.name === step.oldName ? { ...c, name: step.newName } : c
      );
      const nextRows = rows.map((r) => {
        const next = { ...r };
        next[step.newName] = next[step.oldName];
        delete next[step.oldName];
        return next;
      });
      return { columns: nextCols, rows: nextRows };
    }

    case 'remove_column': {
      if (columns.length <= 1) return { columns, rows };
      if (!columns.some((c) => c.name === step.columnName)) return { columns, rows };
      const nextCols = columns.filter((c) => c.name !== step.columnName);
      const nextRows = rows.map((r) => {
        const next = { ...r };
        delete next[step.columnName];
        return next;
      });
      return { columns: nextCols, rows: nextRows };
    }
  }
}

export function materializeCalculatedColumns(
  baseColumns: ColumnSchema[],
  baseRows: DataRow[],
  calculatedColumns: CalculatedColumnDef[]
): { columns: ColumnSchema[]; rows: DataRow[] } {
  if (!calculatedColumns || calculatedColumns.length === 0) {
    return { columns: baseColumns, rows: baseRows };
  }

  let currentCols = cloneColumns(baseColumns);
  let currentRows = baseRows.map((r) => ({ ...r }));

  for (let i = 0; i < calculatedColumns.length; i++) {
    const calc = calculatedColumns[i];
    const validation = validateExpression(calc.expression, {
      mode: 'column',
      columns: currentCols,
    });
    if (!validation.valid || !validation.ast) {
      continue;
    }

    const firstDateCol = currentCols.find((c) => c.type === 'date')?.name;
    let dayFirst = false;
    if (firstDateCol) {
      const samples: CellValue[] = [];
      for (let r = 0; r < currentRows.length && samples.length < 200; r++) {
        samples.push(currentRows[r][firstDateCol]);
      }
      dayFirst = detectDateOrderForValues(samples);
    }

    const ast = validation.ast;
    for (let r = 0; r < currentRows.length; r++) {
      currentRows[r][calc.name] = evaluateRowNode(ast, currentRows[r], dayFirst);
    }

    const existingIdx = currentCols.findIndex((c) => c.name === calc.name);
    const schema: ColumnSchema = {
      id: calc.id,
      name: calc.name,
      type: calc.type || validation.inferredType,
      isCalculated: true,
      expression: calc.expression,
    };
    if (existingIdx >= 0) {
      currentCols[existingIdx] = schema;
    } else {
      currentCols.push(schema);
    }
  }

  return { columns: currentCols, rows: currentRows };
}

export function replayCleaningPipeline(
  rawColumns: ColumnSchema[],
  rawRows: DataRow[],
  steps: CleaningStep[],
  calculatedColumns: CalculatedColumnDef[] = []
): { columns: ColumnSchema[]; rows: DataRow[] } {
  let currentCols = cloneColumns(rawColumns);
  let currentRows = rawRows;

  for (let i = 0; i < steps.length; i++) {
    const next = applyCleaningStep(currentCols, currentRows, steps[i]);
    currentCols = next.columns;
    currentRows = next.rows;
  }

  return materializeCalculatedColumns(currentCols, currentRows, calculatedColumns);
}

export function describeCleaningStep(step: CleaningStep): string {
  switch (step.type) {
    case 'remove_duplicates':
      return step.columnName
        ? `Remove duplicates (${step.columnName})`
        : 'Remove duplicate rows';
    case 'fill_missing':
      if (step.strategy === 'forward_fill') {
        return `Fill missing (${step.columnName}: down)`;
      }
      if (step.strategy === 'mean_or_zero') {
        return `Fill missing (${step.columnName}: mean)`;
      }
      return `Fill missing (${step.columnName}: "${step.fillValue ?? ''}")`;
    case 'drop_missing':
      return step.columnName
        ? `Drop missing rows (${step.columnName})`
        : 'Drop rows with missing values';
    case 'find_replace':
      return `Replace "${step.findText}" → "${step.replaceText}" in ${step.columnName}`;
    case 'split_column':
      return `Split ${step.columnName} by "${step.delimiter}"`;
    case 'change_type':
      return `Change ${step.columnName} type to ${step.newType}`;
    case 'trim_whitespace':
      return step.columnName
        ? `Trim whitespace (${step.columnName})`
        : 'Trim whitespace (all columns)';
    case 'rename_column':
      return `Rename ${step.oldName} → ${step.newName}`;
    case 'remove_column':
      return `Remove column ${step.columnName}`;
  }
}
