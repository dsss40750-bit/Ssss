import assert from 'node:assert/strict';
import test from 'node:test';
import {
  evaluateExpression,
  extractVariablesFromExpression,
  formatEngNotation,
  formatNumberWithOptions,
} from '../calculator.ts';
import {
  complexOps,
  computeStats,
  decimalToDms,
  decimalToFraction,
  distributions,
  formatFractionString,
  matrixOps,
  primeFactorize,
  solveEquation,
  vectorOps,
} from '../calcAdvanced.ts';
import { PERIODIC_ELEMENTS } from '../../components/calculator/periodicTableData.ts';
import { UNIT_CATEGORIES } from '../../components/calculator/calcData.ts';

test('Exact screenshot fraction: 825.98 / (0.01 * 1.5 * 10^6) === 41299 / 750000', () => {
  const res = evaluateExpression('825.98/(0.01*1.5*10^6)');
  assert.equal(res.ok, true);
  if (!res.ok) return;
  const frac = decimalToFraction(res.value);
  assert.ok(frac);
  assert.equal(formatFractionString(frac, 'improper'), '41299/750000');
});

test('Mixed fraction formatting: 7/2 -> 3 1/2', () => {
  const frac = decimalToFraction(3.5);
  assert.ok(frac);
  assert.equal(formatFractionString(frac, 'mixed'), '3 1/2');
  assert.equal(formatFractionString(frac, 'improper'), '7/2');
});

test('Variables & Euler constant default', () => {
  const lnE = evaluateExpression('ln(e)');
  assert.equal(lnE.ok, true);
  if (lnE.ok) assert.equal(lnE.formatted, '1');

  const withVars = evaluateExpression('2x + 3y - a', { vars: { x: 4, y: 2, a: 1 } });
  assert.equal(withVars.ok, true);
  if (withVars.ok) assert.equal(withVars.formatted, '13');

  const extracted = extractVariablesFromExpression('2x + e^y + sin(a)');
  assert.deepEqual(extracted.sort(), ['a', 'x', 'y']);
});

test('Multi-arg functions: logbase, nroot, npr, ncr, gcd, lcm, mod, quot', () => {
  const expectVal = (expr: string, expected: number) => {
    const r = evaluateExpression(expr);
    assert.equal(r.ok, true, `Expected ${expr} to succeed`);
    if (r.ok) assert.equal(r.value, expected);
  };
  expectVal('logbase(2, 8)', 3);
  expectVal('nroot(3, 27)', 3);
  expectVal('npr(5, 2)', 20);
  expectVal('ncr(5, 2)', 10);
  expectVal('gcd(12, 18)', 6);
  expectVal('lcm(12, 18)', 36);
  expectVal('10 mod 3', 1);
  expectVal('quot(10, 3)', 3);
});

test('Calculus macros: deriv, integ, sum, prod, lim', () => {
  const d = evaluateExpression('deriv(x^2, 3)');
  assert.equal(d.ok, true);
  if (d.ok) assert.ok(Math.abs(d.value - 6) < 1e-4);

  const integ = evaluateExpression('integ(x^2, 0, 3)');
  assert.equal(integ.ok, true);
  if (integ.ok) assert.ok(Math.abs(integ.value - 9) < 1e-4);

  const s = evaluateExpression('sum(x^2, 1, 5)');
  assert.equal(s.ok, true);
  if (s.ok) assert.equal(s.value, 55);

  const p = evaluateExpression('prod(x, 1, 5)');
  assert.equal(p.ok, true);
  if (p.ok) assert.equal(p.value, 120);

  const lim = evaluateExpression('lim(sin(x)/x, 0)', { angleUnit: 'RAD' });
  assert.equal(lim.ok, true);
  if (lim.ok) assert.ok(Math.abs(lim.value - 1) < 1e-4);
});

test('DMS, Prime Factorization, ENG, and FIX formatting', () => {
  const dms = decimalToDms(45.5025);
  assert.equal(dms.degrees, 45);
  assert.equal(dms.minutes, 30);
  assert.equal(dms.seconds, 9);

  const fact = primeFactorize(360);
  assert.ok(fact);
  assert.equal(fact.formatted, '2^3 × 3^2 × 5');

  assert.equal(formatEngNotation(12345), '12.345 × 10^3');
  assert.equal(formatNumberWithOptions(123456.789, { numberFormat: 'FIX', fixDigits: 2, digitGrouping: true }), '123 456.79');
});

test('Numerical equation solver finds roots accurately', () => {
  const sol = solveEquation('x^2 - 5*x + 6 = 0', 1);
  assert.equal(sol.ok, true);
  if (sol.ok) assert.ok(Math.abs(sol.root - 2) < 1e-6 || Math.abs(sol.root - 3) < 1e-6);
});

test('Complex, Matrix, Vector, Stats & Distributions', () => {
  const z = complexOps.mul({ re: 3, im: 4 }, { re: 1, im: -2 });
  assert.deepEqual(z, { re: 11, im: -2 });
  assert.equal(complexOps.abs({ re: 3, im: 4 }), 5);

  const det = matrixOps.det([[2, 1], [1, 3]]);
  assert.equal(det, 5);
  const inv = matrixOps.inverse([[2, 1], [1, 3]]);
  const prod = matrixOps.mul([[2, 1], [1, 3]], inv);
  assert.ok(Math.abs(prod[0][0] - 1) < 1e-6 && Math.abs(prod[1][1] - 1) < 1e-6);

  assert.equal(vectorOps.dot([1, 2, 3], [4, -5, 6]), 12);
  assert.deepEqual(vectorOps.cross([1, 0, 0], [0, 1, 0]), [0, 0, 1]);

  const st = computeStats([2, 4, 4, 4, 5, 5, 7, 9]);
  assert.ok(st);
  assert.equal(st.mean, 5);
  assert.equal(st.median, 4.5);
  assert.deepEqual(st.mode, [4]);
  assert.equal(st.stdDevPop, 2);

  assert.ok(Math.abs(distributions.normalCdf(0, 0, 1) - 0.5) < 1e-6);
  assert.ok(Math.abs(distributions.binomialPmf(2, 4, 0.5) - 0.375) < 1e-6);
  assert.ok(Math.abs(distributions.poissonPmf(0, 1) - Math.exp(-1)) < 1e-6);
});

test('Periodic table has all 118 unique elements & unit converters convert accurately', () => {
  assert.equal(PERIODIC_ELEMENTS.length, 118);
  const nums = new Set(PERIODIC_ELEMENTS.map((e) => e.number));
  assert.equal(nums.size, 118);

  const temp = UNIT_CATEGORIES.find((c) => c.id === 'temp');
  assert.ok(temp);
  const cUnit = temp.units.find((u) => u.id === 'C')!;
  const fUnit = temp.units.find((u) => u.id === 'F')!;
  assert.equal(fUnit.fromBase(cUnit.toBase(100)), 212);
});
