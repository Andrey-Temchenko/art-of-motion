import {createClient} from '@supabase/supabase-js';
import {afterEach, beforeAll, describe, expect, it} from 'vitest';

import {BOOKING_CANCELLED_BY} from '@/constants/bookingCancelledBy';
import {BOOKING_OUTCOME} from '@/constants/bookingOutcome';
import type {BookingStatusType} from '@/constants/bookingStatus';
import {BOOKING_STATUS} from '@/constants/bookingStatus';
import {CLUB_LOCATION} from '@/constants/locations';
import {SLOT_STATUS} from '@/constants/slotStatus';

import type {Database} from '@/types/database.types';

// ADR-0001: book_slot and cancel_booking are the only way a signed-in user changes a booking.
// These tests talk to the database the way any visitor of the site can, with the public key and
// their own session, and check that nothing else gets through.

// Seeded fixtures (supabase/seed.sql).
const SEED_WORKOUT_TYPE_ID = '2335f652-e898-40d7-9486-a6a20f05b91a';
const DAY_MS = 24 * 60 * 60 * 1000;
// Postgres insufficient_privilege: the role may not write the table at all.
const PERMISSION_DENIED = '42501';
// Postgres check_violation.
const CHECK_VIOLATION = '23514';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const serviceRole = createClient<Database>(supabaseUrl, process.env.SUPABASE_SECRET_KEY!, {
  auth: {autoRefreshToken: false, persistSession: false}
});

function newSessionClient() {
  return createClient<Database>(supabaseUrl, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: {autoRefreshToken: false, persistSession: false}
  });
}

const client = newSessionClient();
const adminUser = newSessionClient();

let clientId: string;
// The seeded admin also holds bookings: to the client, the admin's bookings are someone else's.
let someoneElseId: string;
const createdSlotIds: string[] = [];

/** A scheduled slot far in the future, on days the other DB test files do not use. */
async function createSlot(startsInDays: number): Promise<string> {
  const start = new Date(Date.now() + startsInDays * DAY_MS);
  const end = new Date(start.getTime() + 60 * 60 * 1000);
  const {data, error} = await serviceRole
    .from('slots')
    .insert({
      workout_type_id: SEED_WORKOUT_TYPE_ID,
      start_time: start.toISOString(),
      end_time: end.toISOString(),
      location: CLUB_LOCATION.ALPHA,
      price: 0,
      max_capacity: 10,
      cancellation_deadline_hours: 24,
      status: SLOT_STATUS.SCHEDULED
    })
    .select('id')
    .single();
  if (error) throw error;
  createdSlotIds.push(data.id);
  return data.id;
}

/** Bookings on a slot as the database holds them: each client's booking status. */
async function bookingsOn(slotId: string): Promise<Record<string, BookingStatusType>> {
  const {data, error} = await serviceRole.from('bookings').select('client_id, status').eq('slot_id', slotId);
  if (error) throw error;
  return Object.fromEntries(data.map(booking => [booking.client_id, booking.status]));
}

/** Records a booking the way a trusted context (seed, service role) does, outside the booking functions. A cancelled one was cancelled by its holder. */
async function holdBooking(slotId: string, holderId: string, status: BookingStatusType): Promise<string> {
  const {data, error} = await serviceRole
    .from('bookings')
    .insert({
      slot_id: slotId,
      client_id: holderId,
      status,
      cancelled_by: status === BOOKING_STATUS.CANCELLED ? BOOKING_CANCELLED_BY.CLIENT : null
    })
    .select('id')
    .single();
  if (error) throw error;
  return data.id;
}

beforeAll(async () => {
  const {data, error} = await client.auth.signInWithPassword({
    email: process.env.TEST_USER_EMAIL ?? 'user@test.com',
    password: process.env.TEST_USER_PASSWORD ?? 'TestPass123!'
  });
  if (error) throw error;
  clientId = data.user.id;

  const {data: admin, error: adminError} = await adminUser.auth.signInWithPassword({
    email: process.env.TEST_ADMIN_EMAIL ?? 'admin@test.com',
    password: process.env.TEST_ADMIN_PASSWORD ?? 'TestPass123!'
  });
  if (adminError) throw adminError;
  someoneElseId = admin.user.id;
});

afterEach(async () => {
  if (createdSlotIds.length === 0) return;
  const {error} = await serviceRole.from('slots').delete().in('id', createdSlotIds.splice(0));
  if (error) throw error;
});

describe('a signed-in user writing bookings directly', () => {
  it('is refused a booking of their own on a bookable slot, and gets none', async () => {
    const slotId = await createSlot(90);

    const {error} = await client.from('bookings').insert({slot_id: slotId, client_id: clientId});

    expect(error?.code).toBe(PERMISSION_DENIED);
    expect(await bookingsOn(slotId)).toEqual({});
  });

  it.each([
    {change: 'cancel', startsInDays: 91, from: BOOKING_STATUS.CONFIRMED, to: BOOKING_STATUS.CANCELLED},
    {change: 'rebook', startsInDays: 92, from: BOOKING_STATUS.CANCELLED, to: BOOKING_STATUS.CONFIRMED}
  ])('is refused when they $change their own booking, and it stays as it is', async ({startsInDays, from, to}) => {
    const slotId = await createSlot(startsInDays);
    const bookingId = await holdBooking(slotId, clientId, from);

    const {error} = await client.from('bookings').update({status: to}).eq('id', bookingId);

    expect(error?.code).toBe(PERMISSION_DENIED);
    expect(await bookingsOn(slotId)).toEqual({[clientId]: from});
  });

  it("is refused when they cancel someone else's booking, and it stays as it is", async () => {
    const slotId = await createSlot(93);
    const bookingId = await holdBooking(slotId, someoneElseId, BOOKING_STATUS.CONFIRMED);

    const {error} = await client.from('bookings').update({status: BOOKING_STATUS.CANCELLED}).eq('id', bookingId);

    expect(error?.code).toBe(PERMISSION_DENIED);
    expect(await bookingsOn(slotId)).toEqual({[someoneElseId]: BOOKING_STATUS.CONFIRMED});
  });
});

describe('a trusted context writing a booking directly', () => {
  it.each([
    {
      what: 'a cancelled booking without who cancelled it',
      startsInDays: 97,
      status: BOOKING_STATUS.CANCELLED,
      by: null
    },
    {
      what: 'a confirmed booking with who cancelled it',
      startsInDays: 98,
      status: BOOKING_STATUS.CONFIRMED,
      by: BOOKING_CANCELLED_BY.CLIENT
    }
  ])('is refused $what', async ({startsInDays, status, by}) => {
    const slotId = await createSlot(startsInDays);

    const {error} = await serviceRole
      .from('bookings')
      .insert({slot_id: slotId, client_id: clientId, status, cancelled_by: by});

    expect(error?.code).toBe(CHECK_VIOLATION);
    expect(await bookingsOn(slotId)).toEqual({});
  });
});

describe("a signed-in user calling cancel_booking on someone else's booking", () => {
  it('is told it is not found, and it stays as it is', async () => {
    const slotId = await createSlot(94);
    const bookingId = await holdBooking(slotId, someoneElseId, BOOKING_STATUS.CONFIRMED);

    const {data, error} = await client.rpc('cancel_booking', {booking_id: bookingId});

    expect(error).toBeNull();
    expect(data?.outcome).toBe(BOOKING_OUTCOME.NOT_FOUND);
    expect(await bookingsOn(slotId)).toEqual({[someoneElseId]: BOOKING_STATUS.CONFIRMED});
  });
});

describe('cancelling a slot', () => {
  it.each([
    {by: 'the service role', startsInDays: 95, caller: serviceRole},
    {by: 'an admin', startsInDays: 96, caller: adminUser}
  ])('by $by still cancels every confirmed booking on it', async ({startsInDays, caller}) => {
    const slotId = await createSlot(startsInDays);
    await holdBooking(slotId, clientId, BOOKING_STATUS.CONFIRMED);
    await holdBooking(slotId, someoneElseId, BOOKING_STATUS.CONFIRMED);

    const {error} = await caller.from('slots').update({status: SLOT_STATUS.CANCELLED}).eq('id', slotId);

    expect(error).toBeNull();
    expect(await bookingsOn(slotId)).toEqual({
      [clientId]: BOOKING_STATUS.CANCELLED,
      [someoneElseId]: BOOKING_STATUS.CANCELLED
    });
  });
});
