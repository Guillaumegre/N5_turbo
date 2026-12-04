import { AnkiV2Scheduler } from '@/domain/srs/scheduler';
import { DEFAULT_CONFIG } from '@/domain/srs/types';
import { formatTime, reminderTimes } from '@/domain/reminders';

import { exportBackup, importBackup } from './backup';
import { createTestDb } from './db/testDb';
import { backupPayload, maySave, shouldOfferRestore } from './phoneBackup';
import { answerCard, cardId, seedCards, totalAnswers } from './repo/cards';
import { getSetting, setSetting } from './repo/settings';
import { words } from './vocab';

const NOW = new Date(2026, 11, 1, 10, 0).getTime();
const scheduler = new AnkiV2Scheduler(DEFAULT_CONFIG, () => 0.5);
let n = 0;

async function dbWithAnswers(count: number) {
  const db = await createTestDb();
  seedCards(db, words, scheduler, NOW - 86_400_000);
  for (const w of [...words].sort((a, b) => a.rank - b.rank).slice(0, count)) {
    answerCard(db, { cardId: cardId(w.id, 'recognition'), rating: 3, now: NOW, durationMs: 3000, kind: 'review', scheduler, newId: () => `r${++n}` });
  }
  return db;
}

const info = (answers: number) => ({ savedAt: NOW, answers, studied: answers });

describe('automatic backup rules', () => {
  it('offers the restore on a fresh install with less progress', () => {
    expect(shouldOfferRestore(info(300), 0, false)).toBe(true);
    expect(shouldOfferRestore(info(300), 12, false)).toBe(true);
    expect(shouldOfferRestore(info(300), 0, true)).toBe(false); // already answered
    expect(shouldOfferRestore(info(10), 300, false)).toBe(false);
    expect(shouldOfferRestore(null, 0, false)).toBe(false);
  });

  it('never overwrites a bigger copy the person has not decided about', () => {
    expect(maySave(info(300), 12, false)).toBe(false);
    expect(maySave(info(300), 12, true)).toBe(true); // declined the restore: this phone wins
    expect(maySave(info(10), 12, false)).toBe(true);
    expect(maySave(null, 12, false)).toBe(true);
    expect(maySave(null, 0, true)).toBe(false); // nothing to save
  });

  it('keeps the most recent answers when trimmed', async () => {
    const db = await dbWithAnswers(6);
    const backup = exportBackup(db, NOW);
    expect(backupPayload(backup).revlog).toHaveLength(6);
    const trimmed = backupPayload(backup, 2);
    expect(trimmed.revlog.map((r) => r.id)).toEqual(backupPayload(backup).revlog.slice(-2).map((r) => r.id));
    expect(trimmed.cards).toHaveLength(backup.cards.length);
  });

  it('a restore keeps the reminder and the purchase of this phone', async () => {
    const source = await dbWithAnswers(5);
    const backup = exportBackup(source, NOW);
    const db = await createTestDb();
    seedCards(db, words, scheduler, NOW);
    setSetting(db, 'reminder', { enabled: true, hour: 8, minute: 30 }, NOW);
    setSetting(db, 'premium', true, NOW);
    importBackup(db, backup, scheduler, NOW);
    expect(totalAnswers(db)).toBe(5);
    expect(getSetting(db, 'reminder')).toEqual({ enabled: true, hour: 8, minute: 30 });
    expect(getSetting(db, 'premium')).toBe(true);
    expect(backup.settings.map((s) => s.key)).not.toContain('reminder');
  });
});

describe('daily reminder times', () => {
  it('schedules a week ahead, today included while still ahead', () => {
    const times = reminderTimes({ hour: 19, minute: 0 }, NOW, false);
    expect(times).toHaveLength(7);
    expect(new Date(times[0]).getDate()).toBe(1);
    expect(new Date(times[0]).getHours()).toBe(19);
    expect(new Date(times[6]).getDate()).toBe(7);
  });

  it("skips today when today's cards are done, or the time has passed", () => {
    expect(new Date(reminderTimes({ hour: 19, minute: 0 }, NOW, true)[0]).getDate()).toBe(2);
    expect(new Date(reminderTimes({ hour: 8, minute: 0 }, NOW, false)[0]).getDate()).toBe(2);
    expect(reminderTimes({ hour: 8, minute: 0 }, NOW, true)).toHaveLength(7);
  });

  it('formats the time', () => {
    expect(formatTime({ hour: 19, minute: 5 })).toMatch(/(7:05|19:05)/);
  });
});
