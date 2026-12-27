import {
  type AngleUnit,
  type EvaluateOptions,
  evaluateExpression,
  factorial,
  fromRadians,
  toRadians,
} from './calculator.ts';

// ── Exact Fraction Conversion (Continued Fractions) ──────────────────────

export interface FractionResult {
  numerator: number;
  denominator: number;
  sign: 1 | -1;
  whole: number;
  remainder: number;
  isExact: boolean;
  isInteger: boolean;
}

export function decimalToFraction(
  value: number,
  maxDenominator = 1_000_000,
  tolerance = 1e-11
): FractionResult | null {
  if (!Number.isFinite(value)) return null;
  if (Math.abs(value) > 1e9) return null;

  const sign: 1 | -1 = value < 0 ? -1 : 1;
  const x0 = Math.abs(value);

  if (Math.abs(x0 - Math.round(x0)) < tolerance * Math.max(1, x0)) {
    const n = Math.round(x0);
    return {
      numerator: n,
      denominator: 1,
      sign: n === 0 ? 1 : sign,
      whole: n,
      remainder: 0,
      isExact: true,
      isInteger: true,
    };
  }

  let h1 = 1;
  let h2 = 0;
  let k1 = 0;
  let k2 = 1;
  let b = x0;
  let iter = 0;

  while (iter++ < 64) {
    const a = Math.floor(b);
    const auxH = h1;
    h1 = a * h1 + h2;
    h2 = auxH;
    const auxK = k1;
    k1 = a * k1 + k2;
    k2 = auxK;

    if (k1 > maxDenominator) break;
    if (Math.abs(x0 - h1 / k1) <= tolerance * Math.max(x0, 1e-12)) {
      const whole = Math.floor(h1 / k1);
      const remainder = h1 % k1;
      return {
        numerator: h1,
        denominator: k1,
        sign,
        whole,
        remainder,
        isExact: true,
        isInteger: k1 === 1,
      };
    }

    const frac = b - a;
    if (Math.abs(frac) < 1e-14) break;
    b = 1 / frac;
  }

  return null;
}

export function formatFractionString(
  frac: FractionResult,
  mode: 'improper' | 'mixed' = 'improper'
): string {
  const s = frac.sign < 0 ? '-' : '';
  if (frac.isInteger || frac.denominator === 1) return `${s}${frac.numerator}`;
  if (mode === 'mixed' && frac.whole > 0) {
    return `${s}${frac.whole} ${frac.remainder}/${frac.denominator}`;
  }
  return `${s}${frac.numerator}/${frac.denominator}`;
}

// ── Degrees / Minutes / Seconds (DMS) ────────────────────────────────────

export interface DmsParts {
  sign: 1 | -1;
  degrees: number;
  minutes: number;
  seconds: number;
  formatted: string;
}

export function decimalToDms(decimalDeg: number): DmsParts {
  const sign: 1 | -1 = decimalDeg < 0 ? -1 : 1;
  const abs = Math.abs(decimalDeg);
  let degrees = Math.floor(abs);
  const minFloat = (abs - degrees) * 60;
  let minutes = Math.floor(minFloat);
  let seconds = Number(((minFloat - minutes) * 60).toFixed(2));
  if (seconds >= 60) {
    seconds = 0;
    minutes += 1;
  }
  if (minutes >= 60) {
    minutes = 0;
    degrees += 1;
  }
  const s = sign < 0 ? '-' : '';
  return {
    sign,
    degrees,
    minutes,
    seconds,
    formatted: `${s}${degrees}° ${minutes}' ${seconds}"`,
  };
}

// ── Prime Factorization (FACT) ───────────────────────────────────────────

export interface PrimeFactor {
  prime: number;
  exponent: number;
}

export function primeFactorize(raw: number): {
  factors: PrimeFactor[];
  formatted: string;
} | null {
  if (!Number.isInteger(raw) || raw < 2 || raw > 1e12) return null;
  let n = raw;
  const factors: PrimeFactor[] = [];

  for (let d = 2; d * d <= n; d === 2 ? d++ : (d += 2)) {
    let count = 0;
    while (n % d === 0) {
      n /= d;
      count++;
    }
    if (count > 0) {
      factors.push({ prime: d, exponent: count });
    }
  }
  if (n > 1) factors.push({ prime: n, exponent: 1 });

  const formatted = factors
    .map((f) => (f.exponent === 1 ? `${f.prime}` : `${f.prime}^${f.exponent}`))
    .join(' × ');
  return { factors, formatted };
}

// ── Numerical Calculus & Equation Solver ─────────────────────────────────

export function solveEquation(
  equationOrExpr: string,
  guess = 1,
  variable: string = 'x',
  options: EvaluateOptions = {}
): { ok: true; root: number; residual: number; iterations: number } | { ok: false; error: string } {
  const parts = equationOrExpr.split('=');
  if (parts.length > 2) {
    return { ok: false, error: 'اكتب معادلة بعلامة مساواة واحدة فقط' };
  }
  const exprStr =
    parts.length === 2 ? `(${parts[0].trim()}) - (${parts[1].trim()})` : equationOrExpr.trim();
  if (!exprStr) return { ok: false, error: 'أدخل المعادلة أولًا' };

  const f = (x: number): number | null => {
    const res = evaluateExpression(exprStr, {
      ...options,
      vars: { ...(options.vars ?? {}), [variable]: x },
    });
    return res.ok ? res.value : null;
  };

  let x = guess;
  for (let iter = 1; iter <= 80; iter++) {
    const fx = f(x);
    if (fx === null || !Number.isFinite(fx)) break;
    if (Math.abs(fx) < 1e-10) {
      return { ok: true, root: Number(x.toPrecision(10)), residual: fx, iterations: iter };
    }
    const h = Math.max(1e-7, Math.abs(x) * 1e-7);
    const fPlus = f(x + h);
    const fMinus = f(x - h);
    if (fPlus === null || fMinus === null) break;
    const df = (fPlus - fMinus) / (2 * h);
    if (Math.abs(df) < 1e-14) {
      x += 0.37;
      continue;
    }
    const nextX = x - fx / df;
    if (!Number.isFinite(nextX)) break;
    if (Math.abs(nextX - x) < 1e-11) {
      const fFinal = f(nextX) ?? 0;
      if (Math.abs(fFinal) < 1e-6) {
        return { ok: true, root: Number(nextX.toPrecision(10)), residual: fFinal, iterations: iter };
      }
      break;
    }
    x = nextX;
  }

  // Fallback bisection scan around guess
  const offsets = [0.5, 1, 2, 5, 10, 25, 100];
  for (const span of offsets) {
    let a = guess - span;
    let b = guess + span;
    const fa = f(a);
    const fb = f(b);
    if (fa !== null && fb !== null && fa * fb <= 0) {
      for (let i = 0; i < 100; i++) {
        const mid = (a + b) / 2;
        const fm = f(mid);
        if (fm === null) break;
        if (Math.abs(fm) < 1e-10 || Math.abs(b - a) < 1e-12) {
          return { ok: true, root: Number(mid.toPrecision(10)), residual: fm, iterations: i + 1 };
        }
        const curFa = f(a);
        if (curFa !== null && curFa * fm <= 0) b = mid;
        else a = mid;
      }
    }
  }

  return { ok: false, error: 'تعذّر إيجاد جذر قريب من القيمة الابتدائية' };
}

export function polToRect(r: number, theta: number, unit: AngleUnit = 'DEG'): { x: number; y: number } {
  const rad = toRadians(theta, unit);
  return { x: r * Math.cos(rad), y: r * Math.sin(rad) };
}

export function rectToPol(x: number, y: number, unit: AngleUnit = 'DEG'): { r: number; theta: number } {
  return { r: Math.hypot(x, y), theta: fromRadians(Math.atan2(y, x), unit) };
}

// ── Complex Numbers (CMPLX) ──────────────────────────────────────────────

export interface Complex {
  re: number;
  im: number;
}

export const complexOps = {
  add: (a: Complex, b: Complex): Complex => ({ re: a.re + b.re, im: a.im + b.im }),
  sub: (a: Complex, b: Complex): Complex => ({ re: a.re - b.re, im: a.im - b.im }),
  mul: (a: Complex, b: Complex): Complex => ({
    re: a.re * b.re - a.im * b.im,
    im: a.re * b.im + a.im * b.re,
  }),
  div: (a: Complex, b: Complex): Complex => {
    const denom = b.re * b.re + b.im * b.im;
    if (denom === 0) throw new Error('قسمة على صفر');
    return {
      re: (a.re * b.re + a.im * b.im) / denom,
      im: (a.im * b.re - a.re * b.im) / denom,
    };
  },
  conj: (a: Complex): Complex => ({ re: a.re, im: -a.im }),
  abs: (a: Complex): number => Math.hypot(a.re, a.im),
  arg: (a: Complex, unit: AngleUnit = 'DEG'): number => fromRadians(Math.atan2(a.im, a.re), unit),
  format: (c: Complex): string => {
    const re = Math.abs(c.re) < 1e-12 ? 0 : Number(c.re.toPrecision(8));
    const im = Math.abs(c.im) < 1e-12 ? 0 : Number(c.im.toPrecision(8));
    if (im === 0) return String(re);
    if (re === 0) return im === 1 ? 'i' : im === -1 ? '-i' : `${im}i`;
    const sign = im > 0 ? ' + ' : ' − ';
    const absIm = Math.abs(im);
    return `${re}${sign}${absIm === 1 ? '' : absIm}i`;
  },
};

// ── Matrix Operations (MATRIX: up to 4×4) ────────────────────────────────

export type Matrix = number[][];

export const matrixOps = {
  add: (a: Matrix, b: Matrix): Matrix => {
    if (a.length !== b.length || a[0].length !== b[0].length) {
      throw new Error('أبعاد المصفوفتين غير متطابقة');
    }
    return a.map((row, i) => row.map((v, j) => v + b[i][j]));
  },
  sub: (a: Matrix, b: Matrix): Matrix => {
    if (a.length !== b.length || a[0].length !== b[0].length) {
      throw new Error('أبعاد المصفوفتين غير متطابقة');
    }
    return a.map((row, i) => row.map((v, j) => v - b[i][j]));
  },
  mul: (a: Matrix, b: Matrix): Matrix => {
    if (a[0].length !== b.length) {
      throw new Error('عدد أعمدة A يجب أن يساوي عدد صفوف B');
    }
    return a.map((row) =>
      b[0].map((_, j) => row.reduce((sum, v, k) => sum + v * b[k][j], 0))
    );
  },
  transpose: (a: Matrix): Matrix => a[0].map((_, j) => a.map((row) => row[j])),
  trace: (a: Matrix): number => {
    if (a.length !== a[0].length) throw new Error('المصفوفة يجب أن تكون مربعة');
    return a.reduce((s, row, i) => s + row[i], 0);
  },
  det: (a: Matrix): number => {
    const n = a.length;
    if (n !== a[0].length) throw new Error('المحدد للمصفوفات المربعة فقط');
    if (n === 1) return a[0][0];
    if (n === 2) return a[0][0] * a[1][1] - a[0][1] * a[1][0];
    let total = 0;
    for (let j = 0; j < n; j++) {
      const minor = a.slice(1).map((row) => row.filter((_, col) => col !== j));
      total += (j % 2 === 0 ? 1 : -1) * a[0][j] * matrixOps.det(minor);
    }
    return total;
  },
  inverse: (a: Matrix): Matrix => {
    const n = a.length;
    if (n !== a[0].length) throw new Error('المعكوس للمصفوفات المربعة فقط');
    const aug = a.map((row, i) => [
      ...row,
      ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)),
    ]);
    for (let col = 0; col < n; col++) {
      let pivotRow = col;
      for (let r = col + 1; r < n; r++) {
        if (Math.abs(aug[r][col]) > Math.abs(aug[pivotRow][col])) pivotRow = r;
      }
      if (Math.abs(aug[pivotRow][col]) < 1e-12) {
        throw new Error('المصفوفة مفردة (المحدد = 0) وليس لها معكوس');
      }
      [aug[col], aug[pivotRow]] = [aug[pivotRow], aug[col]];
      const pivot = aug[col][col];
      for (let j = 0; j < 2 * n; j++) aug[col][j] /= pivot;
      for (let r = 0; r < n; r++) {
        if (r === col) continue;
        const factor = aug[r][col];
        for (let j = 0; j < 2 * n; j++) aug[r][j] -= factor * aug[col][j];
      }
    }
    return aug.map((row) => row.slice(n).map((v) => (Math.abs(v) < 1e-12 ? 0 : Number(v.toPrecision(8)))));
  },
};

// ── Vector Operations (VECTOR: 3D) ───────────────────────────────────────

export type Vec3 = [number, number, number];

export const vectorOps = {
  add: (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  dot: (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a: Vec3, b: Vec3): Vec3 => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ],
  mag: (a: Vec3): number => Math.hypot(a[0], a[1], a[2]),
  normalize: (a: Vec3): Vec3 => {
    const m = Math.hypot(a[0], a[1], a[2]);
    if (m === 0) throw new Error('المتجه الصفري ليس له اتجاه');
    return [a[0] / m, a[1] / m, a[2] / m];
  },
  angle: (a: Vec3, b: Vec3, unit: AngleUnit = 'DEG'): number => {
    const denom = vectorOps.mag(a) * vectorOps.mag(b);
    if (denom === 0) throw new Error('المتجه الصفري');
    const cosVal = Math.max(-1, Math.min(1, vectorOps.dot(a, b) / denom));
    return fromRadians(Math.acos(cosVal), unit);
  },
};

// ── Statistics (STAT) ────────────────────────────────────────────────────

export interface StatsSummary {
  n: number;
  sum: number;
  sumSq: number;
  mean: number;
  median: number;
  mode: number[];
  min: number;
  max: number;
  range: number;
  variancePop: number;
  varianceSample: number;
  stdDevPop: number;
  stdDevSample: number;
}

export function computeStats(values: number[]): StatsSummary | null {
  const clean = values.filter((v) => Number.isFinite(v));
  const n = clean.length;
  if (n === 0) return null;
  const sorted = [...clean].sort((a, b) => a - b);
  const sum = clean.reduce((a, b) => a + b, 0);
  const sumSq = clean.reduce((a, b) => a + b * b, 0);
  const mean = sum / n;
  const median =
    n % 2 === 1 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;

  const freq = new Map<number, number>();
  let maxFreq = 0;
  for (const v of clean) {
    const c = (freq.get(v) ?? 0) + 1;
    freq.set(v, c);
    if (c > maxFreq) maxFreq = c;
  }
  const mode =
    maxFreq > 1
      ? Array.from(freq.entries())
          .filter(([, c]) => c === maxFreq)
          .map(([v]) => v)
      : [];

  const variancePop = clean.reduce((a, b) => a + (b - mean) ** 2, 0) / n;
  const varianceSample = n > 1 ? clean.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1) : 0;

  return {
    n,
    sum,
    sumSq,
    mean,
    median,
    mode,
    min: sorted[0],
    max: sorted[n - 1],
    range: sorted[n - 1] - sorted[0],
    variancePop,
    varianceSample,
    stdDevPop: Math.sqrt(variancePop),
    stdDevSample: Math.sqrt(varianceSample),
  };
}

// ── Probability Distributions (DISTR) ────────────────────────────────────

function erfApprox(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const y =
    1 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t) *
      Math.exp(-ax * ax);
  return sign * y;
}

export const distributions = {
  normalPdf: (x: number, mu = 0, sigma = 1): number => {
    if (sigma <= 0) throw new Error('الانحراف المعياري يجب أن يكون موجبًا');
    const z = (x - mu) / sigma;
    return Math.exp(-0.5 * z * z) / (sigma * Math.sqrt(2 * Math.PI));
  },
  normalCdf: (x: number, mu = 0, sigma = 1): number => {
    if (sigma <= 0) throw new Error('الانحراف المعياري يجب أن يكون موجبًا');
    return 0.5 * (1 + erfApprox((x - mu) / (sigma * Math.SQRT2)));
  },
  binomialPmf: (k: number, n: number, p: number): number => {
    if (!Number.isInteger(k) || !Number.isInteger(n) || n < 0 || k < 0 || k > n || p < 0 || p > 1) {
      throw new Error('قيم التوزيع ذي الحدين غير صالحة');
    }
    const comb = factorial(n) / (factorial(k) * factorial(n - k));
    return comb * Math.pow(p, k) * Math.pow(1 - p, n - k);
  },
  poissonPmf: (k: number, lambda: number): number => {
    if (!Number.isInteger(k) || k < 0 || lambda < 0) {
      throw new Error('قيم توزيع بواسون غير صالحة');
    }
    return (Math.pow(lambda, k) * Math.exp(-lambda)) / factorial(k);
  },
};

// ── Physical Constants (CONST) & SI Prefixes ─────────────────────────────

export interface PhysicalConstant {
  symbol: string;
  nameAr: string;
  nameEn: string;
  value: string;
  unit: string;
  category: string;
}

export const PHYSICAL_CONSTANTS: PhysicalConstant[] = [
  { symbol: 'c', nameAr: 'سرعة الضوء في الفراغ', nameEn: 'Speed of light', value: '299792458', unit: 'm/s', category: 'عام' },
  { symbol: 'h', nameAr: 'ثابت بلانك', nameEn: 'Planck constant', value: '6.62607015e-34', unit: 'J·s', category: 'كمية' },
  { symbol: 'ħ', nameAr: 'ثابت بلانك المختزل', nameEn: 'Reduced Planck constant', value: '1.054571817e-34', unit: 'J·s', category: 'كمية' },
  { symbol: 'G', nameAr: 'ثابت الجذب العام', nameEn: 'Gravitational constant', value: '6.67430e-11', unit: 'N·m²/kg²', category: 'ميكانيكا' },
  { symbol: 'g', nameAr: 'تسارع الجاذبية الأرضية', nameEn: 'Standard gravity', value: '9.80665', unit: 'm/s²', category: 'ميكانيكا' },
  { symbol: 'e', nameAr: 'شحنة الإلكترون', nameEn: 'Elementary charge', value: '1.602176634e-19', unit: 'C', category: 'كهرومغناطيسية' },
  { symbol: 'mₑ', nameAr: 'كتلة الإلكترون', nameEn: 'Electron mass', value: '9.1093837015e-31', unit: 'kg', category: 'ذرية' },
  { symbol: 'mₚ', nameAr: 'كتلة البروتون', nameEn: 'Proton mass', value: '1.67262192369e-27', unit: 'kg', category: 'ذرية' },
  { symbol: 'mₙ', nameAr: 'كتلة النيوترون', nameEn: 'Neutron mass', value: '1.67492749804e-27', unit: 'kg', category: 'ذرية' },
  { symbol: 'Nₐ', nameAr: 'عدد أفوجادرو', nameEn: 'Avogadro constant', value: '6.02214076e23', unit: 'mol⁻¹', category: 'كيمياء' },
  { symbol: 'R', nameAr: 'ثابت الغازات العام', nameEn: 'Gas constant', value: '8.314462618', unit: 'J/(mol·K)', category: 'كيمياء' },
  { symbol: 'kB', nameAr: 'ثابت بولتزمان', nameEn: 'Boltzmann constant', value: '1.380649e-23', unit: 'J/K', category: 'حرارة' },
  { symbol: 'σ', nameAr: 'ثابت ستيفان-بولتزمان', nameEn: 'Stefan-Boltzmann', value: '5.670374419e-8', unit: 'W/(m²·K⁴)', category: 'حرارة' },
  { symbol: 'ε₀', nameAr: 'سماحية الفراغ', nameEn: 'Vacuum permittivity', value: '8.8541878128e-12', unit: 'F/m', category: 'كهرومغناطيسية' },
  { symbol: 'μ₀', nameAr: 'نفاذية الفراغ', nameEn: 'Vacuum permeability', value: '1.25663706212e-6', unit: 'H/m', category: 'كهرومغناطيسية' },
  { symbol: 'kₑ', nameAr: 'ثابت كولوم', nameEn: 'Coulomb constant', value: '8.9875517923e9', unit: 'N·m²/C²', category: 'كهرومغناطيسية' },
  { symbol: 'F', nameAr: 'ثابت فاراداي', nameEn: 'Faraday constant', value: '96485.33212', unit: 'C/mol', category: 'كيمياء' },
  { symbol: 'u', nameAr: 'وحدة الكتل الذرية', nameEn: 'Atomic mass unit', value: '1.66053906660e-27', unit: 'kg', category: 'ذرية' },
  { symbol: 'atm', nameAr: 'الضغط الجوي القياسي', nameEn: 'Standard atmosphere', value: '101325', unit: 'Pa', category: 'عام' },
  { symbol: 'Vₘ', nameAr: 'الحجم المولي للغاز المثالي', nameEn: 'Molar volume (STP)', value: '22.41396954', unit: 'L/mol', category: 'كيمياء' },
];

export interface SiPrefix {
  symbol: string;
  nameAr: string;
  factor: string;
  insert: string;
}

export const SI_PREFIXES: SiPrefix[] = [
  { symbol: 'T', nameAr: 'تيرا', factor: '10¹²', insert: '*1e12' },
  { symbol: 'G', nameAr: 'جيجا', factor: '10⁹', insert: '*1e9' },
  { symbol: 'M', nameAr: 'ميجا', factor: '10⁶', insert: '*1e6' },
  { symbol: 'k', nameAr: 'كيلو', factor: '10³', insert: '*1e3' },
  { symbol: 'h', nameAr: 'هكتو', factor: '10²', insert: '*1e2' },
  { symbol: 'da', nameAr: 'ديكا', factor: '10¹', insert: '*1e1' },
  { symbol: 'd', nameAr: 'ديسي', factor: '10⁻¹', insert: '*1e-1' },
  { symbol: 'c', nameAr: 'سنتي', factor: '10⁻²', insert: '*1e-2' },
  { symbol: 'm', nameAr: 'ملي', factor: '10⁻³', insert: '*1e-3' },
  { symbol: 'μ', nameAr: 'ميكرو', factor: '10⁻⁶', insert: '*1e-6' },
  { symbol: 'n', nameAr: 'نانو', factor: '10⁻⁹', insert: '*1e-9' },
  { symbol: 'p', nameAr: 'بيكو', factor: '10⁻¹²', insert: '*1e-12' },
  { symbol: 'f', nameAr: 'فيمتو', factor: '10⁻¹⁵', insert: '*1e-15' },
];
