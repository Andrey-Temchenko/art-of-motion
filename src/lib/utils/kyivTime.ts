import {tz} from '@date-fns/tz';
import type {Locale as DateFnsLocale} from 'date-fns';
import {format} from 'date-fns';
import {enUS, ru, uk} from 'date-fns/locale';

import type {Locale} from '@/lib/i18n/config';
import {APP_LOCALES} from '@/lib/i18n/config';

/**
 * Kyiv time, the only time the schedule is run in. A Kyiv date is `YYYY-MM-DD`, a Kyiv time is
 * `HH:mm` and a Kyiv start is `YYYY-MM-DDTHH:mm`: plain strings, which pass between the server and
 * the browser unchanged. A `Date` here is always an exact moment.
 *
 * Built on `Intl` and `@date-fns/tz`, not on date-fns-tz: around a clock change, date-fns-tz gives
 * results that depend on the time zone of the machine.
 */
export const KYIV_TIMEZONE = 'Europe/Kyiv';

const KYIV_START_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

const DATE_FNS_LOCALES: Record<Locale, DateFnsLocale> = {
  [APP_LOCALES.UK]: uk,
  [APP_LOCALES.RU]: ru,
  [APP_LOCALES.EN]: enUS
};

const kyivClock = new Intl.DateTimeFormat('en-US', {
  timeZone: KYIV_TIMEZONE,
  calendar: 'gregory',
  numberingSystem: 'latn',
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit'
});

/** Whether the value is a Kyiv start with a date and a time that exist, such as `2026-07-29T18:00`. */
export function isKyivStart(value: string): boolean {
  if (!KYIV_START_PATTERN.test(value)) return false;
  const ms = readAsUtc(value);
  // 2026-02-29 and 24:00 are read as the next day, so they do not come back the same.
  return !Number.isNaN(ms) && new Date(ms).toISOString().startsWith(value);
}

/** What a clock in Kyiv shows at the moment, without the seconds. */
export function toKyivStart(moment: Date | string): string {
  const parts = new Map(kyivClock.formatToParts(new Date(moment)).map(({type, value}) => [type, value]));
  return `${parts.get('year')}-${parts.get('month')}-${parts.get('day')}T${parts.get('hour')}:${parts.get('minute')}`;
}

/**
 * The moment a clock in Kyiv shows the given start. In the hour that repeats in autumn it is the
 * first of the two; a time skipped in spring becomes an hour later.
 */
export function kyivStartToUtc(start: string): Date {
  const asUtc = readAsUtc(start);
  // A clock change is at most a day away from one side, so one of these offsets is the right one.
  const withOffsetBefore = new Date(asUtc - kyivOffsetAt(asUtc - DAY_MS));
  const withOffsetAfter = new Date(asUtc - kyivOffsetAt(asUtc + DAY_MS));

  if (toKyivStart(withOffsetBefore) === start) return withOffsetBefore;
  if (toKyivStart(withOffsetAfter) === start) return withOffsetAfter;
  return withOffsetBefore;
}

/** The date in Kyiv at the moment: today there, when the moment is now. */
export function toKyivDate(moment: Date | string): string {
  return toKyivStart(moment).slice(0, 'YYYY-MM-DD'.length);
}

/** Whether the value is a Kyiv date that exists, such as `2026-07-29`. */
export function isKyivDate(value: string): boolean {
  return isKyivStart(`${value}T00:00`);
}

/** The weekday of a Kyiv date: 0 is Sunday and 6 is Saturday, as in `DAY_OF_WEEK`. */
export function weekdayOf(date: string): number {
  return new Date(readAsUtc(`${date}T00:00`)).getUTCDay();
}

/** The Kyiv date that many days later. */
export function shiftDate(date: string, days: number): string {
  return new Date(readAsUtc(`${date}T00:00`) + days * DAY_MS).toISOString().slice(0, 'YYYY-MM-DD'.length);
}

/** Writes the moment as a clock in Kyiv shows it, in a `DATE_FORMATS` format. English without a locale. */
export function formatKyivMoment(moment: Date | string, dateFormat: string, locale: Locale = APP_LOCALES.EN): string {
  return format(moment, dateFormat, {in: tz(KYIV_TIMEZONE), locale: DATE_FNS_LOCALES[locale]});
}

/** Writes a Kyiv date, the same day on every machine, in a `DATE_FORMATS` format. English without a locale. */
export function formatKyivDate(date: string, dateFormat: string, locale: Locale = APP_LOCALES.EN): string {
  // Midnight in UTC, read back in UTC: only the date matters.
  return format(`${date}T00:00Z`, dateFormat, {in: tz('UTC'), locale: DATE_FNS_LOCALES[locale]});
}

// helper methods

/** The milliseconds of a start read as if it were in UTC. */
function readAsUtc(start: string): number {
  return Date.parse(`${start}Z`);
}

/** How far Kyiv is ahead of UTC at a moment that falls on a whole minute. */
function kyivOffsetAt(ms: number): number {
  return readAsUtc(toKyivStart(new Date(ms))) - ms;
}
