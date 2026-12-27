import React, { useState } from 'react';
import { Copy, Pin, X } from 'lucide-react';
import {
  type AngleUnit,
  evaluateExpression,
  expressionToLatex,
  formatCalculatorNumber,
} from '../contract/calculator.ts';

interface ScientificCalculatorProps {
  language: 'ar' | 'en';
  currentPage: number;
  onInsertAnnotation: (payload: { expr: string; result: string; mode: 'both' | 'result' }) => void;
  onClose: () => void;
}

export const ScientificCalculator: React.FC<ScientificCalculatorProps> = ({
  language,
  currentPage,
  onInsertAnnotation,
  onClose,
}) => {
  const isAr = language === 'ar';
  const [expr, setExpr] = useState('');
  const [angleUnit, setAngleUnit] = useState<AngleUnit>('DEG');
  const [shift, setShift] = useState(false);
  const [memory, setMemory] = useState(0);
  const [ans, setAns] = useState(0);
  const [resultText, setResultText] = useState('0');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [history, setHistory] = useState<Array<{ expr: string; result: string }>>([]);
  const [copiedMsg, setCopiedMsg] = useState<string | null>(null);

  function appendToken(tok: string) {
    setErrorText(null);
    setExpr((prev) => prev + tok);
  }

  function handleEvaluate() {
    if (!expr.trim()) return;
    const res = evaluateExpression(expr, { angleUnit, ans });
    if (res.ok) {
      setResultText(res.formatted);
      setAns(res.value);
      setErrorText(null);
      setHistory((prev) => [{ expr, result: res.formatted }, ...prev].slice(0, 12));
    } else {
      setErrorText(res.error);
    }
  }

  function handleCopy(mode: 'text' | 'latex') {
    const text = mode === 'latex' ? `${expressionToLatex(expr)} = ${resultText}` : `${expr} = ${resultText}`;
    void navigator.clipboard?.writeText(text);
    setCopiedMsg(mode === 'latex' ? 'LaTeX' : isAr ? 'تم النسخ' : 'Copied');
    window.setTimeout(() => setCopiedMsg(null), 1500);
  }

  const keys: Array<{ label: string; token: string; variant?: 'op' | 'fn' | 'eq' | 'clear' }> = [
    { label: shift ? 'asin' : 'sin', token: shift ? 'asin(' : 'sin(', variant: 'fn' },
    { label: shift ? 'acos' : 'cos', token: shift ? 'acos(' : 'cos(', variant: 'fn' },
    { label: shift ? 'atan' : 'tan', token: shift ? 'atan(' : 'tan(', variant: 'fn' },
    { label: shift ? 'cbrt' : '√', token: shift ? 'cbrt(' : 'sqrt(', variant: 'fn' },
    { label: '^', token: '^', variant: 'fn' },

    { label: shift ? '10^' : 'log', token: shift ? '10^' : 'log(', variant: 'fn' },
    { label: shift ? 'e^' : 'ln', token: shift ? 'exp(' : 'ln(', variant: 'fn' },
    { label: '(', token: '(', variant: 'fn' },
    { label: ')', token: ')', variant: 'fn' },
    { label: '÷', token: '/', variant: 'op' },

    { label: '7', token: '7' },
    { label: '8', token: '8' },
    { label: '9', token: '9' },
    { label: '×', token: '*', variant: 'op' },
    { label: 'DEL', token: '__DEL__', variant: 'clear' },

    { label: '4', token: '4' },
    { label: '5', token: '5' },
    { label: '6', token: '6' },
    { label: '−', token: '-', variant: 'op' },
    { label: 'AC', token: '__AC__', variant: 'clear' },

    { label: '1', token: '1' },
    { label: '2', token: '2' },
    { label: '3', token: '3' },
    { label: '+', token: '+', variant: 'op' },
    { label: 'Ans', token: 'Ans', variant: 'fn' },

    { label: '0', token: '0' },
    { label: '.', token: '.' },
    { label: shift ? 'e' : 'π', token: shift ? 'e' : 'π', variant: 'fn' },
    { label: shift ? '!' : '%', token: shift ? '!' : '%', variant: 'fn' },
    { label: '=', token: '__EQ__', variant: 'eq' },
  ];

  return (
    <div
      dir="ltr"
      className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg overflow-hidden"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
            {isAr ? 'الحاسبة العلمية' : 'Scientific Calc'}
          </span>
          <button
            type="button"
            onClick={() =>
              setAngleUnit((u) => (u === 'DEG' ? 'RAD' : u === 'RAD' ? 'GRAD' : 'DEG'))
            }
            className="px-2 py-0.5 text-[11px] font-mono-tabular rounded border border-slate-300 dark:border-slate-700 text-sky-700 dark:text-sky-400"
          >
            {angleUnit}
          </button>
          <button
            type="button"
            onClick={() => setShift((s) => !s)}
            className={`px-2 py-0.5 text-[11px] font-mono-tabular rounded border ${
              shift
                ? 'bg-amber-500 text-white border-amber-500'
                : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            SHIFT
          </button>
        </div>
        <button
          type="button"
          aria-label="Close calculator"
          onClick={onClose}
          className="p-1 rounded-md text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Display */}
      <div className="p-3.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 space-y-1.5">
        <input
          type="text"
          value={expr}
          onChange={(e) => {
            setErrorText(null);
            setExpr(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleEvaluate();
            }
          }}
          placeholder="2(3+4) or sin30"
          className="w-full bg-transparent text-sm font-mono-tabular text-slate-600 dark:text-slate-300 focus:outline-none"
        />
        <div className="text-end text-2xl font-bold font-mono-tabular min-h-8">
          {errorText ? (
            <span className="text-sm text-rose-600 dark:text-rose-400">{errorText}</span>
          ) : (
            resultText
          )}
        </div>
      </div>

      {/* Memory row */}
      <div className="grid grid-cols-5 gap-1 p-2 bg-slate-100 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs font-mono-tabular">
        <button
          type="button"
          onClick={() => setMemory(0)}
          className="py-1 rounded hover:bg-white dark:hover:bg-slate-800"
        >
          MC
        </button>
        <button
          type="button"
          onClick={() => appendToken(formatCalculatorNumber(memory))}
          className="py-1 rounded hover:bg-white dark:hover:bg-slate-800"
        >
          MR
        </button>
        <button
          type="button"
          onClick={() => setMemory((m) => m + (Number(resultText) || 0))}
          className="py-1 rounded hover:bg-white dark:hover:bg-slate-800"
        >
          M+
        </button>
        <button
          type="button"
          onClick={() => setMemory((m) => m - (Number(resultText) || 0))}
          className="py-1 rounded hover:bg-white dark:hover:bg-slate-800"
        >
          M−
        </button>
        <div className="py-1 text-center text-[10px] text-slate-500">
          {memory !== 0 ? `M=${formatCalculatorNumber(memory)}` : 'M=0'}
        </div>
      </div>

      {/* 5-column Scientific Keypad (RD-11) */}
      <div className="grid grid-cols-5 gap-1.5 p-2.5">
        {keys.map((k) => (
          <button
            key={k.label + k.token}
            type="button"
            onClick={() => {
              if (k.token === '__AC__') {
                setExpr('');
                setResultText('0');
                setErrorText(null);
              } else if (k.token === '__DEL__') {
                setExpr((prev) => prev.slice(0, -1));
              } else if (k.token === '__EQ__') {
                handleEvaluate();
              } else {
                appendToken(k.token);
              }
            }}
            className={`min-h-10 rounded-lg text-xs font-medium font-mono-tabular transition-colors ${
              k.variant === 'eq'
                ? 'bg-sky-700 hover:bg-sky-800 text-white'
                : k.variant === 'clear'
                  ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:bg-rose-100'
                  : k.variant === 'op'
                    ? 'bg-slate-200 dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-300'
                    : k.variant === 'fn'
                      ? 'bg-slate-100 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 hover:bg-slate-200'
                      : 'bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-50'
            }`}
          >
            {k.label}
          </button>
        ))}
      </div>

      {/* Actions: Insert into PDF page + Copy */}
      <div className="px-2.5 pb-2.5 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() =>
            onInsertAnnotation({
              expr: expr || resultText,
              result: resultText,
              mode: 'both',
            })
          }
          className="flex-1 min-h-9 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-xs font-medium"
        >
          <Pin className="w-3.5 h-3.5" />
          <span>
            {isAr ? `إدراج بالصفحة ${currentPage}` : `Pin to p.${currentPage}`}
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleCopy('text')}
          className="min-h-9 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs"
        >
          <Copy className="w-3 h-3" />
          <span>{copiedMsg || 'Copy'}</span>
        </button>

        <button
          type="button"
          onClick={() => handleCopy('latex')}
          className="min-h-9 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-mono-tabular"
        >
          LaTeX
        </button>
      </div>

      {/* History */}
      {history.length > 0 && (
        <div className="max-h-24 overflow-y-auto border-t border-slate-200 dark:border-slate-800 px-3 py-2 space-y-1 text-xs font-mono-tabular text-slate-500">
          {history.map((h, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setExpr(h.expr)}
              className="w-full text-start flex items-center justify-between hover:text-slate-900 dark:hover:text-slate-100"
            >
              <span className="truncate">{h.expr}</span>
              <span>= {h.result}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
