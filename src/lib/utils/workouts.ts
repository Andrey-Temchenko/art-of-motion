import type {Dictionary} from '@/lib/i18n/types';

/**
 * The name of a workout, for showing it: everywhere else a workout is its key.
 * Gives the key itself when the dictionary has no name for it.
 */
export function getWorkoutLabel(dict: Dictionary, workout: string): string {
  return (dict.workouts as Record<string, string>)[workout] || workout;
}
