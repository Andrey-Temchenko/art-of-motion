import {createClient} from '@supabase/supabase-js';
import {afterEach, beforeAll, describe, expect, it} from 'vitest';

import {CLUB_LOCATION} from '@/constants/locations';
import type {SlotStatusType} from '@/constants/slotStatus';
import {SLOT_STATUS} from '@/constants/slotStatus';

import type {Database} from '@/types/database.types';

// Seeded fixtures (supabase/seed.sql).
const SEED_WORKOUT_TYPE_ID = '2335f652-e898-40d7-9486-a6a20f05b91a';
const SLOT_NOT_BOOKABLE = 'P0005';
const SLOT_FULL = 'P0001';
const DAY_MS = 24 * 60 * 60 * 1000;

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const admin = createClient<Database>(supabaseUrl, process.env.SUPABASE_SECRET_KEY!, {
  auth: {autoRefreshToken: false, persistSession: false}
});
// What any visitor of the site can do with the public key and their own session.
const client = createClient<Database>(supabaseUrl, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
  auth: {autoRefreshToken: false, persistSession: false}
});

let clientId: string;
const createdSlotIds: string[] = [];

async function createSlot(startsInDays: number, status: SlotStatusType, maxCapacity = 10): Promise<string> {
  const start = new Date(Date.now() + startsInDays * DAY_MS);
  const end = new Date(start.getTime() + 60 * 60 * 1000);
  const {data, error} = await admin
    .from('slots')
    .insert({
      workout_type_id: SEED_WORKOUT_TYPE_ID,
      start_time: start.toISOString(),
      end_time: end.toISOString(),
      location: CLUB_LOCATION.ALPHA,
      price: 0,
      max_capacity: maxCapacity,
      cancellation_deadline_hours: 24,
      status
    })
    .select('id')
    .single();
  if (error) throw error;
  createdSlotIds.push(data.id);
  return data.id;
}

function bookDirectly(slotId: string) {
  return client.from('bookings').insert({slot_id: slotId, client_id: clientId}).select('id').single();
}

beforeAll(async () => {
  const {data, error} = await client.auth.signInWithPassword({
    email: process.env.TEST_USER_EMAIL ?? 'user@test.com',
    password: process.env.TEST_USER_PASSWORD ?? 'TestPass123!'
  });
  if (error) throw error;
  clientId = data.user.id;
});

afterEach(async () => {
  if (createdSlotIds.length === 0) return;
  const {error} = await admin.from('slots').delete().in('id', createdSlotIds.splice(0));
  if (error) throw error;
});

describe('booking a slot directly through the database', () => {
  it('rejects a booking for a cancelled slot', async () => {
    const slotId = await createSlot(60, SLOT_STATUS.CANCELLED);

    const {data, error} = await bookDirectly(slotId);

    expect(data).toBeNull();
    expect(error?.code).toBe(SLOT_NOT_BOOKABLE);
  });

  it('accepts a booking for a scheduled slot in the future', async () => {
    const slotId = await createSlot(61, SLOT_STATUS.SCHEDULED);

    const {data, error} = await bookDirectly(slotId);

    expect(error).toBeNull();
    expect(data?.id).toEqual(expect.any(String));
  });

  it('rejects a booking for a slot that has already started, even if it is still scheduled', async () => {
    const slotId = await createSlot(-60, SLOT_STATUS.SCHEDULED);

    const {data, error} = await bookDirectly(slotId);

    expect(data).toBeNull();
    expect(error?.code).toBe(SLOT_NOT_BOOKABLE);
  });

  it('rejects a booking when other people have taken every place', async () => {
    const slotId = await createSlot(62, SLOT_STATUS.SCHEDULED, 1);
    const {data: otherPerson, error: profileError} = await admin
      .from('profiles')
      .select('id')
      .eq('email', process.env.TEST_ADMIN_EMAIL ?? 'admin@test.com')
      .single();
    if (profileError) throw profileError;
    const {error: takenError} = await admin.from('bookings').insert({slot_id: slotId, client_id: otherPerson.id});
    if (takenError) throw takenError;

    const {data, error} = await bookDirectly(slotId);

    expect(data).toBeNull();
    expect(error?.code).toBe(SLOT_FULL);
  });
});
