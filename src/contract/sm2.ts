import type { Flashcard } from './types.ts';

export type ReviewGrade = 1 | 3 | 4 | 5; // 1: Again, 3: Hard, 4: Good, 5: Easy

export interface Sm2Result {
  ease: number;
  interval: number;
  reps: number;
  due: string;
}

/**
 * Pure SM-2 spaced repetition algorithm (SH-10).
 * Runs 100% locally on device; Cloud only syncs card state.
 */
export function calculateSm2(
  card: Pick<Flashcard, 'ease' | 'interval' | 'reps'>,
  grade: ReviewGrade,
  now: Date = new Date()
): Sm2Result {
  let ease = card.ease || 2.5;
  let interval = card.interval || 0;
  let reps = card.reps || 0;

  if (grade < 3) {
    reps = 0;
    interval = 1;
  } else {
    if (reps === 0) {
      interval = 1;
    } else if (reps === 1) {
      interval = 6;
    } else {
      interval = Math.round(interval * ease);
    }
    reps += 1;
    if (grade === 3 && interval > 1) {
      interval = Math.max(1, Math.round(interval * 0.8));
    } else if (grade === 5) {
      interval = Math.max(2, Math.round(interval * 1.3));
    }
  }

  ease = ease + (0.1 - (5 - grade) * (0.08 + (5 - grade) * 0.02));
  if (ease < 1.3) ease = 1.3;
  ease = Math.round(ease * 100) / 100;

  const dueDate = new Date(now.getTime() + interval * 24 * 60 * 60 * 1000);
  return {
    ease,
    interval,
    reps,
    due: dueDate.toISOString(),
  };
}

export function isCardDue(card: Flashcard, now: Date = new Date()): boolean {
  if (card.deletedAt) return false;
  return new Date(card.due).getTime() <= now.getTime();
}
