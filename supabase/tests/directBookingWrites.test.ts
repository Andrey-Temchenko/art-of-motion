import {beforeAll, describe, expect, it} from 'vitest';

import {BOOKING_CANCELLED_BY} from '@/constants/bookingCancelledBy';
import {BOOKING_OUTCOME} from '@/constants/bookingOutcome';
import {BOOKING_STATUS} from '@/constants/bookingStatus';
import {SLOT_STATUS} from '@/constants/slotStatus';

import {
  admin,
  bookingsOn,
  cleanUpAfterEach,
  client,
  insertBooking,
  insertSlot,
  fromNow,
  SEED_ADMIN,
  SEED_CLIENT,
  serviceRole,
  signInSeededPeople
} from './helpers';

// ADR-0001: book_slot and cancel_booking are the only way a signed-in user changes a booking.
// These tests talk to the database the way any visitor of the site can, with the public key and
// their own session, and check that nothing else gets through.

// Postgres insufficient_privilege: the role may not write the table at all.
const PERMISSION_DENIED = '42501';
// Postgres check_violation.
const CHECK_VIOLATION = '23514';

const clientId = SEED_CLIENT.id;
// The seeded admin also holds bookings: to the client, the admin's bookings are someone else's.
const someoneElseId = SEED_ADMIN.id;

beforeAll(signInSeededPeople);
cleanUpAfterEach();

// Slots start far in the future, on days the other DB test files do not use.
describe('a signed-in user writing bookings directly', () => {
  it('is refused a booking of their own on a bookable slot, and gets none', async () => {
    const slotId = await insertSlot({start: fromNow({days: 90})});

    const {error} = await client.from('bookings').insert({slot_id: slotId, client_id: clientId});

    expect(error?.code).toBe(PERMISSION_DENIED);
    expect(await bookingsOn(slotId)).toEqual({});
  });

  it.each([
    {change: 'cancel', startsInDays: 91, from: BOOKING_STATUS.CONFIRMED, to: BOOKING_STATUS.CANCELLED},
    {change: 'rebook', startsInDays: 92, from: BOOKING_STATUS.CANCELLED, to: BOOKING_STATUS.CONFIRMED}
  ])('is refused when they $change their own booking, and it stays as it is', async ({startsInDays, from, to}) => {
    const slotId = await insertSlot({start: fromNow({days: startsInDays})});
    const bookingId = await insertBooking(slotId, clientId, {status: from});

    const {error} = await client.from('bookings').update({status: to}).eq('id', bookingId);

    expect(error?.code).toBe(PERMISSION_DENIED);
    expect(await bookingsOn(slotId)).toEqual({[clientId]: from});
  });

  it("is refused when they cancel someone else's booking, and it stays as it is", async () => {
    const slotId = await insertSlot({start: fromNow({days: 93})});
    const bookingId = await insertBooking(slotId, someoneElseId);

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
    const slotId = await insertSlot({start: fromNow({days: startsInDays})});

    const {error} = await serviceRole
      .from('bookings')
      .insert({slot_id: slotId, client_id: clientId, status, cancelled_by: by});

    expect(error?.code).toBe(CHECK_VIOLATION);
    expect(await bookingsOn(slotId)).toEqual({});
  });
});

describe("a signed-in user calling cancel_booking on someone else's booking", () => {
  it('is told it is not found, and it stays as it is', async () => {
    const slotId = await insertSlot({start: fromNow({days: 94})});
    const bookingId = await insertBooking(slotId, someoneElseId);

    const {data, error} = await client.rpc('cancel_booking', {booking_id: bookingId});

    expect(error).toBeNull();
    expect(data?.outcome).toBe(BOOKING_OUTCOME.NOT_FOUND);
    expect(await bookingsOn(slotId)).toEqual({[someoneElseId]: BOOKING_STATUS.CONFIRMED});
  });
});

describe('cancelling a slot', () => {
  it.each([
    {by: 'the service role', startsInDays: 95, caller: serviceRole},
    {by: 'an admin', startsInDays: 96, caller: admin}
  ])('by $by still cancels every confirmed booking on it', async ({startsInDays, caller}) => {
    const slotId = await insertSlot({start: fromNow({days: startsInDays})});
    await insertBooking(slotId, clientId);
    await insertBooking(slotId, someoneElseId);

    const {error} = await caller.from('slots').update({status: SLOT_STATUS.CANCELLED}).eq('id', slotId);

    expect(error).toBeNull();
    expect(await bookingsOn(slotId)).toEqual({
      [clientId]: BOOKING_STATUS.CANCELLED,
      [someoneElseId]: BOOKING_STATUS.CANCELLED
    });
  });
});
