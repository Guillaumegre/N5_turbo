/**
 * Daily reminder times. Rather than one repeating notification, the app schedules the next week
 * of reminders itself, each time it opens: today's is left out once today's cards are done, and
 * reminders stop after a week away instead of nagging forever.
 */
export type ReminderTime = { hour: number; minute: number };

export const REMINDER_DAYS = 7;

/** The next `days` reminder times (epoch ms). Today's only if still ahead and not skipped. */
export function reminderTimes(r: ReminderTime, now: number, skipToday: boolean, days = REMINDER_DAYS): number[] {
  const out: number[] = [];
  const today = new Date(now);
  for (let d = 0; out.length < days; d++) {
    const at = new Date(today.getFullYear(), today.getMonth(), today.getDate() + d, r.hour, r.minute).getTime();
    if (d === 0 && (skipToday || at <= now)) continue;
    out.push(at);
  }
  return out;
}

/** "7:00 PM" or "19:00", as the phone's locale writes times. */
export function formatTime(r: ReminderTime): string {
  return new Date(2000, 0, 1, r.hour, r.minute).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}
