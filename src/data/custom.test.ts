import { DEFAULT_FILTER } from '@/domain/filters';
import { AnkiV2Scheduler } from '@/domain/srs/scheduler';
import { DEFAULT_CONFIG } from '@/domain/srs/types';

import { exportBackup } from './backup';
import { cardsSeenToday, customQueue, replayQueue } from './custom';
import { createTestDb } from './db/testDb';
import { answerCard, cardId, seedCards } from './repo/cards';
import { getSetting, setSetting } from './repo/settings';
import { words } from './vocab';

const NOW = new Date(2026, 10, 19, 10, 0).getTime();
const scheduler = new AnkiV2Scheduler(DEFAULT_CONFIG, () => 0.5);
let n = 0;

async function dbWithAnswers(count: number, at = NOW) {
  const db = await createTestDb();
  seedCards(db, words, scheduler, NOW - 86_400_000 * 3);
  // Free words, so the filters (free version) can see them.
  for (const w of [...words].sort((a, b) => a.rank - b.rank).slice(0, count)) {
    answerCard(db, { cardId: cardId(w.id, 'recognition'), rating: 3, now: at, durationMs: 3000, kind: 'review', scheduler, newId: () => `r${++n}` });
  }
  return db;
}

describe("review today's cards", () => {
  it('goes over every card answered today, as practice only', async () => {
    const db = await dbWithAnswers(5);
    const q = replayQueue(db, DEFAULT_CONFIG, NOW + 60_000);
    const first5 = [...words].sort((a, b) => a.rank - b.rank).slice(0, 5);
    expect(q.practice.map((c) => c.id).sort()).toEqual(first5.map((w) => cardId(w.id, 'recognition')).sort());
    expect(q.fresh).toHaveLength(0);
    expect(q.review).toHaveLength(0);
    expect(q.learning).toHaveLength(0);
    expect(cardsSeenToday(db, DEFAULT_CONFIG, NOW + 60_000)).toBe(5);
  });

  it("leaves out yesterday's cards", async () => {
    const db = await dbWithAnswers(3, NOW - 86_400_000);
    expect(replayQueue(db, DEFAULT_CONFIG, NOW).practice).toHaveLength(0);
  });
});

describe('"Already seen" filter', () => {
  it('never adds new words', async () => {
    const db = await dbWithAnswers(4);
    const q = customQueue(db, DEFAULT_CONFIG, NOW + 60_000, { ...DEFAULT_FILTER, cards: 'seen', direction: 'recognition', length: 'all' });
    expect(q.fresh).toHaveLength(0);
    expect(q.learning.length + q.review.length + q.practice.length).toBe(4);
  });
});

describe('session in progress', () => {
  it('is kept out of backups', async () => {
    const db = await dbWithAnswers(1);
    setSetting(db, 'savedSession', { day: NOW, extraNew: 0, answers: [] }, NOW);
    expect(getSetting(db, 'savedSession')).not.toBeNull();
    expect(exportBackup(db, NOW).settings.map((s) => s.key)).not.toContain('savedSession');
  });
});
