import {afterAll, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';

import {BOOKING_OUTCOME} from '@/constants/bookingOutcome';
import {BOOKING_STATUS} from '@/constants/bookingStatus';
import {CLUB_LOCATION} from '@/constants/locations';
import {SLOT_STATUS} from '@/constants/slotStatus';

import {formatBookingCreatedMessage} from '@/lib/telegram/messages';
import {notifyAdmin} from '@/lib/telegram/notifyAdmin';

import {bookSlot} from '@/services/bookingService';

import {
  actAs,
  actAsInTurn,
  bookingsOn,
  cleanUpAfterEach,
  client,
  type Connection,
  insertBooking,
  createPerson,
  insertSlot,
  deletePerson,
  fromNow,
  SEED_CLIENT,
  SEED_WORKOUT_TYPE,
  signInSeededPeople,
  startTimeOf
} from './helpers';

// The service talks to Supabase as the signed-in client, so book_slot decides the outcome.
vi.mock('@/lib/supabase/server', () => ({createClient: vi.fn()}));
vi.mock('@/lib/telegram/notifyAdmin', () => ({notifyAdmin: vi.fn()}));

const OTHER_CLIENT = {
  email: 'book-slot-other-client@test.local',
  password: 'OtherPass123!',
  name: 'Other Client',
  phone: '+380501112233'
};

const clientId = SEED_CLIENT.id;
let otherClientId: string;
let otherClient: Connection;

beforeAll(async () => {
  await signInSeededPeople();
  ({id: otherClientId, connection: otherClient} = await createPerson(OTHER_CLIENT));
});

beforeEach(() => {
  vi.mocked(notifyAdmin).mockClear();
  actAs(client);
});

cleanUpAfterEach();

afterAll(async () => {
  if (otherClientId) await deletePerson(otherClientId);
});

// Slots start far in the future, past any cancellation deadline, on days the
// other DB test files do not use.
describe('a client booking a slot', () => {
  it('books a bookable slot and the admin is notified once, with who booked what, where and when', async () => {
    const slotId = await insertSlot({start: fromNow({days: 70})});
    actAs(otherClient);

    await expect(bookSlot(slotId)).resolves.toBe(BOOKING_OUTCOME.BOOKED);

    expect(await bookingsOn(slotId)).toEqual({[otherClientId]: BOOKING_STATUS.CONFIRMED});
    expect(notifyAdmin).toHaveBeenCalledTimes(1);
    expect(notifyAdmin).toHaveBeenCalledWith(
      formatBookingCreatedMessage({
        clientName: OTHER_CLIENT.name,
        clientPhone: OTHER_CLIENT.phone,
        workoutTitle: SEED_WORKOUT_TYPE.title,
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
      const slotId = await insertSlot({start: fromNow({days: startsInDays}), status});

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
    const slotId = await insertSlot({start: fromNow({days: 72})});
    await bookSlot(slotId);
    vi.mocked(notifyAdmin).mockClear();

    await expect(bookSlot(slotId)).resolves.toBe(BOOKING_OUTCOME.ALREADY_BOOKED);

    expect(await bookingsOn(slotId)).toEqual({[clientId]: BOOKING_STATUS.CONFIRMED});
    expect(notifyAdmin).not.toHaveBeenCalled();
  });

  it('is told the slot is already booked, not that it is full, when they hold the last place', async () => {
    const slotId = await insertSlot({start: fromNow({days: 73}), maxCapacity: 1});
    await bookSlot(slotId);
    vi.mocked(notifyAdmin).mockClear();

    await expect(bookSlot(slotId)).resolves.toBe(BOOKING_OUTCOME.ALREADY_BOOKED);

    expect(notifyAdmin).not.toHaveBeenCalled();
  });

  it('is told the slot is full when other clients hold every place, and gets no booking', async () => {
    const slotId = await insertSlot({start: fromNow({days: 74}), maxCapacity: 1});
    await insertBooking(slotId, otherClientId);

    await expect(bookSlot(slotId)).resolves.toBe(BOOKING_OUTCOME.SLOT_FULL);

    expect(await bookingsOn(slotId)).toEqual({[otherClientId]: BOOKING_STATUS.CONFIRMED});
    expect(notifyAdmin).not.toHaveBeenCalled();
  });
});

describe('two clients booking the last place at the same time', () => {
  it('gives the place to exactly one of them, tells the other the slot is full and notifies the admin once', async () => {
    const slotId = await insertSlot({start: fromNow({days: 77}), maxCapacity: 1});
    // Each service call takes the next session client, so the two calls book as different clients.
    actAsInTurn(client, otherClient);

    const outcomes = await Promise.all([bookSlot(slotId), bookSlot(slotId)]);

    expect(outcomes.toSorted()).toEqual([BOOKING_OUTCOME.BOOKED, BOOKING_OUTCOME.SLOT_FULL]);
    expect(Object.values(await bookingsOn(slotId))).toEqual([BOOKING_STATUS.CONFIRMED]);
    expect(notifyAdmin).toHaveBeenCalledTimes(1);
  });
});

describe('a client rebooking a slot after cancelling their booking', () => {
  it('books it again in place, and the admin is notified once', async () => {
    const slotId = await insertSlot({start: fromNow({days: 75})});
    await insertBooking(slotId, clientId, {status: BOOKING_STATUS.CANCELLED});

    await expect(bookSlot(slotId)).resolves.toBe(BOOKING_OUTCOME.BOOKED);

    expect(await bookingsOn(slotId)).toEqual({[clientId]: BOOKING_STATUS.CONFIRMED});
    expect(notifyAdmin).toHaveBeenCalledTimes(1);
  });

  it('is told the slot is full when the places were taken meanwhile, and the booking stays cancelled', async () => {
    const slotId = await insertSlot({start: fromNow({days: 76}), maxCapacity: 1});
    await insertBooking(slotId, clientId, {status: BOOKING_STATUS.CANCELLED});
    await insertBooking(slotId, otherClientId);

    await expect(bookSlot(slotId)).resolves.toBe(BOOKING_OUTCOME.SLOT_FULL);

    expect(await bookingsOn(slotId)).toEqual({
      [clientId]: BOOKING_STATUS.CANCELLED,
      [otherClientId]: BOOKING_STATUS.CONFIRMED
    });
    expect(notifyAdmin).not.toHaveBeenCalled();
  });
});
