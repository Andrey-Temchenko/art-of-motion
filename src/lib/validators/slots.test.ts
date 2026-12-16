import {describe, it, expect} from 'vitest';

import {CLUB_LOCATION} from '@/constants/locations';

import {createSlotSchema} from './slots';

describe('createSlotSchema', () => {
  const validData = {
    workout_type_id: '123e4567-e89b-12d3-a456-426614174000',
    location: CLUB_LOCATION.ALPHA,
    kyiv_start: '2026-07-29T18:00',
    duration_minutes: 60,
    max_capacity: 5,
    price: 300
  };

  it('accepts valid slot data', () => {
    const result = createSlotSchema.safeParse(validData);
    expect(result.success).toBe(true);
  });

  // An exact moment instead of a Kyiv start means the browser did the conversion.
  it.each(['', '2026-07-29T15:00:00.000Z', '2026-02-29T18:00'])('rejects "%s" as the Kyiv start', kyiv_start => {
    const result = createSlotSchema.safeParse({...validData, kyiv_start});

    expect(result.error?.issues.map(issue => issue.path)).toEqual([['kyiv_start']]);
  });

  it.each([0, -30, 45.5, NaN])('rejects a duration of %s minutes', duration_minutes => {
    const result = createSlotSchema.safeParse({...validData, duration_minutes});

    expect(result.error?.issues.map(issue => issue.path)).toEqual([['duration_minutes']]);
  });

  it('rejects max_capacity less than 1', () => {
    const invalidData = {...validData, max_capacity: 0};
    const result = createSlotSchema.safeParse(invalidData);
    expect(result.success).toBe(false);
  });
});
