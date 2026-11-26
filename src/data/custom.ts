import { buildCustomQueue, capQueue, shuffle, type CustomQueue, type Filter, type FilterWord } from '@/domain/filters';
import { maxRankFor } from '@/domain/premium';
import { studyDayStart } from '@/domain/srs/time';
import type { SchedulerConfig } from '@/domain/srs/types';

import type { Db } from './db/client';
import { allCards, cardsAnsweredSince } from './repo/cards';
import { getSetting } from './repo/settings';
import { words } from './vocab';

const filterWords = new Map<string, FilterWord>(words.map((w) => [w.id, w]));

/** The cards a custom session would show, before the length cap (free words only without premium). */
export function customQueue(db: Db, config: SchedulerConfig, now: number, filter: Filter): CustomQueue {
  return buildCustomQueue(allCards(db), filterWords, filter, { now, config, maxRank: maxRankFor(getSetting(db, 'premium')) });
}

/** The session itself: capped to 10 / 20 / 50 cards when asked. */
export function customSessionQueue(db: Db, config: SchedulerConfig, now: number, filter: Filter): CustomQueue {
  const q = customQueue(db, config, now, filter);
  return typeof filter.length === 'number' ? capQueue(q, filter.length) : q;
}

/** How many cards were answered today (what "Review today's cards" goes over). */
export function cardsSeenToday(db: Db, config: SchedulerConfig, now: number): number {
  return cardsAnsweredSince(db, studyDayStart(now, config.dayStartHour)).length;
}

/**
 * "Review today's cards": every card answered today, shuffled, as practice. Their schedule
 * doesn't move and no new word is added.
 */
export function replayQueue(db: Db, config: SchedulerConfig, now: number, random = Math.random): CustomQueue {
  const ids = new Set(cardsAnsweredSince(db, studyDayStart(now, config.dayStartHour)));
  const practice = shuffle(allCards(db).filter((c) => ids.has(c.id)), random);
  return { learning: [], review: [], fresh: [], practice };
}
