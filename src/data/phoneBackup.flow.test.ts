import { AnkiV2Scheduler } from '@/domain/srs/scheduler';
import { DEFAULT_CONFIG } from '@/domain/srs/types';

import { createTestDb } from './db/testDb';
import { clearPhoneBackup, phoneBackupInfo, restoreFromPhone, saveToPhone, shouldOfferRestore } from './phoneBackup';
import { answerCard, cardId, seedCards, totalAnswers } from './repo/cards';
import { getSetting } from './repo/settings';
import { words } from './vocab';

/** A Keychain that outlives the app's database, as on the iPhone. */
const mockKeychain = { item: null as null | { json: string; info: object }, maxLength: Infinity };

jest.mock('../../modules/phone-backup', () => ({
  PhoneBackup: {
    info: () => mockKeychain.item?.info ?? null,
    load: async () => mockKeychain.item?.json ?? null,
    clear: () => void (mockKeychain.item = null),
    save: async (json: string, savedAt: number, answers: number, studied: number) => {
      if (json.length > mockKeychain.maxLength) return false;
      mockKeychain.item = { json, info: { savedAt, answers, studied } };
      return true;
    },
  },
}));

const NOW = new Date(2026, 11, 3, 10, 0).getTime();
const scheduler = new AnkiV2Scheduler(DEFAULT_CONFIG, () => 0.5);
let n = 0;

async function install(answers: number) {
  const db = await createTestDb();
  seedCards(db, words, scheduler, NOW - 86_400_000);
  for (const w of words.slice(0, answers)) {
    answerCard(db, { cardId: cardId(w.id, 'recognition'), rating: 3, now: NOW, durationMs: 3000, kind: 'review', scheduler, newId: () => `f${++n}` });
  }
  return db;
}

beforeEach(() => {
  mockKeychain.item = null;
  mockKeychain.maxLength = Infinity;
});

it('brings the progress back after deleting and reinstalling the app', async () => {
  expect(await saveToPhone(await install(20), NOW)).toBe(true);

  const reinstalled = await install(3);
  expect(shouldOfferRestore(phoneBackupInfo(), 3, getSetting(reinstalled, 'backupChecked'))).toBe(true);
  expect(await saveToPhone(reinstalled, NOW)).toBe(false); // not answered yet: the copy is safe
  await restoreFromPhone(reinstalled, scheduler, NOW);
  expect(totalAnswers(reinstalled)).toBe(20);
  expect(await saveToPhone(reinstalled, NOW)).toBe(true);
});

it('does not bring back progress that was reset', async () => {
  await saveToPhone(await install(20), NOW);
  clearPhoneBackup();
  expect(shouldOfferRestore(phoneBackupInfo(), 0, false)).toBe(false);
});

it('drops the oldest answers when too big, and reports a phone that refuses everything', async () => {
  const db = await install(20);
  await saveToPhone(db, NOW);
  mockKeychain.maxLength = mockKeychain.item!.json.length - 1;
  expect(await saveToPhone(db, NOW)).toBe(true);
  expect(JSON.parse(mockKeychain.item!.json).revlog).toHaveLength(10);
  mockKeychain.maxLength = 0;
  await expect(saveToPhone(db, NOW)).rejects.toThrow();
});
