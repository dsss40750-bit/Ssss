import React from 'react';

export const WorkspaceBootSkeleton: React.FC = () => {
  return (
    <div
      aria-busy="true"
      aria-label="Loading workspace"
      className="min-h-screen bg-[#F7F9FC] dark:bg-slate-950 flex flex-col"
    >
      <div className="h-16 pt-safe border-b border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 sm:px-6 flex items-center justify-between">
        <div className="h-6 w-28 rounded-lg bg-slate-200 dark:bg-slate-800 animate-pulse" />
        <div className="h-10 w-24 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
      </div>

      <div className="max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 space-y-5 flex-1">
        <div className="h-12 w-full rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 animate-pulse" />
        <div className="h-11 w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 animate-pulse" />

        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="h-5 w-44 rounded-lg bg-slate-200 dark:bg-slate-800 animate-pulse" />
            <div className="h-5 w-16 rounded-lg bg-slate-200 dark:bg-slate-800 animate-pulse" />
          </div>
          <div className="h-2.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 animate-pulse" />
          <div className="flex gap-3 pt-1">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-16 flex-1 rounded-xl bg-slate-100 dark:bg-slate-800/70 animate-pulse"
              />
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {[1, 2].map((i) => (
            <div
              key={i}
              className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
            >
              <div className="h-4 w-32 rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
              <div className="h-6 w-3/4 rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
              <div className="h-10 w-36 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export const ReaderPageSkeleton: React.FC = () => {
  return (
    <div
      aria-busy="true"
      className="w-full max-w-3xl mx-auto rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-10 space-y-5 shadow-sm"
    >
      <div className="h-6 w-2/3 rounded-lg bg-slate-200 dark:bg-slate-800 animate-pulse" />
      <div className="h-4 w-1/3 rounded bg-slate-100 dark:bg-slate-800/70 animate-pulse" />
      <div className="space-y-3 pt-4">
        <div className="h-3.5 w-full rounded bg-slate-200/80 dark:bg-slate-800 animate-pulse" />
        <div className="h-3.5 w-11/12 rounded bg-slate-200/80 dark:bg-slate-800 animate-pulse" />
        <div className="h-3.5 w-10/12 rounded bg-slate-200/80 dark:bg-slate-800 animate-pulse" />
        <div className="h-3.5 w-full rounded bg-slate-200/80 dark:bg-slate-800 animate-pulse" />
      </div>
      <div className="h-44 w-full rounded-xl bg-slate-100 dark:bg-slate-800/60 animate-pulse" />
      <div className="space-y-3">
        <div className="h-3.5 w-full rounded bg-slate-200/80 dark:bg-slate-800 animate-pulse" />
        <div className="h-3.5 w-9/12 rounded bg-slate-200/80 dark:bg-slate-800 animate-pulse" />
        <div className="h-3.5 w-11/12 rounded bg-slate-200/80 dark:bg-slate-800 animate-pulse" />
      </div>
    </div>
  );
};

export const ScheduleExtractSkeleton: React.FC<{ isAr?: boolean }> = ({ isAr = true }) => {
  return (
    <div
      aria-busy="true"
      className="rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/20 p-4 space-y-3"
    >
      <div className="flex items-center justify-between">
        <div className="h-4 w-48 rounded bg-sky-200/80 dark:bg-sky-800/70 animate-pulse" />
        <span className="text-xs font-medium text-sky-700 dark:text-sky-300">
          {isAr ? 'جاري قراءة الجدول بالذكاء الاصطناعي...' : 'Analyzing schedule with AI...'}
        </span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 p-3 space-y-2"
          >
            <div className="h-3.5 w-2/3 rounded bg-slate-200 dark:bg-slate-700 animate-pulse" />
            <div className="h-3 w-1/2 rounded bg-slate-100 dark:bg-slate-800 animate-pulse" />
          </div>
        ))}
      </div>
    </div>
  );
};
