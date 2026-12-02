/**
 * Automatic copy of the progress in the user's iCloud (iOS), so deleting and reinstalling the
 * app, or moving to a new iPhone, doesn't lose it. No account: it follows the Apple ID.
 *
 * - Saved when the app goes to the background, if there is something worth saving.
 * - On a phone whose progress is smaller than the iCloud copy (a fresh install), the app offers
 *   to restore it, and never overwrites it until the person has answered.
 *
 * Android needs none of this: its Auto Backup keeps the app's files with the Google account.
 */
import { CloudBackup, type CloudBackupInfo } from '../../modules/cloud-backup';

import type { Scheduler } from '@/domain/srs/scheduler';

import { exportBackup, importBackup, parseBackup, type Backup, type ImportSummary } from './backup';
import type { Db } from './db/client';
import { totalAnswers } from './repo/cards';
import { getSetting, setSetting } from './repo/settings';

export type { CloudBackupInfo };

/** iCloud backup is possible on this device (iOS build, Apple ID signed in). */
export function cloudAvailable(): boolean {
  try {
    return CloudBackup?.isAvailable() ?? false;
  } catch {
    return false;
  }
}

/** The native module exists (iOS build), signed in or not. */
export const cloudSupported = CloudBackup !== null;

export function cloudInfo(): CloudBackupInfo | null {
  try {
    return cloudAvailable() ? (CloudBackup?.info() ?? null) : null;
  } catch {
    return null;
  }
}

/** A fresh install with less progress than iCloud, not asked yet: offer the restore. */
export function shouldOfferRestore(info: CloudBackupInfo | null, localAnswers: number, checked: boolean): boolean {
  return !checked && info !== null && info.answers > localAnswers;
}

/** Saving never replaces a bigger iCloud copy the person hasn't decided about, nor saves nothing. */
export function maySave(info: CloudBackupInfo | null, localAnswers: number, checked: boolean): boolean {
  return localAnswers > 0 && (checked || info === null || info.answers <= localAnswers);
}

/** The backup as stored in iCloud: undone answers left out; `keep` keeps only the most recent answers. */
export function cloudPayload(backup: Backup, keep?: number): Backup {
  const log = backup.revlog.filter((r) => !r.deleted).sort((a, b) => a.reviewedAt - b.reviewedAt);
  return { ...backup, revlog: keep === undefined ? log : log.slice(Math.max(0, log.length - keep)) };
}

/**
 * Saves the progress to iCloud. Apple allows 1 MB: when the compressed copy is bigger (years of
 * history), the oldest answers are left out of the copy; card schedules are always complete.
 * Returns the save time, or null when nothing was saved.
 */
export async function saveToCloud(db: Db, now: number): Promise<number | null> {
  if (!CloudBackup || !cloudAvailable()) return null;
  const local = totalAnswers(db);
  if (!maySave(cloudInfo(), local, getSetting(db, 'cloudChecked'))) return null;
  const backup = exportBackup(db, now);
  let keep: number | undefined;
  for (let attempt = 0; attempt < 8; attempt++) {
    const payload = cloudPayload(backup, keep);
    const size = await CloudBackup.save(JSON.stringify(payload), now, local, payload.cards.length);
    if (size >= 0) return now;
    keep = Math.floor(payload.revlog.length / 2);
  }
  return null;
}

/** Replaces this phone's progress with the iCloud copy. */
export async function restoreFromCloud(db: Db, scheduler: Scheduler, now = Date.now()): Promise<ImportSummary | null> {
  const text = await CloudBackup?.load();
  if (!text) return null;
  const summary = importBackup(db, parseBackup(text), scheduler, now);
  setSetting(db, 'cloudChecked', true, now);
  return summary;
}

/** Listens for the iCloud copy arriving (it can come a few seconds after a fresh install). */
export function onCloudChange(listener: () => void): () => void {
  if (!CloudBackup) return () => {};
  const sub = CloudBackup.addListener('onRemoteChange', listener);
  return () => sub.remove();
}

/** Asks iCloud for the latest copy (the answer comes through onCloudChange). */
export function refreshCloud(): void {
  try {
    CloudBackup?.refresh();
  } catch {
    // Not signed in: nothing to fetch.
  }
}
