import React from 'react';

export const HomeSkeleton: React.FC = () => (
  <div className="space-y-3.5 animate-pulse" aria-hidden="true">
    <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5">
      <div className="h-5 w-40 rounded-lg bg-slate-200 dark:bg-slate-800" />
      <div className="h-3.5 w-60 rounded-lg bg-slate-100 dark:bg-slate-800/70" />
    </div>
    <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
      <div className="h-3.5 w-24 rounded bg-slate-200 dark:bg-slate-800" />
      <div className="h-5 w-3/4 rounded bg-slate-200 dark:bg-slate-800" />
      <div className="h-3.5 w-1/2 rounded bg-slate-100 dark:bg-slate-800/70" />
    </div>
    <div className="grid grid-cols-2 gap-2.5">
      {[0, 1, 2, 3].map((idx) => (
        <div
          key={idx}
          className="h-24 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-3"
        >
          <div className="w-9 h-9 rounded-xl bg-slate-200 dark:bg-slate-800" />
          <div className="h-3.5 w-2/3 rounded bg-slate-100 dark:bg-slate-800/70" />
        </div>
      ))}
    </div>
  </div>
);
