import React from 'react';
import {
  Activity,
  ArrowLeftRight,
  Atom,
  Banknote,
  BookOpen,
  FlaskConical,
  HelpCircle,
  History,
  Home,
  NotebookPen,
  Palette,
  Settings,
  Sigma,
  Sparkles,
  Table2,
  Target,
  Variable,
  X,
} from 'lucide-react';
import type { CalcTheme, KeypadMode } from './calculatorThemes.ts';

export type CalcToolView =
  | 'history'
  | 'variables'
  | 'themes'
  | 'settings'
  | 'guide'
  | 'graphing'
  | 'notebook'
  | 'units'
  | 'currency'
  | 'math_formulas'
  | 'physics_formulas'
  | 'chem_equations'
  | 'chem_data'
  | 'periodic_table'
  | 'science_facts'
  | 'encyclopedia'
  | 'matrix'
  | 'vector'
  | 'stat'
  | 'cmplx'
  | 'distr'
  | 'constants'
  | 'si_prefixes'
  | 'calc_prompt'
  | 'solver'
  | 'help_func'
  | 'pin_pdf';

interface CalculatorDrawerProps {
  open: boolean;
  onClose: () => void;
  onGoHome?: () => void;
  theme: CalcTheme;
  isAr: boolean;
  keypadMode: KeypadMode;
  onChangeKeypadMode: (mode: KeypadMode) => void;
  onSelectTool: (tool: CalcToolView) => void;
}

export const CalculatorDrawer: React.FC<CalculatorDrawerProps> = ({
  open,
  onClose,
  onGoHome,
  theme,
  isAr,
  keypadMode,
  onChangeKeypadMode,
  onSelectTool,
}) => {
  if (!open) return null;

  const pick = (tool: CalcToolView) => {
    onSelectTool(tool);
    onClose();
  };

  const rowCls =
    'w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors hover:bg-white/10 active:bg-white/15 cursor-pointer';

  return (
    <div className="fixed inset-0 z-[80] flex justify-end" dir={isAr ? 'rtl' : 'ltr'}>
      <div className="fixed inset-0 bg-black/55 backdrop-blur-[1px]" onClick={onClose} />
      <aside
        data-floating-card="true"
        className={`relative z-10 w-[86%] max-w-[330px] h-full overflow-y-auto p-3.5 space-y-3 shadow-2xl border-s border-white/10 ${theme.drawerBg} ${theme.drawerText}`}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-1 pb-1">
          <span className="text-sm font-bold">{isAr ? 'أدوات الحاسبة' : 'Calculator Tools'}</span>
          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? 'إغلاق القائمة' : 'Close menu'}
            className="w-8 h-8 rounded-lg inline-flex items-center justify-center hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {onGoHome && (
          <button
            type="button"
            onClick={() => {
              onClose();
              onGoHome();
            }}
            className={`w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-2xl active:scale-[0.98] text-sm font-bold shadow cursor-pointer transition-all ${theme.accentPillBg} ${theme.accentPillText}`}
          >
            <Home className="w-4 h-4 shrink-0" />
            <span>{isAr ? 'العودة إلى الرئيسية' : 'Back to Home'}</span>
          </button>
        )}

        {/* Group 1: Core & Appearance + Keypad Mode (matches Screenshot 1) */}
        <div className={`rounded-2xl p-1.5 space-y-0.5 ${theme.drawerCardBg}`}>
          <button type="button" onClick={() => pick('history')} className={rowCls}>
            <History className="w-5 h-5 shrink-0 opacity-85" />
            <span className="flex-1 text-start">{isAr ? 'سجل الحاسبة' : 'History'}</span>
          </button>
          <button type="button" onClick={() => pick('variables')} className={rowCls}>
            <Variable className="w-5 h-5 shrink-0 opacity-85" />
            <span className="flex-1 text-start">{isAr ? 'قيمة المتغير' : 'Variables'}</span>
          </button>
          <button type="button" onClick={() => pick('themes')} className={rowCls}>
            <Palette className="w-5 h-5 shrink-0 opacity-85" />
            <span className="flex-1 text-start">{isAr ? 'مظهر الآلة الحاسبة' : 'Appearance'}</span>
          </button>
          <button type="button" onClick={() => pick('settings')} className={rowCls}>
            <Settings className="w-5 h-5 shrink-0 opacity-85" />
            <span className="flex-1 text-start">{isAr ? 'الإعدادات' : 'Settings'}</span>
          </button>
          <button type="button" onClick={() => pick('guide')} className={rowCls}>
            <HelpCircle className="w-5 h-5 shrink-0 opacity-85" />
            <span className="flex-1 text-start">{isAr ? 'دليل التطبيق' : 'Guide'}</span>
          </button>

          {/* Segmented toggle: Full vs Pocket keypad */}
          <div className="p-1.5 pt-2">
            <div className="grid grid-cols-2 rounded-full bg-black/25 p-1 gap-1">
              <button
                type="button"
                onClick={() => onChangeKeypadMode('full')}
                className={`py-2 px-2 rounded-full text-xs font-bold transition-all cursor-pointer ${
                  keypadMode === 'full'
                    ? `${theme.accentPillBg} ${theme.accentPillText} shadow`
                    : `${theme.drawerMuted} hover:opacity-90`
                }`}
              >
                {isAr ? 'لوحة مفاتيح كاملة' : 'Full Keypad'}
              </button>
              <button
                type="button"
                onClick={() => onChangeKeypadMode('pocket')}
                className={`py-2 px-2 rounded-full text-xs font-bold transition-all cursor-pointer ${
                  keypadMode === 'pocket'
                    ? `${theme.accentPillBg} ${theme.accentPillText} shadow`
                    : `${theme.drawerMuted} hover:opacity-90`
                }`}
              >
                {isAr ? 'لوحة مفاتيح الجيب' : 'Pocket Keypad'}
              </button>
            </div>
          </div>
        </div>

        {/* Group 2: Tools */}
        <div className={`rounded-2xl p-1.5 space-y-0.5 ${theme.drawerCardBg}`}>
          <button type="button" onClick={() => pick('graphing')} className={rowCls}>
            <Activity className="w-5 h-5 shrink-0 opacity-85" />
            <span className="flex-1 text-start">{isAr ? 'رسم بياني' : 'Graphing'}</span>
          </button>
          <button type="button" onClick={() => pick('notebook')} className={rowCls}>
            <NotebookPen className="w-5 h-5 shrink-0 opacity-85" />
            <span className="flex-1 text-start">{isAr ? 'الدفتر والبرمجة' : 'Notebook & Scripts'}</span>
          </button>
          <button type="button" onClick={() => pick('units')} className={rowCls}>
            <ArrowLeftRight className="w-5 h-5 shrink-0 opacity-85" />
            <span className="flex-1 text-start">{isAr ? 'محول الوحدات' : 'Unit Converter'}</span>
          </button>
          <button type="button" onClick={() => pick('currency')} className={rowCls}>
            <Banknote className="w-5 h-5 shrink-0 opacity-85" />
            <span className="flex-1 text-start">{isAr ? 'محول العملات' : 'Currency Converter'}</span>
          </button>
        </div>

        {/* Group 3: Reference Library */}
        <div className={`rounded-2xl p-1.5 space-y-0.5 ${theme.drawerCardBg}`}>
          <button type="button" onClick={() => pick('encyclopedia')} className={rowCls}>
            <BookOpen className="w-5 h-5 shrink-0 text-sky-400" />
            <span className="flex-1 text-start font-bold">
              {isAr ? 'موسوعة مجلدات العلوم (6 مجلدات)' : 'Science Encyclopedia (6 Volumes)'}
            </span>
          </button>
          <button type="button" onClick={() => pick('math_formulas')} className={rowCls}>
            <Sigma className="w-5 h-5 shrink-0 opacity-85" />
            <span className="flex-1 text-start">{isAr ? 'صيغ الرياضيات' : 'Math Formulas'}</span>
          </button>
          <button type="button" onClick={() => pick('physics_formulas')} className={rowCls}>
            <Atom className="w-5 h-5 shrink-0 opacity-85" />
            <span className="flex-1 text-start">{isAr ? 'الصيغ الفيزيائية' : 'Physics Formulas'}</span>
          </button>
          <button type="button" onClick={() => pick('chem_equations')} className={rowCls}>
            <FlaskConical className="w-5 h-5 shrink-0 opacity-85" />
            <span className="flex-1 text-start">{isAr ? 'معادلات الكيمياء' : 'Chemistry Equations'}</span>
          </button>
          <button type="button" onClick={() => pick('chem_data')} className={rowCls}>
            <Target className="w-5 h-5 shrink-0 opacity-85" />
            <span className="flex-1 text-start">{isAr ? 'بيانات المواد الكيميائية' : 'Chemical Data'}</span>
          </button>
          <button type="button" onClick={() => pick('periodic_table')} className={rowCls}>
            <Table2 className="w-5 h-5 shrink-0 opacity-85" />
            <span className="flex-1 text-start">{isAr ? 'الجدول الدوري التفاعلي' : 'Periodic Table'}</span>
          </button>
          <button type="button" onClick={() => pick('science_facts')} className={rowCls}>
            <Sparkles className="w-5 h-5 shrink-0 opacity-85" />
            <span className="flex-1 text-start">{isAr ? 'موسوعة الحقائق العلمية' : 'Science Facts'}</span>
          </button>
        </div>
      </aside>
    </div>
  );
};
