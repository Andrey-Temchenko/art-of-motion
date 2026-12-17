import {createClient} from '@supabase/supabase-js';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';

import {BOOKING_CANCELLED_BY} from '@/constants/bookingCancelledBy';
import {BOOKING_OUTCOME} from '@/constants/bookingOutcome';
import type {BookingStatusType} from '@/constants/bookingStatus';
import {BOOKING_STATUS} from '@/constants/bookingStatus';
import {CLUB_LOCATION} from '@/constants/locations';
import type {SlotStatusType} from '@/constants/slotStatus';
import {SLOT_STATUS} from '@/constants/slotStatus';

import type {Database} from '@/types/database.types';

import {createClient as createServerClient} from '@/lib/supabase/server';
import {formatBookingCreatedMessage} from '@/lib/telegram/messages';
import {notifyAdmin} from '@/lib/telegram/notifyAdmin';

import {bookSlot} from '@/services/bookingService';

// The service talks to Supabase as the signed-in client, so book_slot decides the outcome.
vi.mock('@/lib/supabase/server', () => ({createClient: vi.fn()}));
vi.mock('@/lib/telegram/notifyAdmin', () => ({notifyAdmin: vi.fn()}));

// Seeded fixtures (supabase/seed.sql).
const SEED_WORKOUT_TYPE_ID = '2335f652-e898-40d7-9486-a6a20f05b91a';
const SEED_WORKOUT_TITLE = 'mfr';
const DAY_MS = 24 * 60 * 60 * 1000;
const OTHER_CLIENT = {
  email: 'book-slot-other-client@test.local',
  password: 'OtherPass123!',
  name: 'Other Client',
  phone: '+380501112233'
};

type ServerClient = Awaited<ReturnType<typeof createServerClient>>;

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const admin = createClient<Database>(supabaseUrl, process.env.SUPABASE_SECRET_KEY!, {
  auth: {autoRefreshToken: false, persistSession: false}
});

function newSessionClient() {
  return createClient<Database>(supabaseUrl, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: {autoRefreshToken: false, persistSession: false}
  });
}

const client = newSessionClient();
const otherClient = newSessionClient();

let clientId: string;
let otherClientId: string;
const createdSlotIds: string[] = [];

async function createSlot({
  startsInDays,
  maxCapacity = 10,
  status = SLOT_STATUS.SCHEDULED
}: {
  startsInDays: number;
  maxCapacity?: number;
  status?: SlotStatusType;
}): Promise<string> {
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

/** Bookings on a slot as the database holds them: each client's booking status. */
async function bookingsOn(slotId: string): Promise<Record<string, BookingStatusType>> {
  const {data, error} = await admin.from('bookings').select('client_id, status').eq('slot_id', slotId);
  if (error) throw error;
  return Object.fromEntries(data.map(booking => [booking.client_id, booking.status]));
}

async function startTimeOf(slotId: string): Promise<string> {
  const {data, error} = await admin.from('slots').select('start_time').eq('id', slotId).single();
  if (error) throw error;
  return data.start_time;
}

/** Records a booking the way a trusted context (seed, service role) does, outside book_slot. A cancelled one was cancelled by its holder. */
async function holdBooking(slotId: string, holderId: string, status: BookingStatusType) {
  const {error} = await admin.from('bookings').insert({
    slot_id: slotId,
    client_id: holderId,
    status,
    cancelled_by: status === BOOKING_STATUS.CANCELLED ? BOOKING_CANCELLED_BY.CLIENT : null
  });
  if (error) throw error;
}

function actAs(sessionClient: ReturnType<typeof newSessionClient>) {
  vi.mocked(createServerClient).mockResolvedValue(sessionClient as ServerClient);
}

beforeAll(async () => {
  // A run that crashed before afterAll may have left the other client behind.
  const {data: leftover} = await admin.from('profiles').select('id').eq('email', OTHER_CLIENT.email).maybeSingle();
  if (leftover) await admin.auth.admin.deleteUser(leftover.id);

  const {data: other, error: createError} = await admin.auth.admin.createUser({
    email: OTHER_CLIENT.email,
    password: OTHER_CLIENT.password,
    email_confirm: true,
    user_metadata: {full_name: OTHER_CLIENT.name}
  });
  if (createError) throw createError;
  otherClientId = other.user.id;
  const {error: phoneError} = await admin.from('profiles').update({phone: OTHER_CLIENT.phone}).eq('id', otherClientId);
  if (phoneError) throw phoneError;

  const {data, error} = await client.auth.signInWithPassword({
    email: process.env.TEST_USER_EMAIL ?? 'user@test.com',
    password: process.env.TEST_USER_PASSWORD ?? 'TestPass123!'
  });
  if (error) throw error;
  clientId = data.user.id;

  const {error: otherSignInError} = await otherClient.auth.signInWithPassword({
    email: OTHER_CLIENT.email,
    password: OTHER_CLIENT.password
  });
  if (otherSignInError) throw otherSignInError;
});

beforeEach(() => {
  vi.mocked(notifyAdmin).mockClear();
  actAs(client);
});

afterEach(async () => {
  if (createdSlotIds.length === 0) return;
  const {error} = await admin.from('slots').delete().in('id', createdSlotIds.splice(0));
  if (error) throw error;
});

afterAll(async () => {
  if (otherClientId) await admin.auth.admin.deleteUser(otherClientId);
});

// Slots start far in the future, past any cancellation deadline, on days the
// other DB test files do not use.
describe('a client booking a slot', () => {
  it('books a bookable slot and the admin is notified once, with who booked what, where and when', async () => {
    const slotId = await createSlot({startsInDays: 70});
    actAs(otherClient);

    await expect(bookSlot(slotId)).resolves.toBe(BOOKING_OUTCOME.BOOKED);

    expect(await bookingsOn(slotId)).toEqual({[otherClientId]: BOOKING_STATUS.CONFIRMED});
    expect(notifyAdmin).toHaveBeenCalledTimes(1);
    expect(notifyAdmin).toHaveBeenCalledWith(
      formatBookingCreatedMessage({
        clientName: OTHER_CLIENT.name,
        clientPhone: OTHER_CLIENT.phone,
        workoutTitle: SEED_WORKOUT_TITLE,
        club: CLUB_LOCATION.ALPHA,
        startTime: await startTimeOf(slotId)
      })
    );
  });

  it.each([
    {slot: 'a cancelled slot', startsInDays: 71, status: SLOT_STATUS.CANCELLED},
    {slot: 'a slot that has already started', startsInDays: -71, status: SLOT_STATUS.SCHEDULED}
  ])(
    'is told $slot can no longer be booked, gets no booking and nobody is notified',
    async ({startsInDays, status}) => {
      const slotId = await createSlot({startsInDays, status});

      await expect(bookSlot(slotId)).resolves.toBe(BOOKING_OUTCOME.SLOT_NOT_BOOKABLE);

      expect(await bookingsOn(slotId)).toEqual({});
      expect(notifyAdmin).not.toHaveBeenCalled();
    }
  );

  it('is told a slot that does not exist can no longer be booked', async () => {
    await expect(bookSlot(crypto.randomUUID())).resolves.toBe(BOOKING_OUTCOME.SLOT_NOT_BOOKABLE);

    expect(notifyAdmin).not.toHaveBeenCalled();
  });

  it('is told the slot is already booked when they book it a second time, and keeps one booking', async () => {
    const slotId = await createSlot({startsInDays: 72});
    await bookSlot(slotId);
    vi.mocked(notifyAdmin).mockClear();

    await expect(bookSlot(slotId)).resolves.toBe(BOOKING_OUTCOME.ALREADY_BOOKED);

    expect(await bookingsOn(slotId)).toEqual({[clientId]: BOOKING_STATUS.CONFIRMED});
    expect(notifyAdmin).not.toHaveBeenCalled();
  });

  it('is told the slot is already booked, not that it is full, when they hold the last place', async () => {
    const slotId = await createSlot({startsInDays: 73, maxCapacity: 1});
    await bookSlot(slotId);
    vi.mocked(notifyAdmin).mockClear();

    await expect(bookSlot(slotId)).resolves.toBe(BOOKING_OUTCOME.ALREADY_BOOKED);

    expect(notifyAdmin).not.toHaveBeenCalled();
  });

  it('is told the slot is full when other clients hold every place, and gets no booking', async () => {
    const slotId = await createSlot({startsInDays: 74, maxCapacity: 1});
    await holdBooking(slotId, otherClientId, BOOKING_STATUS.CONFIRMED);

    await expect(bookSlot(slotId)).resolves.toBe(BOOKING_OUTCOME.SLOT_FULL);

    expect(await bookingsOn(slotId)).toEqual({[otherClientId]: BOOKING_STATUS.CONFIRMED});
    expect(notifyAdmin).not.toHaveBeenCalled();
  });
});

describe('two clients booking the last place at the same time', () => {
  it('gives the place to exactly one of them, tells the other the slot is full and notifies the admin once', async () => {
    const slotId = await createSlot({startsInDays: 77, maxCapacity: 1});
    // Each service call takes the next session client, so the two calls book as different clients.
    vi.mocked(createServerClient)
      .mockResolvedValueOnce(client as ServerClient)
      .mockResolvedValueOnce(otherClient as ServerClient);

    const outcomes = await Promise.all([bookSlot(slotId), bookSlot(slotId)]);

    expect(outcomes.toSorted()).toEqual([BOOKING_OUTCOME.BOOKED, BOOKING_OUTCOME.SLOT_FULL]);
    expect(Object.values(await bookingsOn(slotId))).toEqual([BOOKING_STATUS.CONFIRMED]);
    expect(notifyAdmin).toHaveBeenCalledTimes(1);
  });
});

describe('a client rebooking a slot after cancelling their booking', () => {
  it('books it again in place, and the admin is notified once', async () => {
    const slotId = await createSlot({startsInDays: 75});
    await holdBooking(slotId, clientId, BOOKING_STATUS.CANCELLED);

    await expect(bookSlot(slotId)).resolves.toBe(BOOKING_OUTCOME.BOOKED);

    expect(await bookingsOn(slotId)).toEqual({[clientId]: BOOKING_STATUS.CONFIRMED});
    expect(notifyAdmin).toHaveBeenCalledTimes(1);
  });

  it('is told the slot is full when the places were taken meanwhile, and the booking stays cancelled', async () => {
    const slotId = await createSlot({startsInDays: 76, maxCapacity: 1});
    await holdBooking(slotId, clientId, BOOKING_STATUS.CANCELLED);
    await holdBooking(slotId, otherClientId, BOOKING_STATUS.CONFIRMED);

    await expect(bookSlot(slotId)).resolves.toBe(BOOKING_OUTCOME.SLOT_FULL);

    expect(await bookingsOn(slotId)).toEqual({
      [clientId]: BOOKING_STATUS.CANCELLED,
      [otherClientId]: BOOKING_STATUS.CONFIRMED
    });
    expect(notifyAdmin).not.toHaveBeenCalled();
  });
});
