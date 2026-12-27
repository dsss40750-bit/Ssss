import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Delete,
  Menu,
  Palette,
  Pin,
  Settings,
  Sigma,
  Trash2,
  Check,
} from 'lucide-react';
import {
  CALCULATOR_VARIABLE_KEYS,
  type CalculatorVariableKey,
  evaluateExpression,
  expressionToLatex,
  extractVariablesFromExpression,
  formatCalculatorNumber,
  formatEngNotation,
} from '../contract/calculator.ts';
import {
  decimalToDms,
  decimalToFraction,
  formatFractionString,
  type FractionResult,
  primeFactorize,
  rectToPol,
  polToRect,
} from '../contract/calcAdvanced.ts';
import type { DocumentMeta } from '../contract/types.ts';
import {
  CALC_THEMES,
  type CalcPrefs,
  type CalcThemeId,
  loadCalcPrefs,
  saveCalcPrefs,
} from '../components/calculator/calculatorThemes.ts';
import { TextbookDisplay } from '../components/calculator/TextbookDisplay.tsx';
import { CalculatorDrawer, type CalcToolView } from '../components/calculator/CalculatorDrawer.tsx';
import { CalculatorToolModal } from '../components/calculator/CalculatorToolModal.tsx';
import { GraphingPanel } from '../components/calculator/GraphingPanel.tsx';
import { CurrencyConverterPanel, UnitConverterPanel } from '../components/calculator/ConverterPanels.tsx';
import { NotebookPanel } from '../components/calculator/NotebookPanel.tsx';
import {
  ComplexPanel,
  ConstantsPanel,
  DistrPanel,
  MatrixPanel,
  SiPrefixesPanel,
  SolverPanel,
  StatPanel,
  VectorPanel,
} from '../components/calculator/AdvancedModesPanel.tsx';
import {
  ChemicalDataPanel,
  ChemistryEquationsPanel,
  FormulaLibraryPanel,
  PeriodicTablePanel,
  ScienceFactsPanel,
} from '../components/calculator/ReferencePanels.tsx';
import { ScienceEncyclopediaPanel } from '../components/calculator/ScienceEncyclopediaPanel.tsx';

interface CalculatorScreenProps {
  language: 'ar' | 'en';
  documents: DocumentMeta[];
  onGoHome?: () => void;
  onPinToDocument: (params: {
    documentId: string;
    page: number;
    expr: string;
    result: string;
  }) => Promise<void>;
  onPinResult?: (expr: string, result: string) => void;
}

const CALC_HISTORY_STORAGE_KEY = 'smax_calc_history_v1';
const CALC_VARS_STORAGE_KEY = 'smax_calc_vars_v1';
const CALC_HISTORY_LIMIT = 40;

interface CalcHistoryEntry {
  expr: string;
  result: string;
}

function loadHistory(): CalcHistoryEntry[] {
  try {
    const raw = localStorage.getItem(CALC_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (i): i is CalcHistoryEntry =>
          Boolean(i) &&
          typeof i === 'object' &&
          typeof (i as CalcHistoryEntry).expr === 'string' &&
          typeof (i as CalcHistoryEntry).result === 'string'
      )
      .slice(0, CALC_HISTORY_LIMIT);
  } catch {
    return [];
  }
}

function loadVars(): Record<string, number> {
  try {
    const raw = localStorage.getItem(CALC_VARS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const clean: Record<string, number> = {};
    for (const k of CALCULATOR_VARIABLE_KEYS) {
      if (typeof parsed[k] === 'number' && Number.isFinite(parsed[k] as number)) {
        clean[k] = parsed[k] as number;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

interface SciKeyDef {
  id: string;
  label: React.ReactNode;
  shiftLabel?: string;
  alphaLabel?: string;
  tone?: 'fn' | 'num' | 'op' | 'clear' | 'eq' | 'mod';
  onTap: () => void;
  onShift?: () => void;
  onAlpha?: () => void;
}

export const CalculatorScreen: React.FC<CalculatorScreenProps> = ({
  language,
  documents,
  onGoHome,
  onPinToDocument,
  onPinResult,
}) => {
  const isAr = language === 'ar';
  const [prefs, setPrefs] = useState<CalcPrefs>(() => loadCalcPrefs());
  const theme = CALC_THEMES[prefs.themeId];

  const [expr, setExpr] = useState('');
  const [cursorPos, setCursorPos] = useState(0);
  const [resultValue, setResultValue] = useState<number>(0);
  const [resultText, setResultText] = useState('0');
  const [secondaryNote, setSecondaryNote] = useState<string | null>(null);
  const [fraction, setFraction] = useState<FractionResult | null>(null);
  const [showFraction, setShowFraction] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const [shift, setShift] = useState(false);
  const [alpha, setAlpha] = useState(false);
  const [secondMode, setSecondMode] = useState(false);
  const [hypMode, setHypMode] = useState(false);
  const [stoMode, setStoMode] = useState(false);
  const [rclMode, setRclMode] = useState(false);

  const [ans, setAns] = useState(0);
  const [preAns, setPreAns] = useState(0);
  const [memory, setMemory] = useState(0);
  const [vars, setVars] = useState<Record<string, number>>(() => loadVars());
  const [history, setHistory] = useState<CalcHistoryEntry[]>(() => loadHistory());
  const [historyIdx, setHistoryIdx] = useState(-1);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeTool, setActiveTool] = useState<CalcToolView | null>(null);
  const [calcPromptVars, setCalcPromptVars] = useState<CalculatorVariableKey[]>([]);
  const [calcDraftVars, setCalcDraftVars] = useState<Record<string, string>>({});

  // PDF Pin state
  const [targetDocId, setTargetDocId] = useState(documents[0]?.id ?? '');
  const [targetPage, setTargetPage] = useState(1);
  const [pinnedOk, setPinnedOk] = useState(false);

  useEffect(() => {
    saveCalcPrefs(prefs);
  }, [prefs]);

  useEffect(() => {
    try {
      localStorage.setItem(CALC_HISTORY_STORAGE_KEY, JSON.stringify(history.slice(0, CALC_HISTORY_LIMIT)));
    } catch {
      // ignore storage errors
    }
  }, [history]);

  useEffect(() => {
    try {
      localStorage.setItem(CALC_VARS_STORAGE_KEY, JSON.stringify(vars));
    } catch {
      // ignore storage errors
    }
  }, [vars]);

  const haptic = () => {
    if (prefs.haptics && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(10);
      } catch {
        // ignore
      }
    }
  };

  const resetMods = () => {
    setShift(false);
    setAlpha(false);
    setSecondMode(false);
  };

  const insertAtCursor = (token: string, cursorBack = 0) => {
    haptic();
    setErrorText(null);
    setSecondaryNote(null);
    setExpr((prev) => {
      const safePos = Math.max(0, Math.min(prev.length, cursorPos));
      const next = prev.slice(0, safePos) + token + prev.slice(safePos);
      setCursorPos(Math.max(0, safePos + token.length - cursorBack));
      return next;
    });
    setHistoryIdx(-1);
  };

  const handleBackspace = () => {
    haptic();
    setErrorText(null);
    if (cursorPos <= 0) return;
    setExpr((prev) => {
      const safePos = Math.max(0, Math.min(prev.length, cursorPos));
      const next = prev.slice(0, safePos - 1) + prev.slice(safePos);
      setCursorPos(safePos - 1);
      return next;
    });
  };

  const handleClear = (clearAll = false) => {
    haptic();
    setExpr('');
    setCursorPos(0);
    setErrorText(null);
    setSecondaryNote(null);
    setFraction(null);
    setShowFraction(false);
    setResultText('0');
    setResultValue(0);
    setStoMode(false);
    setRclMode(false);
    resetMods();
    if (clearAll) {
      setMemory(0);
      setAns(0);
      setPreAns(0);
      setVars({});
    }
  };

  const handleEvaluate = (overrideVars?: Record<string, number>) => {
    haptic();
    const trimmed = expr.trim();
    if (!trimmed) return;
    const res = evaluateExpression(trimmed, {
      angleUnit: prefs.angleUnit,
      ans,
      preAns,
      vars: overrideVars ?? vars,
      numberFormat: prefs.numberFormat,
      fixDigits: prefs.fixDigits,
      digitGrouping: prefs.digitGrouping,
    });

    if (res.ok) {
      setPreAns(ans);
      setAns(res.value);
      setResultValue(res.value);
      setResultText(res.formatted);
      setErrorText(null);
      setSecondaryNote(null);

      // Compute exact fraction automatically if MATH output mode is enabled
      const frac = decimalToFraction(res.value);
      setFraction(frac);
      setShowFraction(prefs.outputFormat === 'MATH' && Boolean(frac && !frac.isInteger && frac.denominator <= 1_000_000));

      // Check Pol/Rec helper readout
      const polMatch = /^pol\(([^,]+),([^)]+)\)$/i.exec(trimmed);
      if (polMatch) {
        const px = evaluateExpression(polMatch[1], { angleUnit: prefs.angleUnit, vars: overrideVars ?? vars });
        const py = evaluateExpression(polMatch[2], { angleUnit: prefs.angleUnit, vars: overrideVars ?? vars });
        if (px.ok && py.ok) {
          const p = rectToPol(px.value, py.value, prefs.angleUnit);
          setSecondaryNote(`r=${formatCalculatorNumber(p.r)}, θ=${formatCalculatorNumber(p.theta)}°`);
        }
      }
      const recMatch = /^rec\(([^,]+),([^)]+)\)$/i.exec(trimmed);
      if (recMatch) {
        const pr = evaluateExpression(recMatch[1], { angleUnit: prefs.angleUnit, vars: overrideVars ?? vars });
        const pt = evaluateExpression(recMatch[2], { angleUnit: prefs.angleUnit, vars: overrideVars ?? vars });
        if (pr.ok && pt.ok) {
          const r = polToRect(pr.value, pt.value, prefs.angleUnit);
          setSecondaryNote(`x=${formatCalculatorNumber(r.x)}, y=${formatCalculatorNumber(r.y)}`);
        }
      }

      setHistory((prev) => [{ expr: trimmed, result: res.formatted }, ...prev.filter((h) => h.expr !== trimmed)].slice(0, CALC_HISTORY_LIMIT));
      setHistoryIdx(-1);
    } else {
      setErrorText(res.error);
      setFraction(null);
      setShowFraction(false);
    }
  };

  const handleVariableKey = (v: CalculatorVariableKey) => {
    if (stoMode) {
      const val = Number.isFinite(resultValue) ? resultValue : 0;
      setVars((prev) => ({ ...prev, [v]: val }));
      setSecondaryNote(`${v.toUpperCase()} ← ${formatCalculatorNumber(val)}`);
      setStoMode(false);
      resetMods();
      return;
    }
    if (rclMode) {
      const stored = vars[v];
      if (stored !== undefined) {
        insertAtCursor(formatCalculatorNumber(stored));
        setSecondaryNote(`RCL ${v.toUpperCase()} = ${formatCalculatorNumber(stored)}`);
      } else {
        setSecondaryNote(`${v.toUpperCase()} = 0`);
      }
      setRclMode(false);
      resetMods();
      return;
    }
    insertAtCursor(v);
    resetMods();
  };

  const handleKeyPress = (k: SciKeyDef) => {
    haptic();
    if ((shift || secondMode) && k.onShift) {
      k.onShift();
      resetMods();
      return;
    }
    if (alpha && k.onAlpha) {
      k.onAlpha();
      resetMods();
      return;
    }
    k.onTap();
    resetMods();
  };

  const handleCopy = (mode: 'result' | 'equation' | 'latex' | 'fraction') => {
    let text = resultText;
    if (mode === 'equation') text = `${expr || resultText} = ${resultText}`;
    if (mode === 'latex') text = `${expressionToLatex(expr || resultText)} = ${resultText}`;
    if (mode === 'fraction' && fraction) text = formatFractionString(fraction, prefs.fractionMode);
    void navigator.clipboard?.writeText(text);
    setSecondaryNote(isAr ? 'تم النسخ إلى الحافظة' : 'Copied to clipboard');
  };

  const handlePaste = async () => {
    try {
      const txt = await navigator.clipboard?.readText();
      if (txt) insertAtCursor(txt.trim());
    } catch {
      setSecondaryNote(isAr ? 'تعذّر اللصق من الحافظة' : 'Clipboard unavailable');
    }
  };

  const handleCalcPromptOpen = () => {
    const found = extractVariablesFromExpression(expr);
    if (found.length === 0) {
      handleEvaluate();
      return;
    }
    const drafts: Record<string, string> = {};
    for (const v of found) drafts[v] = String(vars[v] ?? 0);
    setCalcPromptVars(found);
    setCalcDraftVars(drafts);
    setActiveTool('calc_prompt');
  };

  // Build scientific keypad rows matching Screenshot 2 faithfully
  const trigFn = (base: 'sin' | 'cos' | 'tan') => () => {
    insertAtCursor(hypMode ? `${base}h(` : `${base}(`);
    setHypMode(false);
  };
  const invTrigFn = (base: 'sin' | 'cos' | 'tan') => () => {
    insertAtCursor(hypMode ? `a${base}h(` : `a${base}(`);
    setHypMode(false);
  };

  const row1Left: SciKeyDef[] = [
    {
      id: 'calc',
      label: 'CALC',
      shiftLabel: 'SOLVE',
      alphaLabel: '=',
      onTap: handleCalcPromptOpen,
      onShift: () => setActiveTool('solver'),
      onAlpha: () => insertAtCursor('='),
    },
    {
      id: 'integ',
      label: '∫dx',
      shiftLabel: 'd/dx',
      alphaLabel: ';',
      onTap: () => insertAtCursor('integ(,0,1)', 5),
      onShift: () => insertAtCursor('deriv(,1)', 3),
      onAlpha: () => insertAtCursor(','),
    },
  ];

  const row1Right: SciKeyDef[] = [
    {
      id: 'inv',
      label: <span>x<sup>-1</sup></span>,
      shiftLabel: 'x!',
      alphaLabel: 'mod',
      onTap: () => insertAtCursor('^(-1)'),
      onShift: () => insertAtCursor('!'),
      onAlpha: () => insertAtCursor(' mod '),
    },
    {
      id: 'logx',
      label: <span>Log<sub>x</sub>y</span>,
      shiftLabel: 'Σ',
      alphaLabel: 'Π',
      onTap: () => insertAtCursor('logbase(,)', 2),
      onShift: () => insertAtCursor('sum(,1,10)', 6),
      onAlpha: () => insertAtCursor('prod(,1,5)', 5),
    },
  ];

  const row2: SciKeyDef[] = [
    {
      id: 'frac',
      label: <span className="leading-none flex flex-col items-center text-[11px]"><span>x</span><span className="w-3 h-[1px] bg-current my-[1px]" /><span>y</span></span>,
      shiftLabel: 'x y/z',
      alphaLabel: '÷R',
      onTap: () => insertAtCursor('/'),
      onShift: () => {
        setPrefs((p) => ({ ...p, fractionMode: p.fractionMode === 'mixed' ? 'improper' : 'mixed' }));
        setShowFraction(true);
      },
      onAlpha: () => insertAtCursor('quot(,)', 2),
    },
    {
      id: 'sqrt',
      label: '√x',
      shiftLabel: '∛x',
      alphaLabel: 'mod',
      onTap: () => insertAtCursor('sqrt('),
      onShift: () => insertAtCursor('cbrt('),
      onAlpha: () => insertAtCursor('mod(,)', 2),
    },
    {
      id: 'sq',
      label: <span>x<sup>2</sup></span>,
      shiftLabel: 'x³',
      alphaLabel: 'CLR',
      onTap: () => insertAtCursor('^2'),
      onShift: () => insertAtCursor('^3'),
      onAlpha: () => {
        setExpr('');
        setCursorPos(0);
      },
    },
    {
      id: 'pow',
      label: <span>x<sup>y</sup></span>,
      shiftLabel: 'ˣ√y',
      onTap: () => insertAtCursor('^'),
      onShift: () => insertAtCursor('nroot(,)', 2),
    },
    {
      id: 'log',
      label: 'Log',
      shiftLabel: '10ˣ',
      onTap: () => insertAtCursor('log('),
      onShift: () => insertAtCursor('10^('),
    },
    {
      id: 'ln',
      label: 'Ln',
      shiftLabel: 'eˣ',
      alphaLabel: 't',
      onTap: () => insertAtCursor('ln('),
      onShift: () => insertAtCursor('exp('),
      onAlpha: () => handleVariableKey('t'),
    },
  ];

  const row3: SciKeyDef[] = [
    {
      id: 'neg',
      label: '(−)',
      shiftLabel: '∠',
      alphaLabel: 'a',
      onTap: () => insertAtCursor('-'),
      onShift: () => insertAtCursor('°'),
      onAlpha: () => handleVariableKey('a'),
    },
    {
      id: 'dms',
      label: '°\'"',
      shiftLabel: 'FACT',
      alphaLabel: 'b',
      onTap: () => {
        const dms = decimalToDms(resultValue);
        setSecondaryNote(dms.formatted);
      },
      onShift: () => {
        const fact = primeFactorize(resultValue);
        setSecondaryNote(fact ? `${resultValue} = ${fact.formatted}` : (isAr ? 'يتطلب عددًا صحيحًا ≥ 2' : 'Needs integer ≥ 2'));
      },
      onAlpha: () => handleVariableKey('b'),
    },
    {
      id: 'hyp',
      label: hypMode ? 'hyp●' : 'hyp',
      shiftLabel: '|x|',
      alphaLabel: 'c',
      onTap: () => setHypMode((h) => !h),
      onShift: () => insertAtCursor('abs('),
      onAlpha: () => handleVariableKey('c'),
    },
    {
      id: 'sin',
      label: hypMode ? 'Sinh' : 'Sin',
      shiftLabel: 'Sin⁻¹',
      alphaLabel: 'd',
      onTap: trigFn('sin'),
      onShift: invTrigFn('sin'),
      onAlpha: () => handleVariableKey('d'),
    },
    {
      id: 'cos',
      label: hypMode ? 'Cosh' : 'Cos',
      shiftLabel: 'Cos⁻¹',
      alphaLabel: 'e',
      onTap: trigFn('cos'),
      onShift: invTrigFn('cos'),
      onAlpha: () => handleVariableKey('e'),
    },
    {
      id: 'tan',
      label: hypMode ? 'Tanh' : 'Tan',
      shiftLabel: 'Tan⁻¹',
      alphaLabel: 'f',
      onTap: trigFn('tan'),
      onShift: invTrigFn('tan'),
      onAlpha: () => handleVariableKey('f'),
    },
  ];

  const row4: SciKeyDef[] = [
    {
      id: 'rcl',
      label: rclMode ? 'RCL●' : stoMode ? 'STO●' : 'RCL',
      shiftLabel: 'STO',
      alphaLabel: 'CLRv',
      onTap: () => {
        setRclMode(true);
        setStoMode(false);
        setActiveTool('variables');
      },
      onShift: () => {
        setStoMode(true);
        setRclMode(false);
        setActiveTool('variables');
      },
      onAlpha: () => {
        setVars({});
        setSecondaryNote(isAr ? 'تم مسح جميع المتغيرات' : 'Variables cleared');
      },
    },
    {
      id: 'eng',
      label: 'ENG',
      shiftLabel: 'i',
      alphaLabel: 'Cot',
      onTap: () => {
        setSecondaryNote(formatEngNotation(resultValue));
      },
      onShift: () => setActiveTool('cmplx'),
      onAlpha: () => insertAtCursor('cot('),
    },
    {
      id: 'lparen',
      label: '(',
      shiftLabel: '%',
      alphaLabel: 'Cot⁻¹',
      onTap: () => insertAtCursor('('),
      onShift: () => insertAtCursor('%'),
      onAlpha: () => insertAtCursor('acot('),
    },
    {
      id: 'rparen',
      label: ')',
      shiftLabel: ',',
      alphaLabel: 'x',
      onTap: () => insertAtCursor(')'),
      onShift: () => insertAtCursor(','),
      onAlpha: () => handleVariableKey('x'),
    },
    {
      id: 'sd',
      label: 'S⇔D',
      shiftLabel: 'x/y↔x y/z',
      alphaLabel: 'y',
      onTap: () => {
        if (fraction && !fraction.isInteger) {
          setShowFraction((s) => !s);
        } else {
          const f = decimalToFraction(resultValue);
          if (f && !f.isInteger) {
            setFraction(f);
            setShowFraction(true);
          } else {
            setSecondaryNote(formatEngNotation(resultValue));
          }
        }
      },
      onShift: () => {
        setPrefs((p) => ({ ...p, fractionMode: p.fractionMode === 'mixed' ? 'improper' : 'mixed' }));
        setShowFraction(true);
      },
      onAlpha: () => handleVariableKey('y'),
    },
    {
      id: 'mplus',
      label: 'M+',
      shiftLabel: 'M−',
      alphaLabel: 'm',
      onTap: () => {
        setMemory((m) => m + (Number.isFinite(resultValue) ? resultValue : 0));
        setSecondaryNote(`M = ${formatCalculatorNumber(memory + (Number.isFinite(resultValue) ? resultValue : 0))}`);
      },
      onShift: () => {
        setMemory((m) => m - (Number.isFinite(resultValue) ? resultValue : 0));
        setSecondaryNote(`M = ${formatCalculatorNumber(memory - (Number.isFinite(resultValue) ? resultValue : 0))}`);
      },
      onAlpha: () => handleVariableKey('m'),
    },
  ];

  const numRows: SciKeyDef[][] = [
    [
      { id: 'n7', label: '7', shiftLabel: 'CONST', tone: 'num', onTap: () => insertAtCursor('7'), onShift: () => setActiveTool('constants') },
      { id: 'n8', label: '8', shiftLabel: 'CONV', alphaLabel: 'SI', tone: 'num', onTap: () => insertAtCursor('8'), onShift: () => setActiveTool('units'), onAlpha: () => setActiveTool('si_prefixes') },
      { id: 'n9', label: '9', shiftLabel: 'Limit', alphaLabel: '∞', tone: 'num', onTap: () => insertAtCursor('9'), onShift: () => insertAtCursor('lim(,0)', 3), onAlpha: () => insertAtCursor('∞') },
      { id: 'del', label: <Delete className="w-5 h-5 mx-auto" />, tone: 'clear', onTap: handleBackspace },
      { id: 'ac', label: 'AC', shiftLabel: 'CLR ALL', tone: 'clear', onTap: () => handleClear(false), onShift: () => handleClear(true) },
    ],
    [
      { id: 'n4', label: '4', shiftLabel: 'MATRIX', tone: 'num', onTap: () => insertAtCursor('4'), onShift: () => setActiveTool('matrix') },
      { id: 'n5', label: '5', shiftLabel: 'VECTOR', tone: 'num', onTap: () => insertAtCursor('5'), onShift: () => setActiveTool('vector') },
      { id: 'n6', label: '6', shiftLabel: 'FUNC', alphaLabel: 'HELP', tone: 'num', onTap: () => insertAtCursor('6'), onShift: () => setActiveTool('help_func'), onAlpha: () => setActiveTool('guide') },
      { id: 'mul', label: '×', shiftLabel: 'nPr', alphaLabel: 'GCD', tone: 'op', onTap: () => insertAtCursor('×'), onShift: () => insertAtCursor('npr(,)', 2), onAlpha: () => insertAtCursor('gcd(,)', 2) },
      { id: 'div', label: '÷', shiftLabel: 'nCr', alphaLabel: 'LCM', tone: 'op', onTap: () => insertAtCursor('÷'), onShift: () => insertAtCursor('ncr(,)', 2), onAlpha: () => insertAtCursor('lcm(,)', 2) },
    ],
    [
      { id: 'n1', label: '1', shiftLabel: 'STAT', tone: 'num', onTap: () => insertAtCursor('1'), onShift: () => setActiveTool('stat') },
      { id: 'n2', label: '2', shiftLabel: 'CMPLX', tone: 'num', onTap: () => insertAtCursor('2'), onShift: () => setActiveTool('cmplx') },
      { id: 'n3', label: '3', shiftLabel: 'DISTR', tone: 'num', onTap: () => insertAtCursor('3'), onShift: () => setActiveTool('distr') },
      { id: 'add', label: '+', shiftLabel: 'Pol', alphaLabel: 'Ceil', tone: 'op', onTap: () => insertAtCursor('+'), onShift: () => insertAtCursor('pol(,)', 2), onAlpha: () => insertAtCursor('ceil(') },
      { id: 'sub', label: '−', shiftLabel: 'Rec', alphaLabel: 'Floor', tone: 'op', onTap: () => insertAtCursor('-'), onShift: () => insertAtCursor('rec(,)', 2), onAlpha: () => insertAtCursor('floor(') },
    ],
    [
      { id: 'n0', label: '0', shiftLabel: 'COPY', alphaLabel: 'PASTE', tone: 'num', onTap: () => insertAtCursor('0'), onShift: () => handleCopy('result'), onAlpha: () => void handlePaste() },
      { id: 'dot', label: '.', shiftLabel: 'Ran#', alphaLabel: 'RanInt', tone: 'num', onTap: () => insertAtCursor('.'), onShift: () => insertAtCursor('ran()'), onAlpha: () => insertAtCursor('ranint(1,10)') },
      { id: 'exp', label: 'Exp', shiftLabel: 'π', alphaLabel: 'e', tone: 'num', onTap: () => insertAtCursor('×10^'), onShift: () => insertAtCursor('π'), onAlpha: () => insertAtCursor('e') },
      { id: 'ans', label: 'Ans', alphaLabel: 'PreAns', tone: 'num', onTap: () => insertAtCursor('Ans'), onAlpha: () => insertAtCursor('PreAns') },
      { id: 'eq', label: '=', shiftLabel: 'History', tone: 'eq', onTap: () => handleEvaluate(), onShift: () => setActiveTool('history') },
    ],
  ];

  const renderKey = (k: SciKeyDef, compact = false) => {
    const toneCls =
      k.tone === 'num'
        ? `${theme.keyNumBg} ${theme.keyNumText} ${theme.keyNumBorder}`
        : k.tone === 'op'
          ? `${theme.keyOpBg} ${theme.keyOpText} ${theme.keyNumBorder}`
          : k.tone === 'clear'
            ? `${theme.keyClearBg} ${theme.keyClearText} border-transparent`
            : k.tone === 'eq'
              ? `${theme.keyEqBg} ${theme.keyEqText} ${theme.keyFnBorder}`
              : `${theme.keyFnBg} ${theme.keyFnText} ${theme.keyFnBorder}`;

    return (
      <div key={k.id} className="flex flex-col justify-end min-w-0 h-full min-h-0">
        {(k.shiftLabel || k.alphaLabel) && (
          <div className="flex items-center justify-between gap-0.5 px-0.5 pb-[1px] text-[8px] sm:text-[9.5px] font-bold leading-none select-none min-h-[10px] shrink-0">
            <span className={`truncate ${theme.shiftColor}`}>{k.shiftLabel ?? ''}</span>
            <span className={`truncate ${theme.alphaColor}`}>{k.alphaLabel ?? ''}</span>
          </div>
        )}
        <button
          type="button"
          onClick={() => handleKeyPress(k)}
          className={`w-full flex-1 min-h-[24px] ${compact ? 'text-[11px] sm:text-sm' : 'text-base sm:text-xl'} rounded-lg sm:rounded-xl border font-semibold font-mono-tabular transition-all flex items-center justify-center shadow-[0_1.5px_0_rgba(0,0,0,0.35)] active:translate-y-[1px] active:shadow-none cursor-pointer select-none ${toneCls}`}
        >
          {k.label}
        </button>
      </div>
    );
  };

  const toolTitleMap = useMemo<Record<CalcToolView, string>>(
    () => ({
      history: isAr ? 'سجل الحاسبة' : 'History',
      variables: isAr ? 'قيمة المتغيرات (STO / RCL)' : 'Variables',
      themes: isAr ? 'مظهر الآلة الحاسبة' : 'Calculator Appearance',
      settings: isAr ? 'إعدادات الحاسبة' : 'Calculator Settings',
      guide: isAr ? 'دليل الاستخدام' : 'Guide',
      graphing: isAr ? 'رسم بياني للدوال' : 'Graphing Calculator',
      notebook: isAr ? 'الدفتر والبرمجة' : 'Notebook & Scripts',
      units: isAr ? 'محول الوحدات' : 'Unit Converter',
      currency: isAr ? 'محول العملات' : 'Currency Converter',
      math_formulas: isAr ? 'موسوعة صيغ الرياضيات' : 'Math Formulas Encyclopedia',
      physics_formulas: isAr ? 'موسوعة الصيغ الفيزيائية' : 'Physics Formulas Encyclopedia',
      chem_equations: isAr ? 'موسوعة معادلات الكيمياء' : 'Chemistry Equations Encyclopedia',
      chem_data: isAr ? 'بيانات المواد الكيميائية' : 'Chemical Substances Data',
      periodic_table: isAr ? 'الجدول الدوري التفاعلي' : 'Interactive Periodic Table',
      science_facts: isAr ? 'موسوعة الحقائق العلمية' : 'Science Facts Encyclopedia',
      encyclopedia: isAr ? 'موسوعة مجلدات العلوم (6 مجلدات)' : 'Science Encyclopedia (6 Volumes)',
      matrix: isAr ? 'حاسبة المصفوفات (MATRIX)' : 'Matrix',
      vector: isAr ? 'حاسبة المتجهات (VECTOR)' : 'Vector',
      stat: isAr ? 'الإحصاء (STAT)' : 'Statistics',
      cmplx: isAr ? 'الأعداد المركبة (CMPLX)' : 'Complex Numbers',
      distr: isAr ? 'التوزيعات الاحتمالية (DISTR)' : 'Distributions',
      constants: isAr ? 'الثوابت الفيزيائية (CONST)' : 'Physical Constants',
      si_prefixes: isAr ? 'بادئات النظام الدولي (SI)' : 'SI Prefixes',
      calc_prompt: isAr ? 'إدخال قيم المتغيرات (CALC)' : 'Evaluate with Variables (CALC)',
      solver: isAr ? 'حل المعادلات عدديًا (SOLVE)' : 'Equation Solver',
      help_func: isAr ? 'قائمة الدوال المدعومة' : 'Supported Functions',
      pin_pdf: isAr ? 'تثبيت النتيجة في مستند PDF' : 'Pin to PDF Document',
    }),
    [isAr]
  );

  const dpadUp = () => {
    if (history.length === 0) return;
    const nextIdx = Math.min(history.length - 1, historyIdx + 1);
    setHistoryIdx(nextIdx);
    const entry = history[nextIdx];
    setExpr(entry.expr);
    setCursorPos(entry.expr.length);
  };
  const dpadDown = () => {
    if (historyIdx <= 0) {
      setHistoryIdx(-1);
      setExpr('');
      setCursorPos(0);
      return;
    }
    const nextIdx = historyIdx - 1;
    setHistoryIdx(nextIdx);
    const entry = history[nextIdx];
    setExpr(entry.expr);
    setCursorPos(entry.expr.length);
  };
  const dpadLeft = () => setCursorPos((p) => Math.max(0, p - 1));
  const dpadRight = () => setCursorPos((p) => Math.min(expr.length, p + 1));

  return (
    <div className="h-full min-h-0 w-full max-w-2xl mx-auto flex flex-col">
      <div
        data-calc-theme={theme.id}
        data-calc-manual={theme.id !== 'app_sync' ? 'true' : undefined}
        className={`h-full min-h-0 flex flex-col rounded-xl sm:rounded-2xl border overflow-hidden shadow-2xl ${theme.bodyBg} ${theme.bodyBorder}`}
      >
        {/* Status bar + Natural Textbook Display */}
        <TextbookDisplay
          theme={theme}
          isAr={isAr}
          expr={expr}
          cursorPos={cursorPos}
          onExprChange={(next, pos) => {
            setErrorText(null);
            setExpr(next);
            setCursorPos(pos);
          }}
          onSubmit={() => handleEvaluate()}
          resultText={resultText}
          secondaryNote={secondaryNote}
          fraction={fraction}
          showFraction={showFraction}
          fractionMode={prefs.fractionMode}
          errorText={errorText}
          shift={shift || secondMode}
          alpha={alpha}
          stoMode={stoMode}
          rclMode={rclMode}
          angleUnit={prefs.angleUnit}
          outputFormat={prefs.outputFormat}
          numberFormat={prefs.numberFormat}
          fixDigits={prefs.fixDigits}
          hasMemory={Math.abs(memory) > 1e-12}
          canPin={Boolean(onPinResult) || documents.length > 0}
          onCopy={handleCopy}
          onPin={() => {
            if (onPinResult) {
              const trimmed = expr.trim();
              if (trimmed) {
                const res = evaluateExpression(trimmed, {
                  angleUnit: prefs.angleUnit,
                  ans,
                  preAns,
                  vars,
                  numberFormat: prefs.numberFormat,
                  fixDigits: prefs.fixDigits,
                });
                if (res.ok) {
                  setResultValue(res.value);
                  setResultText(res.formatted);
                  setErrorText(null);
                  onPinResult(trimmed, res.formatted);
                  return;
                }
                setErrorText(res.error);
                return;
              }
              onPinResult(resultText, resultText);
              return;
            }
            setActiveTool('pin_pdf');
          }}
          onClear={() => handleClear(false)}
          onToggleFraction={() => setShowFraction((s) => !s)}
        />

        {/* Toolbar strip under LCD — Back button pinned OUTSIDE horizontal scroll so it is always visible */}
        <div dir="ltr" className="flex items-center gap-1 px-1 pb-1 shrink-0 min-w-0">
          {onGoHome && (
            <button
              type="button"
              onClick={onGoHome}
              aria-label={isAr ? 'رجوع للرئيسية' : 'Back to Home'}
              className={`lg:hidden h-7 px-2 rounded-full active:scale-95 shrink-0 inline-flex items-center gap-1 text-[11px] font-bold shadow cursor-pointer transition-all ${theme.accentPillBg} ${theme.accentPillText}`}
            >
              {isAr ? <ArrowRight className="w-3.5 h-3.5" /> : <ArrowLeft className="w-3.5 h-3.5" />}
              <span>{isAr ? 'رجوع' : 'Back'}</span>
            </button>
          )}
          <div className="flex-1 min-w-0 flex items-center justify-between gap-1 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label={isAr ? 'القائمة' : 'Menu'}
              className={`h-7 px-2 rounded-full border shrink-0 flex items-center justify-center cursor-pointer ${theme.toolbarBtnBg} ${theme.toolbarBtnText}`}
            >
              <Menu className="w-3.5 h-3.5" />
            </button>
          <button
            type="button"
            onClick={() => setActiveTool('themes')}
            aria-label={isAr ? 'المظهر' : 'Themes'}
            className={`h-7 w-7 rounded-full border shrink-0 flex items-center justify-center cursor-pointer ${theme.toolbarBtnBg} ${theme.toolbarBtnText}`}
          >
            <Palette className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setActiveTool('encyclopedia')}
            aria-label={isAr ? 'موسوعة مجلدات العلوم' : 'Science Encyclopedia'}
            title={isAr ? 'موسوعة مجلدات العلوم (6 مجلدات)' : 'Science Encyclopedia'}
            className={`h-7 w-7 rounded-full border shrink-0 flex items-center justify-center cursor-pointer ${theme.toolbarBtnBg} ${theme.toolbarBtnText}`}
          >
            <BookOpen className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setActiveTool('math_formulas')}
            aria-label={isAr ? 'الصيغ والمعادلات' : 'Formulas'}
            className={`h-7 w-7 rounded-full border shrink-0 flex items-center justify-center cursor-pointer ${theme.toolbarBtnBg} ${theme.toolbarBtnText}`}
          >
            <Sigma className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setActiveTool('settings')}
            aria-label={isAr ? 'الإعدادات' : 'Settings'}
            className={`h-7 w-7 rounded-full border shrink-0 flex items-center justify-center cursor-pointer ${theme.toolbarBtnBg} ${theme.toolbarBtnText}`}
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setActiveTool('graphing')}
            aria-label={isAr ? 'رسم بياني' : 'Graphing'}
            className={`h-7 w-7 rounded-full border shrink-0 flex items-center justify-center cursor-pointer ${theme.toolbarBtnBg} ${theme.toolbarBtnText}`}
          >
            <Activity className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() =>
              setPrefs((p) => ({
                ...p,
                outputFormat: p.outputFormat === 'MATH' ? 'DEC' : 'MATH',
              }))
            }
            className={`h-7 px-2 rounded-full border shrink-0 text-[10px] font-bold font-mono-tabular cursor-pointer ${theme.toolbarBtnBg} ${theme.toolbarBtnText}`}
            title={isAr ? 'تبديل طريقة العرض MATH/DEC' : 'Toggle MATH/DEC'}
          >
            {prefs.outputFormat}
          </button>
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className={`h-7 px-2.5 rounded-full shrink-0 text-[11px] font-bold cursor-pointer ${theme.accentPillBg} ${theme.accentPillText}`}
          >
            {isAr ? 'المزيد' : 'More'}
          </button>
          <button
            type="button"
            onClick={() =>
              setPrefs((p) => ({
                ...p,
                angleUnit: p.angleUnit === 'DEG' ? 'RAD' : p.angleUnit === 'RAD' ? 'GRAD' : 'DEG',
              }))
            }
            className={`h-7 px-2 rounded-full border shrink-0 text-[10px] font-bold font-mono-tabular cursor-pointer ${theme.toolbarBtnBg} ${theme.toolbarBtnText}`}
          >
            {prefs.angleUnit}
          </button>
          </div>
        </div>

        {/* Keypad area — flex-1 fills remaining viewport height with ZERO scrolling */}
        <div dir="ltr" className="flex-1 min-h-0 flex flex-col gap-[3px] px-1 pb-1">
          {prefs.keypadMode === 'full' ? (
            <>
              {/* Top Section: Modifiers + D-pad + CALC/∫dx/x⁻¹/Log_x(y) */}
              <div className="flex-[1.55] min-h-0 grid grid-cols-6 gap-1 sm:gap-1.5 items-stretch">
                {/* Left 2 cols: SHIFT/ALPHA on top, CALC/∫dx below */}
                <div className="col-span-2 flex flex-col gap-[3px] min-h-0">
                  <div className="grid grid-cols-2 gap-1 sm:gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        haptic();
                        setShift((s) => !s);
                        setAlpha(false);
                      }}
                      className={`h-7 sm:h-8 rounded-full border text-[10px] sm:text-xs font-extrabold tracking-wide cursor-pointer transition-all ${
                        shift
                          ? theme.shiftActiveBg
                          : `${theme.shiftColor} ${theme.keyNumBg} border-amber-400/50`
                      }`}
                    >
                      SHIFT
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        haptic();
                        setAlpha((a) => !a);
                        setShift(false);
                      }}
                      className={`h-7 sm:h-8 rounded-full border text-[10px] sm:text-xs font-extrabold tracking-wide cursor-pointer transition-all ${
                        alpha
                          ? theme.alphaActiveBg
                          : `${theme.alphaColor} ${theme.keyNumBg} border-violet-400/50`
                      }`}
                    >
                      ALPHA
                    </button>
                  </div>
                  <div className="flex-1 min-h-0 grid grid-cols-2 gap-1 sm:gap-1.5">
                    {row1Left.map((k) => renderKey(k, true))}
                  </div>
                </div>

                {/* Center 2 cols: 4-way D-pad */}
                <div className="col-span-2 flex items-stretch justify-center min-h-0">
                  <div
                    className={`relative w-full h-full rounded-[20px] sm:rounded-[24px] overflow-hidden grid grid-cols-3 grid-rows-3 shadow-inner border border-black/30 ${theme.dpadBg}`}
                  >
                    <button
                      type="button"
                      onClick={dpadUp}
                      aria-label="History up"
                      className={`col-start-2 row-start-1 flex items-center justify-center hover:bg-white/10 active:bg-black/20 cursor-pointer ${theme.dpadArrow}`}
                    >
                      <ChevronUp className="w-4 h-4 sm:w-5 sm:h-5" />
                    </button>
                    <button
                      type="button"
                      onClick={dpadLeft}
                      aria-label="Cursor left"
                      className={`col-start-1 row-start-2 flex items-center justify-center hover:bg-white/10 active:bg-black/20 cursor-pointer ${theme.dpadArrow}`}
                    >
                      <ChevronLeft className="w-4 h-4 sm:w-5 sm:h-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleEvaluate()}
                      aria-label="Evaluate"
                      className="col-start-2 row-start-2 flex items-center justify-center cursor-pointer"
                    >
                      <span className={`w-5 h-5 sm:w-6 sm:h-6 rounded-full shadow-inner ${theme.dpadCenter}`} />
                    </button>
                    <button
                      type="button"
                      onClick={dpadRight}
                      aria-label="Cursor right"
                      className={`col-start-3 row-start-2 flex items-center justify-center hover:bg-white/10 active:bg-black/20 cursor-pointer ${theme.dpadArrow}`}
                    >
                      <ChevronRight className="w-4 h-4 sm:w-5 sm:h-5" />
                    </button>
                    <button
                      type="button"
                      onClick={dpadDown}
                      aria-label="History down"
                      className={`col-start-2 row-start-3 flex items-center justify-center hover:bg-white/10 active:bg-black/20 cursor-pointer ${theme.dpadArrow}`}
                    >
                      <ChevronDown className="w-4 h-4 sm:w-5 sm:h-5" />
                    </button>
                  </div>
                </div>

                {/* Right 2 cols: MODE/2nd on top, x⁻¹/Log_x(y) below */}
                <div className="col-span-2 flex flex-col gap-[3px] min-h-0">
                  <div className="grid grid-cols-2 gap-1 sm:gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setActiveTool('settings')}
                      className={`h-7 sm:h-8 rounded-full border text-[10px] sm:text-xs font-extrabold cursor-pointer ${theme.keyFnBg} ${theme.keyFnText} ${theme.keyFnBorder}`}
                    >
                      MODE
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        haptic();
                        setSecondMode((s) => !s);
                      }}
                      className={`h-7 sm:h-8 rounded-full border text-[10px] sm:text-xs font-extrabold italic cursor-pointer ${
                        secondMode
                          ? theme.shiftActiveBg
                          : `${theme.keyFnBg} ${theme.keyFnText} ${theme.keyFnBorder}`
                      }`}
                    >
                      2nd
                    </button>
                  </div>
                  <div className="flex-1 min-h-0 grid grid-cols-2 gap-1 sm:gap-1.5">
                    {row1Right.map((k) => renderKey(k, true))}
                  </div>
                </div>
              </div>

              {/* Scientific rows (6 columns) */}
              <div className="flex-1 min-h-0 grid grid-cols-6 gap-1 sm:gap-1.5">
                {row2.map((k) => renderKey(k, true))}
              </div>
              <div className="flex-1 min-h-0 grid grid-cols-6 gap-1 sm:gap-1.5">
                {row3.map((k) => renderKey(k, true))}
              </div>
              <div className="flex-1 min-h-0 grid grid-cols-6 gap-1 sm:gap-1.5">
                {row4.map((k) => renderKey(k, true))}
              </div>

              {/* Number pad (5 columns) */}
              <div className="flex-[4.6] min-h-0 flex flex-col gap-[3px] pt-[2px]">
                {numRows.map((row, ri) => (
                  <div key={ri} className="flex-1 min-h-0 grid grid-cols-5 gap-1 sm:gap-1.5">
                    {row.map((k) => renderKey(k, false))}
                  </div>
                ))}
              </div>
            </>
          ) : (
            /* Pocket Keypad Mode */
            <div className="flex-1 min-h-0 flex flex-col gap-1.5 pt-0.5">
              <div className="flex-1 min-h-0 grid grid-cols-4 grid-rows-5 gap-1.5">
                {[
                  { id: 'pac', label: 'AC', tone: 'clear' as const, onTap: () => handleClear(false) },
                  { id: 'ppct', label: '%', tone: 'op' as const, onTap: () => insertAtCursor('%') },
                  { id: 'pdel', label: <Delete className="w-5 h-5" />, tone: 'clear' as const, onTap: handleBackspace },
                  { id: 'pdiv', label: '÷', tone: 'op' as const, onTap: () => insertAtCursor('÷') },
                  { id: 'p7', label: '7', tone: 'num' as const, onTap: () => insertAtCursor('7') },
                  { id: 'p8', label: '8', tone: 'num' as const, onTap: () => insertAtCursor('8') },
                  { id: 'p9', label: '9', tone: 'num' as const, onTap: () => insertAtCursor('9') },
                  { id: 'pmul', label: '×', tone: 'op' as const, onTap: () => insertAtCursor('×') },
                  { id: 'p4', label: '4', tone: 'num' as const, onTap: () => insertAtCursor('4') },
                  { id: 'p5', label: '5', tone: 'num' as const, onTap: () => insertAtCursor('5') },
                  { id: 'p6', label: '6', tone: 'num' as const, onTap: () => insertAtCursor('6') },
                  { id: 'psub', label: '−', tone: 'op' as const, onTap: () => insertAtCursor('-') },
                  { id: 'p1', label: '1', tone: 'num' as const, onTap: () => insertAtCursor('1') },
                  { id: 'p2', label: '2', tone: 'num' as const, onTap: () => insertAtCursor('2') },
                  { id: 'p3', label: '3', tone: 'num' as const, onTap: () => insertAtCursor('3') },
                  { id: 'padd', label: '+', tone: 'op' as const, onTap: () => insertAtCursor('+') },
                  { id: 'p0', label: '0', tone: 'num' as const, onTap: () => insertAtCursor('0') },
                  { id: 'pdot', label: '.', tone: 'num' as const, onTap: () => insertAtCursor('.') },
                  { id: 'pans', label: 'Ans', tone: 'fn' as const, onTap: () => insertAtCursor('Ans') },
                  { id: 'peq', label: '=', tone: 'eq' as const, onTap: () => handleEvaluate() },
                ].map((k) => renderKey(k, false))}
              </div>
              <div className="shrink-0 grid grid-cols-5 gap-1.5">
                {['(', ')', '√(', '^2', 'π'].map((tok) => (
                  <button
                    key={tok}
                    type="button"
                    onClick={() => insertAtCursor(tok === '√(' ? 'sqrt(' : tok)}
                    className={`h-9 rounded-lg border font-mono-tabular text-sm font-semibold cursor-pointer ${theme.keyFnBg} ${theme.keyFnText} ${theme.keyFnBorder}`}
                  >
                    {tok}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Side Drawer (matches Screenshot 1) */}
      <CalculatorDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        onGoHome={onGoHome}
        theme={theme}
        isAr={isAr}
        keypadMode={prefs.keypadMode}
        onChangeKeypadMode={(mode) => setPrefs((p) => ({ ...p, keypadMode: mode }))}
        onSelectTool={(t) => setActiveTool(t)}
      />

      {/* Unified Modal Sheet for All Tools & Reference Views */}
      <CalculatorToolModal
        activeTool={activeTool}
        onClose={() => {
          setActiveTool(null);
          setStoMode(false);
          setRclMode(false);
        }}
        title={activeTool ? toolTitleMap[activeTool] : ''}
        isAr={isAr}
        theme={theme}
        wide={
          activeTool === 'periodic_table' ||
          activeTool === 'graphing' ||
          activeTool === 'notebook' ||
          activeTool === 'chem_data' ||
          activeTool === 'chem_equations' ||
          activeTool === 'math_formulas' ||
          activeTool === 'physics_formulas' ||
          activeTool === 'science_facts' ||
          activeTool === 'encyclopedia'
        }
      >
        {activeTool === 'history' && (
          <div className="space-y-2.5">
            {history.length > 0 && (
              <button
                type="button"
                onClick={() => setHistory([])}
                className="inline-flex items-center gap-1 text-xs text-rose-500 hover:underline cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isAr ? 'مسح السجل بالكامل' : 'Clear history'}</span>
              </button>
            )}
            {history.length === 0 ? (
              <p className="text-sm text-slate-500">{isAr ? 'لا توجد عمليات محفوظة بعد.' : 'No history yet.'}</p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-zinc-800 max-h-80 overflow-y-auto">
                {history.map((h, i) => (
                  <button
                    key={i}
                    type="button"
                    dir="ltr"
                    onClick={() => {
                      setExpr(h.expr);
                      setCursorPos(h.expr.length);
                      setActiveTool(null);
                    }}
                    className="w-full py-2.5 flex items-center justify-between gap-3 text-sm font-mono-tabular hover:text-sky-600 cursor-pointer"
                  >
                    <span className="truncate">{h.expr}</span>
                    <span className="font-bold shrink-0">= {h.result}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTool === 'variables' && (
          <div className="space-y-3">
            <p className="text-xs text-slate-500">
              {stoMode
                ? isAr
                  ? `اختر متغيرًا لتخزين النتيجة الحالية (${formatCalculatorNumber(resultValue)}) بداخله:`
                  : `Pick a variable to store ${formatCalculatorNumber(resultValue)}:`
                : rclMode
                  ? isAr
                    ? 'اختر متغيرًا لاستدعاء قيمته داخل المعادلة:'
                    : 'Pick a variable to recall:'
                  : isAr
                    ? 'اضغط على أي متغير لإدراجه أو عدّل قيمته مباشرة. المتغير e يساوي ثابت أويلر تلقائيًا ما لم تُخزّن فيه قيمة.'
                    : 'Tap any variable to insert or edit its value. "e" defaults to Euler’s number unless assigned.'}
            </p>
            <div className="grid grid-cols-2 gap-2">
              {CALCULATOR_VARIABLE_KEYS.map((k) => {
                const displayVal = vars[k] !== undefined ? String(vars[k]) : k === 'e' ? '2.718281828 (e)' : '0';
                return (
                  <div
                    key={k}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        handleVariableKey(k);
                        setActiveTool(null);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-violet-500/20 text-violet-700 dark:text-violet-300 font-mono-tabular font-bold text-sm cursor-pointer"
                    >
                      {k.toUpperCase()}
                    </button>
                    <input
                      dir="ltr"
                      type="number"
                      step="any"
                      placeholder={displayVal}
                      value={vars[k] ?? ''}
                      onChange={(e) => {
                        if (e.target.value === '') {
                          setVars((prev) => {
                            const copy = { ...prev };
                            delete copy[k];
                            return copy;
                          });
                        } else {
                          const num = Number(e.target.value);
                          if (Number.isFinite(num)) setVars((prev) => ({ ...prev, [k]: num }));
                        }
                      }}
                      className="w-24 px-2 py-1 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 font-mono-tabular text-xs text-right"
                    />
                  </div>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => setVars({})}
              className="px-3 py-1.5 rounded-lg border border-rose-500/40 text-rose-500 text-xs font-medium cursor-pointer"
            >
              {isAr ? 'مسح كل المتغيرات (CLRv)' : 'Clear all variables'}
            </button>
          </div>
        )}

        {activeTool === 'themes' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {(Object.keys(CALC_THEMES) as CalcThemeId[]).map((id) => {
              const t = CALC_THEMES[id];
              const active = prefs.themeId === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setPrefs((p) => ({ ...p, themeId: id }))}
                  className={`p-3 rounded-xl border text-start flex items-center justify-between gap-2 cursor-pointer transition-all ${
                    active ? 'border-sky-500 ring-2 ring-sky-500/30' : 'border-slate-200 dark:border-zinc-800'
                  }`}
                >
                  <div>
                    <div className="text-sm font-bold">{isAr ? t.nameAr : t.nameEn}</div>
                    <div className="flex gap-1.5 mt-1.5">
                      {t.previewSwatches.map((hex, i) => (
                        <span
                          key={i}
                          className="w-5 h-5 rounded-full border border-black/20"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                  </div>
                  {active && <Check className="w-5 h-5 text-sky-500 shrink-0" />}
                </button>
              );
            })}
          </div>
        )}

        {activeTool === 'settings' && (
          <div className="space-y-4 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span>{isAr ? 'وحدة الزاوية' : 'Angle Unit'}</span>
              <div className="flex gap-1">
                {(['DEG', 'RAD', 'GRAD'] as const).map((u) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => setPrefs((p) => ({ ...p, angleUnit: u }))}
                    className={`px-3 py-1 rounded-lg text-xs font-mono-tabular font-bold cursor-pointer ${
                      prefs.angleUnit === u ? 'bg-sky-600 text-white' : 'bg-slate-200 dark:bg-zinc-800'
                    }`}
                  >
                    {u}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span>{isAr ? 'نمط العرض' : 'Display Output'}</span>
              <div className="flex gap-1">
                {(['MATH', 'DEC'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setPrefs((p) => ({ ...p, outputFormat: m }))}
                    className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                      prefs.outputFormat === m ? 'bg-sky-600 text-white' : 'bg-slate-200 dark:bg-zinc-800'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span>{isAr ? 'شكل الكسر' : 'Fraction Style'}</span>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => setPrefs((p) => ({ ...p, fractionMode: 'improper' }))}
                  className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                    prefs.fractionMode === 'improper' ? 'bg-sky-600 text-white' : 'bg-slate-200 dark:bg-zinc-800'
                  }`}
                >
                  a/b
                </button>
                <button
                  type="button"
                  onClick={() => setPrefs((p) => ({ ...p, fractionMode: 'mixed' }))}
                  className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                    prefs.fractionMode === 'mixed' ? 'bg-sky-600 text-white' : 'bg-slate-200 dark:bg-zinc-800'
                  }`}
                >
                  a b/c
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span>{isAr ? 'تنسيق الأرقام' : 'Number Format'}</span>
              <div className="flex gap-1">
                {(['NORM', 'FIX', 'SCI', 'ENG'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setPrefs((p) => ({ ...p, numberFormat: m }))}
                    className={`px-2.5 py-1 rounded-lg text-xs font-mono-tabular font-bold cursor-pointer ${
                      prefs.numberFormat === m ? 'bg-sky-600 text-white' : 'bg-slate-200 dark:bg-zinc-800'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            {(prefs.numberFormat === 'FIX' || prefs.numberFormat === 'SCI') && (
              <label className="flex items-center justify-between gap-3">
                <span>{isAr ? `عدد الخانات العشرية: ${prefs.fixDigits}` : `Decimal digits: ${prefs.fixDigits}`}</span>
                <input
                  type="range"
                  min={0}
                  max={10}
                  value={prefs.fixDigits}
                  onChange={(e) => setPrefs((p) => ({ ...p, fixDigits: Number(e.target.value) }))}
                  className="w-36"
                />
              </label>
            )}

            <label className="flex items-center justify-between cursor-pointer">
              <span>{isAr ? 'فصل الآلاف بمسافة' : 'Digit grouping'}</span>
              <input
                type="checkbox"
                checked={prefs.digitGrouping}
                onChange={(e) => setPrefs((p) => ({ ...p, digitGrouping: e.target.checked }))}
                className="w-4 h-4"
              />
            </label>

            <label className="flex items-center justify-between cursor-pointer">
              <span>{isAr ? 'اهتزاز خفيف عند الضغط' : 'Haptic feedback'}</span>
              <input
                type="checkbox"
                checked={prefs.haptics}
                onChange={(e) => setPrefs((p) => ({ ...p, haptics: e.target.checked }))}
                className="w-4 h-4"
              />
            </label>
          </div>
        )}

        {activeTool === 'calc_prompt' && (
          <div className="space-y-3">
            <div dir="ltr" className="p-2.5 rounded-lg bg-slate-100 dark:bg-zinc-900 font-mono-tabular text-sm">{expr}</div>
            {calcPromptVars.map((v) => (
              <label key={v} className="flex items-center justify-between gap-3">
                <span className="font-mono-tabular font-bold text-sm">{v.toUpperCase()} =</span>
                <input
                  dir="ltr"
                  type="number"
                  step="any"
                  value={calcDraftVars[v] ?? '0'}
                  onChange={(e) => setCalcDraftVars((d) => ({ ...d, [v]: e.target.value }))}
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 font-mono-tabular"
                />
              </label>
            ))}
            <button
              type="button"
              onClick={() => {
                const merged: Record<string, number> = { ...vars };
                for (const v of calcPromptVars) {
                  merged[v] = Number(calcDraftVars[v]) || 0;
                }
                setVars(merged);
                setActiveTool(null);
                handleEvaluate(merged);
              }}
              className="w-full py-2.5 rounded-xl bg-sky-600 text-white font-bold text-sm cursor-pointer"
            >
              {isAr ? 'احسب النتيجة' : 'Evaluate'}
            </button>
          </div>
        )}

        {(activeTool === 'guide' || activeTool === 'help_func') && (
          <div className="space-y-3 text-xs sm:text-sm leading-relaxed">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" dir="ltr">
              {[
                ['deriv(x^2, 3)', 'd/dx عند x=3'],
                ['integ(x^2, 0, 3)', 'التكامل المحدود'],
                ['sum(x^2, 1, 5)', 'المجموع Σ'],
                ['prod(x, 1, 5)', 'حاصل الضرب Π'],
                ['lim(sin(x)/x, 0)', 'النهاية (بالراديان)'],
                ['logbase(2, 8)', 'لوغاريتم لأي أساس'],
                ['nroot(3, 27)', 'الجذر النوني'],
                ['npr(5, 2) / ncr(5, 2)', 'التباديل والتوافيق'],
                ['gcd(12, 18) / lcm(12, 18)', 'القاسم والمضاعف'],
                ['10 mod 3 / quot(10, 3)', 'باقي وناتج القسمة'],
                ['pol(3, 4) / rec(5, 53.13)', 'تحويل قطبي/ديكارتي'],
                ['ran() / ranint(1, 10)', 'أرقام عشوائية'],
              ].map(([fn, desc]) => (
                <button
                  key={fn}
                  type="button"
                  onClick={() => {
                    const first = fn.split(' / ')[0];
                    setExpr(first);
                    setCursorPos(first.length);
                    setActiveTool(null);
                  }}
                  className="p-2.5 rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-left hover:border-sky-500/60 cursor-pointer"
                >
                  <div className="font-mono-tabular font-bold text-sky-600 dark:text-sky-400">{fn}</div>
                  <div dir="rtl" className="text-[11px] text-slate-500 mt-0.5">{desc}</div>
                </button>
              ))}
            </div>
            <p className="text-xs text-slate-500">
              {isAr
                ? 'اضغط على زر SHIFT (أصفر) لتفعيل الوظيفة الصفراء أعلى كل زر، أو ALPHA (بنفسجي) لتفعيل الوظيفة البنفسجية والمتغيرات.'
                : 'Tap SHIFT (amber) for yellow functions or ALPHA (violet) for violet functions and variables.'}
            </p>
          </div>
        )}

        {activeTool === 'pin_pdf' && (
          <div className="space-y-3">
            <select
              value={targetDocId}
              onChange={(e) => setTargetDocId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm"
            >
              {documents.map((d) => (
                <option key={d.id} value={d.id}>{d.name.replace(/_/g, ' ')}</option>
              ))}
            </select>
            <div className="flex items-center gap-2">
              <label className="text-xs text-slate-500">{isAr ? 'الصفحة:' : 'Page:'}</label>
              <input
                type="number"
                min={1}
                value={targetPage}
                onChange={(e) => setTargetPage(Math.max(1, Number(e.target.value)))}
                className="w-20 px-2.5 py-2 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm font-mono-tabular"
              />
              <button
                type="button"
                disabled={!targetDocId}
                onClick={async () => {
                  await onPinToDocument({
                    documentId: targetDocId,
                    page: targetPage,
                    expr: expr || resultText,
                    result: resultText,
                  });
                  setPinnedOk(true);
                  window.setTimeout(() => {
                    setPinnedOk(false);
                    setActiveTool(null);
                  }, 1000);
                }}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-sky-600 text-white text-sm font-medium cursor-pointer"
              >
                {pinnedOk ? <Check className="w-4 h-4" /> : <Pin className="w-4 h-4" />}
                <span>{pinnedOk ? (isAr ? 'تم التثبيت' : 'Pinned') : isAr ? 'تثبيت النتيجة' : 'Pin'}</span>
              </button>
            </div>
          </div>
        )}

        {activeTool === 'graphing' && (
          <GraphingPanel isAr={isAr} angleUnit={prefs.angleUnit} initialExpr={expr} />
        )}
        {activeTool === 'notebook' && (
          <NotebookPanel
            isAr={isAr}
            angleUnit={prefs.angleUnit}
            onUseValue={(v) => {
              insertAtCursor(v);
              setActiveTool(null);
            }}
          />
        )}
        {activeTool === 'units' && (
          <UnitConverterPanel
            isAr={isAr}
            onUseValue={(v) => {
              insertAtCursor(v);
              setActiveTool(null);
            }}
          />
        )}
        {activeTool === 'currency' && (
          <CurrencyConverterPanel
            isAr={isAr}
            onUseValue={(v) => {
              insertAtCursor(v);
              setActiveTool(null);
            }}
          />
        )}
        {activeTool === 'math_formulas' && (
          <FormulaLibraryPanel
            isAr={isAr}
            kind="math"
            onInsert={(tok) => {
              insertAtCursor(tok);
              setActiveTool(null);
            }}
          />
        )}
        {activeTool === 'physics_formulas' && (
          <FormulaLibraryPanel isAr={isAr} kind="physics" />
        )}
        {activeTool === 'chem_equations' && <ChemistryEquationsPanel isAr={isAr} />}
        {activeTool === 'chem_data' && (
          <ChemicalDataPanel
            isAr={isAr}
            onInsert={(val) => {
              insertAtCursor(val);
              setActiveTool(null);
            }}
          />
        )}
        {activeTool === 'periodic_table' && (
          <PeriodicTablePanel
            isAr={isAr}
            onInsert={(val) => {
              insertAtCursor(val);
              setActiveTool(null);
            }}
          />
        )}
        {activeTool === 'science_facts' && <ScienceFactsPanel isAr={isAr} />}
        {activeTool === 'encyclopedia' && (
          <ScienceEncyclopediaPanel
            isAr={isAr}
            onInsertCalc={(tok) => {
              insertAtCursor(tok);
              setActiveTool(null);
            }}
          />
        )}
        {activeTool === 'matrix' && (
          <MatrixPanel
            isAr={isAr}
            onInsert={(v) => {
              insertAtCursor(v);
              setActiveTool(null);
            }}
          />
        )}
        {activeTool === 'vector' && (
          <VectorPanel
            isAr={isAr}
            angleUnit={prefs.angleUnit}
            onInsert={(v) => {
              insertAtCursor(v);
              setActiveTool(null);
            }}
          />
        )}
        {activeTool === 'stat' && (
          <StatPanel
            isAr={isAr}
            onInsert={(v) => {
              insertAtCursor(v);
              setActiveTool(null);
            }}
          />
        )}
        {activeTool === 'cmplx' && <ComplexPanel isAr={isAr} angleUnit={prefs.angleUnit} />}
        {activeTool === 'distr' && (
          <DistrPanel
            isAr={isAr}
            onInsert={(v) => {
              insertAtCursor(v);
              setActiveTool(null);
            }}
          />
        )}
        {activeTool === 'constants' && (
          <ConstantsPanel
            isAr={isAr}
            onInsert={(v) => {
              insertAtCursor(v);
              setActiveTool(null);
            }}
          />
        )}
        {activeTool === 'si_prefixes' && (
          <SiPrefixesPanel
            isAr={isAr}
            onInsert={(v) => {
              insertAtCursor(v);
              setActiveTool(null);
            }}
          />
        )}
        {activeTool === 'solver' && (
          <SolverPanel
            isAr={isAr}
            angleUnit={prefs.angleUnit}
            initialExpr={expr}
            onInsert={(v) => {
              insertAtCursor(v);
              setActiveTool(null);
            }}
          />
        )}
      </CalculatorToolModal>
    </div>
  );
};
