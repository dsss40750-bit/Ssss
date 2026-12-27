import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  FileText,
  Palette,
  Pencil,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { computeTimelineGreenZones, hasValidPlanDates } from '../../core/plannerLogic.ts';
import { CardBackgroundSurface } from './BackgroundPicker.tsx';
import {
  DAY_MS,
  DAY_NAMES_BY_JS_INDEX,
  NONE_BG,
  type CardBackground,
  type StudyPlan,
  type TimelineEvent,
  type TimelineScale,
} from './types.ts';
import {
  computeDaysRemainingLabel,
  formatGregorianFull,
  formatGregorianShort,
  formatHijriFull,
  formatHijriShort,
  parseISODate,
  resolveEventBackground,
  resolvePlanBackground,
} from './utils.ts';

interface TimelineStripProps {
  now: Date;
  scale: TimelineScale;
  onScaleChange: (s: TimelineScale) => void;
  panOffsetMs: number;
  onPanOffsetChange: React.Dispatch<React.SetStateAction<number>>;
  plans: StudyPlan[];
  activePlan: StudyPlan | null;
  activePlanBgValue: CardBackground;
  events: TimelineEvent[];
  selectedEventId: string | null;
  onSelectEventId: (id: string | null) => void;
  onToggleEventCompleted: (id: string) => void;
  onEditEvent: (ev: TimelineEvent) => void;
  onDeleteEventRequest: (ev: TimelineEvent) => void;
  onOpenExamPlan: (ev: TimelineEvent) => void;
  onUpdateActivePlanBg: (bg: CardBackground) => void;
  onOpenCardBgSheet: () => void;
  onOpenCreatePlan: () => void;
  onOpenAiAssistant?: () => void;
  onOpenAiImport?: () => void;
}

export const TimelineStrip: React.FC<TimelineStripProps> = React.memo(({
  now,
  scale,
  onScaleChange,
  panOffsetMs,
  onPanOffsetChange,
  plans,
  activePlan,
  activePlanBgValue,
  events,
  selectedEventId,
  onSelectEventId,
  onToggleEventCompleted,
  onEditEvent,
  onDeleteEventRequest,
  onOpenExamPlan,
  onUpdateActivePlanBg,
  onOpenCardBgSheet,
  onOpenCreatePlan,
  onOpenAiAssistant,
  onOpenAiImport,
}) => {
  const [isPanning, setIsPanning] = useState(false);
  const timelineTrackRef = useRef<HTMLDivElement | null>(null);
  const timelineDragRef = useRef<{
    pointerId: number;
    startX: number;
    startPanMs: number;
    spanMs: number;
    moved: boolean;
  } | null>(null);

  const timelineData = useMemo(() => {
    let baseStart = new Date(now);
    let baseEnd = new Date(now);

    if (scale === 'day') {
      baseStart.setHours(0, 0, 0, 0);
      baseEnd.setHours(23, 59, 59, 999);
    } else if (scale === 'week') {
      const diffToSat = (now.getDay() + 1) % 7;
      baseStart.setDate(now.getDate() - diffToSat);
      baseStart.setHours(0, 0, 0, 0);
      baseEnd = new Date(baseStart);
      baseEnd.setDate(baseStart.getDate() + 6);
      baseEnd.setHours(23, 59, 59, 999);
    } else if (scale === 'month') {
      baseStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0);
      baseEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);
    } else if (hasValidPlanDates(activePlan)) {
      baseStart = parseISODate(activePlan.startDate);
      baseStart.setHours(0, 0, 0, 0);
      baseEnd = parseISODate(activePlan.endDate);
      baseEnd.setHours(23, 59, 59, 999);
    } else {
      baseStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0);
      baseEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);
    }

    const totalSpan = Math.max(baseEnd.getTime() - baseStart.getTime(), DAY_MS);
    const rangeStart = new Date(baseStart.getTime() + panOffsetMs);
    const rangeEnd = new Date(rangeStart.getTime() + totalSpan);

    const getRawPct = (ms: number) => ((ms - rangeStart.getTime()) / totalSpan) * 100;
    const getPct = (dateObj: Date) => Math.max(0, Math.min(100, getRawPct(dateObj.getTime())));

    const ticks: { pct: number; hijri: string; gregorian: string }[] = [];
    if (scale === 'day') {
      const cursor = new Date(rangeStart);
      cursor.setMinutes(0, 0, 0);
      const rem = cursor.getHours() % 6;
      if (rem !== 0) cursor.setHours(cursor.getHours() + (6 - rem));
      if (cursor < rangeStart) cursor.setHours(cursor.getHours() + 6);
      let guard = 0;
      while (cursor <= rangeEnd && guard < 12) {
        const h = cursor.getHours();
        const pct = getRawPct(cursor.getTime());
        if (pct >= -1 && pct <= 101) {
          ticks.push({
            pct: Math.max(0, Math.min(100, pct)),
            hijri: h === 0 ? formatHijriShort(cursor) : `${h}:00`,
            gregorian: h === 0 ? formatGregorianShort(cursor) : `${h}:00`,
          });
        }
        cursor.setHours(cursor.getHours() + 6);
        guard++;
      }
    } else if (scale === 'week') {
      const cursor = new Date(rangeStart);
      cursor.setHours(0, 0, 0, 0);
      if (cursor < rangeStart) cursor.setDate(cursor.getDate() + 1);
      let guard = 0;
      while (cursor <= rangeEnd && guard < 12) {
        const pct = getRawPct(cursor.getTime());
        if (pct >= -1 && pct <= 101) {
          ticks.push({
            pct: Math.max(0, Math.min(100, pct)),
            hijri: formatHijriShort(cursor),
            gregorian: formatGregorianShort(cursor),
          });
        }
        cursor.setDate(cursor.getDate() + 1);
        guard++;
      }
    } else if (scale === 'month') {
      const cursor = new Date(rangeStart.getFullYear(), rangeStart.getMonth(), 1, 0, 0, 0);
      let guard = 0;
      while (cursor <= rangeEnd && guard < 16) {
        const pct = getRawPct(cursor.getTime());
        if (pct >= 0 && pct <= 100) {
          ticks.push({
            pct,
            hijri: formatHijriShort(cursor),
            gregorian: formatGregorianShort(cursor),
          });
        }
        cursor.setDate(cursor.getDate() + 7);
        guard++;
      }
      if (ticks.length < 3) {
        ticks.length = 0;
        for (let i = 0; i <= 4; i++) {
          const d = new Date(rangeStart.getTime() + (totalSpan * i) / 4);
          ticks.push({
            pct: (i / 4) * 100,
            hijri: formatHijriShort(d),
            gregorian: formatGregorianShort(d),
          });
        }
      }
    } else {
      for (let i = 0; i <= 4; i++) {
        const d = new Date(rangeStart.getTime() + (totalSpan * i) / 4);
        ticks.push({
          pct: (i / 4) * 100,
          hijri: formatHijriShort(d),
          gregorian: formatGregorianShort(d),
        });
      }
    }

    const nowRawPct = getRawPct(now.getTime());
    const nowVisible = nowRawPct >= 0 && nowRawPct <= 100;
    const progressPct = Math.max(0, Math.min(100, nowRawPct));

    const greenZones = computeTimelineGreenZones(activePlan, rangeStart, rangeEnd, totalSpan);

    const planBgZones = plans
      .map((p) => {
        const bg = resolvePlanBackground(p);
        if (!bg) return null;
        const s = parseISODate(p.startDate);
        s.setHours(0, 0, 0, 0);
        const e = parseISODate(p.endDate);
        e.setHours(23, 59, 59, 999);
        if (e < rangeStart || s > rangeEnd) return null;
        const sPct = getPct(s);
        const ePct = getPct(e);
        const widthPct = ePct - sPct;
        if (widthPct <= 0.2) return null;
        return {
          id: `plan-bg-${p.id}`,
          bg,
          startPct: sPct,
          widthPct,
        };
      })
      .filter(Boolean) as { id: string; bg: CardBackground; startPct: number; widthPct: number }[];

    const eventBgZones = events
      .map((ev) => {
        const bg = resolveEventBackground(ev);
        if (!bg) return null;
        const s = parseISODate(ev.startDate);
        s.setHours(0, 0, 0, 0);
        const e = parseISODate(ev.endDate || ev.startDate);
        e.setHours(23, 59, 59, 999);
        if (e < rangeStart || s > rangeEnd) return null;
        const sPct = getPct(s);
        const ePct = getPct(e);
        const rawW = ePct - sPct;
        const widthPct = Math.max(rawW, 3.5);
        const clampedStart = Math.min(sPct, Math.max(0, 100 - widthPct));
        return {
          id: `ev-bg-${ev.id}`,
          eventId: ev.id,
          bg,
          startPct: clampedStart,
          widthPct,
          isSelected: ev.id === selectedEventId,
        };
      })
      .filter(Boolean) as {
      id: string;
      eventId: string;
      bg: CardBackground;
      startPct: number;
      widthPct: number;
      isSelected: boolean;
    }[];

    const pointEvents = events
      .filter(
        (ev) =>
          ev.type === 'exam' ||
          ev.type === 'assignment' ||
          ev.type === 'occasion' ||
          ev.type === 'activity' ||
          Boolean(resolveEventBackground(ev))
      )
      .map((ev) => {
        const d = parseISODate(ev.startDate);
        d.setHours(12, 0, 0, 0);
        if (d < rangeStart || d > rangeEnd) return null;
        return { ...ev, pct: getPct(d) };
      })
      .filter(Boolean) as (TimelineEvent & { pct: number })[];

    return {
      totalSpan,
      rangeStart,
      rangeEnd,
      ticks,
      nowVisible,
      progressPct,
      greenZones,
      planBgZones,
      eventBgZones,
      pointEvents,
    };
  }, [scale, now, panOffsetMs, plans, activePlan, events, selectedEventId]);

  const stepTimelineBy = (dir: -1 | 1) => {
    const stepMs =
      scale === 'day'
        ? DAY_MS
        : scale === 'week'
          ? 7 * DAY_MS
          : scale === 'month'
            ? 30 * DAY_MS
            : Math.max(timelineData.totalSpan * 0.5, 7 * DAY_MS);
    onPanOffsetChange((prev) => prev + dir * stepMs);
  };

  const handleTimelinePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('button')) return;
    timelineDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startPanMs: panOffsetMs,
      spanMs: timelineData.totalSpan,
      moved: false,
    };
  };

  const handleTimelinePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = timelineDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    if (!drag.moved && Math.abs(dx) < 6) return;
    if (!drag.moved) {
      drag.moved = true;
      setIsPanning(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore pointer capture fallback
      }
    }
    const width = timelineTrackRef.current?.clientWidth || 300;
    const deltaMs = (dx / Math.max(width, 120)) * drag.spanMs;
    onPanOffsetChange(drag.startPanMs + deltaMs);
  };

  const handleTimelinePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = timelineDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (drag.moved) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore release fallback
      }
    }
    timelineDragRef.current = null;
    setIsPanning(false);
  };

  const selectedEvent = events.find((e) => e.id === selectedEventId) || null;
  const centerDisplayDate = useMemo(
    () => new Date(now.getTime() + panOffsetMs),
    [now, panOffsetMs]
  );

  return (
    <div className="relative overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 shadow-sm">
      <div className="flex items-center justify-between gap-1 mb-2 flex-wrap">
        <div
          role="tablist"
          aria-label="نطاق المخطط الزمني"
          className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5"
        >
          {(
            [
              { id: 'day', label: 'يوم' },
              { id: 'week', label: 'أسبوع' },
              { id: 'month', label: 'شهر' },
              { id: 'semester', label: 'فصل' },
            ] as { id: TimelineScale; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={scale === tab.id}
              onClick={() => {
                onScaleChange(tab.id);
                onPanOffsetChange(0);
              }}
              className={`min-h-8 px-2.5 py-0.5 rounded-md text-[11px] font-medium transition cursor-pointer ${
                scale === tab.id
                  ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1">
          {panOffsetMs !== 0 && (
            <button
              type="button"
              onClick={() => onPanOffsetChange(0)}
              className="min-h-8 px-2 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-300 text-[10px] font-bold inline-flex items-center gap-1 active:scale-95 transition cursor-pointer"
              title="العودة للحظة الحالية"
              aria-label="العودة للحظة الحالية"
            >
              <RotateCcw className="w-3 h-3" />
              <span>الآن</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => stepTimelineBy(-1)}
            className="w-11 h-11 sm:w-8 sm:h-8 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 active:scale-90 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            aria-label="الفترة السابقة"
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => stepTimelineBy(1)}
            className="w-11 h-11 sm:w-8 sm:h-8 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 active:scale-90 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            aria-label="الفترة التالية"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>

          {activePlan && activePlanBgValue.kind !== 'none' && (
            <button
              type="button"
              onClick={() => onUpdateActivePlanBg(NONE_BG)}
              className="w-11 h-11 sm:w-8 sm:h-8 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500 hover:text-rose-500 active:scale-95 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              aria-label="إزالة خلفية الخطة"
              title="إزالة الخلفية"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}

          {activePlan && (
            <button
              type="button"
              onClick={onOpenCardBgSheet}
              className={`w-11 h-11 sm:w-8 sm:h-8 rounded-lg border flex items-center justify-center active:scale-95 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                activePlanBgValue.kind !== 'none'
                  ? 'bg-blue-50 dark:bg-blue-950/80 border-blue-200 dark:border-blue-800 text-blue-600 dark:text-blue-400'
                  : 'bg-slate-100 dark:bg-slate-800 border-transparent text-slate-600 dark:text-slate-300'
              }`}
              aria-label="تغيير خلفية الخطة"
              title="تغيير الخلفية"
            >
              <Palette className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <div
        ref={timelineTrackRef}
        onPointerDown={handleTimelinePointerDown}
        onPointerMove={handleTimelinePointerMove}
        onPointerUp={handleTimelinePointerUp}
        onPointerCancel={handleTimelinePointerUp}
        className={`relative h-[144px] w-full px-3 rounded-xl overflow-hidden touch-pan-y ${
          isPanning ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        {scale === 'semester' && !activePlan ? (
          <div
            data-testid="semester-empty-timeline"
            className="h-full w-full flex flex-col items-center justify-center text-center gap-2 px-3 bg-slate-50/70 dark:bg-slate-800/35 rounded-xl border border-dashed border-slate-200 dark:border-slate-700"
          >
            <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
              لا توجد خطة فصلية محفوظة بعد
            </p>
            <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
              حدّد بداية ونهاية الفصل عبر المساعد الذكي أو أضف خطة يدوياً لعرض المخطط الفصلي
            </p>
            <div className="flex items-center gap-2">
              {(onOpenAiAssistant || onOpenAiImport) && (
                <button
                  type="button"
                  onClick={() => {
                    if (onOpenAiAssistant) onOpenAiAssistant();
                    else if (onOpenAiImport) onOpenAiImport();
                  }}
                  className="min-h-8 px-2.5 rounded-lg bg-blue-600 text-white text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>المساعد الذكي</span>
                </button>
              )}
              <button
                type="button"
                onClick={onOpenCreatePlan}
                className="min-h-8 px-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-[10.5px] font-bold cursor-pointer"
              >
                + خطة جديدة
              </button>
            </div>
          </div>
        ) : (
          <>
            {timelineData.planBgZones.map((zone) => (
              <div
                key={zone.id}
                style={{ right: `${zone.startPct}%`, width: `${zone.widthPct}%` }}
                className="absolute top-0 bottom-0 overflow-hidden pointer-events-none"
              >
                <CardBackgroundSurface bg={zone.bg} />
              </div>
            ))}

            {timelineData.eventBgZones.map((zone) => (
              <div
                key={zone.id}
                style={{ right: `${zone.startPct}%`, width: `${zone.widthPct}%` }}
                className={`absolute top-0 bottom-0 overflow-hidden pointer-events-none transition-opacity ${
                  zone.isSelected ? 'ring-1 ring-inset ring-blue-500/40' : ''
                }`}
              >
                <CardBackgroundSurface bg={zone.bg} />
              </div>
            ))}

            {timelineData.ticks.map((tick, idx) => (
              <div
                key={idx}
                style={{ right: `${tick.pct}%` }}
                className="absolute top-0 bottom-0 translate-x-1/2 flex flex-col items-center justify-between pointer-events-none z-10"
              >
                <span className="text-[9px] font-semibold text-emerald-700 dark:text-emerald-300 whitespace-nowrap bg-white/85 dark:bg-slate-900/85 backdrop-blur-[2px] px-1 rounded tabular-nums">
                  {tick.hijri}
                </span>
                <div className="w-[1px] flex-1 bg-slate-300/75 dark:bg-slate-600/75 my-0.5" />
                <span className="text-[9px] font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap bg-white/85 dark:bg-slate-900/85 backdrop-blur-[2px] px-1 rounded tabular-nums">
                  {tick.gregorian}
                </span>
              </div>
            ))}

            <div className="absolute left-3 right-3 top-1/2 -translate-y-1/2 h-2.5 rounded-full bg-slate-200/90 dark:bg-slate-800/90 overflow-visible z-10">
              <div
                style={{ width: `${timelineData.progressPct}%` }}
                className="absolute right-0 top-0 bottom-0 rounded-full bg-blue-500/85"
              />

              {timelineData.greenZones.map((gz, i) => (
                <div
                  key={i}
                  data-testid="timeline-green-zone"
                  style={{ right: `${gz.startPct}%`, width: `${gz.widthPct}%` }}
                  className="absolute top-0 bottom-0 bg-emerald-500 rounded opacity-90"
                />
              ))}

              {timelineData.nowVisible && (
                <div
                  style={{ right: `${timelineData.progressPct}%` }}
                  className="absolute top-1/2 -translate-y-1/2 translate-x-1/2 w-3 h-3 rounded-full bg-blue-600 ring-2 ring-white dark:ring-slate-900 z-10"
                />
              )}

              {timelineData.pointEvents.map((ev) => {
                const customColor = ev.customBg?.color;
                const defaultBgClass =
                  ev.type === 'exam'
                    ? 'bg-rose-600 text-white'
                    : ev.type === 'occasion' || ev.type === 'activity'
                      ? ev.bgStyle === 'holiday'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-violet-600 text-white'
                      : ev.completed
                        ? 'bg-emerald-600 text-white'
                        : 'bg-amber-500 text-white';
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => onSelectEventId(ev.id === selectedEventId ? null : ev.id)}
                    style={{
                      right: `${ev.pct}%`,
                      ...(customColor && ev.type !== 'exam' ? { backgroundColor: customColor } : {}),
                    }}
                    className={`absolute top-1/2 -translate-y-1/2 translate-x-1/2 w-[18px] h-[18px] rounded-full flex items-center justify-center shadow-sm z-20 transition active:scale-110 cursor-pointer ${defaultBgClass}`}
                    aria-label={ev.title}
                  >
                    {ev.type === 'exam' ? (
                      <FileText className="w-2.5 h-2.5" />
                    ) : ev.type === 'occasion' || ev.type === 'activity' ? (
                      <Sparkles className="w-2.5 h-2.5" />
                    ) : (
                      <Check className="w-2.5 h-2.5" />
                    )}
                  </button>
                );
              })}
            </div>
          </>
        )}

        {selectedEvent && (
          <div className="absolute left-3 right-3 bottom-4 z-30 rounded-xl bg-slate-900/95 text-white px-2.5 py-2 shadow-lg space-y-1 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 truncate min-w-0">
                <span className="font-bold truncate">{selectedEvent.title}</span>
                {selectedEvent.subjectName && (
                  <span className="text-slate-300 truncate">• {selectedEvent.subjectName}</span>
                )}
                <span className="text-slate-400 shrink-0 tabular-nums">({selectedEvent.startDate})</span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {(selectedEvent.type === 'assignment' || selectedEvent.type === 'activity') && (
                  <button
                    type="button"
                    onClick={() => onToggleEventCompleted(selectedEvent.id)}
                    className="px-2 py-0.5 rounded bg-emerald-600 text-[10px] font-medium cursor-pointer"
                  >
                    {selectedEvent.completed ? 'مسلّم' : 'تسليم'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onEditEvent(selectedEvent)}
                  className="min-w-10 min-h-10 sm:min-w-8 sm:min-h-8 flex items-center justify-center rounded text-sky-300 hover:text-sky-200 cursor-pointer"
                  aria-label="تعديل الحدث"
                >
                  <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteEventRequest(selectedEvent)}
                  className="min-w-10 min-h-10 sm:min-w-8 sm:min-h-8 flex items-center justify-center rounded text-rose-400 cursor-pointer"
                  aria-label="حذف الحدث"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onSelectEventId(null)}
                  className="min-w-10 min-h-10 sm:min-w-8 sm:min-h-8 flex items-center justify-center rounded text-slate-400 cursor-pointer"
                  aria-label="إغلاق تفاصيل الحدث"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-slate-300">
              {selectedEvent.type === 'exam' && (
                <>
                  <span className="px-1.5 py-0.5 rounded bg-rose-500/25 text-rose-200 font-semibold">
                    {computeDaysRemainingLabel(selectedEvent.startDate, now)}
                  </span>
                  {selectedEvent.examTime && <span dir="ltr" className="tabular-nums">{selectedEvent.examTime}</span>}
                  {selectedEvent.difficulty && (
                    <span>
                      الصعوبة:{' '}
                      {selectedEvent.difficulty === 'easy'
                        ? 'سهل'
                        : selectedEvent.difficulty === 'hard'
                          ? 'صعب'
                          : 'متوسط'}
                    </span>
                  )}
                  {selectedEvent.notes && <span className="truncate">• {selectedEvent.notes}</span>}
                  <button
                    type="button"
                    onClick={() => onOpenExamPlan(selectedEvent)}
                    className="ms-auto min-h-8 px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>ابنِ لي خطة مراجعة لهذا الاختبار</span>
                  </button>
                </>
              )}
              {(selectedEvent.type === 'assignment' || selectedEvent.type === 'activity') && (
                <>
                  {selectedEvent.scheduledTime && (
                    <span dir="ltr" className="tabular-nums">{selectedEvent.scheduledTime}</span>
                  )}
                  {selectedEvent.estimatedMinutes && (
                    <span className="tabular-nums">{selectedEvent.estimatedMinutes} دقيقة</span>
                  )}
                  {selectedEvent.priority && (
                    <span>
                      الأولوية:{' '}
                      {selectedEvent.priority === 'high'
                        ? 'عالية'
                        : selectedEvent.priority === 'low'
                          ? 'منخفضة'
                          : 'متوسطة'}
                    </span>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="mt-1.5 pt-1.5 border-t border-slate-100 dark:border-slate-800 grid grid-cols-3 items-center text-[11px]">
        <div className="text-right font-semibold text-emerald-700 dark:text-emerald-300 truncate">
          {formatHijriFull(centerDisplayDate)}
        </div>
        <div className="text-center font-bold text-xs text-slate-900 dark:text-white">
          {DAY_NAMES_BY_JS_INDEX[centerDisplayDate.getDay()]}
        </div>
        <div className="text-left font-medium text-slate-600 dark:text-slate-300 truncate">
          {formatGregorianFull(centerDisplayDate)}
        </div>
      </div>
    </div>
  );
});
