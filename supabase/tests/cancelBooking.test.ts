import {createClient} from '@supabase/supabase-js';
import {afterEach, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';

import {BOOKING_STATUS} from '@/constants/bookingStatus';
import {CLUB_LOCATION} from '@/constants/locations';
import {SLOT_STATUS} from '@/constants/slotStatus';

import type {Database} from '@/types/database.types';

import {createClient as createServerClient} from '@/lib/supabase/server';
import {notifyAdmin} from '@/lib/telegram/notifyAdmin';

import {cancelBooking, getClientBookings} from '@/services/bookingService';

// The repositories talk to Supabase as the signed-in client, so RLS decides what an UPDATE touches.
vi.mock('@/lib/supabase/server', () => ({createClient: vi.fn()}));
vi.mock('@/lib/telegram/notifyAdmin', () => ({notifyAdmin: vi.fn()}));

// Seeded fixtures (supabase/seed.sql).
const SEED_WORKOUT_TYPE_ID = '2335f652-e898-40d7-9486-a6a20f05b91a';
const HOUR_MS = 60 * 60 * 1000;
const DEADLINE_HOURS = 24;

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const admin = createClient<Database>(supabaseUrl, process.env.SUPABASE_SECRET_KEY!, {
  auth: {autoRefreshToken: false, persistSession: false}
});
const client = createClient<Database>(supabaseUrl, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
  auth: {autoRefreshToken: false, persistSession: false}
});

let clientId: string;
const createdSlotIds: string[] = [];

async function createConfirmedBooking(startsInHours: number, ownerId = clientId): Promise<string> {
  const start = new Date(Date.now() + startsInHours * HOUR_MS);
  const end = new Date(start.getTime() + HOUR_MS);
  const {data: slot, error: slotError} = await admin
    .from('slots')
    .insert({
      workout_type_id: SEED_WORKOUT_TYPE_ID,
      start_time: start.toISOString(),
      end_time: end.toISOString(),
      location: CLUB_LOCATION.ALPHA,
      price: 0,
      max_capacity: 10,
      cancellation_deadline_hours: DEADLINE_HOURS,
      status: SLOT_STATUS.SCHEDULED
    })
    .select('id')
    .single();
  if (slotError) throw slotError;
  createdSlotIds.push(slot.id);

  const {data: booking, error: bookingError} = await admin
    .from('bookings')
    .insert({slot_id: slot.id, client_id: ownerId, status: BOOKING_STATUS.CONFIRMED})
    .select('id')
    .single();
  if (bookingError) throw bookingError;
  return booking.id;
}

async function statusOf(bookingId: string) {
  const bookings = await getClientBookings(clientId);
  return bookings.find(b => b.id === bookingId)?.status;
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

beforeEach(() => {
  vi.mocked(notifyAdmin).mockClear();
});

afterEach(async () => {
  if (createdSlotIds.length === 0) return;
  const {error} = await admin.from('slots').delete().in('id', createdSlotIds.splice(0));
  if (error) throw error;
});

describe('a client cancelling their booking', () => {
  it('is refused after the cancellation deadline, keeps the booking and notifies nobody', async () => {
    const bookingId = await createConfirmedBooking(DEADLINE_HOURS - 1);

    const result = await cancelBooking(bookingId, clientId);

    expect(result).toEqual({success: false, code: 'CANCELLATION_NOT_ALLOWED'});
    expect(await statusOf(bookingId)).toBe(BOOKING_STATUS.CONFIRMED);
    expect(notifyAdmin).not.toHaveBeenCalled();
  });

  it('succeeds before the cancellation deadline, cancels the booking and notifies the admin once', async () => {
    const bookingId = await createConfirmedBooking(DEADLINE_HOURS + 1);

    const result = await cancelBooking(bookingId, clientId);

    expect(result).toEqual({success: true});
    expect(await statusOf(bookingId)).toBe(BOOKING_STATUS.CANCELLED);
    expect(notifyAdmin).toHaveBeenCalledTimes(1);
  });

  it("cannot cancel another person's booking, even when passing that person's id", async () => {
    const {data: otherPerson, error: profileError} = await admin
      .from('profiles')
      .select('id')
      .eq('email', process.env.TEST_ADMIN_EMAIL ?? 'admin@test.com')
      .single();
    if (profileError) throw profileError;
    const bookingId = await createConfirmedBooking(DEADLINE_HOURS + 1, otherPerson.id);

    const result = await cancelBooking(bookingId, otherPerson.id);

    expect(result).toEqual({success: false, code: 'CANCELLATION_NOT_ALLOWED'});
    const {data: booking} = await admin.from('bookings').select('status').eq('id', bookingId).single();
    expect(booking?.status).toBe(BOOKING_STATUS.CONFIRMED);
    expect(notifyAdmin).not.toHaveBeenCalled();
  });
});
