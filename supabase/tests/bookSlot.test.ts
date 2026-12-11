import {createClient} from '@supabase/supabase-js';
import {afterEach, beforeAll, describe, expect, it, vi} from 'vitest';

import {BOOKING_STATUS} from '@/constants/bookingStatus';
import {CLUB_LOCATION} from '@/constants/locations';
import {SLOT_STATUS} from '@/constants/slotStatus';

import type {Database} from '@/types/database.types';

import {createClient as createServerClient} from '@/lib/supabase/server';

import {bookSlot, cancelBooking, getClientBookings} from '@/services/bookingService';

// The repositories talk to Supabase as the signed-in client, so RLS and triggers decide the outcome.
vi.mock('@/lib/supabase/server', () => ({createClient: vi.fn()}));
vi.mock('@/lib/telegram/notifyAdmin', () => ({notifyAdmin: vi.fn()}));

// Seeded fixtures (supabase/seed.sql).
const SEED_WORKOUT_TYPE_ID = '2335f652-e898-40d7-9486-a6a20f05b91a';
const DAY_MS = 24 * 60 * 60 * 1000;

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const admin = createClient<Database>(supabaseUrl, process.env.SUPABASE_SECRET_KEY!, {
  auth: {autoRefreshToken: false, persistSession: false}
});
const client = createClient<Database>(supabaseUrl, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
  auth: {autoRefreshToken: false, persistSession: false}
});

let clientId: string;
const createdSlotIds: string[] = [];

async function createSlot(startsInDays: number, maxCapacity = 10): Promise<string> {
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
      status: SLOT_STATUS.SCHEDULED
    })
    .select('id')
    .single();
  if (error) throw error;
  createdSlotIds.push(data.id);
  return data.id;
}

async function bookingsFor(slotId: string) {
  const bookings = await getClientBookings(clientId);
  return bookings.filter(b => b.slot.id === slotId);
}

beforeAll(async () => {
  const {data, error} = await client.auth.signInWithPassword({
    email: process.env.TEST_USER_EMAIL ?? 'user@test.com',
    password: process.env.TEST_USER_PASSWORD ?? 'TestPass123!'
  });
  if (error) throw error;
  clientId = data.user.id;
  vi.mocked(createServerClient).mockResolvedValue(client as Awaited<ReturnType<typeof createServerClient>>);
});

afterEach(async () => {
  if (createdSlotIds.length === 0) return;
  const {error} = await admin.from('slots').delete().in('id', createdSlotIds.splice(0));
  if (error) throw error;
});

// Slots start far in the future, past any cancellation deadline, on days the
// other DB test files do not use.
describe('a client booking a slot', () => {
  it('is told the slot is already booked when they book it a second time, and keeps one booking', async () => {
    const slotId = await createSlot(70);
    await bookSlot(slotId, clientId);

    await expect(bookSlot(slotId, clientId)).rejects.toMatchObject({code: 'ALREADY_BOOKED'});
    expect((await bookingsFor(slotId)).map(b => b.status)).toEqual([BOOKING_STATUS.CONFIRMED]);
  });

  it('is told the slot is already booked, not that it is full, when they hold the last place', async () => {
    const slotId = await createSlot(71, 1);
    await bookSlot(slotId, clientId);

    await expect(bookSlot(slotId, clientId)).rejects.toMatchObject({code: 'ALREADY_BOOKED'});
    expect((await bookingsFor(slotId)).map(b => b.status)).toEqual([BOOKING_STATUS.CONFIRMED]);
  });

  it('can book the slot again after cancelling their booking', async () => {
    const slotId = await createSlot(72);
    await bookSlot(slotId, clientId);
    const [booking] = await bookingsFor(slotId);
    expect(await cancelBooking(booking.id, clientId)).toEqual({success: true});

    await expect(bookSlot(slotId, clientId)).resolves.toBeUndefined();
    expect((await bookingsFor(slotId)).map(b => b.status)).toEqual([BOOKING_STATUS.CONFIRMED]);
  });
});
