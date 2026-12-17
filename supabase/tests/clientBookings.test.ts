import {createClient} from '@supabase/supabase-js';
import {afterEach, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';

import type {BookingCancelledByType} from '@/constants/bookingCancelledBy';
import {BOOKING_CANCELLED_BY, BOOKING_CANCELLED_BY_VALUES} from '@/constants/bookingCancelledBy';
import {BOOKING_OUTCOME} from '@/constants/bookingOutcome';
import {BOOKING_STATUS} from '@/constants/bookingStatus';
import {CLUB_LOCATION} from '@/constants/locations';
import {SLOT_STATUS} from '@/constants/slotStatus';

import type {Database} from '@/types/database.types';

import {createClient as createServerClient} from '@/lib/supabase/server';

import {bookSlot, cancelBooking, getClientBookings} from '@/services/bookingService';
import {cancelAdminSlot, getSlotDetails, updateAdminSlot} from '@/services/slotService';
import type {ProcessedClientBooking} from '@/services/types';

// The services work as the signed-in person, so RLS applies: the client, except where the admin acts.
vi.mock('@/lib/supabase/server', () => ({createClient: vi.fn()}));
vi.mock('@/lib/telegram/notifyAdmin', () => ({notifyAdmin: vi.fn()}));

// Seeded fixtures (supabase/seed.sql).
const SEED_WORKOUT_TYPE_ID = '2335f652-e898-40d7-9486-a6a20f05b91a';
const SEED_ADMIN_BOOKING_ID = 'bbbb0000-0000-0000-0000-000000000007';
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
const admin = createClient<Database>(supabaseUrl, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
  auth: {autoRefreshToken: false, persistSession: false}
});

let clientId: string;
let adminId: string;
const createdSlotIds: string[] = [];

/** A whole hour a few days from now, clear of the seeded slots. */
const SLOT_START = new Date(Math.ceil((Date.now() + 4 * 24 * HOUR_MS) / HOUR_MS) * HOUR_MS);

interface BookingFixture {
  bookingId: string;
  slotId: string;
}

/**
 * Records a booking, the client's unless told otherwise, the way a trusted context (seed, service
 * role) does, on a fresh slot starting at the given moment. It is confirmed unless someone cancelled it.
 */
async function holdBooking({
  start = SLOT_START,
  deadlineHours = DEADLINE_HOURS,
  ownerId = clientId,
  cancelledBy
}: {
  start?: Date;
  deadlineHours?: number;
  ownerId?: string;
  cancelledBy?: BookingCancelledByType;
} = {}): Promise<BookingFixture> {
  const {data: slot, error: slotError} = await serviceRole
    .from('slots')
    .insert({
      workout_type_id: SEED_WORKOUT_TYPE_ID,
      start_time: start.toISOString(),
      end_time: new Date(start.getTime() + HOUR_MS).toISOString(),
      location: CLUB_LOCATION.ALPHA,
      price: 0,
      max_capacity: 10,
      cancellation_deadline_hours: deadlineHours,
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
      status: cancelledBy ? BOOKING_STATUS.CANCELLED : BOOKING_STATUS.CONFIRMED,
      cancelled_by: cancelledBy
    })
    .select('id')
    .single();
  if (bookingError) throw bookingError;
  return {bookingId: booking.id, slotId: slot.id};
}

/** Who the services work as from here on. */
function actAs(person: typeof client) {
  vi.mocked(createServerClient).mockResolvedValue(person as ServerClient);
}

/** The cancelability the bookings page of the booking's holder gets for it at the given moment. */
async function cancelabilityOf(bookingId: string, now: Date, holderId = clientId) {
  const {upcoming, history} = await getClientBookings(holderId, now);
  const booking = [...upcoming, ...history].find(b => b.id === bookingId);
  if (!booking) throw new Error(`booking ${bookingId} is not on the client's bookings page`);
  return booking.cancelability;
}

beforeAll(async () => {
  const {data, error} = await client.auth.signInWithPassword({
    email: process.env.TEST_USER_EMAIL ?? 'user@test.com',
    password: process.env.TEST_USER_PASSWORD ?? 'TestPass123!'
  });
  if (error) throw error;
  clientId = data.user.id;

  const {data: adminData, error: adminError} = await admin.auth.signInWithPassword({
    email: process.env.TEST_ADMIN_EMAIL ?? 'admin@test.com',
    password: process.env.TEST_ADMIN_PASSWORD ?? 'TestPass123!'
  });
  if (adminError) throw adminError;
  adminId = adminData.user.id;
});

beforeEach(() => {
  actAs(client);
});

afterEach(async () => {
  if (createdSlotIds.length === 0) return;
  const {error} = await serviceRole.from('slots').delete().in('id', createdSlotIds.splice(0));
  if (error) throw error;
});

describe("a client's bookings page", () => {
  it('shows a booking before its cancellation deadline as cancellable until the deadline', async () => {
    const {bookingId} = await holdBooking();
    const deadline = new Date(SLOT_START.getTime() - DEADLINE_HOURS * HOUR_MS);

    await expect(cancelabilityOf(bookingId, new Date(deadline.getTime() - HOUR_MS))).resolves.toEqual({
      kind: 'cancellable',
      until: deadline.toISOString()
    });
  });

  it('shows a booking past its cancellation deadline as no longer cancellable, with the deadline in hours', async () => {
    const {bookingId} = await holdBooking({deadlineHours: 12});

    await expect(cancelabilityOf(bookingId, new Date(SLOT_START.getTime() - 6 * HOUR_MS))).resolves.toEqual({
      kind: 'past_deadline',
      deadlineHours: 12
    });
  });

  it('shows a booking with a deadline of 0 hours as cancellable until the start', async () => {
    const {bookingId} = await holdBooking({deadlineHours: 0});

    await expect(cancelabilityOf(bookingId, new Date(SLOT_START.getTime() - HOUR_MS))).resolves.toEqual({
      kind: 'cancellable',
      until: SLOT_START.toISOString()
    });
  });

  // Strictly before the deadline, as in cancel_booking.
  it.each([
    {moment: 'a millisecond before the deadline', offsetMs: -1, expected: 'cancellable'},
    {moment: 'at the deadline', offsetMs: 0, expected: 'past_deadline'}
  ])('shows a booking $moment as $expected', async ({offsetMs, expected}) => {
    const {bookingId} = await holdBooking();
    const deadline = SLOT_START.getTime() - DEADLINE_HOURS * HOUR_MS;

    const cancelability = await cancelabilityOf(bookingId, new Date(deadline + offsetMs));

    expect(cancelability.kind).toBe(expected);
  });

  it.each([
    {moment: 'at the start', offsetMs: 0},
    {moment: 'after the start', offsetMs: HOUR_MS}
  ])('shows a booking whose slot has begun as started, $moment', async ({offsetMs}) => {
    const {bookingId} = await holdBooking();

    await expect(cancelabilityOf(bookingId, new Date(SLOT_START.getTime() + offsetMs))).resolves.toEqual({
      kind: 'started'
    });
  });

  it.each(
    BOOKING_CANCELLED_BY_VALUES.flatMap(by => [
      {by, moment: 'before its cancellation deadline', offsetHours: -DEADLINE_HOURS - 1},
      {by, moment: 'after its slot started', offsetHours: 1}
    ])
  )('shows a booking cancelled by the $by as cancelled by the $by, $moment', async ({by, offsetHours}) => {
    const {bookingId} = await holdBooking({cancelledBy: by});

    await expect(cancelabilityOf(bookingId, new Date(SLOT_START.getTime() + offsetHours * HOUR_MS))).resolves.toEqual({
      kind: 'cancelled',
      by
    });
  });

  /** The given bookings in the order the page lists them. */
  function listed(bookings: ProcessedClientBooking[], ...fixtures: BookingFixture[]) {
    const ids = fixtures.map(fixture => fixture.bookingId);
    return bookings.map(booking => booking.id).filter(id => ids.includes(id));
  }

  it('lists the upcoming bookings earliest first', async () => {
    const later = await holdBooking({start: new Date(SLOT_START.getTime() + 2 * HOUR_MS)});
    const earlier = await holdBooking();

    const {upcoming, history} = await getClientBookings(clientId, new Date());

    expect(listed(upcoming, earlier, later)).toEqual([earlier.bookingId, later.bookingId]);
    expect(listed(history, earlier, later)).toEqual([]);
  });

  it('lists the started and the cancelled bookings as history, latest start first', async () => {
    const started = await holdBooking();
    const cancelled = await holdBooking({
      start: new Date(SLOT_START.getTime() + 4 * HOUR_MS),
      cancelledBy: BOOKING_CANCELLED_BY.SLOT
    });
    const startedLater = await holdBooking({start: new Date(SLOT_START.getTime() + 2 * HOUR_MS)});

    const {upcoming, history} = await getClientBookings(clientId, new Date(SLOT_START.getTime() + 3 * HOUR_MS));

    expect(listed(history, started, cancelled, startedLater)).toEqual([
      cancelled.bookingId,
      startedLater.bookingId,
      started.bookingId
    ]);
    expect(listed(upcoming, started, cancelled, startedLater)).toEqual([]);
  });
});

describe('the bookings page after a cancellation says who cancelled', () => {
  it('the client, when they cancelled their booking', async () => {
    const {bookingId} = await holdBooking();

    await expect(cancelBooking(bookingId)).resolves.toBe(BOOKING_OUTCOME.CANCELLED);

    await expect(cancelabilityOf(bookingId, new Date())).resolves.toEqual({
      kind: 'cancelled',
      by: BOOKING_CANCELLED_BY.CLIENT
    });
  });

  it("an admin, when they cancelled the client's booking", async () => {
    const {bookingId} = await holdBooking();

    actAs(admin);
    await expect(cancelBooking(bookingId)).resolves.toBe(BOOKING_OUTCOME.CANCELLED);

    actAs(client);
    await expect(cancelabilityOf(bookingId, new Date())).resolves.toEqual({
      kind: 'cancelled',
      by: BOOKING_CANCELLED_BY.ADMIN
    });
  });

  it('the client, when an admin cancelled their own booking', async () => {
    const {bookingId} = await holdBooking({ownerId: adminId});

    actAs(admin);
    await expect(cancelBooking(bookingId)).resolves.toBe(BOOKING_OUTCOME.CANCELLED);

    await expect(cancelabilityOf(bookingId, new Date(), adminId)).resolves.toEqual({
      kind: 'cancelled',
      by: BOOKING_CANCELLED_BY.CLIENT
    });
  });

  it('the slot, when an admin cancelled the whole slot', async () => {
    const {bookingId, slotId} = await holdBooking();

    actAs(admin);
    await cancelAdminSlot(slotId);

    actAs(client);
    await expect(cancelabilityOf(bookingId, new Date())).resolves.toEqual({
      kind: 'cancelled',
      by: BOOKING_CANCELLED_BY.SLOT
    });
  });

  it('still the client, when an admin cancelled the slot after them', async () => {
    const {bookingId, slotId} = await holdBooking();
    await expect(cancelBooking(bookingId)).resolves.toBe(BOOKING_OUTCOME.CANCELLED);

    actAs(admin);
    await cancelAdminSlot(slotId);

    actAs(client);
    await expect(cancelabilityOf(bookingId, new Date())).resolves.toEqual({
      kind: 'cancelled',
      by: BOOKING_CANCELLED_BY.CLIENT
    });
  });

  it('nobody, when the client booked the slot again, and then who cancelled it the second time', async () => {
    const {bookingId, slotId} = await holdBooking({cancelledBy: BOOKING_CANCELLED_BY.ADMIN});

    await expect(bookSlot(slotId)).resolves.toBe(BOOKING_OUTCOME.BOOKED);
    await expect(cancelabilityOf(bookingId, new Date())).resolves.toMatchObject({kind: 'cancellable'});

    await expect(cancelBooking(bookingId)).resolves.toBe(BOOKING_OUTCOME.CANCELLED);
    await expect(cancelabilityOf(bookingId, new Date())).resolves.toEqual({
      kind: 'cancelled',
      by: BOOKING_CANCELLED_BY.CLIENT
    });
  });
});

describe("a client's bookings page after an admin changed the slot", () => {
  async function changeSlot(slotId: string, update: Database['public']['Tables']['slots']['Update']) {
    const {error} = await serviceRole.from('slots').update(update).eq('id', slotId);
    if (error) throw error;
  }

  it('shows the deadline of the slot as it is now when the slot was moved', async () => {
    const {bookingId, slotId} = await holdBooking();
    const movedStart = new Date(SLOT_START.getTime() + 2 * DEADLINE_HOURS * HOUR_MS);
    await changeSlot(slotId, {
      start_time: movedStart.toISOString(),
      end_time: new Date(movedStart.getTime() + HOUR_MS).toISOString()
    });

    // Past the old deadline, before the new one.
    await expect(cancelabilityOf(bookingId, SLOT_START)).resolves.toEqual({
      kind: 'cancellable',
      until: new Date(movedStart.getTime() - DEADLINE_HOURS * HOUR_MS).toISOString()
    });
  });

  /** The admin saves the slot as the edit form does, with only the deadline changed; then the client is back. */
  async function saveDeadline(slotId: string, cancellation_deadline_hours: number) {
    actAs(admin);
    const shown = await getSlotDetails(slotId);
    if (!shown) throw new Error(`slot ${slotId} does not exist`);
    await updateAdminSlot(slotId, {...shown, cancellation_deadline_hours});
    actAs(client);
  }

  it('shows the booking as no longer cancellable when the admin saved a longer deadline', async () => {
    const {bookingId, slotId} = await holdBooking();
    await saveDeadline(slotId, 2 * DEADLINE_HOURS);

    await expect(
      cancelabilityOf(bookingId, new Date(SLOT_START.getTime() - (DEADLINE_HOURS + 1) * HOUR_MS))
    ).resolves.toEqual({kind: 'past_deadline', deadlineHours: 2 * DEADLINE_HOURS});
  });

  it('shows the booking as cancellable until the start when the admin saved a deadline of 0 hours', async () => {
    const {bookingId, slotId} = await holdBooking();
    await saveDeadline(slotId, 0);

    // Past the old deadline.
    await expect(cancelabilityOf(bookingId, new Date(SLOT_START.getTime() - HOUR_MS))).resolves.toEqual({
      kind: 'cancellable',
      until: SLOT_START.toISOString()
    });
  });
});

// Read directly, around the service: RLS on bookings is what keeps others' bookings out.
describe('my_bookings read directly', () => {
  it('shows a signed-in client only their own bookings, even unfiltered', async () => {
    const {data, error} = await client.from('my_bookings').select('id, client_id');
    if (error) throw error;

    expect(data.length).toBeGreaterThan(0);
    expect(data.every(row => row.client_id === clientId)).toBe(true);
    expect(data.map(row => row.id)).not.toContain(SEED_ADMIN_BOOKING_ID);
  });

  // In production anon has no SELECT on the view at all. Locally seed.sql grants every table to
  // anon again, so here RLS alone answers, with no rows.
  it('shows no bookings to someone who is not signed in', async () => {
    const anon = createClient<Database>(supabaseUrl, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
      auth: {autoRefreshToken: false, persistSession: false}
    });

    const {data} = await anon.from('my_bookings').select('id');

    expect(data ?? []).toEqual([]);
  });
});
