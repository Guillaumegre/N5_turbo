/**
 * Automatic copy of the progress on the iPhone itself, outside the app (the Keychain), so
 * deleting and reinstalling the app doesn't lose it. No account, sign-in or network.
 *
 * - Saved when the app goes to the background, if there is something worth saving.
 * - On a fresh install, the app offers to restore it, and never overwrites it until the person
 *   has answered.
 * - "Reset my progress" deletes it.
 *
 * Android needs none of this: its Auto Backup keeps the app's files with the Google account.
 */
import { PhoneBackup, type PhoneBackupInfo } from '../../modules/phone-backup';

import type { Scheduler } from '@/domain/srs/scheduler';

import { exportBackup, importBackup, parseBackup, type Backup, type ImportSummary } from './backup';
import type { Db } from './db/client';
import { totalAnswers } from './repo/cards';
import { getSetting, setSetting } from './repo/settings';

/** The native module exists (iOS build). */
export const phoneBackupSupported = PhoneBackup !== null;

export function phoneBackupInfo(): PhoneBackupInfo | null {
  try {
    return PhoneBackup?.info() ?? null;
  } catch {
    return null;
  }
}

/** A fresh install with less progress than the copy, not asked yet: offer the restore. */
export function shouldOfferRestore(info: PhoneBackupInfo | null, localAnswers: number, checked: boolean): boolean {
  return !checked && info !== null && info.answers > localAnswers;
}

/** Saving never replaces a bigger copy the person hasn't decided about, nor saves nothing. */
export function maySave(info: PhoneBackupInfo | null, localAnswers: number, checked: boolean): boolean {
  return localAnswers > 0 && (checked || info === null || info.answers <= localAnswers);
}

/** The backup as stored: undone answers left out; `keep` keeps only the most recent answers. */
export function backupPayload(backup: Backup, keep?: number): Backup {
  const log = backup.revlog.filter((r) => !r.deleted).sort((a, b) => a.reviewedAt - b.reviewedAt);
  return { ...backup, revlog: keep === undefined ? log : log.slice(Math.max(0, log.length - keep)) };
}

/**
 * Saves the progress. When the phone refuses the copy as too big (years of history), the oldest
 * answers are left out of it; card schedules are always complete.
 * False when there was nothing to save; throws when the phone refused every size.
 */
export async function saveToPhone(db: Db, now: number): Promise<boolean> {
  if (!PhoneBackup) return false;
  const local = totalAnswers(db);
  if (!maySave(phoneBackupInfo(), local, getSetting(db, 'backupChecked'))) return false;
  const backup = exportBackup(db, now);
  let keep: number | undefined;
  for (let attempt = 0; attempt < 8; attempt++) {
    const payload = backupPayload(backup, keep);
    if (await PhoneBackup.save(JSON.stringify(payload), now, local, payload.cards.length)) {
      // The copy is this install's own from now on: nothing to offer.
      if (!getSetting(db, 'backupChecked')) setSetting(db, 'backupChecked', true, now);
      return true;
    }
    keep = Math.floor(payload.revlog.length / 2);
  }
  throw new Error('The Keychain refused the backup');
}

/** Replaces the app's progress with the copy. */
export async function restoreFromPhone(db: Db, scheduler: Scheduler, now = Date.now()): Promise<ImportSummary | null> {
  const text = await PhoneBackup?.load();
  if (!text) return null;
  const summary = importBackup(db, parseBackup(text), scheduler, now);
  setSetting(db, 'backupChecked', true, now);
  return summary;
}

/** Deletes the copy, so progress that was reset doesn't come back after a reinstall. */
export function clearPhoneBackup(): void {
  try {
    PhoneBackup?.clear();
  } catch {
    // Nothing to delete.
  }
}
