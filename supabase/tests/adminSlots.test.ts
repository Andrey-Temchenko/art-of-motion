import {createClient} from '@supabase/supabase-js';
import {afterEach, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';

import {CLUB_LOCATION} from '@/constants/locations';
import {SLOT_STATUS} from '@/constants/slotStatus';

import type {Database} from '@/types/database.types';

import {createClient as createServerClient} from '@/lib/supabase/server';

import {createSlot, getSlotDetails, updateAdminSlot} from '@/services/slotService';

// The service inserts slots as the signed-in admin, so RLS on slots applies.
vi.mock('@/lib/supabase/server', () => ({createClient: vi.fn()}));

// Seeded fixtures (supabase/seed.sql).
const SEED_WORKOUT_TYPE_ID = '2335f652-e898-40d7-9486-a6a20f05b91a';
/** Only the slots and templates of this file have this price, so it finds them and cleans them up. */
const PRICE = 4321.09;

type ServerClient = Awaited<ReturnType<typeof createServerClient>>;

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const noSession = {auth: {autoRefreshToken: false, persistSession: false}};
const serviceRole = createClient<Database>(supabaseUrl, process.env.SUPABASE_SECRET_KEY!, noSession);
const admin = createClient<Database>(supabaseUrl, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, noSession);

/** What the slot form sends. The dates are past ones, clear of the seeded slots around now. */
const SLOT = {
  workout_type_id: SEED_WORKOUT_TYPE_ID,
  location: CLUB_LOCATION.ALPHA,
  kyiv_start: '2026-07-29T18:00',
  duration_minutes: 60,
  max_capacity: 10,
  price: PRICE,
  cancellation_deadline_hours: 24
};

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
  deadlineHours
}: {
  start?: string;
  end?: string;
  templateId?: string;
  occurrenceDate?: string;
  deadlineHours?: number;
}) {
  const {data, error} = await serviceRole
    .from('slots')
    .insert({
      workout_type_id: SEED_WORKOUT_TYPE_ID,
      location: CLUB_LOCATION.ALPHA,
      start_time: start,
      end_time: end,
      max_capacity: 10,
      price: PRICE,
      status: SLOT_STATUS.SCHEDULED,
      slot_template_id: templateId,
      occurrence_date: occurrenceDate,
      cancellation_deadline_hours: deadlineHours
    })
    .select('id')
    .single();
  if (error) throw error;
  return data.id;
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
async function saveWith(slotId: string, change: Partial<typeof SLOT>) {
  const shown = await getSlotDetails(slotId);
  if (!shown) throw new Error(`slot ${slotId} does not exist`);
  const {workout_type_id, location, kyiv_start, duration_minutes, max_capacity, price, cancellation_deadline_hours} =
    shown;
  await updateAdminSlot(slotId, {
    workout_type_id,
    location,
    kyiv_start,
    duration_minutes,
    max_capacity,
    price,
    cancellation_deadline_hours,
    ...change
  });
}

beforeAll(async () => {
  const {error} = await admin.auth.signInWithPassword({
    email: process.env.TEST_ADMIN_EMAIL ?? 'admin@test.com',
    password: process.env.TEST_ADMIN_PASSWORD ?? 'TestPass123!'
  });
  if (error) throw error;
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
