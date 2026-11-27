import { Temporal } from '@js-temporal/polyfill';

export interface Clock {
  todayPlainDate(timeZone: string): Temporal.PlainDate;
  nowInstant(): Temporal.Instant;
}

export const systemClock: Clock = {
  todayPlainDate(timeZone) {
    return Temporal.Now.zonedDateTimeISO(timeZone).toPlainDate();
  },
  nowInstant() {
    return Temporal.Now.instant();
  },
};

export function fixedClock(today: string, instant = `${today}T12:00:00Z`): Clock {
  const date = Temporal.PlainDate.from(today);
  const now = Temporal.Instant.from(instant);
  return { todayPlainDate: () => date, nowInstant: () => now };
}
