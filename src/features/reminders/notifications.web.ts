/** The web build is a development tool only: no reminders there. */
import type { ReminderTime } from '@/domain/reminders';

export async function allowNotifications(): Promise<boolean> {
  return false;
}

export async function scheduleReminders(_reminder: ReminderTime & { enabled: boolean }, _now: number, _skipToday: boolean, _waiting: number): Promise<void> {}
