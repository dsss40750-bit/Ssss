import React, { useMemo, useState } from 'react';
import { Plus, Trash2, ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';
import { type AngleUnit, evaluateExpression, formatCalculatorNumber } from '../../contract/calculator.ts';

interface GraphingPanelProps {
  isAr: boolean;
  angleUnit: AngleUnit;
  initialExpr?: string;
}

const CURVE_COLORS = ['#0284c7', '#e11d48', '#059669', '#d97706', '#7c3aed'];

export const GraphingPanel: React.FC<GraphingPanelProps> = ({ isAr, angleUnit, initialExpr }) => {
  const [curves, setCurves] = useState<Array<{ id: number; expr: string; color: string }>>([
    { id: 1, expr: initialExpr && /[xX]/.test(initialExpr) ? initialExpr : 'sin(x)', color: CURVE_COLORS[0] },
    { id: 2, expr: '0.2*x^2 - 1', color: CURVE_COLORS[1] },
  ]);
  const [xMin, setXMin] = useState(-10);
  const [xMax, setXMax] = useState(10);
  const [yMin, setYMin] = useState(-6);
  const [yMax, setYMax] = useState(6);
  const [traceX, setTraceX] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);

  const W = 560;
  const H = 310;

  const toSvgX = (x: number) => ((x - xMin) / (xMax - xMin)) * W;
  const toSvgY = (y: number) => H - ((y - yMin) / (yMax - yMin)) * H;

  const plotted = useMemo(() => {
    const samples = 260;
    const dx = (xMax - xMin) / samples;
    return curves.map((curve) => {
      if (!curve.expr.trim()) return { ...curve, paths: [] as string[], error: null as string | null };
      const paths: string[] = [];
      let current: string[] = [];
      let prevY: number | null = null;
      let err: string | null = null;
      for (let i = 0; i <= samples; i++) {
        const x = xMin + i * dx;
        const res = evaluateExpression(curve.expr, { angleUnit, vars: { x } });
        if (!res.ok || !Number.isFinite(res.value)) {
          if (i === 0 && !res.ok) err = res.error;
          if (current.length > 1) paths.push(current.join(' '));
          current = [];
          prevY = null;
          continue;
        }
        const y = res.value;
        // Break vertical asymptotes
        if (prevY !== null && Math.abs(y - prevY) > (yMax - yMin) * 2.5) {
          if (current.length > 1) paths.push(current.join(' '));
          current = [];
        }
        const sx = toSvgX(x);
        const sy = toSvgY(y);
        if (sy > -H * 2 && sy < H * 3) {
          current.push(`${current.length === 0 ? 'M' : 'L'}${sx.toFixed(1)},${sy.toFixed(1)}`);
        } else if (current.length > 1) {
          paths.push(current.join(' '));
          current = [];
        }
        prevY = y;
      }
      if (current.length > 1) paths.push(current.join(' '));
      return { ...curve, paths, error: paths.length === 0 ? err : null };
    });
  }, [curves, xMin, xMax, yMin, yMax, angleUnit]);

  const tableRows = useMemo(() => {
    const step = (xMax - xMin) / 10;
    return Array.from({ length: 11 }, (_, i) => {
      const x = Number((xMin + i * step).toFixed(2));
      const vals = curves.map((c) => {
        const r = evaluateExpression(c.expr, { angleUnit, vars: { x } });
        return r.ok ? formatCalculatorNumber(r.value) : '—';
      });
      return { x, vals };
    });
  }, [curves, xMin, xMax, angleUnit]);

  const zoom = (factor: number) => {
    const cx = (xMin + xMax) / 2;
    const cy = (yMin + yMax) / 2;
    const hx = ((xMax - xMin) / 2) * factor;
    const hy = ((yMax - yMin) / 2) * factor;
    setXMin(Number((cx - hx).toFixed(3)));
    setXMax(Number((cx + hx).toFixed(3)));
    setYMin(Number((cy - hy).toFixed(3)));
    setYMax(Number((cy + hy).toFixed(3)));
  };

  const resetView = () => {
    setXMin(-10);
    setXMax(10);
    setYMin(-6);
    setYMax(6);
    setTraceX(null);
  };

  const axisX = toSvgY(0);
  const axisY = toSvgX(0);

  return (
    <div className="space-y-3" dir={isAr ? 'rtl' : 'ltr'}>
      {/* Curve inputs */}
      <div className="space-y-2">
        {curves.map((c, idx) => (
          <div key={c.id} className="flex items-center gap-2">
            <span
              className="w-3 h-3 rounded-full shrink-0"
              style={{ backgroundColor: c.color }}
            />
            <span dir="ltr" className="text-xs font-mono-tabular font-semibold text-slate-500 shrink-0">
              f{idx + 1}(x) =
            </span>
            <input
              dir="ltr"
              type="text"
              value={c.expr}
              onChange={(e) =>
                setCurves((prev) =>
                  prev.map((item) => (item.id === c.id ? { ...item, expr: e.target.value } : item))
                )
              }
              placeholder="x^2 - 4"
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 font-mono-tabular text-xs sm:text-sm"
            />
            {curves.length > 1 && (
              <button
                type="button"
                onClick={() => setCurves((prev) => prev.filter((item) => item.id !== c.id))}
                className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        ))}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {curves.length < 5 && (
              <button
                type="button"
                onClick={() =>
                  setCurves((prev) => [
                    ...prev,
                    { id: Date.now(), expr: '', color: CURVE_COLORS[prev.length % CURVE_COLORS.length] },
                  ])
                }
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-600 text-white text-xs font-medium cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isAr ? 'إضافة دالة' : 'Add curve'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowTable((v) => !v)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-zinc-700 text-xs cursor-pointer"
            >
              {showTable ? (isAr ? 'إخفاء الجدول' : 'Hide table') : (isAr ? 'جدول القيم' : 'Value table')}
            </button>
          </div>
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => zoom(0.7)} className="p-1.5 rounded-lg border border-slate-300 dark:border-zinc-700 cursor-pointer" title="Zoom In">
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button type="button" onClick={() => zoom(1.4)} className="p-1.5 rounded-lg border border-slate-300 dark:border-zinc-700 cursor-pointer" title="Zoom Out">
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button type="button" onClick={resetView} className="p-1.5 rounded-lg border border-slate-300 dark:border-zinc-700 cursor-pointer" title="Reset">
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* SVG Plot */}
      <div className="rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 overflow-hidden" dir="ltr">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full h-auto block touch-none select-none cursor-crosshair"
          onPointerMove={(e) => {
            if (e.buttons === 0 && e.pointerType === 'mouse') {
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = (e.clientX - rect.left) / rect.width;
              setTraceX(Number((xMin + ratio * (xMax - xMin)).toFixed(3)));
            }
          }}
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = (e.clientX - rect.left) / rect.width;
            setTraceX(Number((xMin + ratio * (xMax - xMin)).toFixed(3)));
          }}
          onPointerLeave={() => setTraceX(null)}
        >
          {/* Grid */}
          {Array.from({ length: 11 }, (_, i) => {
            const gx = (i / 10) * W;
            const gy = (i / 10) * H;
            return (
              <g key={i}>
                <line x1={gx} y1={0} x2={gx} y2={H} stroke="currentColor" className="text-slate-200 dark:text-zinc-800" strokeWidth="1" />
                <line x1={0} y1={gy} x2={W} y2={gy} stroke="currentColor" className="text-slate-200 dark:text-zinc-800" strokeWidth="1" />
              </g>
            );
          })}

          {/* Axes */}
          {axisX >= 0 && axisX <= H && (
            <line x1={0} y1={axisX} x2={W} y2={axisX} stroke="currentColor" className="text-slate-500" strokeWidth="1.5" />
          )}
          {axisY >= 0 && axisY <= W && (
            <line x1={axisY} y1={0} x2={axisY} y2={H} stroke="currentColor" className="text-slate-500" strokeWidth="1.5" />
          )}

          {/* Curves */}
          {plotted.map((curve) =>
            curve.paths.map((d, pIdx) => (
              <path
                key={`${curve.id}-${pIdx}`}
                d={d}
                fill="none"
                stroke={curve.color}
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))
          )}

          {/* Trace line */}
          {traceX !== null && (
            <line
              x1={toSvgX(traceX)}
              y1={0}
              x2={toSvgX(traceX)}
              y2={H}
              stroke="#64748b"
              strokeWidth="1"
              strokeDasharray="4 4"
            />
          )}
        </svg>
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 text-[11px] font-mono-tabular bg-slate-50 dark:bg-zinc-900 border-t border-slate-200 dark:border-zinc-800">
          <span>X: [{xMin}, {xMax}] · Y: [{yMin}, {yMax}] · {angleUnit}</span>
          {traceX !== null && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold">x={traceX}</span>
              {curves.map((c, idx) => {
                if (!c.expr.trim()) return null;
                const r = evaluateExpression(c.expr, { angleUnit, vars: { x: traceX } });
                return (
                  <span key={c.id} style={{ color: c.color }}>
                    f{idx + 1}={r.ok ? formatCalculatorNumber(r.value) : '—'}
                  </span>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Range Controls */}
      <div className="grid grid-cols-4 gap-2 text-xs" dir="ltr">
        {[
          { label: 'X min', val: xMin, set: setXMin },
          { label: 'X max', val: xMax, set: setXMax },
          { label: 'Y min', val: yMin, set: setYMin },
          { label: 'Y max', val: yMax, set: setYMax },
        ].map((f) => (
          <label key={f.label} className="space-y-1">
            <span className="text-[10px] text-slate-500 block">{f.label}</span>
            <input
              type="number"
              value={f.val}
              onChange={(e) => {
                const n = Number(e.target.value);
                if (Number.isFinite(n)) f.set(n);
              }}
              className="w-full px-2 py-1 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 font-mono-tabular"
            />
          </label>
        ))}
      </div>

      {/* Value Table */}
      {showTable && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-zinc-800" dir="ltr">
          <table className="w-full text-xs font-mono-tabular">
            <thead className="bg-slate-100 dark:bg-zinc-800">
              <tr>
                <th className="px-2.5 py-1.5 text-left">x</th>
                {curves.map((c, idx) => (
                  <th key={c.id} className="px-2.5 py-1.5 text-left" style={{ color: c.color }}>
                    f{idx + 1}(x)
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-zinc-800">
              {tableRows.map((row) => (
                <tr key={row.x}>
                  <td className="px-2.5 py-1 font-semibold">{row.x}</td>
                  {row.vals.map((v, i) => (
                    <td key={i} className="px-2.5 py-1">{v}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
