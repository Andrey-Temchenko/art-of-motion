import {beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';

import {BOOKING_STATUS} from '@/constants/bookingStatus';
import {CLUB_LOCATION} from '@/constants/locations';
import {SLOT_STATUS} from '@/constants/slotStatus';

import {getScheduleSlots} from '@/services/bookingService';

import {
  actAs,
  admin,
  cleanUpAfterEach,
  client,
  insertBooking,
  insertSlot,
  HOUR_MS,
  PERMISSION_DENIED,
  SEED_ADMIN,
  SEED_CLIENT,
  SEED_WORKOUT_TYPE,
  signInSeededPeople,
  visitor
} from './helpers';

// The service works as the signed-in person: the client, unless a test signs in the admin.
vi.mock('@/lib/supabase/server', () => ({createClient: vi.fn()}));

const DEADLINE_HOURS = 24;

/** A whole hour a few days from now, clear of the seeded slots. */
const SLOT_START = new Date(Math.ceil((Date.now() + 4 * 24 * HOUR_MS) / HOUR_MS) * HOUR_MS);

/** Well before the slot's cancellation deadline. */
const EARLY = new Date(SLOT_START.getTime() - 2 * DEADLINE_HOURS * HOUR_MS);

/** A fresh slot, starting at `SLOT_START` unless told otherwise. */
function createSlot(slot: Partial<Parameters<typeof insertSlot>[0]> = {}): Promise<string> {
  return insertSlot({start: SLOT_START, ...slot});
}

/** The slot as the signed-in person's schedule shows it at the given moment. */
async function shownSlot(slotId: string, now: Date) {
  const schedule = await getScheduleSlots(now);
  const slot = Object.values(schedule)
    .flat()
    .find(s => s.id === slotId);
  if (!slot) throw new Error(`slot ${slotId} is not on the schedule`);
  return slot;
}

async function bookabilityOf(slotId: string, now: Date) {
  return (await shownSlot(slotId, now)).bookability;
}

beforeAll(signInSeededPeople);

beforeEach(() => {
  actAs(client);
});

cleanUpAfterEach();

describe("a client's schedule", () => {
  // 22:30 UTC is already the next day in Kyiv, in winter (UTC+2) and in summer (UTC+3).
  it("lists a slot under its date in Kyiv, with its workout's title", async () => {
    const utcDay = SLOT_START.toISOString().slice(0, 10);
    const start = new Date(`${utcDay}T22:30:00.000Z`);
    const kyivDay = new Date(Date.parse(`${utcDay}T00:00:00.000Z`) + 24 * HOUR_MS).toISOString().slice(0, 10);
    const slotId = await createSlot({start});

    const schedule = await getScheduleSlots(EARLY);

    const slot = schedule[kyivDay]?.find(s => s.id === slotId);
    expect(slot?.workout_title_key).toBe(SEED_WORKOUT_TYPE.title);
    expect(Date.parse(slot?.start_time ?? '')).toBe(start.getTime());
  });

  it('lists a slot from a week before its start, and not earlier', async () => {
    const slotId = await createSlot();
    const weekBefore = SLOT_START.getTime() - 7 * 24 * HOUR_MS;
    const isListed = async (now: Date) =>
      Object.values(await getScheduleSlots(now))
        .flat()
        .some(s => s.id === slotId);

    await expect(isListed(new Date(weekBefore - 1))).resolves.toBe(false);
    await expect(isListed(new Date(weekBefore))).resolves.toBe(true);
  });

  it('counts the confirmed bookings of everyone, and no cancelled ones', async () => {
    const slotId = await createSlot();
    await insertBooking(slotId, SEED_ADMIN.id);
    await expect(shownSlot(slotId, EARLY)).resolves.toMatchObject({bookings_count: 1});

    await insertBooking(slotId, SEED_CLIENT.id, {status: BOOKING_STATUS.CANCELLED});
    await expect(shownSlot(slotId, EARLY)).resolves.toMatchObject({bookings_count: 1});
  });

  it('shows a slot with free places before its cancellation deadline as bookable, without a warning', async () => {
    const slotId = await createSlot();

    await expect(bookabilityOf(slotId, EARLY)).resolves.toEqual({kind: 'bookable', pastCancellationDeadline: false});
  });

  // A booking made at the deadline can no longer be cancelled: cancel_booking needs strictly before.
  it.each([
    {moment: 'a millisecond before the deadline', offsetMs: -1, past: false},
    {moment: 'at the deadline', offsetMs: 0, past: true},
    {moment: 'after the deadline, before the start', offsetMs: HOUR_MS, past: true}
  ])('warns about a bookable slot $moment: $past', async ({offsetMs, past}) => {
    const slotId = await createSlot();
    const deadline = SLOT_START.getTime() - DEADLINE_HOURS * HOUR_MS;

    await expect(bookabilityOf(slotId, new Date(deadline + offsetMs))).resolves.toEqual({
      kind: 'bookable',
      pastCancellationDeadline: past
    });
  });

  it('warns about a bookable slot with a deadline of 0 hours only from its start', async () => {
    const slotId = await createSlot({deadlineHours: 0});

    await expect(bookabilityOf(slotId, new Date(SLOT_START.getTime() - 1))).resolves.toEqual({
      kind: 'bookable',
      pastCancellationDeadline: false
    });
  });

  it('shows a slot whose every place is taken by others as full', async () => {
    const slotId = await createSlot({maxCapacity: 1});
    await insertBooking(slotId, SEED_ADMIN.id);

    await expect(bookabilityOf(slotId, EARLY)).resolves.toEqual({kind: 'full'});
  });

  it('shows a slot the client holds a place on as booked by them', async () => {
    const slotId = await createSlot();
    await insertBooking(slotId, SEED_CLIENT.id);

    await expect(bookabilityOf(slotId, EARLY)).resolves.toEqual({kind: 'booked_by_you'});
  });

  it('shows a slot on which the client holds the last place as booked by them, not full', async () => {
    const slotId = await createSlot({maxCapacity: 2});
    await insertBooking(slotId, SEED_ADMIN.id);
    await insertBooking(slotId, SEED_CLIENT.id);

    await expect(bookabilityOf(slotId, EARLY)).resolves.toEqual({kind: 'booked_by_you'});
  });

  it('shows a slot whose booking the client cancelled as bookable again', async () => {
    const slotId = await createSlot();
    await insertBooking(slotId, SEED_CLIENT.id, {status: BOOKING_STATUS.CANCELLED});

    await expect(bookabilityOf(slotId, EARLY)).resolves.toEqual({kind: 'bookable', pastCancellationDeadline: false});
  });

  it('shows a full slot whose booking the client cancelled as full', async () => {
    const slotId = await createSlot({maxCapacity: 1});
    await insertBooking(slotId, SEED_CLIENT.id, {status: BOOKING_STATUS.CANCELLED});
    await insertBooking(slotId, SEED_ADMIN.id);

    await expect(bookabilityOf(slotId, EARLY)).resolves.toEqual({kind: 'full'});
  });

  it('shows a cancelled slot as cancelled', async () => {
    const slotId = await createSlot({status: SLOT_STATUS.CANCELLED});

    await expect(bookabilityOf(slotId, EARLY)).resolves.toEqual({kind: 'cancelled'});
  });

  // What happened to the workout matters more to the client than that its time has come.
  it('shows a cancelled slot as cancelled at its start too', async () => {
    const slotId = await createSlot({status: SLOT_STATUS.CANCELLED});

    await expect(bookabilityOf(slotId, SLOT_START)).resolves.toEqual({kind: 'cancelled'});
  });

  it('shows a completed slot as not bookable', async () => {
    const slotId = await createSlot({status: SLOT_STATUS.COMPLETED});

    await expect(bookabilityOf(slotId, EARLY)).resolves.toEqual({kind: 'not_bookable'});
  });

  // The schedule lists slots from `now` on, so a slot that has begun shows only at its start.
  it('shows a slot as not bookable at its start', async () => {
    const slotId = await createSlot();

    await expect(bookabilityOf(slotId, SLOT_START)).resolves.toEqual({kind: 'not_bookable'});
  });

  // As in book_slot, which answers SLOT_NOT_BOOKABLE before ALREADY_BOOKED and SLOT_FULL.
  it('shows a slot that has begun as not bookable even when the client holds the last place on it', async () => {
    const slotId = await createSlot({maxCapacity: 1});
    await insertBooking(slotId, SEED_CLIENT.id);

    await expect(bookabilityOf(slotId, SLOT_START)).resolves.toEqual({kind: 'not_bookable'});
  });
});

describe("an admin's schedule", () => {
  beforeEach(() => {
    actAs(admin);
  });

  it('shows a slot the admin holds a place on as booked by them', async () => {
    const slotId = await createSlot();
    await insertBooking(slotId, SEED_ADMIN.id);

    await expect(bookabilityOf(slotId, EARLY)).resolves.toEqual({kind: 'booked_by_you'});
  });

  it("shows other people's bookings only as taken places", async () => {
    const slotId = await createSlot();
    await insertBooking(slotId, SEED_CLIENT.id);

    await expect(shownSlot(slotId, EARLY)).resolves.toMatchObject({
      bookings_count: 1,
      bookability: {kind: 'bookable', pastCancellationDeadline: false}
    });
  });
});

// Anyone can call the function through the Data API, so its own answer is checked, not only the service's.
describe('schedule_slots', () => {
  /** A period that holds only the slots starting at the given moment. */
  const at = (moment: Date) => ({period_start: moment.toISOString(), period_end: moment.toISOString()});

  it('answers with the slot, its numbers and nothing about the people who booked it', async () => {
    const slotId = await createSlot({maxCapacity: 5});
    await insertBooking(slotId, SEED_ADMIN.id);

    const {data, error} = await client.rpc('schedule_slots', at(SLOT_START));

    expect(error).toBeNull();
    const row = data?.find(slot => slot.id === slotId);
    expect({
      ...row,
      start_time: Date.parse(row?.start_time ?? ''),
      end_time: Date.parse(row?.end_time ?? ''),
      cancellable_until: Date.parse(row?.cancellable_until ?? '')
    }).toEqual({
      id: slotId,
      location: CLUB_LOCATION.ALPHA,
      start_time: SLOT_START.getTime(),
      end_time: SLOT_START.getTime() + HOUR_MS,
      max_capacity: 5,
      price: 0,
      status: SLOT_STATUS.SCHEDULED,
      workout_title: SEED_WORKOUT_TYPE.title,
      confirmed_bookings: 1,
      booked_by_you: false,
      cancellable_until: SLOT_START.getTime() - DEADLINE_HOURS * HOUR_MS
    });
    expect(JSON.stringify(data)).not.toContain(SEED_ADMIN.id);
  });

  it('lists the slots of the period earliest first', async () => {
    const later = new Date(SLOT_START.getTime() + 2 * HOUR_MS);
    const laterId = await createSlot({start: later});
    const earlierId = await createSlot();

    const {data, error} = await client.rpc('schedule_slots', {
      period_start: SLOT_START.toISOString(),
      period_end: later.toISOString()
    });

    expect(error).toBeNull();
    const created = data?.map(slot => slot.id).filter(id => id === earlierId || id === laterId);
    expect(created).toEqual([earlierId, laterId]);
  });

  it('is refused without a session, and the schedule fails instead of showing no slots', async () => {
    const refusal = {code: PERMISSION_DENIED, message: 'permission denied for function schedule_slots'};
    actAs(visitor);

    const {data, error} = await visitor.rpc('schedule_slots', at(SLOT_START));

    expect(data).toBeNull();
    expect(error).toMatchObject(refusal);
    await expect(getScheduleSlots(EARLY)).rejects.toMatchObject(refusal);
  });
});
