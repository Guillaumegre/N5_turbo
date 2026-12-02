/** Local notifications for the daily reminder (no push, no server). */
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

import { reminderTimes, type ReminderTime } from '@/domain/reminders';
import { strings } from '@/strings';

const CHANNEL = 'reminders';
const t = strings.reminders;

// A reminder that fires while the app is open is shown too (quietly).
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

async function ensureChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  // Android 13 shows the permission prompt only once a channel exists.
  await Notifications.setNotificationChannelAsync(CHANNEL, {
    name: t.channel,
    importance: AndroidImportance.DEFAULT,
  });
}

/** Asks for permission if it was never asked. True when reminders can be shown. */
export async function allowNotifications(): Promise<boolean> {
  await ensureChannel();
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  const asked = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } });
  return asked.granted;
}

async function permitted(): Promise<boolean> {
  try {
    return (await Notifications.getPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

/**
 * Replaces the scheduled reminders: none when off, otherwise the next week's. `waiting` is how
 * many cards today's reminder can announce; `skipToday` once today's cards are done.
 */
export async function scheduleReminders(reminder: ReminderTime & { enabled: boolean }, now: number, skipToday: boolean, waiting: number): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync();
  if (!reminder.enabled || !(await permitted())) return;
  await ensureChannel();
  const times = reminderTimes(reminder, now, skipToday);
  const firstDay = new Date(now).toDateString();
  for (const [i, at] of times.entries()) {
    const isToday = new Date(at).toDateString() === firstDay;
    const body = isToday && waiting > 0 ? t.waiting(waiting) : t.bodies[(new Date(at).getDate() + i) % t.bodies.length];
    await Notifications.scheduleNotificationAsync({
      content: { title: t.title, body },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(at), channelId: CHANNEL },
    });
  }
}
