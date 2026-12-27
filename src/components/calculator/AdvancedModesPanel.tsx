import React, { useMemo, useState } from 'react';
import {
  type AngleUnit,
  formatCalculatorNumber,
} from '../../contract/calculator.ts';
import {
  complexOps,
  computeStats,
  distributions,
  type Matrix,
  matrixOps,
  PHYSICAL_CONSTANTS,
  SI_PREFIXES,
  solveEquation,
  type Vec3,
  vectorOps,
} from '../../contract/calcAdvanced.ts';

interface InsertProps {
  isAr: boolean;
  onInsert: (token: string) => void;
}

// ── MATRIX PANEL ─────────────────────────────────────────────────────────

export const MatrixPanel: React.FC<InsertProps> = ({ isAr, onInsert }) => {
  const [size, setSize] = useState<2 | 3>(2);
  const [op, setOp] = useState<'add' | 'sub' | 'mul' | 'detA' | 'transA' | 'invA' | 'traceA'>('detA');
  const [matA, setMatA] = useState<number[][]>([
    [2, 1, 0],
    [1, 3, 1],
    [0, 1, 2],
  ]);
  const [matB, setMatB] = useState<number[][]>([
    [1, 0, 2],
    [0, 2, 1],
    [1, 1, 0],
  ]);

  const sliceM = (m: number[][]): Matrix => m.slice(0, size).map((r) => r.slice(0, size));

  const output = useMemo(() => {
    try {
      const A = sliceM(matA);
      const B = sliceM(matB);
      if (op === 'detA') return { scalar: matrixOps.det(A) };
      if (op === 'traceA') return { scalar: matrixOps.trace(A) };
      if (op === 'add') return { matrix: matrixOps.add(A, B) };
      if (op === 'sub') return { matrix: matrixOps.sub(A, B) };
      if (op === 'mul') return { matrix: matrixOps.mul(A, B) };
      if (op === 'transA') return { matrix: matrixOps.transpose(A) };
      return { matrix: matrixOps.inverse(A) };
    } catch (e) {
      return { error: e instanceof Error ? e.message : 'خطأ في المصفوفة' };
    }
  }, [matA, matB, size, op]);

  const updateCell = (which: 'A' | 'B', r: number, c: number, raw: string) => {
    const val = Number(raw);
    const setter = which === 'A' ? setMatA : setMatB;
    setter((prev) =>
      prev.map((row, ri) => (ri === r ? row.map((cell, ci) => (ci === c ? (Number.isFinite(val) ? val : 0) : cell)) : row))
    );
  };

  const showB = op === 'add' || op === 'sub' || op === 'mul';

  return (
    <div className="space-y-3" dir={isAr ? 'rtl' : 'ltr'}>
      <div className="flex flex-wrap items-center gap-2">
        {([2, 3] as const).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setSize(s)}
            className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
              size === s ? 'bg-sky-600 text-white' : 'bg-slate-200 dark:bg-zinc-800'
            }`}
          >
            {s}×{s}
          </button>
        ))}
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'detA', label: 'det(A)' },
            { id: 'invA', label: 'A⁻¹' },
            { id: 'transA', label: 'Aᵀ' },
            { id: 'traceA', label: 'tr(A)' },
            { id: 'add', label: 'A + B' },
            { id: 'sub', label: 'A − B' },
            { id: 'mul', label: 'A × B' },
          ].map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => setOp(o.id as typeof op)}
              className={`px-2.5 py-1 rounded-lg text-xs font-mono-tabular cursor-pointer ${
                op === o.id ? 'bg-amber-500 text-black font-bold' : 'bg-slate-100 dark:bg-zinc-800'
              }`}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>

      <div className={`grid gap-3 ${showB ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`} dir="ltr">
        {(['A', ...(showB ? ['B'] : [])] as Array<'A' | 'B'>).map((which) => {
          const data = which === 'A' ? matA : matB;
          return (
            <div key={which} className="space-y-1.5">
              <div className="text-xs font-bold text-slate-500">Matrix {which}</div>
              <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${size}, minmax(0, 1fr))` }}>
                {Array.from({ length: size }, (_, r) =>
                  Array.from({ length: size }, (_, c) => (
                    <input
                      key={`${r}-${c}`}
                      type="number"
                      step="any"
                      value={data[r][c]}
                      onChange={(e) => updateCell(which, r, c, e.target.value)}
                      className="w-full px-2 py-1.5 text-center rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 font-mono-tabular text-sm"
                    />
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 p-3" dir="ltr">
        {'error' in output && output.error ? (
          <div className="text-xs text-rose-500 text-right" dir="rtl">{output.error}</div>
        ) : 'scalar' in output && output.scalar !== undefined ? (
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-500">Result</span>
            <button
              type="button"
              onClick={() => onInsert(formatCalculatorNumber(output.scalar))}
              className="text-lg font-bold font-mono-tabular text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
            >
              {formatCalculatorNumber(output.scalar)}
            </button>
          </div>
        ) : 'matrix' in output && output.matrix ? (
          <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${size}, minmax(0, 1fr))` }}>
            {output.matrix.flatMap((row, r) =>
              row.map((val, c) => (
                <div
                  key={`${r}-${c}`}
                  className="py-1.5 px-2 text-center rounded-lg bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 font-mono-tabular text-sm font-semibold"
                >
                  {formatCalculatorNumber(val)}
                </div>
              ))
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
};

// ── VECTOR PANEL ─────────────────────────────────────────────────────────

export const VectorPanel: React.FC<InsertProps & { angleUnit: AngleUnit }> = ({ isAr, angleUnit, onInsert }) => {
  const [a, setA] = useState<Vec3>([3, 4, 0]);
  const [b, setB] = useState<Vec3>([1, 2, 2]);

  const stats = useMemo(() => {
    const dot = vectorOps.dot(a, b);
    const cross = vectorOps.cross(a, b);
    const magA = vectorOps.mag(a);
    const magB = vectorOps.mag(b);
    let ang = '—';
    try {
      ang = `${formatCalculatorNumber(vectorOps.angle(a, b, angleUnit))} ${angleUnit}`;
    } catch {
      ang = '—';
    }
    return {
      add: vectorOps.add(a, b),
      sub: vectorOps.sub(a, b),
      dot,
      cross,
      magA,
      magB,
      ang,
    };
  }, [a, b, angleUnit]);

  const fmtVec = (v: Vec3) => `(${v.map((n) => formatCalculatorNumber(n)).join(', ')})`;

  return (
    <div className="space-y-3" dir={isAr ? 'rtl' : 'ltr'}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" dir="ltr">
        {[
          { label: 'Vector A', vec: a, set: setA },
          { label: 'Vector B', vec: b, set: setB },
        ].map((item) => (
          <div key={item.label} className="space-y-1">
            <div className="text-xs font-bold text-slate-500">{item.label} (x, y, z)</div>
            <div className="grid grid-cols-3 gap-1.5">
              {([0, 1, 2] as const).map((i) => (
                <input
                  key={i}
                  type="number"
                  step="any"
                  value={item.vec[i]}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    const next = [...item.vec] as Vec3;
                    next[i] = Number.isFinite(n) ? n : 0;
                    item.set(next);
                  }}
                  className="px-2 py-1.5 text-center rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 font-mono-tabular text-sm"
                />
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-2 text-xs font-mono-tabular" dir="ltr">
        {[
          { k: 'A · B', v: formatCalculatorNumber(stats.dot), ins: formatCalculatorNumber(stats.dot) },
          { k: '|A|', v: formatCalculatorNumber(stats.magA), ins: formatCalculatorNumber(stats.magA) },
          { k: '|B|', v: formatCalculatorNumber(stats.magB), ins: formatCalculatorNumber(stats.magB) },
          { k: '∠(A, B)', v: stats.ang },
          { k: 'A + B', v: fmtVec(stats.add) },
          { k: 'A − B', v: fmtVec(stats.sub) },
          { k: 'A × B', v: fmtVec(stats.cross) },
        ].map((row) => (
          <div key={row.k} className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-slate-100 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800">
            <span className="text-slate-500">{row.k}</span>
            {row.ins ? (
              <button type="button" onClick={() => onInsert(row.ins!)} className="font-bold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer">
                {row.v}
              </button>
            ) : (
              <span className="font-bold truncate">{row.v}</span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};

// ── STATISTICS PANEL ─────────────────────────────────────────────────────

export const StatPanel: React.FC<InsertProps> = ({ isAr, onInsert }) => {
  const [raw, setRaw] = useState('12, 15, 18, 22, 22, 25, 30');
  const summary = useMemo(() => {
    const nums = raw
      .split(/[\s,;،]+/)
      .map((s) => Number(s))
      .filter((n) => Number.isFinite(n));
    return computeStats(nums);
  }, [raw]);

  return (
    <div className="space-y-3" dir={isAr ? 'rtl' : 'ltr'}>
      <label className="block space-y-1 text-xs">
        <span className="text-slate-500">
          {isAr ? 'أدخل القيم مفصولة بفاصلة أو مسافة:' : 'Enter values separated by comma or space:'}
        </span>
        <textarea
          dir="ltr"
          rows={2}
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
          className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 font-mono-tabular text-sm"
        />
      </label>

      {!summary ? (
        <div className="text-xs text-slate-500">{isAr ? 'أدخل رقمًا واحدًا على الأقل.' : 'Enter at least one number.'}</div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs font-mono-tabular">
          {[
            { l: isAr ? 'العدد (n)' : 'Count', v: String(summary.n) },
            { l: isAr ? 'المجموع (Σx)' : 'Sum', v: formatCalculatorNumber(summary.sum) },
            { l: isAr ? 'المتوسط (x̄)' : 'Mean', v: formatCalculatorNumber(summary.mean) },
            { l: isAr ? 'الوسيط' : 'Median', v: formatCalculatorNumber(summary.median) },
            { l: isAr ? 'المنوال' : 'Mode', v: summary.mode.length ? summary.mode.join(', ') : '—' },
            { l: isAr ? 'المدى' : 'Range', v: formatCalculatorNumber(summary.range) },
            { l: isAr ? 'أقل قيمة' : 'Min', v: formatCalculatorNumber(summary.min) },
            { l: isAr ? 'أعلى قيمة' : 'Max', v: formatCalculatorNumber(summary.max) },
            { l: isAr ? 'Σx²' : 'Sum x²', v: formatCalculatorNumber(summary.sumSq) },
            { l: isAr ? 'الانحراف المعياري (σ)' : 'StdDev σ', v: formatCalculatorNumber(summary.stdDevPop) },
            { l: isAr ? 'الانحراف العيني (s)' : 'StdDev s', v: formatCalculatorNumber(summary.stdDevSample) },
            { l: isAr ? 'التباين (s²)' : 'Var s²', v: formatCalculatorNumber(summary.varianceSample) },
          ].map((item) => (
            <button
              key={item.l}
              type="button"
              onClick={() => {
                if (item.v !== '—' && !item.v.includes(',')) onInsert(item.v);
              }}
              className="text-start p-2 rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 hover:border-sky-500/60 cursor-pointer"
            >
              <div className="text-[10px] text-slate-500">{item.l}</div>
              <div dir="ltr" className="font-bold text-sm truncate">{item.v}</div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

// ── COMPLEX PANEL ────────────────────────────────────────────────────────

export const ComplexPanel: React.FC<{ isAr: boolean; angleUnit: AngleUnit }> = ({ isAr, angleUnit }) => {
  const [aRe, setARe] = useState('3');
  const [aIm, setAIm] = useState('4');
  const [bRe, setBRe] = useState('1');
  const [bIm, setBIm] = useState('-2');

  const a = { re: Number(aRe) || 0, im: Number(aIm) || 0 };
  const b = { re: Number(bRe) || 0, im: Number(bIm) || 0 };

  let divText = '—';
  try {
    divText = complexOps.format(complexOps.div(a, b));
  } catch (e) {
    divText = e instanceof Error ? e.message : 'Error';
  }

  return (
    <div className="space-y-3" dir={isAr ? 'rtl' : 'ltr'}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" dir="ltr">
        <div className="space-y-1">
          <div className="text-xs font-bold text-slate-500">z₁ = a + bi</div>
          <div className="flex gap-1.5">
            <input type="number" step="any" value={aRe} onChange={(e) => setARe(e.target.value)} className="w-1/2 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 font-mono-tabular text-sm" />
            <input type="number" step="any" value={aIm} onChange={(e) => setAIm(e.target.value)} className="w-1/2 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 font-mono-tabular text-sm" />
          </div>
        </div>
        <div className="space-y-1">
          <div className="text-xs font-bold text-slate-500">z₂ = c + di</div>
          <div className="flex gap-1.5">
            <input type="number" step="any" value={bRe} onChange={(e) => setBRe(e.target.value)} className="w-1/2 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 font-mono-tabular text-sm" />
            <input type="number" step="any" value={bIm} onChange={(e) => setBIm(e.target.value)} className="w-1/2 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 font-mono-tabular text-sm" />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 text-xs font-mono-tabular" dir="ltr">
        {[
          ['z₁ + z₂', complexOps.format(complexOps.add(a, b))],
          ['z₁ − z₂', complexOps.format(complexOps.sub(a, b))],
          ['z₁ × z₂', complexOps.format(complexOps.mul(a, b))],
          ['z₁ ÷ z₂', divText],
          ['|z₁|', formatCalculatorNumber(complexOps.abs(a))],
          [`arg(z₁) ${angleUnit}`, formatCalculatorNumber(complexOps.arg(a, angleUnit))],
          ['conj(z₁)', complexOps.format(complexOps.conj(a))],
          ['|z₂|', formatCalculatorNumber(complexOps.abs(b))],
        ].map(([k, v]) => (
          <div key={k} className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-slate-100 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800">
            <span className="text-slate-500">{k}</span>
            <span className="font-bold truncate">{v}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

// ── DISTRIBUTIONS PANEL ──────────────────────────────────────────────────

export const DistrPanel: React.FC<InsertProps> = ({ isAr, onInsert }) => {
  const [kind, setKind] = useState<'normal' | 'binomial' | 'poisson'>('normal');
  const [x, setX] = useState('0');
  const [mu, setMu] = useState('0');
  const [sigma, setSigma] = useState('1');
  const [n, setN] = useState('10');
  const [k, setK] = useState('3');
  const [p, setP] = useState('0.5');
  const [lam, setLam] = useState('4');

  const out = useMemo(() => {
    try {
      if (kind === 'normal') {
        const xv = Number(x);
        const mv = Number(mu);
        const sv = Number(sigma);
        return [
          { l: 'PDF f(x)', v: formatCalculatorNumber(distributions.normalPdf(xv, mv, sv)) },
          { l: 'CDF P(X ≤ x)', v: formatCalculatorNumber(distributions.normalCdf(xv, mv, sv)) },
          { l: 'P(X > x)', v: formatCalculatorNumber(1 - distributions.normalCdf(xv, mv, sv)) },
        ];
      }
      if (kind === 'binomial') {
        const val = distributions.binomialPmf(Number(k), Number(n), Number(p));
        return [{ l: 'P(X = k)', v: formatCalculatorNumber(val) }];
      }
      const val = distributions.poissonPmf(Number(k), Number(lam));
      return [{ l: 'P(X = k)', v: formatCalculatorNumber(val) }];
    } catch (e) {
      return [{ l: isAr ? 'خطأ' : 'Error', v: e instanceof Error ? e.message : 'Invalid' }];
    }
  }, [kind, x, mu, sigma, n, k, p, lam, isAr]);

  return (
    <div className="space-y-3" dir={isAr ? 'rtl' : 'ltr'}>
      <div className="flex gap-1.5">
        {[
          { id: 'normal', l: isAr ? 'التوزيع الطبيعي' : 'Normal' },
          { id: 'binomial', l: isAr ? 'ذو الحدين' : 'Binomial' },
          { id: 'poisson', l: isAr ? 'بواسون' : 'Poisson' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setKind(t.id as typeof kind)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
              kind === t.id ? 'bg-sky-600 text-white' : 'bg-slate-200 dark:bg-zinc-800'
            }`}
          >
            {t.l}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-3 gap-2 text-xs" dir="ltr">
        {kind === 'normal' && (
          <>
            <label className="space-y-1"><span>x</span><input type="number" step="any" value={x} onChange={(e) => setX(e.target.value)} className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 font-mono-tabular" /></label>
            <label className="space-y-1"><span>μ</span><input type="number" step="any" value={mu} onChange={(e) => setMu(e.target.value)} className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 font-mono-tabular" /></label>
            <label className="space-y-1"><span>σ</span><input type="number" step="any" value={sigma} onChange={(e) => setSigma(e.target.value)} className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 font-mono-tabular" /></label>
          </>
        )}
        {kind === 'binomial' && (
          <>
            <label className="space-y-1"><span>n</span><input type="number" value={n} onChange={(e) => setN(e.target.value)} className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 font-mono-tabular" /></label>
            <label className="space-y-1"><span>k</span><input type="number" value={k} onChange={(e) => setK(e.target.value)} className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 font-mono-tabular" /></label>
            <label className="space-y-1"><span>p</span><input type="number" step="0.01" value={p} onChange={(e) => setP(e.target.value)} className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 font-mono-tabular" /></label>
          </>
        )}
        {kind === 'poisson' && (
          <>
            <label className="space-y-1"><span>k</span><input type="number" value={k} onChange={(e) => setK(e.target.value)} className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 font-mono-tabular" /></label>
            <label className="space-y-1"><span>λ</span><input type="number" step="any" value={lam} onChange={(e) => setLam(e.target.value)} className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 font-mono-tabular" /></label>
          </>
        )}
      </div>

      <div className="space-y-1.5">
        {out.map((item) => (
          <div key={item.l} className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-100 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-xs">
            <span>{item.l}</span>
            <button
              type="button"
              dir="ltr"
              onClick={() => { if (!Number.isNaN(Number(item.v))) onInsert(item.v); }}
              className="font-mono-tabular font-bold text-sm text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
            >
              {item.v}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

// ── CONSTANTS & SI PREFIXES ──────────────────────────────────────────────

export const ConstantsPanel: React.FC<InsertProps> = ({ isAr, onInsert }) => {
  const [query, setQuery] = useState('');
  const items = PHYSICAL_CONSTANTS.filter(
    (c) =>
      !query.trim() ||
      c.nameAr.includes(query) ||
      c.nameEn.toLowerCase().includes(query.toLowerCase()) ||
      c.symbol.toLowerCase().includes(query.toLowerCase())
  );

  return (
    <div className="space-y-2.5" dir={isAr ? 'rtl' : 'ltr'}>
      <input
        type="text"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={isAr ? 'ابحث عن ثابت (مثل: الضوء، بلانك، G)...' : 'Search constant...'}
        className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs sm:text-sm"
      />
      <div className="space-y-1.5 max-h-72 overflow-y-auto">
        {items.map((c) => (
          <button
            key={c.symbol}
            type="button"
            onClick={() => onInsert(c.value)}
            className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-800 hover:border-sky-500/60 bg-slate-50 dark:bg-zinc-900 text-start cursor-pointer"
          >
            <div className="min-w-0">
              <div className="text-xs font-bold flex items-center gap-1.5">
                <span className="font-mono-tabular px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300">{c.symbol}</span>
                <span className="truncate">{isAr ? c.nameAr : c.nameEn}</span>
              </div>
              <div className="text-[11px] text-slate-500">{c.category} · {c.unit}</div>
            </div>
            <span dir="ltr" className="font-mono-tabular text-xs font-semibold shrink-0">{c.value}</span>
          </button>
        ))}
      </div>
    </div>
  );
};

export const SiPrefixesPanel: React.FC<InsertProps> = ({ isAr, onInsert }) => (
  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2" dir={isAr ? 'rtl' : 'ltr'}>
    {SI_PREFIXES.map((p) => (
      <button
        key={p.symbol}
        type="button"
        onClick={() => onInsert(p.insert)}
        className="flex items-center justify-between px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 hover:border-sky-500/60 cursor-pointer"
      >
        <div className="text-start">
          <div className="text-sm font-bold font-mono-tabular">{p.symbol}</div>
          <div className="text-[10px] text-slate-500">{p.nameAr}</div>
        </div>
        <span dir="ltr" className="font-mono-tabular text-xs text-sky-600 dark:text-sky-400 font-semibold">{p.factor}</span>
      </button>
    ))}
  </div>
);

// ── EQUATION SOLVER PANEL ────────────────────────────────────────────────

export const SolverPanel: React.FC<InsertProps & { angleUnit: AngleUnit; initialExpr?: string }> = ({
  isAr,
  angleUnit,
  initialExpr,
  onInsert,
}) => {
  const [eq, setEq] = useState(initialExpr && /[xX]/.test(initialExpr) ? initialExpr : 'x^2 - 5*x + 6 = 0');
  const [guess, setGuess] = useState('1');
  const [result, setResult] = useState<{ ok: true; root: number; residual: number; iterations: number } | { ok: false; error: string } | null>(null);

  const runSolve = () => {
    const res = solveEquation(eq, Number(guess) || 0, 'x', { angleUnit });
    setResult(res);
  };

  return (
    <div className="space-y-3" dir={isAr ? 'rtl' : 'ltr'}>
      <label className="block space-y-1 text-xs">
        <span className="text-slate-500">{isAr ? 'المعادلة بدلالة x:' : 'Equation in x:'}</span>
        <input
          dir="ltr"
          type="text"
          value={eq}
          onChange={(e) => setEq(e.target.value)}
          className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 font-mono-tabular text-sm"
        />
      </label>
      <div className="flex items-end gap-2">
        <label className="space-y-1 text-xs flex-1">
          <span className="text-slate-500">{isAr ? 'قيمة ابتدائية (x₀):' : 'Initial guess (x₀):'}</span>
          <input
            dir="ltr"
            type="number"
            step="any"
            value={guess}
            onChange={(e) => setGuess(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 font-mono-tabular text-sm"
          />
        </label>
        <button
          type="button"
          onClick={runSolve}
          className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-black font-bold text-sm cursor-pointer"
        >
          SOLVE
        </button>
      </div>
      {result && (
        <div className={`p-3 rounded-xl border text-xs ${result.ok ? 'border-emerald-500/40 bg-emerald-500/10' : 'border-rose-500/40 bg-rose-500/10'}`}>
          {result.ok ? (
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-slate-500">{isAr ? `تم الحل خلال ${result.iterations} خطوة` : `Solved in ${result.iterations} iterations`}</div>
                <div dir="ltr" className="text-xl font-bold font-mono-tabular">x = {formatCalculatorNumber(result.root)}</div>
              </div>
              <button
                type="button"
                onClick={() => onInsert(formatCalculatorNumber(result.root))}
                className="px-3 py-1.5 rounded-lg bg-sky-600 text-white font-medium cursor-pointer"
              >
                {isAr ? 'إدراج' : 'Insert'}
              </button>
            </div>
          ) : (
            <span className="text-rose-600 dark:text-rose-300 font-medium">{result.error}</span>
          )}
        </div>
      )}
    </div>
  );
};
