import {beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';

import {BOOKING_STATUS} from '@/constants/bookingStatus';
import {USER_ROLE} from '@/constants/roles';
import {SLOT_STATUS} from '@/constants/slotStatus';

import {kyivStartToUtc, shiftDate, toKyivDate, weekdayOf} from '@/lib/utils/kyivTime';

import {getAdminClientsList, getAdminDashboardStats} from '@/services/adminService';
import {getSlotDetails, updateAdminSlot} from '@/services/slotService';

import {
  actAs,
  admin,
  cleanUpAfterEach,
  client,
  createPerson,
  deletePersonByEmail,
  fromNow,
  insertBooking,
  insertSlot,
  SEED_CLIENT,
  SEED_WORKOUT_TYPE,
  serviceRole,
  signInSeededPeople
} from './helpers';

vi.mock('@/lib/supabase/server', () => ({createClient: vi.fn()}));

// Only this file uses this person: their bookings are the ones a test made.
const NEWCOMER = {
  name: 'Statistics Newcomer',
  email: 'statistics-newcomer@test.com',
  password: 'TestPass123!',
  phone: '+380000000111'
};

// The custom code the statistics functions raise for anyone but an admin.
const FORBIDDEN = 'P0003';

const CANCELLED = {status: BOOKING_STATUS.CANCELLED};

// The database also holds the seeded rows, so a test compares the numbers before and after its own.

/** Bookings the overview counts for each week, by the week's first day. */
async function weeklyVolume(): Promise<Record<string, number>> {
  const {bookingsByDay} = await getAdminDashboardStats();
  return Object.fromEntries(bookingsByDay.map(({date, count}) => [date, count]));
}

/** Bookings the overview counts for the seeded workout, the one of every slot a test makes. */
async function seededWorkoutPopularity(): Promise<number | undefined> {
  const {workoutTypePopularity} = await getAdminDashboardStats();
  return workoutTypePopularity.find(({name}) => name === SEED_WORKOUT_TYPE.title)?.value;
}

async function listedClient(id: string) {
  return (await getAdminClientsList()).find(person => person.id === id);
}

beforeAll(signInSeededPeople);

// Before a test, for a run that crashed; after it, also when the test failed.
beforeEach(async () => {
  await deletePersonByEmail(NEWCOMER.email);
  actAs(admin);
  return () => deletePersonByEmail(NEWCOMER.email);
});

cleanUpAfterEach();

describe('the overview numbers', () => {
  it('count a new client, their confirmed upcoming bookings, the upcoming slots and the revenue', async () => {
    const before = await getAdminDashboardStats();

    const {id} = await createPerson(NEWCOMER);
    await insertBooking(await insertSlot({start: fromNow({days: -110}), price: 300}), id);
    await insertBooking(await insertSlot({start: fromNow({days: -111}), price: 1000}), id, CANCELLED);
    await insertBooking(await insertSlot({start: fromNow({days: 110}), price: 500}), id);
    await insertBooking(await insertSlot({start: fromNow({days: 111}), price: 5000}), id, CANCELLED);
    await insertSlot({start: fromNow({days: 112}), price: 20000, status: SLOT_STATUS.CANCELLED});

    await expect(getAdminDashboardStats()).resolves.toMatchObject({
      totalUsers: before.totalUsers + 1,
      // The confirmed booking on day 110.
      activeBookings: before.activeBookings + 1,
      // Days 110 and 111.
      upcomingSlots: before.upcomingSlots + 2,
      // The confirmed bookings, the past one (300) and the future one (500).
      revenueEstimate: before.revenueEstimate + 800
    });
  });

  it('count in the revenue the price of the slot once for every confirmed booking on it', async () => {
    const {id} = await createPerson(NEWCOMER);
    const before = await getAdminDashboardStats();

    const slotId = await insertSlot({start: fromNow({days: 110}), price: 600});
    await insertBooking(slotId, id);
    await insertBooking(slotId, SEED_CLIENT.id);

    await expect(getAdminDashboardStats()).resolves.toMatchObject({revenueEstimate: before.revenueEstimate + 1200});
  });

  it('count in the revenue the price of the slot as it is now, not as it was when it was booked', async () => {
    const {id} = await createPerson(NEWCOMER);
    const before = await getAdminDashboardStats();
    const slotId = await insertSlot({start: fromNow({days: 110}), price: 500});
    await insertBooking(slotId, id);

    const shown = await getSlotDetails(slotId);
    if (!shown) throw new Error(`slot ${slotId} does not exist`);
    await updateAdminSlot(slotId, {...shown, price: 650});

    await expect(getAdminDashboardStats()).resolves.toMatchObject({revenueEstimate: before.revenueEstimate + 650});
  });

  it("count an admin's own booking, but not the admin among the clients", async () => {
    const before = await getAdminDashboardStats();

    const {id} = await createPerson(NEWCOMER);
    const {error} = await serviceRole.from('profiles').update({role: USER_ROLE.ADMIN}).eq('id', id);
    if (error) throw error;
    await insertBooking(await insertSlot({start: fromNow({days: 110}), price: 500}), id);

    await expect(getAdminDashboardStats()).resolves.toMatchObject({
      totalUsers: before.totalUsers,
      activeBookings: before.activeBookings + 1,
      revenueEstimate: before.revenueEstimate + 500
    });
    await expect(listedClient(id)).resolves.toBeUndefined();
  });
});

describe('the weekly volume', () => {
  // A full week in the past, inside the eight weeks the overview shows.
  const today = toKyivDate(new Date());
  const monday = shiftDate(today, -14 - ((weekdayOf(today) + 6) % 7));
  const previousMonday = shiftDate(monday, -7);
  const mondayMorning = kyivStartToUtc(`${monday}T09:00`);

  it('leaves out the cancelled bookings', async () => {
    const {id} = await createPerson(NEWCOMER);
    const before = await weeklyVolume();

    await insertBooking(await insertSlot({start: fromNow({days: 110})}), id, {createdAt: mondayMorning});
    await insertBooking(await insertSlot({start: fromNow({days: 111})}), id, {...CANCELLED, createdAt: mondayMorning});

    await expect(weeklyVolume()).resolves.toEqual({...before, [monday]: (before[monday] ?? 0) + 1});
  });

  it('counts a booking in the Kyiv week in which it was made, from Monday', async () => {
    const {id} = await createPerson(NEWCOMER);
    const before = await weeklyVolume();

    // Both moments are on Sunday in UTC.
    const sundayNight = kyivStartToUtc(`${shiftDate(monday, -1)}T23:30`);
    const mondayNight = kyivStartToUtc(`${monday}T00:30`);
    await insertBooking(await insertSlot({start: fromNow({days: 110})}), id, {createdAt: sundayNight});
    await insertBooking(await insertSlot({start: fromNow({days: 111})}), id, {createdAt: mondayNight});

    await expect(weeklyVolume()).resolves.toEqual({
      ...before,
      [previousMonday]: (before[previousMonday] ?? 0) + 1,
      [monday]: (before[monday] ?? 0) + 1
    });
  });
});

describe('the popularity of workouts', () => {
  it('counts the confirmed bookings of a workout, past and future, and leaves out the cancelled ones', async () => {
    const {id} = await createPerson(NEWCOMER);
    const before = await seededWorkoutPopularity();
    // The overview shows five workouts; the seeded bookings keep this one among them.
    if (before === undefined) throw new Error('the seeded workout is not on the overview: reset the database');

    await insertBooking(await insertSlot({start: fromNow({days: -110})}), id);
    await insertBooking(await insertSlot({start: fromNow({days: 110})}), id);
    await insertBooking(await insertSlot({start: fromNow({days: 111})}), id, CANCELLED);

    await expect(seededWorkoutPopularity()).resolves.toBe(before + 2);
  });
});

describe('the client list', () => {
  it('shows a client without bookings with zeros', async () => {
    const {id} = await createPerson(NEWCOMER);

    await expect(listedClient(id)).resolves.toEqual({
      id,
      fullName: NEWCOMER.name,
      email: NEWCOMER.email,
      phone: NEWCOMER.phone,
      totalBookings: 0,
      sessionsAttended: 0,
      upcomingBookings: 0,
      cancelledBookings: 0,
      lastBookingAt: null
    });
  });

  it("counts a client's total, attended, upcoming and cancelled bookings, the total without the cancelled", async () => {
    const {id} = await createPerson(NEWCOMER);

    await insertBooking(await insertSlot({start: fromNow({days: -110})}), id);
    await insertBooking(await insertSlot({start: fromNow({days: -111})}), id, CANCELLED);
    await insertBooking(await insertSlot({start: fromNow({days: 110})}), id);
    await insertBooking(await insertSlot({start: fromNow({days: 111})}), id);
    await insertBooking(await insertSlot({start: fromNow({days: 112})}), id);
    await insertBooking(await insertSlot({start: fromNow({days: 113})}), id, CANCELLED);

    await expect(listedClient(id)).resolves.toMatchObject({
      totalBookings: 4,
      sessionsAttended: 1,
      upcomingBookings: 3,
      cancelledBookings: 2
    });
  });

  it('counts a booking as attended from the start of the slot, before its end', async () => {
    const {id} = await createPerson(NEWCOMER);

    await insertBooking(await insertSlot({start: fromNow({hours: -0.1}), end: fromNow({hours: 0.1})}), id);

    await expect(listedClient(id)).resolves.toMatchObject({sessionsAttended: 1, upcomingBookings: 0});
  });

  it('shows when the client made their latest booking', async () => {
    const {id} = await createPerson(NEWCOMER);
    const latest = fromNow({days: -3});

    // The latest booking is on the earlier slot: the moment of booking counts, not the slot's start.
    await insertBooking(await insertSlot({start: fromNow({days: 110})}), id, {createdAt: latest});
    await insertBooking(await insertSlot({start: fromNow({days: 111})}), id, {createdAt: fromNow({days: -5})});

    const listed = await listedClient(id);
    expect(new Date(listed?.lastBookingAt ?? 0)).toEqual(latest);
  });
});

describe('a client asking for the statistics', () => {
  it('is refused the overview numbers', async () => {
    actAs(client);

    await expect(getAdminDashboardStats()).rejects.toThrow('FORBIDDEN');
  });

  it('is refused the client list', async () => {
    actAs(client);

    await expect(getAdminClientsList()).rejects.toThrow('FORBIDDEN');
  });

  // The overview fails on its first refusal, so the service does not show that each function refuses.
  it.each([
    'admin_dashboard_kpis',
    'admin_bookings_volume',
    'admin_popular_workout_types',
    'admin_client_overview'
  ] as const)('is refused %s called directly', async name => {
    const {data, error} = await client.rpc(name);

    expect(error?.code).toBe(FORBIDDEN);
    expect(data).toBeNull();
  });
});
