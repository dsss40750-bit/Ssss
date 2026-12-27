export type AngleUnit = 'DEG' | 'RAD' | 'GRAD';
export type NumberFormatMode = 'NORM' | 'FIX' | 'SCI' | 'ENG';

export interface EvaluateOptions {
  angleUnit?: AngleUnit;
  ans?: number;
  preAns?: number;
  vars?: Record<string, number>;
  numberFormat?: NumberFormatMode;
  fixDigits?: number;
  digitGrouping?: boolean;
}

export interface CalcEvaluationSuccess {
  ok: true;
  value: number;
  formatted: string;
  latex: string;
}

export interface CalcEvaluationError {
  ok: false;
  error: string;
}

export type CalcEvaluation = CalcEvaluationSuccess | CalcEvaluationError;

type TokenType = 'NUM' | 'IDENT' | 'OP' | 'LPAREN' | 'RPAREN' | 'COMMA' | 'EOF';

interface Token {
  type: TokenType;
  value: string;
  pos: number;
}

const ZERO_ARG_FUNCTIONS = new Set(['ran']);

const SINGLE_ARG_FUNCTIONS = new Set([
  'sin',
  'cos',
  'tan',
  'cot',
  'sec',
  'csc',
  'asin',
  'acos',
  'atan',
  'acot',
  'sinh',
  'cosh',
  'tanh',
  'asinh',
  'acosh',
  'atanh',
  'sqrt',
  'cbrt',
  'log',
  'ln',
  'abs',
  'exp',
  'floor',
  'ceil',
  'round',
  'sign',
  'fact',
]);

const MULTI_ARG_FUNCTIONS = new Set([
  'logbase',
  'nroot',
  'npr',
  'ncr',
  'gcd',
  'lcm',
  'mod',
  'quot',
  'ranint',
  'pol',
  'rec',
  'pow',
  'dms',
  'max',
  'min',
]);

const ALL_FUNCTION_NAMES = new Set([
  ...ZERO_ARG_FUNCTIONS,
  ...SINGLE_ARG_FUNCTIONS,
  ...MULTI_ARG_FUNCTIONS,
]);

export const CALCULATOR_CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  e: Math.E,
};

export const CALCULATOR_VARIABLE_KEYS = ['a', 'b', 'c', 'd', 'e', 'f', 'x', 'y', 'm', 't'] as const;
export type CalculatorVariableKey = (typeof CALCULATOR_VARIABLE_KEYS)[number];

export function normalizeExpressionChars(raw: string): string {
  return raw
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/×|⋅|·/g, '*')
    .replace(/÷/g, '/')
    .replace(/−|–|—/g, '-')
    .replace(/π/g, 'pi')
    .replace(/√/g, 'sqrt')
    .replace(/∛/g, 'cbrt')
    .replace(/∞/g, 'inf')
    .replace(/ran#/gi, 'ran()')
    .replace(/;/g, ',')
    .replace(/⁻¹/g, '^(-1)')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/∫/g, 'integ')
    .replace(/Σ/g, 'sum')
    .replace(/Π/g, 'prod')
    .trim();
}

function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const len = input.length;

  while (i < len) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    if ((ch >= '0' && ch <= '9') || ch === '.') {
      const start = i;
      let hasDot = ch === '.';
      i++;
      while (i < len) {
        const c = input[i];
        if (c >= '0' && c <= '9') {
          i++;
        } else if (c === '.' && !hasDot) {
          hasDot = true;
          i++;
        } else if ((c === 'e' || c === 'E') && i + 1 < len && /[0-9+\-]/.test(input[i + 1])) {
          // Only consume exponent notation if E is followed by optional sign and digit
          const nextAfterE = input[i + 1];
          const digitIdx = nextAfterE === '+' || nextAfterE === '-' ? i + 2 : i + 1;
          if (digitIdx < len && input[digitIdx] >= '0' && input[digitIdx] <= '9') {
            i++;
            if (input[i] === '+' || input[i] === '-') i++;
          } else {
            break;
          }
        } else {
          break;
        }
      }
      const numStr = input.slice(start, i);
      if (numStr === '.') {
        throw new Error('صيغة رقم غير صالحة');
      }
      tokens.push({ type: 'NUM', value: numStr, pos: start });
      continue;
    }

    if (/[a-zA-Z_]/.test(ch)) {
      const start = i;
      while (i < len && /[a-zA-Z_]/.test(input[i])) {
        i++;
      }
      const word = input.slice(start, i).toLowerCase();
      // Handle infix 'mod' operator: e.g. `10 mod 3` vs `mod(10,3)`
      if (word === 'mod' && (i >= len || input[i] !== '(')) {
        tokens.push({ type: 'OP', value: 'mod', pos: start });
      } else {
        tokens.push({ type: 'IDENT', value: word, pos: start });
      }
      continue;
    }

    if (ch === '(') {
      tokens.push({ type: 'LPAREN', value: '(', pos: i });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'RPAREN', value: ')', pos: i });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'COMMA', value: ',', pos: i });
      i++;
      continue;
    }
    if ('+-*/^%!'.includes(ch)) {
      tokens.push({ type: 'OP', value: ch, pos: i });
      i++;
      continue;
    }
    if (ch === '°') {
      // Convert degrees literal e.g. 30° -> value untouched in DEG mode or helper marker
      i++;
      continue;
    }

    throw new Error(`رمز غير معروف: ${ch}`);
  }

  tokens.push({ type: 'EOF', value: '', pos: len });
  return tokens;
}

function insertImplicitMultiplication(tokens: Token[]): Token[] {
  const out: Token[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const cur = tokens[i];
    out.push(cur);
    if (cur.type === 'EOF') break;
    const next = tokens[i + 1];
    if (!next || next.type === 'EOF') continue;

    const curIsValueEnd =
      cur.type === 'NUM' ||
      cur.type === 'RPAREN' ||
      (cur.type === 'IDENT' && !ALL_FUNCTION_NAMES.has(cur.value)) ||
      (cur.type === 'OP' && (cur.value === '!' || cur.value === '%'));

    const nextIsValueStart =
      next.type === 'NUM' ||
      next.type === 'LPAREN' ||
      next.type === 'IDENT';

    // Do not insert * between a function name and its opening '('
    if (cur.type === 'IDENT' && ALL_FUNCTION_NAMES.has(cur.value) && next.type === 'LPAREN') {
      continue;
    }
    if (curIsValueEnd && nextIsValueStart) {
      out.push({ type: 'OP', value: '*', pos: next.pos });
    }
  }
  return out;
}

export function toRadians(val: number, unit: AngleUnit): number {
  if (unit === 'DEG') return (val * Math.PI) / 180;
  if (unit === 'GRAD') return (val * Math.PI) / 200;
  return val;
}

export function fromRadians(val: number, unit: AngleUnit): number {
  if (unit === 'DEG') return (val * 180) / Math.PI;
  if (unit === 'GRAD') return (val * 200) / Math.PI;
  return val;
}

export function factorial(n: number): number {
  if (!Number.isFinite(n) || n < 0 || n > 170) {
    throw new Error('قيمة غير صالحة للمضروب');
  }
  if (!Number.isInteger(n)) {
    throw new Error('المضروب يتطلب عددًا صحيحًا غير سالب');
  }
  let res = 1;
  for (let i = 2; i <= n; i++) res *= i;
  return res;
}

export function gcdCalc(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('قيمة غير صالحة');
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x;
}

export function lcmCalc(a: number, b: number): number {
  const x = Math.abs(Math.round(a));
  const y = Math.abs(Math.round(b));
  if (x === 0 || y === 0) return 0;
  return (x / gcdCalc(x, y)) * y;
}

export function nPrCalc(n: number, r: number): number {
  if (!Number.isInteger(n) || !Number.isInteger(r) || n < 0 || r < 0 || r > n || n > 170) {
    throw new Error('قيم غير صالحة للتباديل nPr');
  }
  let res = 1;
  for (let i = 0; i < r; i++) res *= n - i;
  return res;
}

export function nCrCalc(n: number, r: number): number {
  if (!Number.isInteger(n) || !Number.isInteger(r) || n < 0 || r < 0 || r > n || n > 170) {
    throw new Error('قيم غير صالحة للتوافيق nCr');
  }
  const k = Math.min(r, n - r);
  let res = 1;
  for (let i = 1; i <= k; i++) {
    res = (res * (n - k + i)) / i;
  }
  return Math.round(res);
}

export function formatCalculatorNumber(num: number): string {
  if (!Number.isFinite(num)) {
    return 'قيمة غير صالحة';
  }
  if (Object.is(num, -0) || Math.abs(num) < 1e-13) {
    return '0';
  }
  // Clean IEEE-754 artifacts like 0.1 + 0.2 = 0.30000000000000004
  const rounded = Number(num.toPrecision(12));
  if (Math.abs(rounded) >= 1e12 || (Math.abs(rounded) > 0 && Math.abs(rounded) < 1e-9)) {
    return rounded.toExponential(6).replace(/\.?0+e/, 'e');
  }
  return String(rounded);
}

export function addDigitGrouping(numStr: string): string {
  if (/[eE]/.test(numStr) || !/^-?\d+(\.\d+)?$/.test(numStr)) return numStr;
  const neg = numStr.startsWith('-');
  const clean = neg ? numStr.slice(1) : numStr;
  const [intPart, decPart] = clean.split('.');
  const groupedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${neg ? '-' : ''}${groupedInt}${decPart !== undefined ? `.${decPart}` : ''}`;
}

export function formatEngNotation(num: number, sigDigits = 6): string {
  if (!Number.isFinite(num)) return 'قيمة غير صالحة';
  if (num === 0) return '0 × 10^0';
  const sign = num < 0 ? '-' : '';
  const abs = Math.abs(num);
  const exp3 = Math.floor(Math.log10(abs) / 3) * 3;
  const mantissa = abs / Math.pow(10, exp3);
  const rounded = Number(mantissa.toPrecision(Math.max(1, sigDigits)));
  return `${sign}${rounded} × 10^${exp3}`;
}

export function formatNumberWithOptions(
  num: number,
  options: Pick<EvaluateOptions, 'numberFormat' | 'fixDigits' | 'digitGrouping'> = {}
): string {
  if (!Number.isFinite(num)) return 'قيمة غير صالحة';
  if (Object.is(num, -0) || Math.abs(num) < 1e-13) {
    if (options.numberFormat === 'FIX' && (options.fixDigits ?? 0) > 0) {
      return (0).toFixed(Math.min(10, Math.max(0, options.fixDigits ?? 0)));
    }
    return '0';
  }
  const mode = options.numberFormat ?? 'NORM';
  const fix = Math.min(10, Math.max(0, options.fixDigits ?? 6));
  let out: string;
  if (mode === 'FIX') {
    const cleaned = Number(num.toPrecision(12));
    out = Math.abs(cleaned) >= 1e15 ? cleaned.toExponential(fix) : cleaned.toFixed(fix);
  } else if (mode === 'SCI') {
    out = Number(num.toPrecision(12)).toExponential(fix).replace('e+', '×10^').replace('e', '×10^');
  } else if (mode === 'ENG') {
    return formatEngNotation(num, Math.max(4, fix));
  } else {
    out = formatCalculatorNumber(num);
  }
  return options.digitGrouping ? addDigitGrouping(out) : out;
}

export function expressionToLatex(raw: string): string {
  return raw
    .replace(/\*/g, ' \\times ')
    .replace(/\//g, ' \\div ')
    .replace(/sqrt\(([^)]+)\)/g, '\\sqrt{$1}')
    .replace(/cbrt\(([^)]+)\)/g, '\\sqrt[3]{$1}')
    .replace(/pi/gi, '\\pi');
}

function splitTopLevelArgs(argStr: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (let i = 0; i < argStr.length; i++) {
    const ch = argStr[i];
    if (ch === '(') {
      depth++;
      current += ch;
    } else if (ch === ')') {
      depth = Math.max(0, depth - 1);
      current += ch;
    } else if (ch === ',' && depth === 0) {
      parts.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim().length > 0 || parts.length > 0) {
    parts.push(current.trim());
  }
  return parts;
}

function findMatchingParen(s: string, openIdx: number): number {
  let depth = 0;
  for (let i = openIdx; i < s.length; i++) {
    if (s[i] === '(') depth++;
    else if (s[i] === ')') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

const CALCULUS_MACRO_RE = /\b(deriv|integ|lim|sum|prod)\s*\(/gi;

/**
 * Resolves higher-order calculus expressions whose first argument is an expression in x (or k),
 * replacing them with safely evaluated numeric literals inside parentheses.
 * Never uses eval() or new Function().
 */
function preprocessCalculusMacros(
  input: string,
  options: EvaluateOptions,
  depth = 0
): string {
  if (depth > 4) throw new Error('تداخل كبير في الدوال التحليلية');
  let out = input;
  let safety = 0;
  while (safety++ < 16) {
    CALCULUS_MACRO_RE.lastIndex = 0;
    const match = CALCULUS_MACRO_RE.exec(out);
    if (!match) break;
    const fnName = match[1].toLowerCase();
    const startIdx = match.index;
    const openParenIdx = startIdx + match[0].length - 1;
    const closeParenIdx = findMatchingParen(out, openParenIdx);
    if (closeParenIdx === -1) {
      throw new Error(`قوس غير مغلق في ${fnName}`);
    }
    const rawArgs = out.slice(openParenIdx + 1, closeParenIdx);
    const args = splitTopLevelArgs(rawArgs);

    const evalWithVar = (exprBody: string, varName: string, varVal: number): number => {
      const sub = evaluateRawInternal(
        preprocessCalculusMacros(exprBody, options, depth + 1),
        {
          ...options,
          vars: { ...(options.vars ?? {}), [varName]: varVal },
        }
      );
      return sub;
    };

    const evalScalar = (exprBody: string): number =>
      evaluateRawInternal(preprocessCalculusMacros(exprBody, options, depth + 1), options);

    let val: number;
    if (fnName === 'deriv') {
      if (args.length < 2) throw new Error('الصيغة: deriv(expr, x0)');
      const exprBody = args[0];
      const varName = args.length >= 3 ? args[1].toLowerCase() : 'x';
      const x0 = evalScalar(args.length >= 3 ? args[2] : args[1]);
      const h = Math.max(1e-6, Math.abs(x0) * 1e-6);
      val =
        (-evalWithVar(exprBody, varName, x0 + 2 * h) +
          8 * evalWithVar(exprBody, varName, x0 + h) -
          8 * evalWithVar(exprBody, varName, x0 - h) +
          evalWithVar(exprBody, varName, x0 - 2 * h)) /
        (12 * h);
    } else if (fnName === 'integ') {
      if (args.length < 3) throw new Error('الصيغة: integ(expr, a, b)');
      const exprBody = args[0];
      const varName = args.length >= 4 ? args[1].toLowerCase() : 'x';
      const a = evalScalar(args.length >= 4 ? args[2] : args[1]);
      const b = evalScalar(args.length >= 4 ? args[3] : args[2]);
      const n = 200; // Simpson's rule even subdivisions
      const h = (b - a) / n;
      let acc = evalWithVar(exprBody, varName, a) + evalWithVar(exprBody, varName, b);
      for (let i = 1; i < n; i++) {
        const coeff = i % 2 === 0 ? 2 : 4;
        acc += coeff * evalWithVar(exprBody, varName, a + i * h);
      }
      val = (h / 3) * acc;
    } else if (fnName === 'lim') {
      if (args.length < 2) throw new Error('الصيغة: lim(expr, x0)');
      const exprBody = args[0];
      const varName = args.length >= 3 ? args[1].toLowerCase() : 'x';
      const x0 = evalScalar(args.length >= 3 ? args[2] : args[1]);
      if (!Number.isFinite(x0)) {
        const sign = x0 > 0 ? 1 : -1;
        val = evalWithVar(exprBody, varName, sign * 1e6);
      } else {
        const eps = 1e-6;
        const left = evalWithVar(exprBody, varName, x0 - eps);
        const right = evalWithVar(exprBody, varName, x0 + eps);
        val = (left + right) / 2;
      }
    } else if (fnName === 'sum' || fnName === 'prod') {
      if (args.length < 3) throw new Error(`الصيغة: ${fnName}(expr, start, end)`);
      const exprBody = args[0];
      const varName = args.length >= 4 ? args[1].toLowerCase() : 'x';
      const start = Math.round(evalScalar(args.length >= 4 ? args[2] : args[1]));
      const end = Math.round(evalScalar(args.length >= 4 ? args[3] : args[2]));
      if (end - start > 10000) throw new Error('نطاق الجمع/الضرب كبير جدًا');
      let acc = fnName === 'sum' ? 0 : 1;
      for (let k = start; k <= end; k++) {
        const term = evalWithVar(exprBody, varName, k);
        acc = fnName === 'sum' ? acc + term : acc * term;
      }
      val = acc;
    } else {
      throw new Error(`دالة غير مدعومة: ${fnName}`);
    }

    if (!Number.isFinite(val)) {
      throw new Error('قيمة غير صالحة');
    }
    const replacement = val < 0 ? `(0${val})` : `(${val})`;
    out = out.slice(0, startIdx) + replacement + out.slice(closeParenIdx + 1);
  }
  return out;
}

function evaluateRawInternal(cleaned: string, options: EvaluateOptions): number {
  const angleUnit = options.angleUnit ?? 'DEG';
  const ans = options.ans ?? 0;
  const preAns = options.preAns ?? 0;
  const vars = options.vars ?? {};

  const rawTokens = tokenize(cleaned);
  const tokens = insertImplicitMultiplication(rawTokens);
  let idx = 0;

  const peek = () => tokens[idx];
  const consume = () => tokens[idx++];

  function parseExpression(): number {
    let left = parseTerm();
    while (peek().type === 'OP' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number {
    let left = parseUnary();
    while (
      peek().type === 'OP' &&
      (peek().value === '*' || peek().value === '/' || peek().value === 'mod')
    ) {
      const op = consume().value;
      const right = parseUnary();
      if (op === '/') {
        if (right === 0) throw new Error('قسمة على صفر');
        left = left / right;
      } else if (op === 'mod') {
        if (right === 0) throw new Error('قسمة على صفر');
        left = ((left % right) + right) % right;
      } else {
        left = left * right;
      }
    }
    return left;
  }

  function parseUnary(): number {
    if (peek().type === 'OP' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const val = parseUnary();
      return op === '-' ? -val : val;
    }
    return parsePower();
  }

  function parsePower(): number {
    const base = parsePostfix();
    if (peek().type === 'OP' && peek().value === '^') {
      consume();
      const exp = parseUnary();
      const res = Math.pow(base, exp);
      if (!Number.isFinite(res)) {
        throw new Error('قيمة غير صالحة');
      }
      return res;
    }
    return base;
  }

  function parsePostfix(): number {
    let val = parsePrimary();
    while (peek().type === 'OP' && (peek().value === '!' || peek().value === '%')) {
      const op = consume().value;
      if (op === '!') {
        val = factorial(val);
      } else {
        val = val / 100;
      }
    }
    return val;
  }

  function applySingleFunction(name: string, arg: number): number {
    switch (name) {
      case 'sin': {
        const v = Math.sin(toRadians(arg, angleUnit));
        return Math.abs(v) < 1e-12 ? 0 : v;
      }
      case 'cos': {
        const v = Math.cos(toRadians(arg, angleUnit));
        return Math.abs(v) < 1e-12 ? 0 : v;
      }
      case 'tan': {
        const rad = toRadians(arg, angleUnit);
        if (Math.abs(Math.cos(rad)) < 1e-12) throw new Error('قيمة غير صالحة');
        const v = Math.tan(rad);
        return Math.abs(v) < 1e-12 ? 0 : v;
      }
      case 'cot': {
        const rad = toRadians(arg, angleUnit);
        if (Math.abs(Math.sin(rad)) < 1e-12) throw new Error('قيمة غير صالحة');
        const v = Math.cos(rad) / Math.sin(rad);
        return Math.abs(v) < 1e-12 ? 0 : v;
      }
      case 'sec': {
        const rad = toRadians(arg, angleUnit);
        if (Math.abs(Math.cos(rad)) < 1e-12) throw new Error('قيمة غير صالحة');
        return 1 / Math.cos(rad);
      }
      case 'csc': {
        const rad = toRadians(arg, angleUnit);
        if (Math.abs(Math.sin(rad)) < 1e-12) throw new Error('قيمة غير صالحة');
        return 1 / Math.sin(rad);
      }
      case 'asin':
        if (arg < -1 || arg > 1) throw new Error('قيمة غير صالحة');
        return fromRadians(Math.asin(arg), angleUnit);
      case 'acos':
        if (arg < -1 || arg > 1) throw new Error('قيمة غير صالحة');
        return fromRadians(Math.acos(arg), angleUnit);
      case 'atan':
        return fromRadians(Math.atan(arg), angleUnit);
      case 'acot': {
        const rad = arg === 0 ? Math.PI / 2 : Math.atan(1 / arg);
        return fromRadians(arg < 0 ? rad + Math.PI : rad, angleUnit);
      }
      case 'sinh':
        return Math.sinh(arg);
      case 'cosh':
        return Math.cosh(arg);
      case 'tanh':
        return Math.tanh(arg);
      case 'asinh':
        return Math.asinh(arg);
      case 'acosh':
        if (arg < 1) throw new Error('قيمة غير صالحة');
        return Math.acosh(arg);
      case 'atanh':
        if (arg <= -1 || arg >= 1) throw new Error('قيمة غير صالحة');
        return Math.atanh(arg);
      case 'sqrt':
        if (arg < 0) throw new Error('قيمة غير صالحة');
        return Math.sqrt(arg);
      case 'cbrt':
        return Math.cbrt(arg);
      case 'log':
        if (arg <= 0) throw new Error('قيمة غير صالحة');
        return Math.log10(arg);
      case 'ln':
        if (arg <= 0) throw new Error('قيمة غير صالحة');
        return Math.log(arg);
      case 'abs':
        return Math.abs(arg);
      case 'exp':
        return Math.exp(arg);
      case 'floor':
        return Math.floor(arg);
      case 'ceil':
        return Math.ceil(arg);
      case 'round':
        return Math.round(arg);
      case 'sign':
        return Math.sign(arg);
      case 'fact':
        return factorial(arg);
      default:
        throw new Error(`دالة غير مدعومة: ${name}`);
    }
  }

  function applyMultiFunction(name: string, args: number[]): number {
    const need = (n: number) => {
      if (args.length < n) throw new Error(`الدالة ${name} تتطلب ${n} معاملات`);
    };
    switch (name) {
      case 'logbase':
        need(2);
        if (args[0] <= 0 || args[0] === 1 || args[1] <= 0) throw new Error('قيمة غير صالحة للوغاريتم');
        return Math.log(args[1]) / Math.log(args[0]);
      case 'nroot':
        need(2);
        if (args[0] === 0) throw new Error('قسمة على صفر');
        if (args[1] < 0 && Math.abs(args[0] % 2) === 1) {
          return -Math.pow(-args[1], 1 / args[0]);
        }
        if (args[1] < 0) throw new Error('قيمة غير صالحة');
        return Math.pow(args[1], 1 / args[0]);
      case 'npr':
        need(2);
        return nPrCalc(args[0], args[1]);
      case 'ncr':
        need(2);
        return nCrCalc(args[0], args[1]);
      case 'gcd':
        need(2);
        return gcdCalc(args[0], args[1]);
      case 'lcm':
        need(2);
        return lcmCalc(args[0], args[1]);
      case 'mod':
        need(2);
        if (args[1] === 0) throw new Error('قسمة على صفر');
        return ((args[0] % args[1]) + args[1]) % args[1];
      case 'quot':
        need(2);
        if (args[1] === 0) throw new Error('قسمة على صفر');
        return Math.trunc(args[0] / args[1]);
      case 'ranint': {
        need(2);
        const lo = Math.ceil(Math.min(args[0], args[1]));
        const hi = Math.floor(Math.max(args[0], args[1]));
        return Math.floor(Math.random() * (hi - lo + 1)) + lo;
      }
      case 'pol':
        need(2);
        return Math.hypot(args[0], args[1]);
      case 'rec':
        need(2);
        return args[0] * Math.cos(toRadians(args[1], angleUnit));
      case 'pow':
        need(2);
        return Math.pow(args[0], args[1]);
      case 'dms': {
        const d = args[0] ?? 0;
        const m = args[1] ?? 0;
        const s = args[2] ?? 0;
        const sign = d < 0 ? -1 : 1;
        return sign * (Math.abs(d) + Math.abs(m) / 60 + Math.abs(s) / 3600);
      }
      case 'max':
        need(1);
        return Math.max(...args);
      case 'min':
        need(1);
        return Math.min(...args);
      default:
        throw new Error(`دالة غير مدعومة: ${name}`);
    }
  }

  function parsePrimary(): number {
    const tok = peek();

    if (tok.type === 'NUM') {
      consume();
      const num = Number(tok.value);
      if (!Number.isFinite(num)) throw new Error('قيمة غير صالحة');
      return num;
    }

    if (tok.type === 'LPAREN') {
      consume();
      const val = parseExpression();
      // Auto-close missing ')' per RD-11 requirement: `(2+3` -> 5
      if (peek().type === 'RPAREN') {
        consume();
      }
      return val;
    }

    if (tok.type === 'IDENT') {
      consume();
      if (tok.value === 'ans') return ans;
      if (tok.value === 'preans') return preAns;
      if (tok.value === 'inf') return Infinity;

      // User-defined variable lookup (note: 'e' falls back to Euler's constant unless explicitly assigned)
      if (Object.prototype.hasOwnProperty.call(vars, tok.value) && Number.isFinite(vars[tok.value])) {
        return vars[tok.value];
      }
      if (tok.value in CALCULATOR_CONSTANTS) {
        return CALCULATOR_CONSTANTS[tok.value];
      }

      if (ZERO_ARG_FUNCTIONS.has(tok.value)) {
        if (peek().type === 'LPAREN') {
          consume();
          if (peek().type === 'RPAREN') consume();
        }
        return Number(Math.random().toFixed(6));
      }

      if (MULTI_ARG_FUNCTIONS.has(tok.value)) {
        if (peek().type !== 'LPAREN') {
          throw new Error(`استخدم الأقواس مع ${tok.value}(...)`);
        }
        consume();
        const args: number[] = [];
        if (peek().type !== 'RPAREN') {
          args.push(parseExpression());
          while (peek().type === 'COMMA') {
            consume();
            args.push(parseExpression());
          }
        }
        if (peek().type === 'RPAREN') consume();
        return applyMultiFunction(tok.value, args);
      }

      if (SINGLE_ARG_FUNCTIONS.has(tok.value)) {
        let arg: number;
        if (peek().type === 'LPAREN') {
          consume();
          arg = parseExpression();
          if (peek().type === 'RPAREN') {
            consume();
          }
        } else {
          // Supports sin30 without parentheses (RD-11)
          arg = parseUnary();
        }
        return applySingleFunction(tok.value, arg);
      }

      // Default unset single-letter variable to error unless known
      throw new Error(`معرّف غير معروف: ${tok.value}`);
    }

    if (tok.type === 'RPAREN') {
      throw new Error('قوس زائد');
    }

    throw new Error('تعبير غير مكتمل');
  }

  const result = parseExpression();
  if (peek().type === 'RPAREN') {
    throw new Error('قوس زائد');
  }
  if (peek().type !== 'EOF') {
    throw new Error('صيغة غير صالحة');
  }
  return result;
}

/**
 * Hand-written recursive-descent scientific expression parser (RD-11).
 * Never uses eval(). Supports implicit multiplication, sin30, auto-closed parens,
 * variables, multi-arg functions, calculus macros, and returns clear Arabic errors.
 */
export function evaluateExpression(
  rawInput: string,
  options: EvaluateOptions = {}
): CalcEvaluation {
  const cleaned = normalizeExpressionChars(rawInput);
  if (!cleaned) {
    return { ok: false, error: 'أدخل تعبيرًا حسابيًا' };
  }

  try {
    const expanded = preprocessCalculusMacros(cleaned, options);
    const result = evaluateRawInternal(expanded, options);
    if (!Number.isFinite(result) || Number.isNaN(result)) {
      return { ok: false, error: 'قيمة غير صالحة' };
    }

    const baseFormatted = formatCalculatorNumber(result);
    const displayFormatted =
      options.numberFormat || options.digitGrouping
        ? formatNumberWithOptions(result, options)
        : baseFormatted;

    return {
      ok: true,
      value: Number(baseFormatted),
      formatted: displayFormatted,
      latex: `${expressionToLatex(cleaned)} = ${displayFormatted}`,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'قيمة غير صالحة';
    return { ok: false, error: message };
  }
}

export function extractVariablesFromExpression(rawInput: string): CalculatorVariableKey[] {
  const cleaned = normalizeExpressionChars(rawInput);
  const found = new Set<CalculatorVariableKey>();
  const matches = cleaned.match(/[a-zA-Z_][a-zA-Z0-9_]*/g) ?? [];
  for (const m of matches) {
    const lower = m.toLowerCase();
    if (
      CALCULATOR_VARIABLE_KEYS.includes(lower as CalculatorVariableKey) &&
      lower !== 'e' // exclude Euler's constant by default from auto-prompts
    ) {
      found.add(lower as CalculatorVariableKey);
    }
  }
  return Array.from(found);
}
