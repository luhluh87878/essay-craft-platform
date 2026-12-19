import type { ReviewCategory, ReviewMode, ReviewSchedule, SrsRating } from '../types';

export const BASE_INTERVAL_LADDER = [1, 3, 7, 14, 30];

export function defaultModeForCategory(category: ReviewCategory): ReviewMode {
  switch (category) {
    case 'common_error':
      return 'error_detection';
    case 'en_expression':
      return 'quiz';
    case 'zh_technique':
      return 'active_writing';
    case 'great_expression':
      return 'flashcard';
    case 'personal_reading':
      return 'contextual_application';
    case 'writing_concept':
    default:
      return 'flashcard';
  }
}

export function createInitialScheduleFields(
  ownerId: string,
  knowledgeItemId: string,
  language: 'zh' | 'en' | 'both',
  reviewCategory: ReviewCategory,
  now = new Date()
): Omit<ReviewSchedule, 'id'> {
  const next = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  return {
    ownerId,
    knowledgeItemId,
    language,
    reviewCategory,
    masteryScore: 20,
    status: 'new',
    repetitionCount: 0,
    intervalDays: 1,
    easeFactor: 2.3,
    lapseCount: 0,
    recommendedMode: defaultModeForCategory(reviewCategory),
    nextReviewAt: next.toISOString(),
    updatedAt: now.toISOString(),
  };
}

export function computeNextSchedule(
  current: ReviewSchedule,
  rating: SrsRating,
  now = new Date()
): {
  nextIntervalDays: number;
  nextEaseFactor: number;
  nextRepetitionCount: number;
  nextLapseCount: number;
  nextMasteryScore: number;
  nextStatus: ReviewSchedule['status'];
  nextReviewAt: string;
  isCorrect: boolean;
} {
  let ease = current.easeFactor || 2.3;
  let rep = current.repetitionCount || 0;
  let lapses = current.lapseCount || 0;
  let mastery = current.masteryScore ?? 20;
  let interval = current.intervalDays || 1;
  let isCorrect = true;

  if (rating === 'again') {
    isCorrect = false;
    rep = 0;
    lapses += 1;
    interval = 1;
    ease = Math.max(1.3, Number((ease - 0.2).toFixed(2)));
    mastery = Math.max(0, mastery - 22);
  } else if (rating === 'hard') {
    rep = Math.max(1, rep);
    interval = rep <= 1 ? 1 : Math.max(2, Math.round(interval * 1.2));
    ease = Math.max(1.3, Number((ease - 0.1).toFixed(2)));
    mastery = Math.min(100, mastery + 8);
  } else if (rating === 'good') {
    if (rep < BASE_INTERVAL_LADDER.length) {
      interval = BASE_INTERVAL_LADDER[rep];
    } else {
      interval = Math.min(180, Math.round(interval * ease));
    }
    rep += 1;
    ease = Math.min(2.8, Number((ease + 0.03).toFixed(2)));
    mastery = Math.min(100, mastery + 18);
  } else {
    // easy
    const jumpedIndex = Math.min(BASE_INTERVAL_LADDER.length - 1, rep + 1);
    if (rep + 1 < BASE_INTERVAL_LADDER.length) {
      interval = BASE_INTERVAL_LADDER[jumpedIndex];
    } else {
      interval = Math.min(180, Math.round(interval * ease * 1.25));
    }
    rep += 2;
    ease = Math.min(2.8, Number((ease + 0.1).toFixed(2)));
    mastery = Math.min(100, mastery + 28);
  }

  let status: ReviewSchedule['status'] = 'learning';
  if (lapses >= 2 && mastery < 55) {
    status = 'needs_attention';
  } else if (mastery >= 80 && interval >= 14) {
    status = 'mastered';
  } else if (rep >= 2) {
    status = 'reviewing';
  }

  const nextReviewAt = new Date(
    now.getTime() + interval * 24 * 60 * 60 * 1000
  ).toISOString();

  return {
    nextIntervalDays: interval,
    nextEaseFactor: ease,
    nextRepetitionCount: rep,
    nextLapseCount: lapses,
    nextMasteryScore: mastery,
    nextStatus: status,
    nextReviewAt,
    isCorrect,
  };
}

export function isDueForReview(schedule: ReviewSchedule, now = Date.now()): boolean {
  return new Date(schedule.nextReviewAt).getTime() <= now;
}
