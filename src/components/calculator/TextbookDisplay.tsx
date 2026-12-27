import React, { useMemo, useRef, useState } from 'react';
import { Check, Copy, MoreVertical, Pin, Trash2 } from 'lucide-react';
import type { AngleUnit, NumberFormatMode } from '../../contract/calculator.ts';
import type { FractionResult } from '../../contract/calcAdvanced.ts';
import type { CalcTheme, FractionDisplayMode, OutputFormatMode } from './calculatorThemes.ts';

interface TextbookDisplayProps {
  theme: CalcTheme;
  isAr: boolean;
  expr: string;
  cursorPos: number;
  onExprChange: (next: string, nextCursor: number) => void;
  onSubmit: () => void;
  resultText: string;
  secondaryNote: string | null;
  fraction: FractionResult | null;
  showFraction: boolean;
  fractionMode: FractionDisplayMode;
  errorText: string | null;
  shift: boolean;
  alpha: boolean;
  stoMode: boolean;
  rclMode: boolean;
  angleUnit: AngleUnit;
  outputFormat: OutputFormatMode;
  numberFormat: NumberFormatMode;
  fixDigits: number;
  hasMemory: boolean;
  canPin: boolean;
  onCopy: (mode: 'result' | 'equation' | 'latex' | 'fraction') => void;
  onPin?: () => void;
  onClear: () => void;
  onToggleFraction: () => void;
}

/** Formats raw expression string cleanly for the natural textbook LCD line. */
function renderPrettyExpr(raw: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let i = 0;
  let key = 0;

  while (i < raw.length) {
    // Render ^power nicely as superscript when simple
    if (raw[i] === '^') {
      i++;
      let exp = '';
      if (raw[i] === '(') {
        let depth = 0;
        i++;
        while (i < raw.length) {
          if (raw[i] === '(') depth++;
          else if (raw[i] === ')') {
            if (depth === 0) {
              i++;
              break;
            }
            depth--;
          }
          exp += raw[i++];
        }
      } else {
        while (i < raw.length && /[0-9a-zA-Z.\-π]/.test(raw[i])) {
          exp += raw[i++];
        }
      }
      nodes.push(
        <sup key={key++} className="text-[0.62em] font-semibold leading-none align-super">
          {exp || '□'}
        </sup>
      );
      continue;
    }

    // Pretty operators
    if (raw[i] === '*') {
      nodes.push(<span key={key++} className="mx-0.5">×</span>);
      i++;
      continue;
    }
    if (raw.slice(i, i + 4) === 'sqrt') {
      nodes.push(<span key={key++}>√</span>);
      i += 4;
      continue;
    }
    if (raw.slice(i, i + 4) === 'cbrt') {
      nodes.push(<span key={key++}>∛</span>);
      i += 4;
      continue;
    }
    if (raw.slice(i, i + 2) === 'pi') {
      nodes.push(<span key={key++}>π</span>);
      i += 2;
      continue;
    }
    if (raw.slice(i, i + 5) === 'integ') {
      nodes.push(<span key={key++}>∫</span>);
      i += 5;
      continue;
    }
    if (raw.slice(i, i + 3) === 'sum') {
      nodes.push(<span key={key++}>Σ</span>);
      i += 3;
      continue;
    }
    if (raw.slice(i, i + 4) === 'prod') {
      nodes.push(<span key={key++}>Π</span>);
      i += 4;
      continue;
    }
    if (raw.slice(i, i + 5) === 'deriv') {
      nodes.push(<span key={key++}>d/dx</span>);
      i += 5;
      continue;
    }
    if (raw.slice(i, i + 7) === 'logbase') {
      nodes.push(<span key={key++}>logₓ</span>);
      i += 7;
      continue;
    }
    nodes.push(<React.Fragment key={key++}>{raw[i]}</React.Fragment>);
    i++;
  }
  return nodes;
}

/** Detects a simple top-level single division `A / B` to render as a true stacked textbook fraction. */
function splitTopLevelFraction(expr: string): [string, string] | null {
  const s = expr.trim();
  if (!s.includes('/')) return null;
  let depth = 0;
  let slashIdx = -1;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (ch === '/' && depth === 0) {
      if (slashIdx !== -1) return null; // more than one top-level slash
      slashIdx = i;
    }
  }
  if (slashIdx <= 0 || slashIdx >= s.length - 1) return null;
  // Don't convert `d/dx`
  if (s.slice(Math.max(0, slashIdx - 1), slashIdx + 3) === 'd/dx') return null;
  const num = s.slice(0, slashIdx).trim();
  const den = s.slice(slashIdx + 1).trim();
  if (!num || !den || num.length > 26 || den.length > 28) return null;
  return [num, den];
}

export const TextbookDisplay: React.FC<TextbookDisplayProps> = ({
  theme,
  isAr,
  expr,
  cursorPos,
  onExprChange,
  onSubmit,
  resultText,
  secondaryNote,
  fraction,
  showFraction,
  fractionMode,
  errorText,
  shift,
  alpha,
  stoMode,
  rclMode,
  angleUnit,
  outputFormat,
  numberFormat,
  fixDigits,
  hasMemory,
  canPin,
  onCopy,
  onPin,
  onClear,
  onToggleFraction,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [editingRaw, setEditingRaw] = useState(false);
  const [copiedFlash, setCopiedFlash] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const stackedInput = useMemo(
    () => (outputFormat === 'MATH' && !editingRaw ? splitTopLevelFraction(expr) : null),
    [expr, outputFormat, editingRaw]
  );

  const displayFraction =
    showFraction && fraction && !fraction.isInteger && fraction.denominator > 1;

  const formatBadge =
    numberFormat === 'FIX'
      ? `FIX-${fixDigits}`
      : numberFormat === 'SCI'
        ? `SCI-${fixDigits}`
        : numberFormat === 'ENG'
          ? 'ENG'
          : 'NORM';

  const triggerCopy = (mode: 'result' | 'equation' | 'latex' | 'fraction') => {
    onCopy(mode);
    setCopiedFlash(mode);
    setMenuOpen(false);
    window.setTimeout(() => setCopiedFlash(null), 1200);
  };

  return (
    <div dir="ltr" className="w-full min-w-0 shrink-0 flex flex-col">
      {/* Status indicator bar */}
      <div
        className={`flex items-center justify-between gap-2 px-2 py-0.5 text-[9px] sm:text-[10px] font-mono-tabular font-bold tracking-wider shrink-0 ${theme.statusBarBg}`}
      >
        <div className="flex items-center gap-1.5 sm:gap-2">
          <span className={shift ? theme.shiftColor : theme.statusMuted}>S</span>
          <span className={alpha ? theme.alphaColor : theme.statusMuted}>A</span>
          <span className={stoMode ? 'text-amber-400' : theme.statusMuted}>STO</span>
          <span className={rclMode ? 'text-sky-400' : theme.statusMuted}>RCL</span>
          <span className={hasMemory ? 'text-emerald-400' : theme.statusMuted}>M</span>
          <span className={theme.statusActive}>{formatBadge}</span>
          <span className={outputFormat === 'MATH' ? theme.statusActive : theme.statusMuted}>
            MATH
          </span>
          <span className={displayFraction ? theme.statusActive : theme.statusMuted}>FRAC</span>
        </div>
        <span className={theme.statusActive}>{angleUnit}</span>
      </div>

      {/* Main LCD area — compact proportional height to fit entire calculator in one viewport */}
      <div
        className={`relative mx-1 mb-1 rounded-xl border ${theme.lcdBg} ${theme.lcdBorder} ${theme.lcdText} px-2.5 pt-1.5 pb-1 h-[clamp(96px,18.5dvh,156px)] flex flex-col justify-between shadow-inner overflow-hidden`}
      >
        {/* Top Row: Expression + overflow menu */}
        <div className="flex items-start justify-between gap-1.5 min-w-0 min-h-0 flex-1 overflow-hidden">
          <div
            className="flex-1 min-w-0 overflow-x-auto pb-1 cursor-text"
            onClick={() => {
              setEditingRaw(true);
              window.setTimeout(() => inputRef.current?.focus(), 20);
            }}
          >
            {editingRaw ? (
              <input
                ref={inputRef}
                type="text"
                value={expr}
                onChange={(e) => onExprChange(e.target.value, e.target.selectionStart ?? e.target.value.length)}
                onBlur={() => setEditingRaw(false)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    onSubmit();
                    setEditingRaw(false);
                  }
                }}
                placeholder="825.98/(0.01*1.5*10^6)"
                className={`w-full bg-transparent text-lg sm:text-xl font-mono-tabular focus:outline-none ${theme.lcdText}`}
                aria-label={isAr ? 'تعبير رياضي' : 'Math expression'}
              />
            ) : !expr ? (
              <div className={`text-lg sm:text-xl font-mono-tabular min-h-8 flex items-center ${theme.lcdSubText}`}>
                <span className="inline-block w-[2px] h-5 bg-current animate-pulse mr-1" />
                <span className="text-sm opacity-60">0</span>
              </div>
            ) : stackedInput ? (
              <div className="inline-flex flex-col items-center font-mono-tabular text-lg sm:text-xl leading-tight py-0.5">
                <span className="px-2 pb-1 whitespace-nowrap">
                  {renderPrettyExpr(stackedInput[0])}
                </span>
                <span className="w-full h-[2px] bg-current rounded-full" />
                <span className="px-2 pt-1 whitespace-nowrap">
                  {renderPrettyExpr(stackedInput[1])}
                </span>
              </div>
            ) : (
              <div className="text-lg sm:text-xl font-mono-tabular whitespace-nowrap min-h-8 flex items-center">
                <span>{renderPrettyExpr(expr.slice(0, cursorPos))}</span>
                <span className="inline-block w-[2px] h-5 bg-current animate-pulse mx-[1px]" />
                <span>{renderPrettyExpr(expr.slice(cursorPos))}</span>
              </div>
            )}
          </div>

          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label={isAr ? 'خيارات الشاشة' : 'Display actions'}
              className={`p-1 rounded-lg hover:bg-black/10 transition-colors cursor-pointer ${theme.lcdSubText}`}
            >
              {copiedFlash ? <Check className="w-4 h-4 text-emerald-700 smax-calc-check" /> : <MoreVertical className="w-4 h-4" />}
            </button>
            {menuOpen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setMenuOpen(false)} />
                <div
                  dir={isAr ? 'rtl' : 'ltr'}
                  className="absolute right-0 top-8 z-40 w-44 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-xl py-1 text-xs text-slate-800 dark:text-slate-100"
                >
                  <button
                    type="button"
                    onClick={() => triggerCopy('result')}
                    className="w-full flex items-center gap-2 px-3 py-2 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{isAr ? 'نسخ النتيجة' : 'Copy result'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerCopy('equation')}
                    className="w-full flex items-center gap-2 px-3 py-2 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{isAr ? 'نسخ المعادلة كاملة' : 'Copy equation'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerCopy('latex')}
                    className="w-full flex items-center gap-2 px-3 py-2 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{isAr ? 'نسخ LaTeX' : 'Copy LaTeX'}</span>
                  </button>
                  {displayFraction && (
                    <button
                      type="button"
                      onClick={() => triggerCopy('fraction')}
                      className="w-full flex items-center gap-2 px-3 py-2 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>{isAr ? 'نسخ الكسر' : 'Copy fraction'}</span>
                    </button>
                  )}
                  {canPin && onPin && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onPin();
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
                    >
                      <Pin className="w-3.5 h-3.5" />
                      <span>{isAr ? 'تثبيت في مستند PDF' : 'Pin to PDF'}</span>
                    </button>
                  )}
                  <div className="my-1 border-t border-slate-200 dark:border-zinc-800" />
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onClear();
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{isAr ? 'مسح الشاشة' : 'Clear'}</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Bottom Row: Secondary info + Result (stacked fraction or decimal) */}
        <div className="flex items-end justify-between gap-2 pt-1 min-w-0">
          <div className={`text-[11px] font-mono-tabular truncate ${theme.lcdSubText}`}>
            {secondaryNote ?? (copiedFlash ? (isAr ? 'تم النسخ' : 'Copied') : '')}
          </div>

          <button
            type="button"
            onClick={() => {
              if (fraction && !fraction.isInteger) onToggleFraction();
            }}
            className="text-right overflow-x-auto max-w-full cursor-pointer focus:outline-none"
            title={fraction && !fraction.isInteger ? (isAr ? 'اضغط للتبديل بين الكسر والعشري' : 'Tap to toggle S⇔D') : undefined}
          >
            {errorText ? (
              <span dir={isAr ? 'rtl' : 'ltr'} className="text-sm sm:text-base font-bold text-rose-700 smax-calc-err">
                {errorText}
              </span>
            ) : displayFraction && fraction ? (
              <div className="inline-flex items-center gap-1.5 font-mono-tabular font-semibold text-xl sm:text-2xl leading-tight">
                {fraction.sign < 0 && <span>−</span>}
                {fractionMode === 'mixed' && fraction.whole > 0 ? (
                  <>
                    <span className="text-2xl sm:text-3xl">{fraction.whole}</span>
                    <div className="inline-flex flex-col items-center text-base sm:text-lg leading-none">
                      <span className="px-1 pb-0.5">{fraction.remainder}</span>
                      <span className="w-full h-[2px] bg-current" />
                      <span className="px-1 pt-0.5">{fraction.denominator}</span>
                    </div>
                  </>
                ) : (
                  <div className="inline-flex flex-col items-center leading-none">
                    <span className="px-1.5 pb-1">{fraction.numerator.toLocaleString('en-US').replace(/,/g, ' ')}</span>
                    <span className="w-full h-[2px] bg-current" />
                    <span className="px-1.5 pt-1">{fraction.denominator.toLocaleString('en-US').replace(/,/g, ' ')}</span>
                  </div>
                )}
              </div>
            ) : (
              <span className="text-2xl sm:text-3xl font-bold font-mono-tabular whitespace-nowrap tracking-tight">
                {resultText}
              </span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
