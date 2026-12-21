import {describe, expect, it} from 'vitest';

import en from '@/locales/generated/en.json';
import uk from '@/locales/generated/uk.json';

import {getWorkoutLabel} from './workouts';

describe('getWorkoutLabel', () => {
  it('names a workout in the language of the dictionary', () => {
    expect(getWorkoutLabel(en, 'balance_board')).toBe('Balance Board');
    expect(getWorkoutLabel(uk, 'stretching')).toBe('Розтяжка');
  });

  it('gives the key of a workout without a name', () => {
    expect(getWorkoutLabel(en, 'aerial_yoga')).toBe('aerial_yoga');
  });
});
