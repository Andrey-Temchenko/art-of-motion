import {createClient} from '@supabase/supabase-js';
import {afterEach, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';

import {BOOKING_CANCELLED_BY} from '@/constants/bookingCancelledBy';
import {BOOKING_OUTCOME} from '@/constants/bookingOutcome';
import type {BookingStatusType} from '@/constants/bookingStatus';
import {BOOKING_STATUS} from '@/constants/bookingStatus';
import {CLUB_LOCATION} from '@/constants/locations';
import {SLOT_STATUS} from '@/constants/slotStatus';

import type {Database} from '@/types/database.types';

import {createClient as createServerClient} from '@/lib/supabase/server';
import {formatBookingCancelledMessage} from '@/lib/telegram/messages';
import {notifyAdmin} from '@/lib/telegram/notifyAdmin';

import {cancelBooking} from '@/services/bookingService';

// The service talks to Supabase as the signed-in client, so cancel_booking decides the outcome.
vi.mock('@/lib/supabase/server', () => ({createClient: vi.fn()}));
vi.mock('@/lib/telegram/notifyAdmin', () => ({notifyAdmin: vi.fn()}));

// Seeded fixtures (supabase/seed.sql).
const SEED_WORKOUT_TYPE_ID = '2335f652-e898-40d7-9486-a6a20f05b91a';
const SEED_WORKOUT_TITLE = 'mfr';
const SEED_CLIENT_NAME = 'Test User';
const HOUR_MS = 60 * 60 * 1000;
const DEADLINE_HOURS = 24;

type ServerClient = Awaited<ReturnType<typeof createServerClient>>;

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const serviceRole = createClient<Database>(supabaseUrl, process.env.SUPABASE_SECRET_KEY!, {
  auth: {autoRefreshToken: false, persistSession: false}
});
const client = createClient<Database>(supabaseUrl, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
  auth: {autoRefreshToken: false, persistSession: false}
});

const adminUser = createClient<Database>(supabaseUrl, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
  auth: {autoRefreshToken: false, persistSession: false}
});

let clientId: string;
const createdSlotIds: string[] = [];

interface BookingFixture {
  bookingId: string;
  slotId: string;
}

/**
 * Records a booking the way a trusted context (seed, service role) does, outside the booking
 * functions, on a fresh slot starting the given number of hours from now. A cancelled one was
 * cancelled by its holder.
 */
async function holdBooking({
  startsInHours,
  ownerId = clientId,
  status = BOOKING_STATUS.CONFIRMED
}: {
  startsInHours: number;
  ownerId?: string;
  status?: BookingStatusType;
}): Promise<BookingFixture> {
  const start = new Date(Date.now() + startsInHours * HOUR_MS);
  const end = new Date(start.getTime() + HOUR_MS);
  const {data: slot, error: slotError} = await serviceRole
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

  const {data: booking, error: bookingError} = await serviceRole
    .from('bookings')
    .insert({
      slot_id: slot.id,
      client_id: ownerId,
      status,
      cancelled_by: status === BOOKING_STATUS.CANCELLED ? BOOKING_CANCELLED_BY.CLIENT : null
    })
    .select('id')
    .single();
  if (bookingError) throw bookingError;
  return {bookingId: booking.id, slotId: slot.id};
}

/** The booking's status as the database holds it. */
async function statusOf(bookingId: string): Promise<BookingStatusType> {
  const {data, error} = await serviceRole.from('bookings').select('status').eq('id', bookingId).single();
  if (error) throw error;
  return data.status;
}

async function startTimeOf(slotId: string): Promise<string> {
  const {data, error} = await serviceRole.from('slots').select('start_time').eq('id', slotId).single();
  if (error) throw error;
  return data.start_time;
}

beforeAll(async () => {
  const {data, error} = await client.auth.signInWithPassword({
    email: process.env.TEST_USER_EMAIL ?? 'user@test.com',
    password: process.env.TEST_USER_PASSWORD ?? 'TestPass123!'
  });
  if (error) throw error;
  clientId = data.user.id;

  const {error: adminError} = await adminUser.auth.signInWithPassword({
    email: process.env.TEST_ADMIN_EMAIL ?? 'admin@test.com',
    password: process.env.TEST_ADMIN_PASSWORD ?? 'TestPass123!'
  });
  if (adminError) throw adminError;
});

beforeEach(() => {
  vi.mocked(notifyAdmin).mockClear();
  vi.mocked(createServerClient).mockResolvedValue(client as ServerClient);
});

afterEach(async () => {
  if (createdSlotIds.length === 0) return;
  const {error} = await serviceRole.from('slots').delete().in('id', createdSlotIds.splice(0));
  if (error) throw error;
});

// Slots start a day or two from now, clear of the seeded slots and of each other.
describe('a client cancelling their booking', () => {
  it('cancels it before the cancellation deadline, and the admin is notified once, with who cancelled what', async () => {
    const {bookingId, slotId} = await holdBooking({startsInHours: DEADLINE_HOURS + 1});

    await expect(cancelBooking(bookingId)).resolves.toBe(BOOKING_OUTCOME.CANCELLED);

    expect(await statusOf(bookingId)).toBe(BOOKING_STATUS.CANCELLED);
    expect(notifyAdmin).toHaveBeenCalledTimes(1);
    expect(notifyAdmin).toHaveBeenCalledWith(
      formatBookingCancelledMessage({
        clientName: SEED_CLIENT_NAME,
        workoutTitle: SEED_WORKOUT_TITLE,
        club: CLUB_LOCATION.ALPHA,
        startTime: await startTimeOf(slotId)
      })
    );
  });

  it.each([
    {booking: 'past its cancellation deadline', startsInHours: DEADLINE_HOURS - 1},
    {booking: 'whose slot has already started', startsInHours: -60 * 24}
  ])(
    'is told a booking $booking can no longer be cancelled, keeps it and nobody is notified',
    async ({startsInHours}) => {
      const {bookingId} = await holdBooking({startsInHours});

      await expect(cancelBooking(bookingId)).resolves.toBe(BOOKING_OUTCOME.PAST_DEADLINE);

      expect(await statusOf(bookingId)).toBe(BOOKING_STATUS.CONFIRMED);
      expect(notifyAdmin).not.toHaveBeenCalled();
    }
  );

  it('is told a booking that is already cancelled is cancelled, and nobody is notified', async () => {
    const {bookingId} = await holdBooking({startsInHours: DEADLINE_HOURS + 2, status: BOOKING_STATUS.CANCELLED});

    await expect(cancelBooking(bookingId)).resolves.toBe(BOOKING_OUTCOME.ALREADY_CANCELLED);

    expect(await statusOf(bookingId)).toBe(BOOKING_STATUS.CANCELLED);
    expect(notifyAdmin).not.toHaveBeenCalled();
  });

  it('is told an already cancelled booking past its deadline is cancelled, not that it is too late', async () => {
    const {bookingId} = await holdBooking({startsInHours: DEADLINE_HOURS - 2, status: BOOKING_STATUS.CANCELLED});

    await expect(cancelBooking(bookingId)).resolves.toBe(BOOKING_OUTCOME.ALREADY_CANCELLED);

    expect(notifyAdmin).not.toHaveBeenCalled();
  });

  it('cancelling twice cancels once, and the admin is notified once', async () => {
    const {bookingId} = await holdBooking({startsInHours: DEADLINE_HOURS + 3});

    await expect(cancelBooking(bookingId)).resolves.toBe(BOOKING_OUTCOME.CANCELLED);
    await expect(cancelBooking(bookingId)).resolves.toBe(BOOKING_OUTCOME.ALREADY_CANCELLED);

    expect(notifyAdmin).toHaveBeenCalledTimes(1);
  });

  it("is told someone else's booking is not found, and it stays as it is", async () => {
    const {data: otherPerson, error: profileError} = await serviceRole
      .from('profiles')
      .select('id')
      .eq('email', process.env.TEST_ADMIN_EMAIL ?? 'admin@test.com')
      .single();
    if (profileError) throw profileError;
    const {bookingId} = await holdBooking({startsInHours: DEADLINE_HOURS + 5, ownerId: otherPerson.id});

    await expect(cancelBooking(bookingId)).resolves.toBe(BOOKING_OUTCOME.NOT_FOUND);

    expect(await statusOf(bookingId)).toBe(BOOKING_STATUS.CONFIRMED);
    expect(notifyAdmin).not.toHaveBeenCalled();
  });

  it('is told a booking that does not exist is not found', async () => {
    await expect(cancelBooking(crypto.randomUUID())).resolves.toBe(BOOKING_OUTCOME.NOT_FOUND);

    expect(notifyAdmin).not.toHaveBeenCalled();
  });
});

describe('a client cancelling a booking whose slot an admin changed', () => {
  async function changeSlot(slotId: string, change: {startsInHours?: number; deadlineHours?: number}) {
    const update: Database['public']['Tables']['slots']['Update'] = {};
    if (change.startsInHours !== undefined) {
      const start = new Date(Date.now() + change.startsInHours * HOUR_MS);
      update.start_time = start.toISOString();
      update.end_time = new Date(start.getTime() + HOUR_MS).toISOString();
    }
    if (change.deadlineHours !== undefined) update.cancellation_deadline_hours = change.deadlineHours;
    const {error} = await serviceRole.from('slots').update(update).eq('id', slotId);
    if (error) throw error;
  }

  it('is told it can no longer be cancelled when the slot was moved closer, past the deadline', async () => {
    const {bookingId, slotId} = await holdBooking({startsInHours: 2 * DEADLINE_HOURS});
    await changeSlot(slotId, {startsInHours: DEADLINE_HOURS - 6});

    await expect(cancelBooking(bookingId)).resolves.toBe(BOOKING_OUTCOME.PAST_DEADLINE);

    expect(await statusOf(bookingId)).toBe(BOOKING_STATUS.CONFIRMED);
  });

  it('cancels it when the slot was moved later, back before the deadline', async () => {
    const {bookingId, slotId} = await holdBooking({startsInHours: DEADLINE_HOURS - 6});
    await changeSlot(slotId, {startsInHours: 2 * DEADLINE_HOURS});

    await expect(cancelBooking(bookingId)).resolves.toBe(BOOKING_OUTCOME.CANCELLED);

    expect(await statusOf(bookingId)).toBe(BOOKING_STATUS.CANCELLED);
  });

  it('is told it can no longer be cancelled when the deadline was moved earlier', async () => {
    const {bookingId, slotId} = await holdBooking({startsInHours: DEADLINE_HOURS + 6});
    await changeSlot(slotId, {deadlineHours: DEADLINE_HOURS + 12});

    await expect(cancelBooking(bookingId)).resolves.toBe(BOOKING_OUTCOME.PAST_DEADLINE);

    expect(await statusOf(bookingId)).toBe(BOOKING_STATUS.CONFIRMED);
  });
});

describe('a client cancelling the same booking twice at the same time', () => {
  it('cancels it once, is told the other time that it is already cancelled, and the admin is notified once', async () => {
    const {bookingId} = await holdBooking({startsInHours: DEADLINE_HOURS + 4});

    const outcomes = await Promise.all([cancelBooking(bookingId), cancelBooking(bookingId)]);

    expect(outcomes.toSorted()).toEqual([BOOKING_OUTCOME.ALREADY_CANCELLED, BOOKING_OUTCOME.CANCELLED]);
    expect(await statusOf(bookingId)).toBe(BOOKING_STATUS.CANCELLED);
    expect(notifyAdmin).toHaveBeenCalledTimes(1);
  });
});

// The same cancel_booking serves admins: is_admin() picks the rules.
describe("an admin cancelling a client's booking", () => {
  beforeEach(() => {
    vi.mocked(createServerClient).mockResolvedValue(adminUser as ServerClient);
  });

  it('cancels it past the cancellation deadline, while the slot has not started, and is not notified about it', async () => {
    // Past the deadline, yet clear of the seeded slot two to three hours from now.
    const {bookingId} = await holdBooking({startsInHours: 5});

    await expect(cancelBooking(bookingId)).resolves.toBe(BOOKING_OUTCOME.CANCELLED);

    expect(await statusOf(bookingId)).toBe(BOOKING_STATUS.CANCELLED);
    expect(notifyAdmin).not.toHaveBeenCalled();
  });

  it('is told a booking whose slot has already started cannot be cancelled, and it stays as it is', async () => {
    const {bookingId} = await holdBooking({startsInHours: -1});

    await expect(cancelBooking(bookingId)).resolves.toBe(BOOKING_OUTCOME.STARTED);

    expect(await statusOf(bookingId)).toBe(BOOKING_STATUS.CONFIRMED);
    expect(notifyAdmin).not.toHaveBeenCalled();
  });

  it('is told a booking that is already cancelled is cancelled, even after its slot started', async () => {
    const {bookingId} = await holdBooking({startsInHours: -1, status: BOOKING_STATUS.CANCELLED});

    await expect(cancelBooking(bookingId)).resolves.toBe(BOOKING_OUTCOME.ALREADY_CANCELLED);

    expect(notifyAdmin).not.toHaveBeenCalled();
  });

  it('is told a booking that does not exist is not found', async () => {
    await expect(cancelBooking(crypto.randomUUID())).resolves.toBe(BOOKING_OUTCOME.NOT_FOUND);
  });

  it('leaves a client who cancels it afterwards told it is already cancelled, and nobody is notified', async () => {
    const {bookingId} = await holdBooking({startsInHours: DEADLINE_HOURS + 6});
    await expect(cancelBooking(bookingId)).resolves.toBe(BOOKING_OUTCOME.CANCELLED);

    vi.mocked(createServerClient).mockResolvedValue(client as ServerClient);
    await expect(cancelBooking(bookingId)).resolves.toBe(BOOKING_OUTCOME.ALREADY_CANCELLED);

    expect(notifyAdmin).not.toHaveBeenCalled();
  });
});
