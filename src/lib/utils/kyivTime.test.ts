import {describe, expect, it} from 'vitest';

import {isKyivStart, kyivStartToUtc, toKyivStart} from './kyivTime';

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
