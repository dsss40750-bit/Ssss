import { useEffect, useState } from 'react';
import {
  getLocalMinutesOfDay,
  getMsUntilNextMinute,
  toLocalIsoDate,
} from './planClock.ts';

export interface LiveLocalClockState {
  now: Date;
  todayIso: string;
  nowMinutes: number;
  dayOfWeek: number;
}

function createSnapshot(): LiveLocalClockState {
  const now = new Date();
  return {
    now,
    todayIso: toLocalIsoDate(now),
    nowMinutes: getLocalMinutesOfDay(now),
    dayOfWeek: now.getDay(),
  };
}

/**
 * Live local-device clock hook that works 100% offline.
 * Aligns updates to minute boundaries and immediately refreshes on tab wake, focus,
 * pageshow, or online/offline transitions so counters, dates, and percentages never freeze.
 */
export function useLiveLocalClock(): LiveLocalClockState {
  const [clock, setClock] = useState<LiveLocalClockState>(createSnapshot);

  useEffect(() => {
    let timeoutId: number | null = null;
    let intervalId: number | null = null;

    const refresh = () => {
      const next = createSnapshot();
      setClock((prev) =>
        prev.todayIso === next.todayIso && prev.nowMinutes === next.nowMinutes ? prev : next
      );
    };

    const scheduleTicks = () => {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      if (intervalId !== null) window.clearInterval(intervalId);
      const waitMs = getMsUntilNextMinute(new Date());
      timeoutId = window.setTimeout(() => {
        refresh();
        intervalId = window.setInterval(refresh, 60_000);
      }, waitMs);
    };

    const handleWake = () => {
      refresh();
      scheduleTicks();
    };

    scheduleTicks();
    document.addEventListener('visibilitychange', handleWake);
    window.addEventListener('focus', handleWake);
    window.addEventListener('pageshow', handleWake);
    window.addEventListener('online', handleWake);
    window.addEventListener('offline', handleWake);

    return () => {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      if (intervalId !== null) window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleWake);
      window.removeEventListener('focus', handleWake);
      window.removeEventListener('pageshow', handleWake);
      window.removeEventListener('online', handleWake);
      window.removeEventListener('offline', handleWake);
    };
  }, []);

  return clock;
}
