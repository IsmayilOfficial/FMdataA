import { CellValue, ColumnSchema, ColumnType, DataRow, DateGranularity } from '../types/bi';
import {
  detectDateOrderForValues,
  parseDateValue,
  parseNumericValue,
} from './dataParser';

export type ExpressionMode = 'column' | 'measure';

type TokenType =
  | 'number'
  | 'string'
  | 'boolean'
  | 'ident'
  | 'column'
  | 'op'
  | 'lparen'
  | 'rparen'
  | 'comma'
  | 'star'
  | 'eof';

interface Token {
  type: TokenType;
  value: string;
  pos: number;
}

export type ExprNode =
  | { kind: 'number'; value: number }
  | { kind: 'string'; value: string }
  | { kind: 'boolean'; value: boolean }
  | { kind: 'wildcard' }
  | { kind: 'column'; name: string }
  | { kind: 'unary'; op: '+' | '-' | 'NOT'; arg: ExprNode }
  | {
      kind: 'binary';
      op: '+' | '-' | '*' | '/' | '=' | '!=' | '<' | '<=' | '>' | '>=' | 'AND' | 'OR';
      left: ExprNode;
      right: ExprNode;
    }
  | { kind: 'call'; name: string; args: ExprNode[] };

export interface ExpressionValidationResult {
  valid: boolean;
  ast?: ExprNode;
  error?: string;
  referencedColumns: string[];
  inferredType: ColumnType;
}

export interface MeasureEvalContext {
  rows: DataRow[];
  baselineRows?: DataRow[];
  columns: ColumnSchema[];
  dateField?: string;
  dateGranularity?: DateGranularity;
  bucketKey?: string;
  dayFirst?: boolean;
}

const AGGREGATE_FUNCTIONS = new Set(['SUM', 'AVG', 'COUNT', 'DISTINCTCOUNT']);
const TIME_INTELLIGENCE_FUNCTIONS = new Set([
  'YTD',
  'PREVIOUS_PERIOD',
  'PREVPERIOD',
  'PREVIOUSPERIOD',
  'YOY_PCT',
  'YOY',
  'YOYPCT',
]);
const SCALAR_FUNCTIONS = new Set(['IF', 'DIVIDE', 'YEAR', 'MONTH']);
const ALL_FUNCTIONS = new Set([
  ...AGGREGATE_FUNCTIONS,
  ...TIME_INTELLIGENCE_FUNCTIONS,
  ...SCALAR_FUNCTIONS,
]);

function normalizeTimeIntelFn(name: string): 'YTD' | 'PREVIOUS_PERIOD' | 'YOY_PCT' | null {
  if (name === 'YTD') return 'YTD';
  if (name === 'PREVIOUS_PERIOD' || name === 'PREVPERIOD' || name === 'PREVIOUSPERIOD') {
    return 'PREVIOUS_PERIOD';
  }
  if (name === 'YOY_PCT' || name === 'YOY' || name === 'YOYPCT') {
    return 'YOY_PCT';
  }
  return null;
}

class ParseSyntaxError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ParseSyntaxError';
  }
}

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const len = source.length;

  while (i < len) {
    const ch = source[i];

    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    // Bracketed column reference: [Column Name]
    if (ch === '[') {
      const start = i;
      i++;
      let name = '';
      let closed = false;
      while (i < len) {
        if (source[i] === ']') {
          if (source[i + 1] === ']') {
            name += ']';
            i += 2;
            continue;
          }
          closed = true;
          i++;
          break;
        }
        name += source[i];
        i++;
      }
      if (!closed) {
        throw new ParseSyntaxError(`Unclosed column bracket "[" at position ${start + 1}.`);
      }
      const trimmed = name.trim();
      if (!trimmed) {
        throw new ParseSyntaxError(`Empty column reference "[]" at position ${start + 1}.`);
      }
      tokens.push({ type: 'column', value: trimmed, pos: start });
      continue;
    }

    // String literal: "..." or '...'
    if (ch === '"' || ch === "'") {
      const quote = ch;
      const start = i;
      i++;
      let str = '';
      let closed = false;
      while (i < len) {
        const cur = source[i];
        if (cur === '\\' && i + 1 < len) {
          str += source[i + 1];
          i += 2;
          continue;
        }
        if (cur === quote) {
          closed = true;
          i++;
          break;
        }
        str += cur;
        i++;
      }
      if (!closed) {
        throw new ParseSyntaxError(`Unterminated string literal at position ${start + 1}.`);
      }
      tokens.push({ type: 'string', value: str, pos: start });
      continue;
    }

    // Number literal: 123, 12.34, .5
    if (/[0-9]/.test(ch) || (ch === '.' && i + 1 < len && /[0-9]/.test(source[i + 1]))) {
      const start = i;
      let numStr = '';
      let seenDot = false;
      while (i < len) {
        const cur = source[i];
        if (cur === '.') {
          if (seenDot) {
            throw new ParseSyntaxError(`Invalid number literal at position ${i + 1}.`);
          }
          seenDot = true;
          numStr += cur;
          i++;
        } else if (/[0-9]/.test(cur)) {
          numStr += cur;
          i++;
        } else {
          break;
        }
      }
      tokens.push({ type: 'number', value: numStr, pos: start });
      continue;
    }

    // Punctuation
    if (ch === '(') {
      tokens.push({ type: 'lparen', value: ch, pos: i });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen', value: ch, pos: i });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma', value: ch, pos: i });
      i++;
      continue;
    }
    if (ch === '*') {
      tokens.push({ type: 'star', value: ch, pos: i });
      i++;
      continue;
    }

    // Multi-char operators
    const twoChar = source.slice(i, i + 2);
    if (
      twoChar === '==' ||
      twoChar === '!=' ||
      twoChar === '<>' ||
      twoChar === '<=' ||
      twoChar === '>=' ||
      twoChar === '&&' ||
      twoChar === '||'
    ) {
      tokens.push({ type: 'op', value: twoChar, pos: i });
      i += 2;
      continue;
    }

    if (
      ch === '+' ||
      ch === '-' ||
      ch === '/' ||
      ch === '=' ||
      ch === '<' ||
      ch === '>' ||
      ch === '!'
    ) {
      tokens.push({ type: 'op', value: ch, pos: i });
      i++;
      continue;
    }

    // Identifier / keyword / bare column / boolean
    if (/[a-zA-Z_]/.test(ch)) {
      const start = i;
      let ident = '';
      while (i < len && /[a-zA-Z0-9_]/.test(source[i])) {
        ident += source[i];
        i++;
      }
      const upper = ident.toUpperCase();
      if (upper === 'TRUE' || upper === 'FALSE') {
        tokens.push({ type: 'boolean', value: upper, pos: start });
      } else if (upper === 'AND' || upper === 'OR' || upper === 'NOT') {
        tokens.push({ type: 'op', value: upper, pos: start });
      } else {
        tokens.push({ type: 'ident', value: ident, pos: start });
      }
      continue;
    }

    throw new ParseSyntaxError(`Unexpected character "${ch}" at position ${i + 1}.`);
  }

  tokens.push({ type: 'eof', value: '', pos: len });
  return tokens;
}

class ExpressionParser {
  private tokens: Token[];
  private cursor = 0;

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  private peek(): Token {
    return this.tokens[this.cursor] ?? { type: 'eof', value: '', pos: 0 };
  }

  private consume(): Token {
    const tok = this.peek();
    if (tok.type !== 'eof') {
      this.cursor++;
    }
    return tok;
  }

  parse(): ExprNode {
    if (this.peek().type === 'eof') {
      throw new ParseSyntaxError('Enter an expression.');
    }
    const expr = this.parseOr();
    const trailing = this.peek();
    if (trailing.type !== 'eof') {
      throw new ParseSyntaxError(
        `Unexpected token "${trailing.value}" at position ${trailing.pos + 1}.`
      );
    }
    return expr;
  }

  private parseOr(): ExprNode {
    let left = this.parseAnd();
    while (this.peek().type === 'op' && (this.peek().value === 'OR' || this.peek().value === '||')) {
      this.consume();
      const right = this.parseAnd();
      left = { kind: 'binary', op: 'OR', left, right };
    }
    return left;
  }

  private parseAnd(): ExprNode {
    let left = this.parseComparison();
    while (
      this.peek().type === 'op' &&
      (this.peek().value === 'AND' || this.peek().value === '&&')
    ) {
      this.consume();
      const right = this.parseComparison();
      left = { kind: 'binary', op: 'AND', left, right };
    }
    return left;
  }

  private parseComparison(): ExprNode {
    let left = this.parseAdditive();
    while (
      this.peek().type === 'op' &&
      ['=', '==', '!=', '<>', '<', '<=', '>', '>='].includes(this.peek().value)
    ) {
      const tok = this.consume();
      let op: '=' | '!=' | '<' | '<=' | '>' | '>=' = '=';
      if (tok.value === '=' || tok.value === '==') op = '=';
      else if (tok.value === '!=' || tok.value === '<>') op = '!=';
      else if (tok.value === '<') op = '<';
      else if (tok.value === '<=') op = '<=';
      else if (tok.value === '>') op = '>';
      else if (tok.value === '>=') op = '>=';

      const right = this.parseAdditive();
      left = { kind: 'binary', op, left, right };
    }
    return left;
  }

  private parseAdditive(): ExprNode {
    let left = this.parseMultiplicative();
    while (this.peek().type === 'op' && (this.peek().value === '+' || this.peek().value === '-')) {
      const tok = this.consume();
      const right = this.parseMultiplicative();
      left = { kind: 'binary', op: tok.value as '+' | '-', left, right };
    }
    return left;
  }

  private parseMultiplicative(): ExprNode {
    let left = this.parseUnary();
    while (
      this.peek().type === 'star' ||
      (this.peek().type === 'op' && this.peek().value === '/')
    ) {
      const tok = this.consume();
      const right = this.parseUnary();
      left = {
        kind: 'binary',
        op: tok.type === 'star' ? '*' : '/',
        left,
        right,
      };
    }
    return left;
  }

  private parseUnary(): ExprNode {
    const tok = this.peek();
    if (tok.type === 'op' && (tok.value === '+' || tok.value === '-' || tok.value === 'NOT' || tok.value === '!')) {
      this.consume();
      const op: '+' | '-' | 'NOT' =
        tok.value === '!' || tok.value === 'NOT' ? 'NOT' : (tok.value as '+' | '-');
      return { kind: 'unary', op, arg: this.parseUnary() };
    }
    return this.parsePrimary();
  }

  private parsePrimary(): ExprNode {
    const tok = this.peek();

    if (tok.type === 'number') {
      this.consume();
      return { kind: 'number', value: Number(tok.value) };
    }

    if (tok.type === 'string') {
      this.consume();
      return { kind: 'string', value: tok.value };
    }

    if (tok.type === 'boolean') {
      this.consume();
      return { kind: 'boolean', value: tok.value === 'TRUE' };
    }

    if (tok.type === 'column') {
      this.consume();
      return { kind: 'column', name: tok.value };
    }

    if (tok.type === 'star') {
      this.consume();
      return { kind: 'wildcard' };
    }

    if (tok.type === 'lparen') {
      this.consume();
      if (this.peek().type === 'rparen') {
        throw new ParseSyntaxError(`Empty parentheses "()" at position ${tok.pos + 1}.`);
      }
      const inner = this.parseOr();
      const close = this.peek();
      if (close.type !== 'rparen') {
        throw new ParseSyntaxError(`Expected closing ")" for "(" at position ${tok.pos + 1}.`);
      }
      this.consume();
      return inner;
    }

    if (tok.type === 'ident') {
      this.consume();
      if (this.peek().type === 'lparen') {
        this.consume(); // '('
        const args: ExprNode[] = [];
        if (this.peek().type !== 'rparen') {
          args.push(this.parseOr());
          while (this.peek().type === 'comma') {
            this.consume();
            args.push(this.parseOr());
          }
        }
        const close = this.peek();
        if (close.type !== 'rparen') {
          throw new ParseSyntaxError(
            `Expected ")" after arguments to ${tok.value.toUpperCase()} at position ${tok.pos + 1}.`
          );
        }
        this.consume();
        return { kind: 'call', name: tok.value.toUpperCase(), args };
      }

      // Bare identifier treated as column reference
      return { kind: 'column', name: tok.value };
    }

    throw new ParseSyntaxError(
      tok.type === 'eof'
        ? 'Unexpected end of expression.'
        : `Unexpected "${tok.value}" at position ${tok.pos + 1}.`
    );
  }
}

export function parseExpressionAst(source: string): ExprNode {
  const tokens = tokenize(source);
  const parser = new ExpressionParser(tokens);
  return parser.parse();
}

export function validateExpression(
  source: string,
  options: {
    mode: ExpressionMode;
    columns: ColumnSchema[];
  }
): ExpressionValidationResult {
  let ast: ExprNode;
  try {
    ast = parseExpressionAst(source);
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : 'Invalid expression syntax.',
      referencedColumns: [],
      inferredType: 'number',
    };
  }

  const columnLookup = new Map<string, ColumnSchema>();
  for (let i = 0; i < options.columns.length; i++) {
    const col = options.columns[i];
    columnLookup.set(col.name.toLowerCase(), col);
  }

  const referencedSet = new Set<string>();
  let hasAggregateOrTimeIntel = false;
  let semanticError: string | null = null;

  const visit = (
    node: ExprNode,
    insideAggregate: boolean,
    allowWildcard: boolean,
    isTimeIntelDateArg = false
  ): ColumnType => {
    if (semanticError) return 'number';

    switch (node.kind) {
      case 'number':
        return 'number';
      case 'string':
        return 'text';
      case 'boolean':
        return 'boolean';
      case 'wildcard': {
        if (!allowWildcard) {
          semanticError = 'Unexpected "*" outside of COUNT(*).';
        }
        return 'number';
      }
      case 'column': {
        const matched = columnLookup.get(node.name.toLowerCase());
        if (!matched) {
          const sampleNames = options.columns
            .slice(0, 5)
            .map((c) => `[${c.name}]`)
            .join(', ');
          semanticError = sampleNames
            ? `Unknown column "${node.name}". Available: ${sampleNames}`
            : `Unknown column "${node.name}".`;
          return 'number';
        }
        // Normalize column node name to exact schema casing
        node.name = matched.name;
        referencedSet.add(matched.name);

        if (options.mode === 'measure' && !insideAggregate && !isTimeIntelDateArg) {
          semanticError = `Column [${matched.name}] in a measure must be wrapped in an aggregate function like SUM([${matched.name}]) or AVG([${matched.name}]).`;
          return 'number';
        }
        return matched.type;
      }
      case 'unary': {
        const t = visit(node.arg, insideAggregate, false);
        if (node.op === 'NOT') return 'boolean';
        return t === 'currency' || t === 'percentage' ? t : 'number';
      }
      case 'binary': {
        const leftType = visit(node.left, insideAggregate, false);
        const rightType = visit(node.right, insideAggregate, false);
        if (['=', '!=', '<', '<=', '>', '>='].includes(node.op) || node.op === 'AND' || node.op === 'OR') {
          return 'boolean';
        }
        if (node.op === '+' && (leftType === 'text' || rightType === 'text')) {
          return 'text';
        }
        if (leftType === 'currency' || rightType === 'currency') return 'currency';
        if (leftType === 'percentage' && rightType === 'percentage') return 'percentage';
        return 'number';
      }
      case 'call': {
        if (!ALL_FUNCTIONS.has(node.name)) {
          semanticError = `Unknown function "${node.name}". Supported: SUM, AVG, COUNT, DISTINCTCOUNT, IF, DIVIDE, YEAR, MONTH, YTD, PREVIOUS_PERIOD, YOY_PCT.`;
          return 'number';
        }

        if (AGGREGATE_FUNCTIONS.has(node.name)) {
          if (options.mode === 'column') {
            semanticError = `${node.name}() is an aggregate function and can only be used in Measures.`;
            return 'number';
          }
          if (insideAggregate) {
            semanticError = `Nested aggregate ${node.name}() inside another aggregate is not supported.`;
            return 'number';
          }
          hasAggregateOrTimeIntel = true;

          if (node.name === 'COUNT') {
            if (node.args.length > 1) {
              semanticError = `COUNT expects 0 or 1 argument, got ${node.args.length}.`;
              return 'number';
            }
            if (node.args.length === 1) {
              visit(node.args[0], true, true);
            }
            return 'number';
          }

          if (node.args.length !== 1) {
            semanticError = `${node.name} expects 1 argument, got ${node.args.length}.`;
            return 'number';
          }
          const innerType = visit(node.args[0], true, false);
          if (node.name === 'DISTINCTCOUNT') return 'number';
          return innerType === 'currency' || innerType === 'percentage' ? innerType : 'number';
        }

        const timeIntelKind = normalizeTimeIntelFn(node.name);
        if (timeIntelKind) {
          if (options.mode === 'column') {
            semanticError = `${node.name}() is a time-intelligence helper and can only be used in Measures.`;
            return 'number';
          }
          hasAggregateOrTimeIntel = true;
          if (node.args.length < 1 || node.args.length > 2) {
            semanticError = `${node.name} expects 1 or 2 arguments (expression[, dateColumn]), got ${node.args.length}.`;
            return 'number';
          }
          // Allow direct column arg like YTD([Revenue]) or aggregate expression like YTD(SUM([Revenue]))
          const firstArgType = visit(
            node.args[0],
            false,
            false,
            node.args[0].kind === 'column'
          );
          if (node.args.length === 2) {
            const dateArg = node.args[1];
            if (dateArg.kind !== 'column') {
              semanticError = `Second argument to ${node.name} must be a date column reference like [Date].`;
              return 'number';
            }
            visit(dateArg, insideAggregate, false, true);
          }
          return timeIntelKind === 'YOY_PCT' ? 'percentage' : firstArgType;
        }

        if (node.name === 'DIVIDE') {
          if (node.args.length < 2 || node.args.length > 3) {
            semanticError = `DIVIDE expects 2 or 3 arguments, got ${node.args.length}.`;
            return 'number';
          }
          visit(node.args[0], insideAggregate, false);
          visit(node.args[1], insideAggregate, false);
          if (node.args[2]) visit(node.args[2], insideAggregate, false);
          return 'number';
        }

        if (node.name === 'IF') {
          if (node.args.length < 2 || node.args.length > 3) {
            semanticError = `IF expects 2 or 3 arguments, got ${node.args.length}.`;
            return 'text';
          }
          visit(node.args[0], insideAggregate, false);
          const trueType = visit(node.args[1], insideAggregate, false);
          const falseType = node.args[2]
            ? visit(node.args[2], insideAggregate, false)
            : trueType;
          return trueType === falseType ? trueType : 'text';
        }

        if (node.name === 'YEAR' || node.name === 'MONTH') {
          if (node.args.length !== 1) {
            semanticError = `${node.name} expects 1 date argument, got ${node.args.length}.`;
            return 'number';
          }
          visit(node.args[0], insideAggregate, false);
          return 'number';
        }

        return 'number';
      }
    }
  };

  const inferredType = visit(ast, false, false);

  if (!semanticError && options.mode === 'measure' && !hasAggregateOrTimeIntel) {
    semanticError =
      'Measures must include an aggregate or time-intelligence function (SUM, AVG, COUNT, DISTINCTCOUNT, YTD, PREVIOUS_PERIOD, or YOY_PCT).';
  }

  if (semanticError) {
    return {
      valid: false,
      error: semanticError,
      referencedColumns: Array.from(referencedSet),
      inferredType,
    };
  }

  return {
    valid: true,
    ast,
    referencedColumns: Array.from(referencedSet),
    inferredType,
  };
}

function toBooleanValue(val: CellValue): boolean {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return val !== 0 && Number.isFinite(val);
  if (typeof val === 'string') {
    const norm = val.trim().toLowerCase();
    if (norm === '' || norm === 'false' || norm === '0' || norm === 'no') return false;
    return true;
  }
  return false;
}

function toNumberValue(val: CellValue): number | null {
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (typeof val === 'boolean') return val ? 1 : 0;
  return parseNumericValue(val);
}

function compareValues(left: CellValue, right: CellValue): number {
  const ln = toNumberValue(left);
  const rn = toNumberValue(right);
  if (ln !== null && rn !== null) {
    return ln < rn ? -1 : ln > rn ? 1 : 0;
  }
  const ls = left === null || left === undefined ? '' : String(left).trim().toLowerCase();
  const rs = right === null || right === undefined ? '' : String(right).trim().toLowerCase();
  return ls < rs ? -1 : ls > rs ? 1 : 0;
}

function areValuesEqual(left: CellValue, right: CellValue): boolean {
  if ((left === null || left === undefined || left === '') && (right === null || right === undefined || right === '')) {
    return true;
  }
  if (typeof left === 'boolean' || typeof right === 'boolean') {
    return toBooleanValue(left) === toBooleanValue(right);
  }
  const ln = toNumberValue(left);
  const rn = toNumberValue(right);
  if (ln !== null && rn !== null) {
    return Math.abs(ln - rn) < 1e-9;
  }
  return String(left ?? '').trim().toLowerCase() === String(right ?? '').trim().toLowerCase();
}

export function evaluateRowNode(
  node: ExprNode,
  row: DataRow,
  dayFirst = false
): CellValue {
  switch (node.kind) {
    case 'number':
      return node.value;
    case 'string':
      return node.value;
    case 'boolean':
      return node.value;
    case 'wildcard':
      return 1;
    case 'column':
      return row[node.name] ?? null;
    case 'unary': {
      const arg = evaluateRowNode(node.arg, row, dayFirst);
      if (node.op === 'NOT') return !toBooleanValue(arg);
      const n = toNumberValue(arg);
      if (n === null) return null;
      return node.op === '-' ? -n : n;
    }
    case 'binary': {
      if (node.op === 'AND') {
        return toBooleanValue(evaluateRowNode(node.left, row, dayFirst)) &&
          toBooleanValue(evaluateRowNode(node.right, row, dayFirst));
      }
      if (node.op === 'OR') {
        return toBooleanValue(evaluateRowNode(node.left, row, dayFirst)) ||
          toBooleanValue(evaluateRowNode(node.right, row, dayFirst));
      }

      const left = evaluateRowNode(node.left, row, dayFirst);
      const right = evaluateRowNode(node.right, row, dayFirst);

      switch (node.op) {
        case '=':
          return areValuesEqual(left, right);
        case '!=':
          return !areValuesEqual(left, right);
        case '<':
          return compareValues(left, right) < 0;
        case '<=':
          return compareValues(left, right) <= 0;
        case '>':
          return compareValues(left, right) > 0;
        case '>=':
          return compareValues(left, right) >= 0;
        case '+': {
          if (typeof left === 'string' && parseNumericValue(left) === null) {
            return `${left}${right ?? ''}`;
          }
          if (typeof right === 'string' && parseNumericValue(right) === null) {
            return `${left ?? ''}${right}`;
          }
          const ln = toNumberValue(left);
          const rn = toNumberValue(right);
          if (ln === null || rn === null) {
            if (typeof left === 'string' || typeof right === 'string') {
              return `${left ?? ''}${right ?? ''}`;
            }
            return null;
          }
          return ln + rn;
        }
        case '-': {
          const ln = toNumberValue(left);
          const rn = toNumberValue(right);
          return ln !== null && rn !== null ? ln - rn : null;
        }
        case '*': {
          const ln = toNumberValue(left);
          const rn = toNumberValue(right);
          return ln !== null && rn !== null ? ln * rn : null;
        }
        case '/': {
          const ln = toNumberValue(left);
          const rn = toNumberValue(right);
          if (ln === null || rn === null || Math.abs(rn) < 1e-12) return null;
          return ln / rn;
        }
      }
      return null;
    }
    case 'call': {
      if (node.name === 'DIVIDE') {
        const num = toNumberValue(evaluateRowNode(node.args[0], row, dayFirst));
        const den = toNumberValue(evaluateRowNode(node.args[1], row, dayFirst));
        const alt = node.args[2] ? evaluateRowNode(node.args[2], row, dayFirst) : 0;
        if (num === null || den === null || Math.abs(den) < 1e-12) {
          return alt ?? 0;
        }
        return num / den;
      }

      if (node.name === 'IF') {
        const cond = evaluateRowNode(node.args[0], row, dayFirst);
        if (toBooleanValue(cond)) {
          return evaluateRowNode(node.args[1], row, dayFirst);
        }
        return node.args[2] ? evaluateRowNode(node.args[2], row, dayFirst) : null;
      }

      if (node.name === 'YEAR' || node.name === 'MONTH') {
        const raw = evaluateRowNode(node.args[0], row, dayFirst);
        const parsed = parseDateValue(raw, dayFirst);
        if (!parsed) return null;
        return node.name === 'YEAR' ? parsed.getFullYear() : parsed.getMonth() + 1;
      }
      return null;
    }
  }
}

export function evaluateRowExpression(
  source: string,
  row: DataRow,
  columns: ColumnSchema[],
  dayFirst = false
): CellValue {
  const validation = validateExpression(source, { mode: 'column', columns });
  if (!validation.valid || !validation.ast) {
    throw new Error(validation.error ?? 'Invalid calculated column expression.');
  }
  return evaluateRowNode(validation.ast, row, dayFirst);
}

function inferDayFirstForRows(rows: DataRow[], dateCol: string): boolean {
  const samples: CellValue[] = [];
  const step = rows.length > 500 ? Math.max(1, Math.floor(rows.length / 250)) : 1;
  for (let i = 0; i < rows.length && samples.length < 250; i += step) {
    const v = rows[i][dateCol];
    if (v !== null && v !== undefined && String(v).trim() !== '') {
      samples.push(v);
    }
  }
  return detectDateOrderForValues(samples);
}

function dateBucketKeyFromDate(d: Date, granularity: DateGranularity): string {
  const y = d.getFullYear();
  const m = d.getMonth() + 1;
  const day = d.getDate();
  if (granularity === 'year') return String(y);
  if (granularity === 'quarter') return `${y}-Q${Math.floor((m - 1) / 3) + 1}`;
  if (granularity === 'month') return `${y}-${String(m).padStart(2, '0')}`;
  return `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function isDateBucketKey(key: string | undefined, granularity: DateGranularity): boolean {
  if (!key) return false;
  if (granularity === 'year') return /^\d{4}$/.test(key);
  if (granularity === 'quarter') return /^\d{4}-Q[1-4]$/.test(key);
  if (granularity === 'month') return /^\d{4}-\d{2}$/.test(key);
  return /^\d{4}-\d{2}-\d{2}$/.test(key);
}

function getBucketEndDate(bucketKey: string, granularity: DateGranularity): Date | null {
  if (granularity === 'year' && /^\d{4}$/.test(bucketKey)) {
    return new Date(Number(bucketKey), 11, 31, 23, 59, 59, 999);
  }
  if (granularity === 'quarter') {
    const m = bucketKey.match(/^(\d{4})-Q([1-4])$/);
    if (!m) return null;
    const endMonth = Number(m[2]) * 3; // 3, 6, 9, 12 (1-indexed)
    return new Date(Number(m[1]), endMonth, 0, 23, 59, 59, 999);
  }
  if (granularity === 'month') {
    const m = bucketKey.match(/^(\d{4})-(\d{2})$/);
    if (!m) return null;
    return new Date(Number(m[1]), Number(m[2]), 0, 23, 59, 59, 999);
  }
  if (granularity === 'full') {
    const m = bucketKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return null;
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 23, 59, 59, 999);
  }
  return null;
}

function shiftBucketKey(
  bucketKey: string,
  granularity: DateGranularity,
  mode: 'previous_period' | 'prior_year'
): string | null {
  if (granularity === 'year') {
    if (!/^\d{4}$/.test(bucketKey)) return null;
    return String(Number(bucketKey) - 1);
  }
  if (granularity === 'quarter') {
    const m = bucketKey.match(/^(\d{4})-Q([1-4])$/);
    if (!m) return null;
    const year = Number(m[1]);
    const q = Number(m[2]);
    if (mode === 'prior_year') return `${year - 1}-Q${q}`;
    return q === 1 ? `${year - 1}-Q4` : `${year}-Q${q - 1}`;
  }
  if (granularity === 'month') {
    const m = bucketKey.match(/^(\d{4})-(\d{2})$/);
    if (!m) return null;
    const year = Number(m[1]);
    const month = Number(m[2]);
    if (mode === 'prior_year') return `${year - 1}-${String(month).padStart(2, '0')}`;
    if (month === 1) return `${year - 1}-12`;
    return `${year}-${String(month - 1).padStart(2, '0')}`;
  }
  const m = bucketKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (mode === 'prior_year') {
    d.setFullYear(d.getFullYear() - 1);
  } else {
    d.setDate(d.getDate() - 1);
  }
  return dateBucketKeyFromDate(d, 'full');
}

function getMaxDateInRows(rows: DataRow[], dateCol: string, dayFirst: boolean): Date | null {
  let maxMs = -Infinity;
  let maxDate: Date | null = null;
  for (let i = 0; i < rows.length; i++) {
    const parsed = parseDateValue(rows[i][dateCol], dayFirst);
    if (parsed) {
      const ms = parsed.getTime();
      if (ms > maxMs) {
        maxMs = ms;
        maxDate = parsed;
      }
    }
  }
  return maxDate;
}

export function evaluateMeasureNode(
  node: ExprNode,
  ctx: MeasureEvalContext
): CellValue {
  const rowDayFirst = ctx.dayFirst ?? false;

  switch (node.kind) {
    case 'number':
      return node.value;
    case 'string':
      return node.value;
    case 'boolean':
      return node.value;
    case 'wildcard':
      return 1;
    case 'column':
      return null;
    case 'unary': {
      const arg = evaluateMeasureNode(node.arg, ctx);
      if (node.op === 'NOT') return !toBooleanValue(arg);
      const n = toNumberValue(arg);
      if (n === null) return null;
      return node.op === '-' ? -n : n;
    }
    case 'binary': {
      if (node.op === 'AND') {
        return toBooleanValue(evaluateMeasureNode(node.left, ctx)) &&
          toBooleanValue(evaluateMeasureNode(node.right, ctx));
      }
      if (node.op === 'OR') {
        return toBooleanValue(evaluateMeasureNode(node.left, ctx)) ||
          toBooleanValue(evaluateMeasureNode(node.right, ctx));
      }

      const left = evaluateMeasureNode(node.left, ctx);
      const right = evaluateMeasureNode(node.right, ctx);

      switch (node.op) {
        case '=':
          return areValuesEqual(left, right);
        case '!=':
          return !areValuesEqual(left, right);
        case '<':
          return compareValues(left, right) < 0;
        case '<=':
          return compareValues(left, right) <= 0;
        case '>':
          return compareValues(left, right) > 0;
        case '>=':
          return compareValues(left, right) >= 0;
        case '+': {
          const ln = toNumberValue(left);
          const rn = toNumberValue(right);
          return ln !== null && rn !== null ? ln + rn : null;
        }
        case '-': {
          const ln = toNumberValue(left);
          const rn = toNumberValue(right);
          return ln !== null && rn !== null ? ln - rn : null;
        }
        case '*': {
          const ln = toNumberValue(left);
          const rn = toNumberValue(right);
          return ln !== null && rn !== null ? ln * rn : null;
        }
        case '/': {
          const ln = toNumberValue(left);
          const rn = toNumberValue(right);
          if (ln === null || rn === null || Math.abs(rn) < 1e-12) return null;
          return ln / rn;
        }
      }
      return null;
    }
    case 'call': {
      if (node.name === 'SUM' || node.name === 'AVG') {
        const argNode = node.args[0];
        let sum = 0;
        let count = 0;
        for (let i = 0; i < ctx.rows.length; i++) {
          const val = evaluateRowNode(argNode, ctx.rows[i], rowDayFirst);
          const num = toNumberValue(val);
          if (num !== null) {
            sum += num;
            count++;
          }
        }
        if (count === 0) return 0;
        return node.name === 'SUM' ? sum : sum / count;
      }

      if (node.name === 'COUNT') {
        if (node.args.length === 0 || node.args[0].kind === 'wildcard') {
          return ctx.rows.length;
        }
        const argNode = node.args[0];
        let count = 0;
        for (let i = 0; i < ctx.rows.length; i++) {
          const val = evaluateRowNode(argNode, ctx.rows[i], rowDayFirst);
          if (val !== null && val !== undefined && String(val).trim() !== '') {
            count++;
          }
        }
        return count;
      }

      if (node.name === 'DISTINCTCOUNT') {
        const argNode = node.args[0];
        const distinct = new Set<string>();
        for (let i = 0; i < ctx.rows.length; i++) {
          const val = evaluateRowNode(argNode, ctx.rows[i], rowDayFirst);
          if (val !== null && val !== undefined && String(val).trim() !== '') {
            distinct.add(String(val).trim());
          }
        }
        return distinct.size;
      }

      if (node.name === 'DIVIDE') {
        const num = toNumberValue(evaluateMeasureNode(node.args[0], ctx));
        const den = toNumberValue(evaluateMeasureNode(node.args[1], ctx));
        const alt = node.args[2] ? evaluateMeasureNode(node.args[2], ctx) : 0;
        if (num === null || den === null || Math.abs(den) < 1e-12) {
          return alt ?? 0;
        }
        return num / den;
      }

      if (node.name === 'IF') {
        const cond = evaluateMeasureNode(node.args[0], ctx);
        if (toBooleanValue(cond)) {
          return evaluateMeasureNode(node.args[1], ctx);
        }
        return node.args[2] ? evaluateMeasureNode(node.args[2], ctx) : null;
      }

      const timeIntelKind = normalizeTimeIntelFn(node.name);
      if (timeIntelKind) {
        const innerNode: ExprNode =
          node.args[0].kind === 'column'
            ? { kind: 'call', name: 'SUM', args: [node.args[0]] }
            : node.args[0];

        const explicitDateCol =
          node.args[1]?.kind === 'column' ? node.args[1].name : undefined;
        const resolvedDateCol =
          explicitDateCol ??
          (ctx.dateField && ctx.columns.find((c) => c.name === ctx.dateField)?.type === 'date'
            ? ctx.dateField
            : ctx.columns.find((c) => c.type === 'date')?.name);

        if (!resolvedDateCol) return null;

        const sourceRows = ctx.baselineRows ?? ctx.rows;
        const dateDayFirst = inferDayFirstForRows(sourceRows, resolvedDateCol);
        const granularity: DateGranularity = ctx.dateGranularity ?? 'month';
        const hasDateBucket =
          ctx.dateField === resolvedDateCol && isDateBucketKey(ctx.bucketKey, granularity);

        let targetBucketKey: string | null = hasDateBucket ? (ctx.bucketKey ?? null) : null;
        let refMaxDate: Date | null = null;

        if (targetBucketKey) {
          refMaxDate = getBucketEndDate(targetBucketKey, granularity);
        } else {
          // For KPI cards or non-date categories, anchor to latest date in current rows
          refMaxDate = getMaxDateInRows(ctx.rows, resolvedDateCol, dateDayFirst);
          if (refMaxDate) {
            targetBucketKey = dateBucketKeyFromDate(refMaxDate, granularity);
          }
        }

        if (!refMaxDate || !targetBucketKey) return null;

        if (timeIntelKind === 'YTD') {
          const targetYear = refMaxDate.getFullYear();
          const cutoffMs = refMaxDate.getTime();
          const ytdBase = hasDateBucket ? sourceRows : ctx.rows;
          const ytdRows = ytdBase.filter((r) => {
            const d = parseDateValue(r[resolvedDateCol], dateDayFirst);
            return d !== null && d.getFullYear() === targetYear && d.getTime() <= cutoffMs;
          });
          return evaluateMeasureNode(innerNode, {
            ...ctx,
            rows: ytdRows,
          });
        }

        if (timeIntelKind === 'PREVIOUS_PERIOD') {
          const prevKey = shiftBucketKey(targetBucketKey, granularity, 'previous_period');
          if (!prevKey) return null;
          const prevRows = sourceRows.filter((r) => {
            const d = parseDateValue(r[resolvedDateCol], dateDayFirst);
            return d !== null && dateBucketKeyFromDate(d, granularity) === prevKey;
          });
          return evaluateMeasureNode(innerNode, {
            ...ctx,
            rows: prevRows,
          });
        }

        if (timeIntelKind === 'YOY_PCT') {
          const priorKey = shiftBucketKey(targetBucketKey, granularity, 'prior_year');
          if (!priorKey) return null;
          const currentRows = hasDateBucket
            ? ctx.rows
            : sourceRows.filter((r) => {
                const d = parseDateValue(r[resolvedDateCol], dateDayFirst);
                return d !== null && dateBucketKeyFromDate(d, granularity) === targetBucketKey;
              });
          const priorRows = sourceRows.filter((r) => {
            const d = parseDateValue(r[resolvedDateCol], dateDayFirst);
            return d !== null && dateBucketKeyFromDate(d, granularity) === priorKey;
          });
          if (priorRows.length === 0) return null;

          const currVal = toNumberValue(
            evaluateMeasureNode(innerNode, { ...ctx, rows: currentRows })
          );
          const prevVal = toNumberValue(
            evaluateMeasureNode(innerNode, { ...ctx, rows: priorRows })
          );
          if (currVal === null || prevVal === null || Math.abs(prevVal) < 1e-12) {
            return null;
          }
          return ((currVal - prevVal) / Math.abs(prevVal)) * 100;
        }
      }

      if (node.name === 'YEAR' || node.name === 'MONTH') {
        const inner = evaluateMeasureNode(node.args[0], ctx);
        const parsed = parseDateValue(inner, rowDayFirst);
        if (!parsed) return null;
        return node.name === 'YEAR' ? parsed.getFullYear() : parsed.getMonth() + 1;
      }

      return null;
    }
  }
}

export function evaluateMeasureExpression(
  source: string,
  ctx: MeasureEvalContext
): number {
  const validation = validateExpression(source, {
    mode: 'measure',
    columns: ctx.columns,
  });
  if (!validation.valid || !validation.ast) {
    throw new Error(validation.error ?? 'Invalid measure expression.');
  }
  const result = evaluateMeasureNode(validation.ast, ctx);
  const num = toNumberValue(result);
  return num !== null && Number.isFinite(num) ? num : 0;
}
