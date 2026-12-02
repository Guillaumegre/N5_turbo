/**
 * iCloud copy of the progress (iOS only). Elsewhere (Android, web, Expo Go) the native module
 * is missing and `CloudBackup` is null: Android keeps the app's data with its own Auto Backup.
 */
import { requireOptionalNativeModule, type EventSubscription } from 'expo';

export type CloudBackupInfo = { savedAt: number; answers: number; studied: number };

type CloudBackupModule = {
  isAvailable(): boolean;
  refresh(): boolean;
  info(): CloudBackupInfo | null;
  /** Compressed size in bytes, or -1 when too big for iCloud. */
  save(json: string, savedAt: number, answers: number, studied: number): Promise<number>;
  load(): Promise<string | null>;
  addListener(event: 'onRemoteChange', listener: (e: { reason: number }) => void): EventSubscription;
};

export const CloudBackup = requireOptionalNativeModule<CloudBackupModule>('CloudBackup');
