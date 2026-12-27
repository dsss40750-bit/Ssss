import { computeHijriTabularFallback } from '../../core/planClock.ts';
import {
  loadUnifiedPlannerState,
  migrateLegacyPlannerToLocalDb,
  saveUnifiedPlannerState,
} from '../../core/plannerDb.ts';
import { DAY_MS, type CardBackground, type StudyPlan, type TimelineEvent } from './types.ts';

export async function savePlannerToUnifiedDb(
  data: {
    plans: StudyPlan[];
    activePlanId: string;
    events: TimelineEvent[];
  },
  semesterId?: string | null
): Promise<boolean> {
  try {
    await saveUnifiedPlannerState(data, semesterId ?? null);
    return true;
  } catch {
    return false;
  }
}

export async function loadPlannerFromUnifiedDb(semesterId?: string | null): Promise<{
  plans: StudyPlan[];
  activePlanId: string;
  events: TimelineEvent[];
} | null> {
  try {
    await migrateLegacyPlannerToLocalDb(semesterId ?? null);
    const state = await loadUnifiedPlannerState();
    return state as {
      plans: StudyPlan[];
      activePlanId: string;
      events: TimelineEvent[];
    };
  } catch {
    return null;
  }
}

export function formatHijriShort(date: Date): string {
  const locales = ['ar-SA-u-ca-islamic-umalqura', 'ar-SA-u-ca-islamic'];
  for (const loc of locales) {
    try {
      const formatted = new Intl.DateTimeFormat(loc, {
        day: 'numeric',
        month: 'short',
      }).format(date);
      if (formatted && formatted.trim()) return formatted;
    } catch {
      // try next locale
    }
  }
  return computeHijriTabularFallback(toISODate(date), true).shortLabel;
}

export function formatHijriFull(date: Date): string {
  const locales = ['ar-SA-u-ca-islamic-umalqura', 'ar-SA-u-ca-islamic'];
  for (const loc of locales) {
    try {
      const formatted = new Intl.DateTimeFormat(loc, {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(date);
      if (formatted && formatted.trim()) return formatted;
    } catch {
      // try next locale
    }
  }
  return computeHijriTabularFallback(toISODate(date), true).fullLabel;
}

export function formatGregorianShort(date: Date): string {
  try {
    return new Intl.DateTimeFormat('ar-EG', {
      day: 'numeric',
      month: 'numeric',
    }).format(date);
  } catch {
    return `${date.getDate()}/${date.getMonth() + 1}`;
  }
}

export function formatGregorianFull(date: Date): string {
  try {
    return new Intl.DateTimeFormat('ar-EG', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(date);
  } catch {
    return date.toLocaleDateString('ar');
  }
}

export function toISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseISODate(str: string): Date {
  const [y, m, d] = str.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function compressStudioImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read_error'));
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : '';
      if (!src) {
        reject(new Error('empty_image'));
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(src);
      img.onload = () => {
        const maxDim = 960;
        let w = img.width || maxDim;
        let h = img.height || maxDim;
        if (w > maxDim || h > maxDim) {
          const ratio = Math.min(maxDim / w, maxDim / h);
          w = Math.round(w * ratio);
          h = Math.round(h * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(src);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        try {
          resolve(canvas.toDataURL('image/jpeg', 0.8));
        } catch {
          resolve(src);
        }
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}

export function resolveEventBackground(ev: TimelineEvent): CardBackground | null {
  if (ev.customBg && ev.customBg.kind !== 'none') return ev.customBg;
  if (ev.bgStyle === 'ramadan') {
    return { kind: 'pattern', patternId: 'crescent', color: '#d97706' };
  }
  if (ev.bgStyle === 'exams') {
    return { kind: 'pattern', patternId: 'graduation', color: '#e11d48' };
  }
  if (ev.bgStyle === 'holiday') {
    return { kind: 'pattern', patternId: 'waves', color: '#059669' };
  }
  return null;
}

export function resolvePlanBackground(plan: StudyPlan): CardBackground | null {
  if (plan.customBg && plan.customBg.kind !== 'none') return plan.customBg;
  if (plan.theme === 'emerald') {
    return { kind: 'gradient', gradientId: 'emerald-soft', color: '#059669' };
  }
  if (plan.theme === 'indigo') {
    return { kind: 'gradient', gradientId: 'indigo-soft', color: '#4f46e5' };
  }
  if (plan.theme === 'amber') {
    return { kind: 'gradient', gradientId: 'amber-soft', color: '#d97706' };
  }
  return null;
}

export function computeDaysRemainingLabel(isoDate: string, now: Date = new Date()): string {
  if (!isoDate) return '';
  const target = parseISODate(isoDate);
  target.setHours(0, 0, 0, 0);
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const diffDays = Math.round((target.getTime() - today.getTime()) / DAY_MS);
  if (diffDays === 0) return 'اليوم';
  if (diffDays === 1) return 'غداً';
  if (diffDays > 1) return `متبقٍ ${diffDays} يوم`;
  return `مضى ${Math.abs(diffDays)} يوم`;
}
