/**
 * Copy of the progress in the iPhone's Keychain (iOS only), which outlives the app. Elsewhere
 * (Android, web, Expo Go) the native module is missing and `PhoneBackup` is null: Android keeps
 * the app's data with its own Auto Backup.
 */
import { requireOptionalNativeModule } from 'expo';

export type PhoneBackupInfo = { savedAt: number; answers: number; studied: number };

type PhoneBackupModule = {
  info(): PhoneBackupInfo | null;
  /** False when the Keychain refused it (too big, usually): the previous copy is kept. */
  save(json: string, savedAt: number, answers: number, studied: number): Promise<boolean>;
  load(): Promise<string | null>;
  clear(): void;
};

export const PhoneBackup = requireOptionalNativeModule<PhoneBackupModule>('PhoneBackup');
