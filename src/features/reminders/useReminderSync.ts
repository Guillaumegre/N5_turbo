import { useEffect } from 'react';

import { useSettings, useTodayCounts } from '@/data/DataProvider';

import { scheduleReminders } from './notifications';

/**
 * Keeps the scheduled reminders in step with the setting and today's cards: today's reminder
 * says how many cards are left, and is dropped once they are done. Mounted once at the root;
 * waits for a pause in answering before rescheduling.
 */
export function useReminderSync() {
  const { reminder } = useSettings();
  const counts = useTodayCounts();
  const waiting = counts.new + counts.learning + counts.due;
  const { enabled, hour, minute } = reminder;
  const day = new Date().toDateString();
  useEffect(() => {
    const timer = setTimeout(() => {
      scheduleReminders({ enabled, hour, minute }, Date.now(), waiting === 0, waiting).catch(() => {});
    }, 1500);
    return () => clearTimeout(timer);
  }, [enabled, hour, minute, waiting, day]);
}
