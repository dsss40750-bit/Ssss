import React, { memo } from 'react';
import type { computeWeeklyStudyReport } from '../../core/plannerLogic.ts';
import type { computeStudyHoursBySubject } from '../../core/focusTimer.ts';
import { getAccessibleSubjectColor } from '../../core/designTokens.ts';
import { SimpleBarChart } from '../../ui/SimpleCharts.tsx';

interface WeeklyReportCardProps {
  isAr: boolean;
  weeklyReport: ReturnType<typeof computeWeeklyStudyReport>;
  studyHoursBySubject: ReturnType<typeof computeStudyHoursBySubject>;
}

const WeeklyReportCardImpl: React.FC<WeeklyReportCardProps> = ({
  isAr,
  weeklyReport,
  studyHoursBySubject,
}) => (
  <section className="smax-surface p-4 space-y-3">
    <div className="flex items-center justify-between gap-2">
      <h2 className="text-sm font-bold text-[var(--smax-text)]">
        {isAr ? 'التقرير الأسبوعي' : 'Weekly Report'}
      </h2>
      <span className="text-[11px] text-[var(--smax-text-muted)] tabular-nums">
        {weeklyReport.windowStartIso.slice(5)} → {weeklyReport.windowEndIso.slice(5)}
      </span>
    </div>

    <div className="grid grid-cols-3 gap-2 text-center">
      <div className="rounded-xl bg-[var(--smax-surface-subtle)] p-2.5">
        <div className="text-base font-bold text-[var(--smax-text)] tabular-nums">
          {weeklyReport.studyHours}
        </div>
        <div className="text-[11px] text-[var(--smax-text-muted)]">
          {isAr ? 'ساعة مذاكرة' : 'Study hrs'}
        </div>
      </div>
      <div className="rounded-xl bg-[var(--smax-surface-subtle)] p-2.5">
        <div className="text-base font-bold text-[var(--smax-text)] tabular-nums">
          {weeklyReport.completedTasksCount}
        </div>
        <div className="text-[11px] text-[var(--smax-text-muted)]">
          {isAr ? 'مهام منجزة' : 'Tasks done'}
        </div>
      </div>
      <div className="rounded-xl bg-[var(--smax-surface-subtle)] p-2.5">
        <div className="text-base font-bold text-[var(--smax-text)] tabular-nums">
          {weeklyReport.reviewedCardsCount}
        </div>
        <div className="text-[11px] text-[var(--smax-text-muted)]">
          {isAr ? 'بطاقات مراجعة' : 'Cards rev.'}
        </div>
      </div>
    </div>

    {studyHoursBySubject.rows.length > 0 && (
      <div className="pt-2.5 border-t border-[var(--smax-border)] space-y-2">
        <p className="text-xs font-semibold text-[var(--smax-text-secondary)]">
          {isAr ? 'ساعات المذاكرة لكل مادة' : 'Study hours by subject'}
        </p>
        <SimpleBarChart
          ariaLabel={isAr ? 'مخطط ساعات المذاكرة لكل مادة' : 'Study hours by subject chart'}
          maxBars={4}
          data={studyHoursBySubject.rows.map((row) => ({
            id: row.subjectId,
            label:
              row.subjectId === '__free__'
                ? isAr
                  ? 'دراسة عامة'
                  : 'General'
                : row.subjectName,
            value: Math.max(0.05, row.weekHours),
            valueLabel: isAr
              ? `اليوم ${row.todayHours} س · الأسبوع ${row.weekHours} س`
              : `Today ${row.todayHours}h · Week ${row.weekHours}h`,
            color: row.color || getAccessibleSubjectColor(row.subjectId || row.subjectName),
          }))}
        />
      </div>
    )}

    {weeklyReport.weakestSubjects.length > 0 && (
      <div className="text-xs text-[var(--smax-text-secondary)] pt-1">
        <span className="font-semibold text-[var(--smax-warning)]">
          {isAr ? 'مواد تحتاج تركيزاً: ' : 'Needs focus: '}
        </span>
        {weeklyReport.weakestSubjects.map((s) => s.name).join(isAr ? '، ' : ', ')}
      </div>
    )}
  </section>
);

export const WeeklyReportCard = memo(WeeklyReportCardImpl);
export default WeeklyReportCard;
