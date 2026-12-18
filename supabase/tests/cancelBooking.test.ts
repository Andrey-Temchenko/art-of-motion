import {beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';

import {BOOKING_OUTCOME} from '@/constants/bookingOutcome';
import type {BookingStatusType} from '@/constants/bookingStatus';
import {BOOKING_STATUS} from '@/constants/bookingStatus';
import {CLUB_LOCATION} from '@/constants/locations';

import type {Database} from '@/types/database.types';

import {formatBookingCancelledMessage} from '@/lib/telegram/messages';
import {notifyAdmin} from '@/lib/telegram/notifyAdmin';

import {cancelBooking} from '@/services/bookingService';

import {
  actAs,
  admin,
  cleanUpAfterEach,
  client,
  insertBooking,
  insertSlot,
  fromNow,
  HOUR_MS,
  SEED_ADMIN,
  SEED_CLIENT,
  SEED_WORKOUT_TYPE,
  serviceRole,
  signInSeededPeople,
  startTimeOf
} from './helpers';

// The service talks to Supabase as the signed-in client, so cancel_booking decides the outcome.
vi.mock('@/lib/supabase/server', () => ({createClient: vi.fn()}));
vi.mock('@/lib/telegram/notifyAdmin', () => ({notifyAdmin: vi.fn()}));

const DEADLINE_HOURS = 24;

interface BookingFixture {
  bookingId: string;
  slotId: string;
}

/**
 * A booking, the client's and confirmed unless told otherwise, on a fresh slot starting the given
 * number of hours from now. A cancelled one was cancelled by its holder.
 */
async function holdBooking({
  startsInHours,
  ownerId = SEED_CLIENT.id,
  status
}: {
  startsInHours: number;
  ownerId?: string;
  status?: BookingStatusType;
}): Promise<BookingFixture> {
  const slotId = await insertSlot({start: fromNow({hours: startsInHours}), deadlineHours: DEADLINE_HOURS});
  return {bookingId: await insertBooking(slotId, ownerId, {status}), slotId};
}

/** The booking's status as the database holds it. */
async function statusOf(bookingId: string): Promise<BookingStatusType> {
  const {data, error} = await serviceRole.from('bookings').select('status').eq('id', bookingId).single();
  if (error) throw error;
  return data.status;
}

beforeAll(signInSeededPeople);

beforeEach(() => {
  vi.mocked(notifyAdmin).mockClear();
  actAs(client);
});

cleanUpAfterEach();

// Slots start a day or two from now, clear of the seeded slots and of each other.
describe('a client cancelling their booking', () => {
  it('cancels it before the cancellation deadline, and the admin is notified once, with who cancelled what', async () => {
    const {bookingId, slotId} = await holdBooking({startsInHours: DEADLINE_HOURS + 1});

    await expect(cancelBooking(bookingId)).resolves.toBe(BOOKING_OUTCOME.CANCELLED);

    expect(await statusOf(bookingId)).toBe(BOOKING_STATUS.CANCELLED);
    expect(notifyAdmin).toHaveBeenCalledTimes(1);
    expect(notifyAdmin).toHaveBeenCalledWith(
      formatBookingCancelledMessage({
        clientName: SEED_CLIENT.name,
        workoutTitle: SEED_WORKOUT_TYPE.title,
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
    const {bookingId} = await holdBooking({startsInHours: DEADLINE_HOURS + 5, ownerId: SEED_ADMIN.id});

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
      const start = fromNow({hours: change.startsInHours});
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
    actAs(admin);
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

    actAs(client);
    await expect(cancelBooking(bookingId)).resolves.toBe(BOOKING_OUTCOME.ALREADY_CANCELLED);

    expect(notifyAdmin).not.toHaveBeenCalled();
  });
});
