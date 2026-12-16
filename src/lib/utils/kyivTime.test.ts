import {describe, expect, it} from 'vitest';

import {DATE_FORMATS} from '@/constants/dateFormats';
import {DAY_OF_WEEK} from '@/constants/dayOfWeek';

import {APP_LOCALES} from '@/lib/i18n/config';

import {
  formatKyivDate,
  formatKyivMoment,
  isKyivDate,
  isKyivStart,
  kyivStartToUtc,
  shiftDate,
  toKyivDate,
  toKyivStart,
  weekdayOf
} from './kyivTime';

it('runs in a zone far from Kyiv, or these tests would pass by accident', () => {
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('America/New_York');
});

/** A Kyiv start and the same moment in UTC. Kyiv is UTC+3 in summer and UTC+2 in winter. */
const SAME_MOMENT = [
  {when: 'in summer', kyiv: '2026-07-29T18:00', utc: '2026-07-29T15:00:00.000Z'},
  {when: 'in winter', kyiv: '2026-01-15T18:00', utc: '2026-01-15T16:00:00.000Z'},
  {when: 'at midnight, still the previous day in UTC', kyiv: '2026-07-30T00:00', utc: '2026-07-29T21:00:00.000Z'},
  {when: 'a minute before midnight', kyiv: '2026-07-29T23:59', utc: '2026-07-29T20:59:00.000Z'},
  {when: 'at the end of a month', kyiv: '2026-02-28T23:30', utc: '2026-02-28T21:30:00.000Z'},
  {when: 'at the start of a month', kyiv: '2026-03-01T00:30', utc: '2026-02-28T22:30:00.000Z'},
  {when: 'on a leap day', kyiv: '2028-02-29T01:00', utc: '2028-02-28T23:00:00.000Z'},
  {when: 'at the end of a year', kyiv: '2026-12-31T23:30', utc: '2026-12-31T21:30:00.000Z'},
  {when: 'at the start of a year', kyiv: '2027-01-01T01:00', utc: '2026-12-31T23:00:00.000Z'},
  // Kyiv moves from 03:00 to 04:00 on 2026-03-29 and from 04:00 back to 03:00 on 2026-10-25.
  {when: 'a minute before the clock moves forward', kyiv: '2026-03-29T02:59', utc: '2026-03-29T00:59:00.000Z'},
  {when: 'as the clock moves forward', kyiv: '2026-03-29T04:00', utc: '2026-03-29T01:00:00.000Z'},
  {when: 'before the hour that repeats', kyiv: '2026-10-25T02:30', utc: '2026-10-24T23:30:00.000Z'},
  {when: 'the first time an hour repeats', kyiv: '2026-10-25T03:30', utc: '2026-10-25T00:30:00.000Z'},
  {when: 'after the hour that repeats', kyiv: '2026-10-25T04:00', utc: '2026-10-25T02:00:00.000Z'},
  // The clock changes of the zone these tests run in must not matter.
  {when: 'at a time New York skips', kyiv: '2026-03-08T02:30', utc: '2026-03-08T00:30:00.000Z'},
  {when: 'at a time New York repeats', kyiv: '2026-11-01T01:30', utc: '2026-10-31T23:30:00.000Z'}
];

describe('kyivStartToUtc', () => {
  it.each(SAME_MOMENT)('finds the moment $when', ({kyiv, utc}) => {
    expect(kyivStartToUtc(kyiv).toISOString()).toBe(utc);
  });

  it('moves a time the clock skips an hour later, when Kyiv shows 04:30', () => {
    expect(kyivStartToUtc('2026-03-29T03:30').toISOString()).toBe('2026-03-29T01:30:00.000Z');
  });
});

describe('toKyivStart', () => {
  it.each(SAME_MOMENT)('shows the Kyiv date and time $when', ({kyiv, utc}) => {
    expect(toKyivStart(new Date(utc))).toBe(kyiv);
  });

  it('shows the repeated hour the second time too', () => {
    expect(toKyivStart(new Date('2026-10-25T01:30:00.000Z'))).toBe('2026-10-25T03:30');
  });

  it('reads a timestamp as the database sends it, and drops the seconds', () => {
    expect(toKyivStart('2026-07-29T15:07:42.123456+00:00')).toBe('2026-07-29T18:07');
  });
});

describe('isKyivStart', () => {
  it.each(['2026-07-29T18:00', '2028-02-29T00:00', '2026-12-31T23:59'])('accepts %s', value => {
    expect(isKyivStart(value)).toBe(true);
  });

  it.each([
    '',
    '2026-07-29',
    '2026-07-29T18:00:00',
    '2026-07-29T18:00Z',
    '2026-07-29 18:00',
    '2026-02-29T18:00',
    '2026-13-01T18:00',
    '2026-07-29T24:00',
    '2026-07-29T18:60'
  ])('refuses "%s"', value => {
    expect(isKyivStart(value)).toBe(false);
  });
});

describe('toKyivDate', () => {
  it.each([
    {when: 'in the daytime', utc: '2026-07-29T12:00:00Z', date: '2026-07-29'},
    {when: 'a minute before midnight in Kyiv', utc: '2026-07-29T20:59:59Z', date: '2026-07-29'},
    {when: 'at midnight in Kyiv, still the previous day in UTC', utc: '2026-07-29T21:00:00Z', date: '2026-07-30'},
    {when: 'in winter, still the previous year in UTC', utc: '2026-12-31T22:30:00Z', date: '2027-01-01'}
  ])('gives the Kyiv date $when', ({utc, date}) => {
    expect(toKyivDate(new Date(utc))).toBe(date);
  });
});

describe('isKyivDate', () => {
  it.each(['2026-07-29', '2028-02-29'])('accepts %s', value => {
    expect(isKyivDate(value)).toBe(true);
  });

  it.each(['', '2026-02-29', '2026-13-01', '2026-7-29', '29.07.2026', '2026-07-29T18:00'])('refuses "%s"', value => {
    expect(isKyivDate(value)).toBe(false);
  });
});

describe('weekdayOf', () => {
  it.each([
    {date: '2026-08-02', day: 'SUNDAY' as const},
    {date: '2026-08-05', day: 'WEDNESDAY' as const},
    {date: '2026-03-29', day: 'SUNDAY' as const},
    {date: '2028-02-29', day: 'TUESDAY' as const},
    {date: '2027-01-01', day: 'FRIDAY' as const}
  ])('finds that $date is a $day', ({date, day}) => {
    expect(weekdayOf(date)).toBe(DAY_OF_WEEK[day]);
  });
});

describe('shiftDate', () => {
  it.each([
    {what: 'by no days', date: '2026-07-29', days: 0, result: '2026-07-29'},
    {what: 'into the next month', date: '2026-07-29', days: 7, result: '2026-08-05'},
    {what: 'into the next year', date: '2026-12-31', days: 1, result: '2027-01-01'},
    {what: 'over a leap day', date: '2028-02-28', days: 2, result: '2028-03-01'},
    {what: 'over the clock change in spring', date: '2026-03-28', days: 2, result: '2026-03-30'},
    {what: 'over the clock change in autumn', date: '2026-10-24', days: 2, result: '2026-10-26'},
    {what: 'backwards', date: '2026-03-01', days: -1, result: '2026-02-28'}
  ])('shifts a date $what', ({date, days, result}) => {
    expect(shiftDate(date, days)).toBe(result);
  });
});

describe('formatKyivMoment', () => {
  it.each(SAME_MOMENT)('writes the Kyiv date and time $when', ({kyiv, utc}) => {
    expect(formatKyivMoment(new Date(utc), "yyyy-MM-dd'T'HH:mm")).toBe(kyiv);
  });

  it('writes the repeated hour the second time too', () => {
    expect(formatKyivMoment('2026-10-25T01:30:00.000Z', DATE_FORMATS.TIME_ONLY)).toBe('03:30');
  });

  it('reads a timestamp as the database sends it', () => {
    expect(formatKyivMoment('2026-07-29T22:07:42.123456+00:00', DATE_FORMATS.DATETIME_SHORT)).toBe('30.07.2026 01:07');
  });

  it.each([
    {locale: APP_LOCALES.UK, text: '30 липня, 01:00'},
    {locale: APP_LOCALES.RU, text: '30 июля, 01:00'},
    {locale: APP_LOCALES.EN, text: '30 July, 01:00'},
    {locale: undefined, text: '30 July, 01:00'}
  ])('names the month in the language $locale', ({locale, text}) => {
    expect(formatKyivMoment('2026-07-29T22:00:00Z', DATE_FORMATS.DAY_MONTH_TIME, locale)).toBe(text);
  });
});

describe('formatKyivDate', () => {
  it.each([
    {date: '2026-07-29', text: '29.07.2026'},
    {date: '2027-01-01', text: '01.01.2027'},
    {date: '2028-02-29', text: '29.02.2028'},
    // The days the clock changes in Kyiv and in New York.
    {date: '2026-03-29', text: '29.03.2026'},
    {date: '2026-10-25', text: '25.10.2026'},
    {date: '2026-03-08', text: '08.03.2026'},
    {date: '2026-11-01', text: '01.11.2026'}
  ])('writes $date as the same day', ({date, text}) => {
    expect(formatKyivDate(date, DATE_FORMATS.DISPLAY_DATE_SHORT)).toBe(text);
  });

  it.each([
    {locale: APP_LOCALES.UK, text: 'середа, 29 липня'},
    {locale: APP_LOCALES.RU, text: 'среда, 29 июля'},
    {locale: APP_LOCALES.EN, text: 'Wednesday, 29 July'}
  ])('names the weekday and the month in the language $locale', ({locale, text}) => {
    expect(formatKyivDate('2026-07-29', DATE_FORMATS.WEEKDAY_DAY_MONTH, locale)).toBe(text);
  });
});
