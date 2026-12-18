import {createClient} from '@supabase/supabase-js';
import {afterEach, beforeEach, vi} from 'vitest';

import type {BookingCancelledByType} from '@/constants/bookingCancelledBy';
import {BOOKING_CANCELLED_BY} from '@/constants/bookingCancelledBy';
import type {BookingStatusType} from '@/constants/bookingStatus';
import {BOOKING_STATUS} from '@/constants/bookingStatus';
import {CLUB_LOCATION} from '@/constants/locations';
import type {SlotStatusType} from '@/constants/slotStatus';
import {SLOT_STATUS} from '@/constants/slotStatus';

import type {Database} from '@/types/database.types';

import {createClient as createServerClient} from '@/lib/supabase/server';

import {getSlotDetails, updateAdminSlot} from '@/services/slotService';
import type {UpdateSlotInput} from '@/services/types';

// What every database test needs: the people, their sessions, slots and bookings, and the cleanup.
// The test files read only their case; the setup of the local stack is here.

export const HOUR_MS = 60 * 60 * 1000;
export const DAY_MS = 24 * HOUR_MS;

/** Postgres insufficient_privilege: no policy or grant allows the write. */
export const PERMISSION_DENIED = '42501';

// Seeded fixtures (supabase/seed.sql).
export const SEED_WORKOUT_TYPE = {id: '2335f652-e898-40d7-9486-a6a20f05b91a', title: 'mfr'};
export const SEED_CLIENT = {
  id: '11111111-1111-1111-1111-111111111111',
  name: 'Test User',
  email: 'user@test.com',
  password: process.env.TEST_USER_PASSWORD ?? 'TestPass123!'
};
export const SEED_ADMIN = {
  id: '22222222-2222-2222-2222-222222222222',
  name: 'Test Admin',
  email: 'admin@test.com',
  password: process.env.TEST_ADMIN_PASSWORD ?? 'TestPass123!'
};

export type Connection = ReturnType<typeof newConnection>;
type ServerClient = Awaited<ReturnType<typeof createServerClient>>;

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const noSession = {auth: {autoRefreshToken: false, persistSession: false}};

/** A connection with the public key, as any visitor of the site has, signed in as nobody yet. */
export function newConnection() {
  return createClient<Database>(supabaseUrl, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, noSession);
}

/** The trusted context (seed, migrations): past RLS. Only the tests prepare and check data with it. */
export const serviceRole = createClient<Database>(supabaseUrl, process.env.SUPABASE_SECRET_KEY!, noSession);
/** Someone who is not signed in. */
export const visitor = newConnection();
/** The seeded client, once `signInSeededPeople` has run. */
export const client = newConnection();
/** The seeded admin, once `signInSeededPeople` has run. */
export const admin = newConnection();

async function signIn(connection: Connection, {email, password}: {email: string; password: string}) {
  const {data, error} = await connection.auth.signInWithPassword({email, password});
  if (error) throw error;
  return data.user.id;
}

/** Signs in `client` and `admin`. Run it in `beforeAll`. */
export async function signInSeededPeople(): Promise<void> {
  await signIn(client, SEED_CLIENT);
  await signIn(admin, SEED_ADMIN);
}

interface NewPerson {
  email: string;
  password: string;
  name: string;
  phone?: string;
}

/**
 * A client who exists only for the test file, signed in. Remove them after the tests with `deletePerson`
 * or `deletePersonByEmail`. A run that crashed before that may have left them behind: they are removed first.
 */
export async function createPerson(person: NewPerson): Promise<{id: string; connection: Connection}> {
  await deletePersonByEmail(person.email);

  const {data, error} = await serviceRole.auth.admin.createUser({
    email: person.email,
    password: person.password,
    email_confirm: true,
    user_metadata: {full_name: person.name}
  });
  if (error) throw error;
  const {id} = data.user;
  if (person.phone) {
    const {error: phoneError} = await serviceRole.from('profiles').update({phone: person.phone}).eq('id', id);
    if (phoneError) throw phoneError;
  }

  const connection = newConnection();
  await signIn(connection, person);
  return {id, connection};
}

export async function deletePerson(id: string): Promise<void> {
  const {error} = await serviceRole.auth.admin.deleteUser(id);
  if (error) throw error;
}

/** Removes the person with this email, if there is one. It asks Supabase Auth, so a missing profile hides nobody. */
export async function deletePersonByEmail(email: string): Promise<void> {
  const {data, error} = await serviceRole.auth.admin.listUsers({perPage: 1000});
  if (error) throw error;
  const person = data.users.find(user => user.email === email);
  if (person) await deletePerson(person.id);
}

/** Removes the person with this email before each test, for a run that crashed, and after it, also when it failed. */
export function removePersonAroundEach(email: string): void {
  beforeEach(async () => {
    await deletePersonByEmail(email);
    return () => deletePersonByEmail(email);
  });
}

/**
 * Who the services work as from here on. The test file mocks the server client:
 * `vi.mock('@/lib/supabase/server', () => ({createClient: vi.fn()}))`.
 */
export function actAs(connection: Connection): void {
  vi.mocked(createServerClient).mockResolvedValue(connection as ServerClient);
}

/** The next service calls work as these people, one call each, in this order. */
export function actAsInTurn(...connections: Connection[]): void {
  for (const connection of connections) {
    vi.mocked(createServerClient).mockResolvedValueOnce(connection as ServerClient);
  }
}

/** The moment that many days and hours from now. */
export function fromNow({days = 0, hours = 0}: {days?: number; hours?: number}): Date {
  return new Date(Date.now() + days * DAY_MS + hours * HOUR_MS);
}

const createdSlotIds: string[] = [];

interface NewSlot {
  start: Date | string;
  /** An hour after the start unless given. */
  end?: Date | string;
  maxCapacity?: number;
  deadlineHours?: number;
  status?: SlotStatusType;
  price?: number;
  templateId?: string;
  occurrenceDate?: string;
}

/**
 * A slot of the seeded workout, written the way a trusted context (seed, service role) does.
 * By default: scheduled, at Alpha, free, for 10 people, with a cancellation deadline of 24 hours.
 */
export async function insertSlot({
  start,
  end = new Date(new Date(start).getTime() + HOUR_MS),
  maxCapacity = 10,
  deadlineHours = 24,
  status = SLOT_STATUS.SCHEDULED,
  price = 0,
  templateId,
  occurrenceDate
}: NewSlot): Promise<string> {
  const {data, error} = await serviceRole
    .from('slots')
    .insert({
      workout_type_id: SEED_WORKOUT_TYPE.id,
      start_time: new Date(start).toISOString(),
      end_time: new Date(end).toISOString(),
      location: CLUB_LOCATION.ALPHA,
      price,
      max_capacity: maxCapacity,
      cancellation_deadline_hours: deadlineHours,
      status,
      slot_template_id: templateId,
      occurrence_date: occurrenceDate
    })
    .select('id')
    .single();
  if (error) throw error;
  createdSlotIds.push(data.id);
  return data.id;
}

/**
 * A booking of the holder on the slot, written the way a trusted context does, outside the booking
 * functions. It is confirmed, or cancelled when the status or who cancelled it says so; a cancelled
 * one was cancelled by its holder unless told otherwise. It was made now unless given a moment.
 */
export async function insertBooking(
  slotId: string,
  holderId: string,
  {
    cancelledBy,
    status = cancelledBy ? BOOKING_STATUS.CANCELLED : BOOKING_STATUS.CONFIRMED,
    createdAt
  }: {status?: BookingStatusType; cancelledBy?: BookingCancelledByType; createdAt?: Date} = {}
): Promise<string> {
  const {data, error} = await serviceRole
    .from('bookings')
    .insert({
      slot_id: slotId,
      client_id: holderId,
      status,
      cancelled_by: status === BOOKING_STATUS.CANCELLED ? (cancelledBy ?? BOOKING_CANCELLED_BY.CLIENT) : null,
      created_at: createdAt?.toISOString()
    })
    .select('id')
    .single();
  if (error) throw error;
  return data.id;
}

/** Saves the slot as the edit form does: what the form was opened with, and the change. Act as an admin first. */
export async function saveSlotWith(slotId: string, change: Partial<UpdateSlotInput>, now?: Date): Promise<void> {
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

/** Bookings on a slot as the database holds them: each holder's booking status. */
export async function bookingsOn(slotId: string): Promise<Record<string, BookingStatusType>> {
  const {data, error} = await serviceRole.from('bookings').select('client_id, status').eq('slot_id', slotId);
  if (error) throw error;
  return Object.fromEntries(data.map(booking => [booking.client_id, booking.status]));
}

export async function startTimeOf(slotId: string): Promise<string> {
  const {data, error} = await serviceRole.from('slots').select('start_time').eq('id', slotId).single();
  if (error) throw error;
  return data.start_time;
}

/**
 * After each test, deletes the slots `insertSlot` made, with their bookings. With a price, also the
 * slots and templates of that price: those the services made, which only this test file prices so.
 */
export function cleanUpAfterEach({price}: {price?: number} = {}): void {
  afterEach(async () => {
    if (createdSlotIds.length > 0) {
      const {error} = await serviceRole.from('slots').delete().in('id', createdSlotIds.splice(0));
      if (error) throw error;
    }
    if (price === undefined) return;
    for (const table of ['slots', 'slot_templates'] as const) {
      const {error} = await serviceRole.from(table).delete().eq('price', price);
      if (error) throw error;
    }
  });
}
