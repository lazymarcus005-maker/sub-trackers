import { Temporal } from '@js-temporal/polyfill';
import type { Clock } from './clock.js';

export interface ReminderOccurrence {
  occurrenceId: string;
  definitionId: string;
  dueDate: string;
  status: string;
}
export interface ReminderOptions {
  timezone: string;
  localTime?: string;
  defaultOffsetsDays?: readonly number[];
  now?: Temporal.Instant;
  limit?: number;
}
export interface ScheduledReminder {
  dedupeKey: string;
  occurrenceId: string;
  definitionId: string;
  offsetDays: number;
  dueDate: string;
  fireAt: Temporal.Instant;
  fireAtIso: string;
}

export function calculateReminderInstants(
  occurrences: readonly ReminderOccurrence[],
  offsetsByDefinition: Readonly<Record<string, readonly number[] | undefined>>,
  options: ReminderOptions,
  clock: Clock,
): ScheduledReminder[] {
  const localTime = options.localTime ?? '09:00';
  const timeParts = /^(?:[01]\d|2[0-3]):[0-5]\d$/.exec(localTime);
  if (!timeParts) throw new RangeError('Reminder localTime must use HH:mm');
  const [hourText = '09', minuteText = '00'] = localTime.split(':');
  const now = options.now ?? clock.nowInstant();
  const today = clock.todayPlainDate(options.timezone);
  const max = options.limit ?? 60;
  if (!Number.isInteger(max) || max < 0)
    throw new RangeError('Reminder limit must be a nonnegative integer');
  const result: ScheduledReminder[] = [];
  if (max === 0) return result;
  const seen = new Set<string>();
  const eligible = occurrences.filter(
    (item) =>
      ['scheduled', 'partial', 'overdue'].includes(item.status) &&
      Temporal.PlainDate.from(item.dueDate).since(today, { largestUnit: 'days' }).days >= 0 &&
      Temporal.PlainDate.compare(today, item.dueDate) <= 0 &&
      Temporal.PlainDate.compare(item.dueDate, today.add({ days: 30 })) <= 0,
  );
  for (const item of eligible) {
    const due = Temporal.PlainDate.from(item.dueDate);
    const offsets = offsetsByDefinition[item.definitionId] ?? options.defaultOffsetsDays ?? [3, 0];
    for (const offsetDays of offsets) {
      if (!Number.isInteger(offsetDays) || offsetDays < 0 || offsetDays > 365)
        throw new RangeError('Reminder offset must be an integer from 0 to 365');
      const reminderDate = due.subtract({ days: offsetDays });
      const zoned = Temporal.ZonedDateTime.from(
        {
          timeZone: options.timezone,
          year: reminderDate.year,
          month: reminderDate.month,
          day: reminderDate.day,
          hour: Number(hourText),
          minute: Number(minuteText),
        },
        { disambiguation: 'compatible' },
      );
      const fireAt = zoned.toInstant();
      const dedupeKey = `${item.occurrenceId}:${offsetDays}:${options.timezone}:${item.dueDate}`;
      if (fireAt.epochNanoseconds <= now.epochNanoseconds || seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      result.push({
        dedupeKey,
        occurrenceId: item.occurrenceId,
        definitionId: item.definitionId,
        offsetDays,
        dueDate: item.dueDate,
        fireAt,
        fireAtIso: fireAt.toString(),
      });
      if (result.length >= max) return result;
    }
  }
  return result;
}
