import * as Crypto from 'expo-crypto';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { useData } from '@/data/DataProvider';
import { customSessionQueue, replayQueue } from '@/data/custom';
import type { Db } from '@/data/db/client';
import { answerCard, undoLast } from '@/data/repo/cards';
import { setSetting, type SavedSession } from '@/data/repo/settings';
import { buildTodayQueue } from '@/data/today';
import { normalizeFilter } from '@/domain/filters';
import { previewLabels } from '@/domain/srs/format';
import { studyDayStart } from '@/domain/srs/time';
import type { Rating, SchedulerConfig } from '@/domain/srs/types';

import {
  applyAnswer,
  applyUndo,
  cardToShow,
  createCustomSession,
  createSession,
  isPractice,
  nextCard,
  progress,
  remainingCounts,
  sessionStats,
  type AnswerRecord,
  type Session,
} from './session';

export type EndReason = 'done' | 'time' | 'user';

const PRACTICE_LABELS = { 1: '', 2: '', 3: '', 4: '' };

/**
 * `today`: today's queue (saved as it goes, so it survives the system closing the app).
 * `custom`: the filter screen's current choices. `replay`: today's cards again, as practice.
 */
export type SessionMode = 'today' | 'custom' | 'replay';

/** Today's queue, picking up the session in progress when the app was closed in the middle of it. */
function startToday(db: Db, config: SchedulerConfig, saved: SavedSession | null): { session: Session; extraNew: number } {
  const now = Date.now();
  if (!saved || saved.day !== studyDayStart(now, config.dayStartHour)) {
    return { session: createSession(buildTodayQueue(db, config, now).queue), extraNew: 0 };
  }
  // The database already holds every answer: the queue rebuilt from it is what is left.
  const session = createSession(buildTodayQueue(db, config, now, saved.extraNew).queue);
  return { session: { ...session, answers: saved.answers as AnswerRecord[] }, extraNew: saved.extraNew };
}

export function useReviewSession({ timerMinutes, mode = 'today' }: { timerMinutes?: number; mode?: SessionMode }) {
  const { db, scheduler, config, settings, notifyChanged } = useData();
  const [filter] = useState(() => normalizeFilter(settings.customFilter));
  const [start] = useState(() => {
    if (mode === 'today') return startToday(db, config, settings.savedSession);
    const queue = mode === 'custom' ? customSessionQueue(db, config, Date.now(), filter) : replayQueue(db, config, Date.now());
    return { session: createCustomSession(queue), extraNew: 0 };
  });
  const [session, setSession] = useState<Session>(start.session);
  // The card on screen, kept until answered (see cardToShow).
  const [heldId, setHeldId] = useState<string | null>(() => nextCard(start.session, Date.now())?.id ?? null);
  const [extraNew, setExtraNew] = useState(start.extraNew);
  const [clock, setClock] = useState(() => Date.now());
  const [revealed, setRevealed] = useState(false);
  const [shownAt, setShownAt] = useState(() => Date.now());
  const [endedBy, setEndedBy] = useState<EndReason | null>(null);
  const [remainingMs, setRemainingMs] = useState<number | null>(timerMinutes ? timerMinutes * 60_000 : null);
  const [paused, setPaused] = useState(false);

  // The timer pauses while the app is in the background (or the browser tab is hidden).
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => setPaused(state !== 'active'));
    return () => sub.remove();
  }, []);

  useEffect(() => {
    const tick = setInterval(() => {
      setClock(Date.now());
      if (!paused && !endedBy) setRemainingMs((ms) => (ms === null ? null : Math.max(0, ms - 1000)));
    }, 1000);
    return () => clearInterval(tick);
  }, [paused, endedBy]);

  const current = endedBy ? null : cardToShow(session, clock, heldId);
  const finished: EndReason | null = endedBy ?? (current ? null : 'done');

  // Today's session is saved after every answer and dropped once it is over. Any other session
  // drops it too: it changes cards, and undo works on the very last answer.
  useEffect(() => {
    const inProgress = mode === 'today' && !finished && session.answers.length > 0;
    const now = Date.now();
    setSetting(db, 'savedSession', inProgress ? { day: studyDayStart(now, config.dayStartHour), extraNew, answers: session.answers } : null, now);
  }, [mode, finished, session, extraNew, db, config.dayStartHour]);

  // A card already answered in this session (a learning step, or a practice miss) is back.
  const again = current ? session.answers.some((a) => a.card.id === current.id) : false;
  const practice = current ? isPractice(session, current) : false;
  // Practice answers don't move the card, so there's no next interval to show.
  const labels = current && revealed ? (practice ? PRACTICE_LABELS : previewLabels(scheduler, current, clock)) : null;

  const reveal = useCallback(() => {
    if (!current) return;
    setHeldId(current.id);
    setRevealed(true);
  }, [current]);

  const answer = useCallback(
    (rating: Rating) => {
      if (!current || !revealed) return;
      const at = Date.now();
      const durationMs = at - shownAt;
      const { card: updated } = answerCard(db, {
        cardId: current.id,
        rating,
        now: at,
        durationMs,
        kind: isPractice(session, current) ? 'practice' : 'review',
        scheduler,
        newId: () => Crypto.randomUUID(),
      });
      const next = applyAnswer(session, current, updated, rating, at, durationMs);
      setSession(next);
      setHeldId(nextCard(next, at)?.id ?? null);
      setRevealed(false);
      setShownAt(at);
      setClock(at);
      // When the sprint timer ran out, the session ends after the card in progress.
      if (remainingMs === 0) setEndedBy('time');
      notifyChanged();
    },
    [current, revealed, shownAt, db, scheduler, remainingMs, notifyChanged, session],
  );

  const undo = useCallback(() => {
    if (!session.answers.length) return;
    undoLast(db, Date.now());
    setSession(applyUndo);
    setHeldId(session.answers[session.answers.length - 1].card.id);
    setRevealed(false);
    setShownAt(Date.now());
    setEndedBy(null);
    notifyChanged();
  }, [db, session.answers, notifyChanged]);

  const end = useCallback(() => setEndedBy('user'), []);

  /** Back to the cards left after ending early or when the sprint timer ran out (no timer). */
  const resume = useCallback(() => {
    setEndedBy(null);
    setRemainingMs(null);
    setRevealed(false);
    setShownAt(Date.now());
  }, []);

  /**
   * "Learn 5 more words": a fresh session with a higher new-word allowance for today.
   * In a custom session: the same filters again (practice the words once more).
   */
  const learnMore = useCallback(() => {
    let next: Session;
    if (mode !== 'today') {
      const queue = mode === 'custom' ? customSessionQueue(db, config, Date.now(), filter) : replayQueue(db, config, Date.now());
      next = createCustomSession(queue);
    } else {
      const more = extraNew + 5;
      setExtraNew(more);
      next = createSession(buildTodayQueue(db, config, Date.now(), more).queue);
    }
    setSession(next);
    setHeldId(nextCard(next, Date.now())?.id ?? null);
    setRevealed(false);
    setShownAt(Date.now());
    setEndedBy(null);
    setRemainingMs(null);
  }, [db, config, extraNew, mode, filter]);

  return {
    current,
    again,
    practice,
    revealed,
    labels,
    finished,
    counts: remainingCounts(session),
    progress: progress(session),
    stats: sessionStats(session),
    canUndo: session.answers.length > 0,
    remainingMs,
    paused,
    reveal,
    answer,
    undo,
    end,
    resume,
    learnMore,
  };
}
