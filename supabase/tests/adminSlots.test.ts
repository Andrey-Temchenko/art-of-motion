import {createClient} from '@supabase/supabase-js';
import {afterEach, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';

import {BOOKING_CANCELLED_BY} from '@/constants/bookingCancelledBy';
import type {BookingCancelledByType} from '@/constants/bookingCancelledBy';
import {BOOKING_STATUS} from '@/constants/bookingStatus';
import {CLUB_LOCATION} from '@/constants/locations';
import {SLOT_STATUS} from '@/constants/slotStatus';
import type {SlotStatusType} from '@/constants/slotStatus';

import type {Database} from '@/types/database.types';

import {createClient as createServerClient} from '@/lib/supabase/server';
import type {CreateSlotInput} from '@/lib/validators/slots';

import {cancelAdminSlot, createSlot, getAdminSlots, getSlotDetails, updateAdminSlot} from '@/services/slotService';
import {DomainError} from '@/services/types';
import type {SlotState} from '@/services/types';

// The service works as the signed-in person, so RLS applies: the admin, unless a test signs in the client.
vi.mock('@/lib/supabase/server', () => ({createClient: vi.fn()}));

// Seeded fixtures (supabase/seed.sql).
const SEED_WORKOUT_TYPE_ID = '2335f652-e898-40d7-9486-a6a20f05b91a';
const SEED_CLIENT = {id: '11111111-1111-1111-1111-111111111111', name: 'Test User', email: 'user@test.com'};
const SEED_ADMIN = {id: '22222222-2222-2222-2222-222222222222', name: 'Test Admin', email: 'admin@test.com'};
const MISSING_SLOT_ID = '00000000-0000-4000-8000-000000000000';
/** Only the slots and templates of this file have this price, so it finds them and cleans them up. */
const PRICE = 4321.09;

type ServerClient = Awaited<ReturnType<typeof createServerClient>>;

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const noSession = {auth: {autoRefreshToken: false, persistSession: false}};
const serviceRole = createClient<Database>(supabaseUrl, process.env.SUPABASE_SECRET_KEY!, noSession);
const admin = createClient<Database>(supabaseUrl, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, noSession);
const client = createClient<Database>(supabaseUrl, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, noSession);

/** What the slot form sends. The dates are past ones, clear of the seeded slots around now. */
const SLOT: CreateSlotInput = {
  workout_type_id: SEED_WORKOUT_TYPE_ID,
  location: CLUB_LOCATION.ALPHA,
  kyiv_start: '2026-07-29T18:00',
  duration_minutes: 60,
  max_capacity: 10,
  price: PRICE,
  cancellation_deadline_hours: 24
};

/** Around the start of `SLOT`, which is also where `existingSlot` puts a slot by default. */
const BEFORE_START = new Date('2026-07-29T14:59:59.999Z');
const AT_START = new Date('2026-07-29T15:00:00Z');
const AFTER_START = new Date('2026-07-29T15:00:00.001Z');

/** The database compares a slot's start with its own clock, so a slot that a test cancels is years ahead. */
const FUTURE = {start: '2032-07-28T15:00:00Z', end: '2032-07-28T16:00:00Z'};

/** The one slot this test has in the database, with its times as exact moments. */
async function storedSlot() {
  const {data, error} = await serviceRole.from('slots').select('*').eq('price', PRICE).single();
  if (error) throw error;
  return {...data, start: new Date(data.start_time).toISOString(), end: new Date(data.end_time).toISOString()};
}

/** A slot already in the database, written the way a trusted context (seed, service role) does. */
async function existingSlot({
  start = '2026-07-29T15:00:00Z',
  end = '2026-07-29T16:00:00Z',
  templateId,
  occurrenceDate,
  deadlineHours,
  capacity = 10,
  status = SLOT_STATUS.SCHEDULED
}: {
  start?: string;
  end?: string;
  templateId?: string;
  occurrenceDate?: string;
  deadlineHours?: number;
  capacity?: number;
  status?: SlotStatusType;
}) {
  const {data, error} = await serviceRole
    .from('slots')
    .insert({
      workout_type_id: SEED_WORKOUT_TYPE_ID,
      location: CLUB_LOCATION.ALPHA,
      start_time: start,
      end_time: end,
      max_capacity: capacity,
      price: PRICE,
      status,
      slot_template_id: templateId,
      occurrence_date: occurrenceDate,
      cancellation_deadline_hours: deadlineHours
    })
    .select('id')
    .single();
  if (error) throw error;
  return data.id;
}

/** Confirmed bookings of the client and of the admin on the slot. */
async function bookedByBoth(slotId: string) {
  const {error} = await serviceRole.from('bookings').insert(
    [SEED_CLIENT, SEED_ADMIN].map(person => ({
      slot_id: slotId,
      client_id: person.id,
      status: BOOKING_STATUS.CONFIRMED
    }))
  );
  if (error) throw error;
}

/** One cancelled booking, the person's own cancellation by default, written the way a trusted context does. */
async function cancelBookingOf(
  slotId: string,
  clientId: string,
  cancelledBy: BookingCancelledByType = BOOKING_CANCELLED_BY.CLIENT
) {
  const {error} = await serviceRole
    .from('bookings')
    .update({status: BOOKING_STATUS.CANCELLED, cancelled_by: cancelledBy})
    .eq('slot_id', slotId)
    .eq('client_id', clientId);
  if (error) throw error;
}

async function storedBookingStatuses(slotId: string) {
  const {data, error} = await serviceRole.from('bookings').select('status').eq('slot_id', slotId);
  if (error) throw error;
  return data.map(booking => booking.status);
}

async function storedBookings(slotId: string) {
  const {data, error} = await serviceRole.from('bookings').select('*').eq('slot_id', slotId).order('id');
  if (error) throw error;
  return data;
}

async function existingTemplate() {
  const {data, error} = await serviceRole
    .from('slot_templates')
    .insert({
      workout_type_id: SEED_WORKOUT_TYPE_ID,
      location: CLUB_LOCATION.ALPHA,
      day_of_week: 3,
      start_time_local: '18:00',
      price: PRICE,
      is_active: false,
      recurrence_start_date: '2026-07-01'
    })
    .select('id')
    .single();
  if (error) throw error;
  return data.id;
}

/** Saves the slot as the edit form does: what the form was opened with, and the admin's change. */
async function saveWith(slotId: string, change: Partial<CreateSlotInput>, now = BEFORE_START) {
  const shown = await getSlotDetails(slotId);
  if (!shown) throw new Error(`slot ${slotId} does not exist`);
  const {workout_type_id, location, kyiv_start, duration_minutes, max_capacity, price, cancellation_deadline_hours} =
    shown;
  await updateAdminSlot(
    slotId,
    {
      workout_type_id,
      location,
      kyiv_start,
      duration_minutes,
      max_capacity,
      price,
      cancellation_deadline_hours,
      ...change
    },
    now
  );
}

beforeAll(async () => {
  const {error: adminError} = await admin.auth.signInWithPassword({
    email: SEED_ADMIN.email,
    password: process.env.TEST_ADMIN_PASSWORD ?? 'TestPass123!'
  });
  if (adminError) throw adminError;
  const {error: clientError} = await client.auth.signInWithPassword({
    email: SEED_CLIENT.email,
    password: process.env.TEST_USER_PASSWORD ?? 'TestPass123!'
  });
  if (clientError) throw clientError;
});

beforeEach(() => {
  vi.mocked(createServerClient).mockResolvedValue(admin as ServerClient);
});

afterEach(async () => {
  for (const table of ['slots', 'slot_templates'] as const) {
    const {error} = await serviceRole.from(table).delete().eq('price', PRICE);
    if (error) throw error;
  }
});

describe('an admin creates a slot by its Kyiv start and duration', () => {
  it.each([
    {
      when: 'in summer',
      kyiv_start: '2026-07-29T18:00',
      duration_minutes: 90,
      start: '2026-07-29T15:00:00.000Z',
      end: '2026-07-29T16:30:00.000Z'
    },
    {
      when: 'in winter',
      kyiv_start: '2026-01-15T18:00',
      duration_minutes: 60,
      start: '2026-01-15T16:00:00.000Z',
      end: '2026-01-15T17:00:00.000Z'
    },
    {
      // Ends at 00:30 on July 30 in Kyiv.
      when: 'that runs past midnight',
      kyiv_start: '2026-07-29T23:30',
      duration_minutes: 60,
      start: '2026-07-29T20:30:00.000Z',
      end: '2026-07-29T21:30:00.000Z'
    },
    {
      // Starts at 02:30 and ends at 04:30: the clock skips from 03:00 to 04:00.
      when: 'across the clock change in spring',
      kyiv_start: '2026-03-29T02:30',
      duration_minutes: 60,
      start: '2026-03-29T00:30:00.000Z',
      end: '2026-03-29T01:30:00.000Z'
    }
  ])('stores the exact moments of a slot $when', async ({kyiv_start, duration_minutes, start, end}) => {
    await createSlot({...SLOT, kyiv_start, duration_minutes});

    await expect(storedSlot()).resolves.toMatchObject({start, end});
  });

  it.each([0, 12])('stores a cancellation deadline of %s hours', async cancellation_deadline_hours => {
    await createSlot({...SLOT, cancellation_deadline_hours});

    await expect(storedSlot()).resolves.toMatchObject({cancellation_deadline_hours});
  });

  it('links the slot to no template, even when one offers that day and time', async () => {
    await existingTemplate();

    await createSlot(SLOT);

    await expect(storedSlot()).resolves.toMatchObject({slot_template_id: null, occurrence_date: null});
  });

  it('refuses a slot that shares time with one that runs past midnight', async () => {
    await existingSlot({start: '2026-07-29T20:30:00Z', end: '2026-07-29T21:30:00Z'});

    await expect(createSlot({...SLOT, kyiv_start: '2026-07-30T00:15'})).rejects.toMatchObject({code: 'OVERLAP'});
  });
});

describe('an admin edits a slot', () => {
  it('sees its start in Kyiv time and its duration', async () => {
    const slotId = await existingSlot({start: '2026-07-29T20:37:00Z', end: '2026-07-29T22:07:00Z'});

    await expect(getSlotDetails(slotId)).resolves.toMatchObject({
      kyiv_start: '2026-07-29T23:37',
      duration_minutes: 90
    });
  });

  it.each([
    {what: 'an ordinary start', start: '2026-07-29T15:00:00.000Z', end: '2026-07-29T16:00:00.000Z'},
    {what: 'a start off the quarter of an hour', start: '2026-07-29T15:07:00.000Z', end: '2026-07-29T16:07:00.000Z'},
    // The form shows no seconds.
    {what: 'a start with seconds', start: '2026-07-29T15:07:42.500Z', end: '2026-07-29T16:07:42.500Z'},
    // 03:30 in Kyiv happens twice that night, and the form cannot say which one it is.
    {what: 'the repeated hour in autumn', start: '2026-10-25T01:30:00.000Z', end: '2026-10-25T02:30:00.000Z'}
  ])('keeps $what when only the capacity changes', async ({start, end}) => {
    const slotId = await existingSlot({start, end});

    await saveWith(slotId, {max_capacity: 7});

    await expect(storedSlot()).resolves.toMatchObject({start, end, max_capacity: 7});
  });

  it('moves the slot to another Kyiv day and time, and keeps its duration', async () => {
    const slotId = await existingSlot({start: '2026-07-29T15:00:00Z', end: '2026-07-29T16:30:00Z'});

    await saveWith(slotId, {kyiv_start: '2026-01-15T23:45'});

    await expect(storedSlot()).resolves.toMatchObject({
      start: '2026-01-15T21:45:00.000Z',
      end: '2026-01-15T23:15:00.000Z'
    });
  });

  it('moves only the end when the duration changes', async () => {
    const slotId = await existingSlot({start: '2026-07-29T15:00:00Z', end: '2026-07-29T16:00:00Z'});

    await saveWith(slotId, {duration_minutes: 45});

    await expect(storedSlot()).resolves.toMatchObject({
      start: '2026-07-29T15:00:00.000Z',
      end: '2026-07-29T15:45:00.000Z'
    });
  });

  it('sees its cancellation deadline', async () => {
    const slotId = await existingSlot({deadlineHours: 12});

    await expect(getSlotDetails(slotId)).resolves.toMatchObject({cancellation_deadline_hours: 12});
  });

  it.each([0, 48])('changes the cancellation deadline to %s hours', async cancellation_deadline_hours => {
    const slotId = await existingSlot({deadlineHours: 12});

    await saveWith(slotId, {cancellation_deadline_hours});

    await expect(storedSlot()).resolves.toMatchObject({cancellation_deadline_hours});
  });

  it.each([0, 12])('keeps a cancellation deadline of %s hours when only the capacity changes', async deadlineHours => {
    const slotId = await existingSlot({deadlineHours});

    await saveWith(slotId, {max_capacity: 7});

    await expect(storedSlot()).resolves.toMatchObject({max_capacity: 7, cancellation_deadline_hours: deadlineHours});
  });

  it('keeps the template and the day the slot was created for', async () => {
    const templateId = await existingTemplate();
    const slotId = await existingSlot({templateId, occurrenceDate: '2026-07-29'});

    await saveWith(slotId, {kyiv_start: '2026-07-30T18:00'});

    await expect(storedSlot()).resolves.toMatchObject({
      start: '2026-07-30T15:00:00.000Z',
      slot_template_id: templateId,
      occurrence_date: '2026-07-29'
    });
  });
});

describe('an admin works with a booked slot', () => {
  it('sees who booked it, with names and emails', async () => {
    const slotId = await existingSlot({});
    await bookedByBoth(slotId);

    const details = await getSlotDetails(slotId);

    expect(details?.bookings).toHaveLength(2);
    for (const {name, email} of [SEED_CLIENT, SEED_ADMIN]) {
      expect(details?.bookings).toContainEqual(expect.objectContaining({clientName: name, clientEmail: email}));
    }
  });

  it('cancels it with all its bookings', async () => {
    const slotId = await existingSlot(FUTURE);
    await bookedByBoth(slotId);

    await cancelAdminSlot(slotId);

    await expect(storedSlot()).resolves.toMatchObject({status: SLOT_STATUS.CANCELLED});
    await expect(storedBookingStatuses(slotId)).resolves.toEqual([BOOKING_STATUS.CANCELLED, BOOKING_STATUS.CANCELLED]);
  });

  it("is refused a capacity below everyone's bookings", async () => {
    const slotId = await existingSlot({});
    await bookedByBoth(slotId);

    await expect(saveWith(slotId, {max_capacity: 1})).rejects.toMatchObject({code: 'CAPACITY_BELOW_BOOKINGS'});
    await expect(storedSlot()).resolves.toMatchObject({max_capacity: 10});
  });

  it('is refused a time that another slot takes', async () => {
    const slotId = await existingSlot({});
    const otherSlotId = await existingSlot({start: '2026-07-29T17:00:00Z', end: '2026-07-29T18:00:00Z'});

    await expect(saveWith(slotId, {kyiv_start: '2026-07-29T20:30'})).rejects.toMatchObject({code: 'OVERLAP'});

    // storedSlot() expects one slot.
    const {error} = await serviceRole.from('slots').delete().eq('id', otherSlotId);
    if (error) throw error;
    await expect(storedSlot()).resolves.toMatchObject({id: slotId, start: '2026-07-29T15:00:00.000Z'});
  });
});

describe('an admin edits a slot that has started', () => {
  it.each([
    {what: 'into the future', kyiv_start: '2032-07-28T18:00'},
    {what: 'by a quarter of an hour', kyiv_start: '2026-07-29T18:15'},
    {what: 'into the past', kyiv_start: '2026-07-28T18:00'}
  ])('is refused to move it $what, from the moment of its start', async ({kyiv_start}) => {
    const slotId = await existingSlot({});
    const before = await storedSlot();

    await expect(saveWith(slotId, {kyiv_start, max_capacity: 7}, AT_START)).rejects.toMatchObject({
      name: 'DomainError',
      code: 'STARTED'
    });

    await expect(storedSlot()).resolves.toEqual(before);
  });

  it('can still move it a moment before its start', async () => {
    const slotId = await existingSlot({});

    await saveWith(slotId, {kyiv_start: '2026-07-29T18:15'}, BEFORE_START);

    await expect(storedSlot()).resolves.toMatchObject({start: '2026-07-29T15:15:00.000Z'});
  });

  it('corrects everything but the start, which stays the exact moment it was', async () => {
    // The form shows no seconds.
    const slotId = await existingSlot({start: '2026-07-29T14:07:42.500Z', end: '2026-07-29T15:07:42.500Z'});
    await bookedByBoth(slotId);
    const {data: otherWorkout, error} = await serviceRole
      .from('workout_types')
      .select('id')
      .neq('id', SEED_WORKOUT_TYPE_ID)
      .limit(1)
      .single();
    if (error) throw error;
    const change = {
      workout_type_id: otherWorkout.id,
      location: CLUB_LOCATION.TOP_GUN,
      max_capacity: 2,
      cancellation_deadline_hours: 3
    };

    await saveWith(slotId, {...change, duration_minutes: 45}, AFTER_START);

    await expect(storedSlot()).resolves.toMatchObject({
      ...change,
      start: '2026-07-29T14:07:42.500Z',
      end: '2026-07-29T14:52:42.500Z'
    });
    await expect(storedBookingStatuses(slotId)).resolves.toEqual([BOOKING_STATUS.CONFIRMED, BOOKING_STATUS.CONFIRMED]);
  });

  it('corrects its price', async () => {
    const slotId = await existingSlot({});

    await saveWith(slotId, {price: 1234.56}, AFTER_START);

    const details = await getSlotDetails(slotId);
    // afterEach finds this file's slots by their price.
    await saveWith(slotId, {price: PRICE}, AFTER_START);
    expect(details).toMatchObject({price: 1234.56});
  });

  it('is still refused a capacity below the bookings and a duration that runs into another slot', async () => {
    const slotId = await existingSlot({});
    await bookedByBoth(slotId);
    await existingSlot({start: '2026-07-29T16:30:00Z', end: '2026-07-29T17:30:00Z'});

    await expect(saveWith(slotId, {max_capacity: 1}, AFTER_START)).rejects.toMatchObject({
      code: 'CAPACITY_BELOW_BOOKINGS'
    });
    await expect(saveWith(slotId, {duration_minutes: 120}, AFTER_START)).rejects.toMatchObject({code: 'OVERLAP'});
  });
});

describe('an admin edits a slot that is cancelled', () => {
  it.each([
    {what: 'a new capacity', change: {max_capacity: 7}, now: BEFORE_START},
    {what: 'a new start', change: {kyiv_start: '2026-07-30T18:00'}, now: BEFORE_START},
    {what: 'no change at all', change: {}, now: BEFORE_START},
    {what: 'a new start, after the old one', change: {kyiv_start: '2026-07-30T18:00'}, now: AFTER_START}
  ])('is refused $what', async ({change, now}) => {
    const slotId = await existingSlot({status: SLOT_STATUS.CANCELLED});
    const before = await storedSlot();

    await expect(saveWith(slotId, change, now)).rejects.toMatchObject({name: 'DomainError', code: 'SLOT_CANCELLED'});

    await expect(storedSlot()).resolves.toEqual(before);
  });
});

describe('an admin cancels a slot that has started', () => {
  it('is refused, and the slot and its bookings stay as they were', async () => {
    const slotId = await existingSlot({});
    await bookedByBoth(slotId);
    const before = await storedSlot();

    await expect(cancelAdminSlot(slotId)).rejects.toMatchObject({name: 'DomainError', code: 'STARTED'});

    await expect(storedSlot()).resolves.toEqual(before);
    await expect(storedBookingStatuses(slotId)).resolves.toEqual([BOOKING_STATUS.CONFIRMED, BOOKING_STATUS.CONFIRMED]);
  });

  it.each([
    {what: 'a direct update', change: {}},
    {
      what: 'a direct update that also moves it into the future',
      change: {start_time: FUTURE.start, end_time: FUTURE.end}
    }
  ])('is refused by the database after $what, past the service', async ({change}) => {
    const slotId = await existingSlot({});
    await bookedByBoth(slotId);
    const before = await storedSlot();

    const {error} = await admin
      .from('slots')
      .update({status: SLOT_STATUS.CANCELLED, ...change})
      .eq('id', slotId);

    expect(error).toMatchObject({code: 'P0007', message: 'SLOT_STARTED'});
    await expect(storedSlot()).resolves.toEqual(before);
    await expect(storedBookingStatuses(slotId)).resolves.toEqual([BOOKING_STATUS.CONFIRMED, BOOKING_STATUS.CONFIRMED]);
  });
});

describe('an admin cancels a slot that is already cancelled', () => {
  it.each([
    {when: 'before its start', times: FUTURE},
    {when: 'after its start', times: {}}
  ])('succeeds $when and changes nothing', async ({times}) => {
    const slotId = await existingSlot({...times, status: SLOT_STATUS.CANCELLED});
    await bookedByBoth(slotId);
    await cancelBookingOf(slotId, SEED_CLIENT.id);
    await cancelBookingOf(slotId, SEED_ADMIN.id);
    const before = {slot: await storedSlot(), bookings: await storedBookings(slotId)};

    await expect(cancelAdminSlot(slotId)).resolves.toBeUndefined();

    expect({slot: await storedSlot(), bookings: await storedBookings(slotId)}).toEqual(before);
  });
});

describe('an admin sees how full a slot is and its state', () => {
  it('in the slot list and on the slot page, with cancelled bookings left out', async () => {
    const slotId = await existingSlot({});
    await bookedByBoth(slotId);
    await cancelBookingOf(slotId, SEED_CLIENT.id);

    const slots = await getAdminSlots(BEFORE_START);

    expect(slots.find(slot => slot.id === slotId)).toMatchObject({bookings_count: 1});
    await expect(getSlotDetails(slotId, BEFORE_START)).resolves.toMatchObject({bookings_count: 1});
  });

  // Two bookings on every slot, so a capacity of 2 makes it full.
  it.each<{what: string; slot: {capacity: number; status?: SlotStatusType}; now: Date; state: SlotState['kind']}>([
    {what: 'with a free place', slot: {capacity: 3}, now: BEFORE_START, state: 'bookable'},
    {what: 'without a free place', slot: {capacity: 2}, now: BEFORE_START, state: 'full'},
    {what: 'at the moment of its start', slot: {capacity: 3}, now: AT_START, state: 'started'},
    {what: 'that is full, at the moment of its start', slot: {capacity: 2}, now: AT_START, state: 'started'},
    {
      what: 'that is completed',
      slot: {capacity: 3, status: SLOT_STATUS.COMPLETED},
      now: BEFORE_START,
      state: 'started'
    },
    {
      what: 'that is cancelled',
      slot: {capacity: 3, status: SLOT_STATUS.CANCELLED},
      now: BEFORE_START,
      state: 'cancelled'
    },
    {
      what: 'that is full and cancelled',
      slot: {capacity: 2, status: SLOT_STATUS.CANCELLED},
      now: BEFORE_START,
      state: 'cancelled'
    },
    {
      what: 'that is cancelled, at the moment of its start',
      slot: {capacity: 3, status: SLOT_STATUS.CANCELLED},
      now: AT_START,
      state: 'cancelled'
    }
  ])('shows a slot $what as $state, in the list and on its page', async ({slot, now, state}) => {
    const slotId = await existingSlot(slot);
    await bookedByBoth(slotId);

    const slots = await getAdminSlots(now);

    const expected = {bookings_count: 2, state: {kind: state}};
    expect(slots.find(listed => listed.id === slotId)).toMatchObject(expected);
    await expect(getSlotDetails(slotId, now)).resolves.toMatchObject(expected);
  });

  it('leaves a slot that has started out of the list, and its page shows it as started', async () => {
    const slotId = await existingSlot({});

    const slots = await getAdminSlots(AFTER_START);

    expect(slots.map(slot => slot.id)).not.toContain(slotId);
    await expect(getSlotDetails(slotId, AFTER_START)).resolves.toMatchObject({state: {kind: 'started'}});
  });

  it('shows a full slot as cancelled after cancelling it, with no places taken', async () => {
    const slotId = await existingSlot({...FUTURE, capacity: 2});
    await bookedByBoth(slotId);

    await cancelAdminSlot(slotId);

    await expect(getSlotDetails(slotId)).resolves.toMatchObject({
      bookings_count: 0,
      state: {kind: 'cancelled'}
    });
  });
});

describe('an admin sees who lost their place when the slot was cancelled', () => {
  it('lists everyone whose booking was cancelled together with it', async () => {
    const slotId = await existingSlot(FUTURE);
    await bookedByBoth(slotId);

    await cancelAdminSlot(slotId);

    const details = await getSlotDetails(slotId);
    expect(details?.lost_places).toHaveLength(2);
    for (const {name, email} of [SEED_CLIENT, SEED_ADMIN]) {
      expect(details?.lost_places).toContainEqual(expect.objectContaining({clientName: name, clientEmail: email}));
    }
  });

  it.each([BOOKING_CANCELLED_BY.CLIENT, BOOKING_CANCELLED_BY.ADMIN])(
    'leaves out a booking cancelled earlier by the %s, and says who cancelled each one',
    async cancelledBy => {
      const slotId = await existingSlot(FUTURE);
      await bookedByBoth(slotId);
      await cancelBookingOf(slotId, SEED_CLIENT.id, cancelledBy);

      await cancelAdminSlot(slotId);

      const details = await getSlotDetails(slotId);
      expect(details?.lost_places.map(booking => booking.clientEmail)).toEqual([SEED_ADMIN.email]);
      expect(Object.fromEntries(details!.bookings.map(booking => [booking.clientEmail, booking.state]))).toEqual({
        [SEED_CLIENT.email]: {kind: 'cancelled', by: cancelledBy},
        [SEED_ADMIN.email]: {kind: 'cancelled', by: BOOKING_CANCELLED_BY.SLOT}
      });
    }
  );

  it('lists nobody when every booking was cancelled earlier', async () => {
    const slotId = await existingSlot(FUTURE);
    await bookedByBoth(slotId);
    await cancelBookingOf(slotId, SEED_CLIENT.id);
    await cancelBookingOf(slotId, SEED_ADMIN.id);

    await cancelAdminSlot(slotId);

    await expect(getSlotDetails(slotId)).resolves.toMatchObject({lost_places: []});
  });

  it('lists nobody while the slot is not cancelled', async () => {
    const slotId = await existingSlot(FUTURE);
    await bookedByBoth(slotId);
    await cancelBookingOf(slotId, SEED_CLIENT.id);

    const details = await getSlotDetails(slotId);

    expect(details?.lost_places).toEqual([]);
    expect(Object.fromEntries(details!.bookings.map(booking => [booking.clientEmail, booking.state]))).toEqual({
      [SEED_CLIENT.email]: {kind: 'cancelled', by: BOOKING_CANCELLED_BY.CLIENT},
      [SEED_ADMIN.email]: {kind: 'confirmed'}
    });
  });

  it('lists nobody on a slot that is scheduled again after a cancellation', async () => {
    const slotId = await existingSlot(FUTURE);
    await bookedByBoth(slotId);
    await cancelAdminSlot(slotId);
    // The app never restores a slot, but the database lets a trusted context do it.
    const {error} = await serviceRole.from('slots').update({status: SLOT_STATUS.SCHEDULED}).eq('id', slotId);
    if (error) throw error;

    await expect(getSlotDetails(slotId)).resolves.toMatchObject({state: {kind: 'bookable'}, lost_places: []});
  });
});

describe('a slot that does not exist', () => {
  it('has no details', async () => {
    await expect(getSlotDetails(MISSING_SLOT_ID)).resolves.toBeNull();
  });

  it('is not found when the admin edits or cancels it', async () => {
    await expect(updateAdminSlot(MISSING_SLOT_ID, SLOT)).rejects.toMatchObject({code: 'NOT_FOUND'});
    await expect(cancelAdminSlot(MISSING_SLOT_ID)).rejects.toMatchObject({code: 'NOT_FOUND'});
  });
});

// The actions let only an admin in; here the database alone has to stop the client.
describe('a client who reaches the admin functions', () => {
  beforeEach(() => {
    vi.mocked(createServerClient).mockResolvedValue(client as ServerClient);
  });

  it("gets no one else's bookings in the slot details", async () => {
    const slotId = await existingSlot({});
    await bookedByBoth(slotId);

    const details = await getSlotDetails(slotId);

    expect(details?.bookings.map(booking => booking.clientEmail)).toEqual([SEED_CLIENT.email]);
  });

  it('does not learn who else lost a place on a cancelled slot', async () => {
    const slotId = await existingSlot(FUTURE);
    await bookedByBoth(slotId);
    vi.mocked(createServerClient).mockResolvedValue(admin as ServerClient);
    await cancelAdminSlot(slotId);
    vi.mocked(createServerClient).mockResolvedValue(client as ServerClient);

    const details = await getSlotDetails(slotId);

    expect(details?.lost_places.map(booking => booking.clientEmail)).toEqual([SEED_CLIENT.email]);
    expect(details?.bookings.map(booking => booking.clientEmail)).toEqual([SEED_CLIENT.email]);
  });

  it('cannot edit a slot: it fails, and not as a refusal the admin would see', async () => {
    const slotId = await existingSlot({});
    const before = await storedSlot();

    await expect(saveWith(slotId, {max_capacity: 7})).rejects.not.toBeInstanceOf(DomainError);
    await expect(storedSlot()).resolves.toEqual(before);
  });

  it('cannot cancel a slot: it fails, and the slot and its bookings stay', async () => {
    const slotId = await existingSlot(FUTURE);
    await bookedByBoth(slotId);
    const before = await storedSlot();

    await expect(cancelAdminSlot(slotId)).rejects.not.toBeInstanceOf(DomainError);
    await expect(storedSlot()).resolves.toEqual(before);
    await expect(storedBookingStatuses(slotId)).resolves.toEqual([BOOKING_STATUS.CONFIRMED, BOOKING_STATUS.CONFIRMED]);
  });
});
