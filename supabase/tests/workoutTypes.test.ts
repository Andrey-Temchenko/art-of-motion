import {afterEach, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';

import {getWorkoutTypes} from '@/services/workoutTypeService';

import dictionary from '@/locales/dictionary.json';

import {
  actAs,
  admin,
  client,
  PERMISSION_DENIED,
  SEED_WORKOUT_TYPE,
  serviceRole,
  signInSeededPeople,
  visitor
} from './helpers';

vi.mock('@/lib/supabase/server', () => ({createClient: vi.fn()}));

/** Only this file uses these titles, so it finds its workout types and cleans them up. */
const OWN_TITLE = 'workout_types_test';
const CLIENTS_TITLE = 'workout_types_test_by_client';

/** Every workout type as the database holds it. */
async function storedWorkoutTypes() {
  const {data, error} = await serviceRole.from('workout_types').select('*').order('id');
  if (error) throw error;
  return data;
}

async function deleteOwnWorkoutTypes(): Promise<void> {
  const {error} = await serviceRole.from('workout_types').delete().in('title', [OWN_TITLE, CLIENTS_TITLE]);
  if (error) throw error;
}

beforeAll(signInSeededPeople);

afterEach(deleteOwnWorkoutTypes);

describe('who reads the workout types', () => {
  it.each([
    {who: 'a visitor without a session', connection: visitor},
    {who: 'a client', connection: client},
    {who: 'an admin', connection: admin}
  ])('lets $who read them all', async ({connection}) => {
    actAs(connection);

    const workoutTypes = await getWorkoutTypes();

    expect(workoutTypes).toContainEqual(expect.objectContaining(SEED_WORKOUT_TYPE));
    expect(workoutTypes.toSorted((a, b) => a.id.localeCompare(b.id))).toEqual(await storedWorkoutTypes());
  });
});

it('lists the workout types by title', async () => {
  actAs(visitor);

  const titles = (await getWorkoutTypes()).map(({title}) => title);

  expect(titles).toEqual(titles.toSorted((a, b) => a.localeCompare(b)));
});

// A developer adds a workout with a migration and its name in the dictionary. Without the name people see the key.
it('has a name in the dictionary for every workout', async () => {
  const withoutName = (await storedWorkoutTypes())
    .map(({title}) => title)
    .filter(workout => !Object.hasOwn(dictionary.workouts, workout));

  expect(withoutName).toEqual([]);
});

// The app has no service for these attempts: the client writes through their own session.
describe('a client writing workout types directly', () => {
  let workoutTypeId: string;

  // Not a seeded one: deleting a workout type deletes its slots, so a hole in the rule would break the other files.
  beforeEach(async () => {
    const {data, error} = await serviceRole.from('workout_types').insert({title: OWN_TITLE}).select('id').single();
    if (error) throw error;
    workoutTypeId = data.id;
  });

  it('is refused a new one, and the rows stay as they were', async () => {
    const before = await storedWorkoutTypes();

    const {error} = await client.from('workout_types').insert({title: CLIENTS_TITLE});

    expect(error?.code).toBe(PERMISSION_DENIED);
    expect(await storedWorkoutTypes()).toEqual(before);
  });

  // The policy hides the row from a change, so there is nothing to change or delete, and no error.
  it('does not change one, and the rows stay as they were', async () => {
    const before = await storedWorkoutTypes();

    const {error} = await client.from('workout_types').update({title: CLIENTS_TITLE}).eq('id', workoutTypeId);

    expect(error).toBeNull();
    expect(await storedWorkoutTypes()).toEqual(before);
  });

  it('does not delete one, and the rows stay as they were', async () => {
    const before = await storedWorkoutTypes();

    const {error} = await client.from('workout_types').delete().eq('id', workoutTypeId);

    expect(error).toBeNull();
    expect(await storedWorkoutTypes()).toEqual(before);
  });
});
