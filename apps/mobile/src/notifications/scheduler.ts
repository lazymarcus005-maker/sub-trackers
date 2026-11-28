import * as Notifications from 'expo-notifications';
import { Linking } from 'react-native';
import {
  calculateReminderInstants,
  fixedClock,
  type ReminderOccurrence,
} from '@subtrackers/domain';
import { getLocalDb } from '../storage/sqlite';
export async function notificationPermission() {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return 'granted' as const;
  if (current.canAskAgain) {
    const result = await Notifications.requestPermissionsAsync();
    return result.granted ? ('granted' as const) : ('denied' as const);
  }
  return 'denied' as const;
}
export async function scheduleReminders(
  definitionId: string,
  occurrenceId: string,
  dueDate: string,
  timeZone: string,
  offsets: readonly number[] = [3, 0],
  localTime = '09:00',
) {
  const occurrence: ReminderOccurrence = {
    occurrenceId,
    definitionId,
    dueDate,
    status: 'scheduled',
  };
  const now = new Date().toISOString();
  const instants = calculateReminderInstants(
    [occurrence],
    { [definitionId]: offsets },
    { timezone: timeZone, localTime },
    fixedClock(now),
  );
  const db = await getLocalDb();
  const ids: string[] = [];
  for (const item of instants) {
    const existing = await db.getFirstAsync<{ os_notification_id: string }>(
      'SELECT os_notification_id FROM scheduled_notifications WHERE dedupe_key=?',
      [item.dedupeKey],
    );
    if (existing) {
      ids.push(existing.os_notification_id);
      continue;
    }
    const osId = await Notifications.scheduleNotificationAsync({
      content: {
        title: 'SubTrackers reminder',
        body: 'A recurring payment is coming up.',
        data: { url: `subtrackers://recurring/${definitionId}?occurrenceId=${occurrenceId}` },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: new Date(item.fireAtIso),
      },
    });
    await db.runAsync(
      'INSERT INTO scheduled_notifications(dedupe_key,occurrence_id,definition_id,os_notification_id,fire_at_iso) VALUES(?,?,?,?,?)',
      [item.dedupeKey, occurrenceId, definitionId, osId, item.fireAtIso],
    );
    ids.push(osId);
  }
  return ids;
}
export async function cancelAllReminders() {
  await Notifications.cancelAllScheduledNotificationsAsync();
  const db = await getLocalDb();
  await db.execAsync('DELETE FROM scheduled_notifications');
}
export function openNotificationUrl(url: string) {
  if (!/^subtrackers:\/\/recurring\/[A-Za-z0-9-]+(?:\?.*)?$/.test(url)) return false;
  void Linking.openURL(url);
  return true;
}
