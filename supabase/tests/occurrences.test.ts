import {createClient} from '@supabase/supabase-js';
import {afterEach, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';

import {DAY_OF_WEEK} from '@/constants/dayOfWeek';
import {CLUB_LOCATION} from '@/constants/locations';
import {SLOT_STATUS} from '@/constants/slotStatus';

import type {Database} from '@/types/database.types';

import {createClient as createServerClient} from '@/lib/supabase/server';

import {confirmOccurrence, getUpcomingOccurrences} from '@/services/occurrenceService';
import {cancelAdminSlot, createSlot, getSlotDetails, updateAdminSlot} from '@/services/slotService';
import {deleteSlotTemplate, getAllSlotTemplates, updateSlotTemplate} from '@/services/slotTemplateService';

// The services read templates and insert slots as the signed-in admin, so RLS applies.
vi.mock('@/lib/supabase/server', () => ({createClient: vi.fn()}));

// Seeded fixtures (supabase/seed.sql).
const SEED_WORKOUT_TYPE_ID = '2335f652-e898-40d7-9486-a6a20f05b91a';
/** Only the slots and templates of this file have this price, so it finds them and cleans them up. */
const PRICE = 4321.08;

type ServerClient = Awaited<ReturnType<typeof createServerClient>>;
type TemplateRow = Database['public']['Tables']['slot_templates']['Insert'];

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const noSession = {auth: {autoRefreshToken: false, persistSession: false}};
const serviceRole = createClient<Database>(supabaseUrl, process.env.SUPABASE_SECRET_KEY!, noSession);
const admin = createClient<Database>(supabaseUrl, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, noSession);

// The dates are in 2031, clear of the seeded slots around today. July 2 is a Wednesday.
/** 10:00 in Kyiv on Wednesday, 2031-07-02. */
const NOW = new Date('2031-07-02T07:00:00Z');

/** Wednesdays at 18:00 in Kyiv, with no end, unless the test says otherwise. */
async function existingTemplate(change: Partial<TemplateRow> = {}): Promise<string> {
  const {data, error} = await serviceRole
    .from('slot_templates')
    .insert({
      workout_type_id: SEED_WORKOUT_TYPE_ID,
      location: CLUB_LOCATION.ALPHA,
      day_of_week: DAY_OF_WEEK.WEDNESDAY,
      start_time_local: '18:00',
      duration_minutes: 90,
      max_capacity: 7,
      price: PRICE,
      cancellation_deadline_hours: 12,
      recurrence_start_date: '2031-01-01',
      ...change
    })
    .select('id')
    .single();
  if (error) throw error;
  return data.id;
}

/** The days the template offers in the next weeks, as the admin's list shows them. */
async function offeredDates(templateId: string, {now = NOW, weeks = 2}: {now?: Date; weeks?: number} = {}) {
  const occurrences = await getUpcomingOccurrences(weeks, now);
  return occurrences.filter(o => o.templateId === templateId).map(o => o.occurrenceDate);
}

/** The slots this test has in the database, with their times as exact moments. */
async function storedSlots() {
  const {data, error} = await serviceRole.from('slots').select('*').eq('price', PRICE).order('start_time');
  if (error) throw error;
  return data.map(slot => ({
    ...slot,
    start: new Date(slot.start_time).toISOString(),
    end: new Date(slot.end_time).toISOString()
  }));
}

/** Confirms the occurrence and gives the id of its slot. */
async function confirmedSlot(templateId: string, date: string): Promise<string> {
  await confirmOccurrence({templateId, date}, NOW);
  const slot = (await storedSlots()).find(s => s.occurrence_date === date);
  if (!slot) throw new Error(`no slot was created for ${date}`);
  return slot.id;
}

/** Saves the slot as the edit form does, with another Kyiv start. */
async function moveSlot(slotId: string, kyiv_start: string) {
  const shown = await getSlotDetails(slotId);
  if (!shown) throw new Error(`slot ${slotId} does not exist`);
  const {workout_type_id, location, duration_minutes, max_capacity, price, cancellation_deadline_hours} = shown;
  await updateAdminSlot(slotId, {
    workout_type_id,
    location,
    kyiv_start,
    duration_minutes,
    max_capacity,
    price,
    cancellation_deadline_hours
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

describe('the list of occurrences', () => {
  it("offers the template's weekday from today to the last week, with the template's values", async () => {
    const templateId = await existingTemplate();

    const occurrences = (await getUpcomingOccurrences(2, NOW)).filter(o => o.templateId === templateId);

    expect(occurrences.map(o => o.occurrenceDate)).toEqual(['2031-07-02', '2031-07-09', '2031-07-16']);
    expect(occurrences[0]).toEqual({
      templateId,
      occurrenceDate: '2031-07-02',
      start_time_local: '18:00',
      workout_title_key: 'mfr',
      location: CLUB_LOCATION.ALPHA,
      max_capacity: 7,
      price: PRICE,
      cancellation_deadline_hours: 12
    });
  });

  it('offers an occurrence until its start moment, and not from it on', async () => {
    const templateId = await existingTemplate();

    // 18:00 in Kyiv is 15:00 in UTC.
    await expect(offeredDates(templateId, {now: new Date('2031-07-02T14:59:59.999Z'), weeks: 0})).resolves.toEqual([
      '2031-07-02'
    ]);
    await expect(offeredDates(templateId, {now: new Date('2031-07-02T15:00:00Z'), weeks: 0})).resolves.toEqual([]);
  });

  it('counts the days from today in Kyiv when UTC is still on the previous day', async () => {
    const templateId = await existingTemplate({start_time_local: '06:00'});

    // 00:30 on Wednesday in Kyiv, Tuesday in UTC.
    const now = new Date('2031-07-01T21:30:00Z');

    await expect(offeredDates(templateId, {now, weeks: 1})).resolves.toEqual(['2031-07-02', '2031-07-09']);
  });

  it('keeps the Kyiv time of the start across the clock change', async () => {
    // Kyiv moves from summer to winter time on 2031-10-26; 18:00 becomes 16:00 in UTC.
    const templateId = await existingTemplate();

    await expect(offeredDates(templateId, {now: new Date('2031-10-29T15:30:00Z'), weeks: 0})).resolves.toEqual([
      '2031-10-29'
    ]);
    await expect(offeredDates(templateId, {now: new Date('2031-10-29T16:00:00Z'), weeks: 0})).resolves.toEqual([]);
  });

  it("offers the first and the last day of the template's period, and nothing outside it", async () => {
    const templateId = await existingTemplate({
      recurrence_start_date: '2031-07-09',
      recurrence_end_date: '2031-07-23'
    });

    await expect(offeredDates(templateId, {weeks: 6})).resolves.toEqual(['2031-07-09', '2031-07-16', '2031-07-23']);
  });

  it('offers nothing for an inactive template', async () => {
    const templateId = await existingTemplate({is_active: false});

    await expect(offeredDates(templateId)).resolves.toEqual([]);
  });

  it('puts the occurrences of all templates in the order of their start', async () => {
    const evening = await existingTemplate();
    const monday = await existingTemplate({day_of_week: DAY_OF_WEEK.MONDAY});
    const morning = await existingTemplate({start_time_local: '11:00'});

    const occurrences = await getUpcomingOccurrences(1, NOW);

    expect(occurrences.filter(o => o.price === PRICE).map(o => [o.occurrenceDate, o.templateId])).toEqual([
      ['2031-07-02', morning],
      ['2031-07-02', evening],
      ['2031-07-07', monday],
      ['2031-07-09', morning],
      ['2031-07-09', evening]
    ]);
  });
});

describe('confirming an occurrence', () => {
  it('creates the slot from the template and links it to the day', async () => {
    const templateId = await existingTemplate();

    await confirmOccurrence({templateId, date: '2031-07-09'}, NOW);

    await expect(storedSlots()).resolves.toMatchObject([
      {
        slot_template_id: templateId,
        occurrence_date: '2031-07-09',
        workout_type_id: SEED_WORKOUT_TYPE_ID,
        location: CLUB_LOCATION.ALPHA,
        start: '2031-07-09T15:00:00.000Z',
        end: '2031-07-09T16:30:00.000Z',
        max_capacity: 7,
        cancellation_deadline_hours: 12,
        status: SLOT_STATUS.SCHEDULED
      }
    ]);
  });

  it('settles that day only: the list offers the others', async () => {
    const templateId = await existingTemplate();

    await confirmOccurrence({templateId, date: '2031-07-09'}, NOW);

    await expect(offeredDates(templateId)).resolves.toEqual(['2031-07-02', '2031-07-16']);
  });

  it('has no limit on how far ahead the day may be', async () => {
    const templateId = await existingTemplate();

    await confirmOccurrence({templateId, date: '2036-07-02'}, NOW);

    await expect(storedSlots()).resolves.toMatchObject([{start: '2036-07-02T15:00:00.000Z'}]);
  });

  it('uses the template as it is now, not as the admin saw it', async () => {
    const templateId = await existingTemplate();
    const shown = (await getAllSlotTemplates()).find(t => t.id === templateId)!;
    await updateSlotTemplate(templateId, {...shown, start_time_local: '20:15', duration_minutes: 45, max_capacity: 3});

    await confirmOccurrence({templateId, date: '2031-07-09'}, NOW);

    await expect(storedSlots()).resolves.toMatchObject([
      {start: '2031-07-09T17:15:00.000Z', end: '2031-07-09T18:00:00.000Z', max_capacity: 3}
    ]);
  });

  it.each([
    {why: 'of another weekday', date: '2031-07-10'},
    {why: 'before the period', date: '2031-07-02'},
    {why: 'after the period', date: '2031-07-30'},
    {why: 'in the past', date: '2031-06-25', template: {recurrence_start_date: '2031-01-01'}},
    {why: 'of an inactive template', date: '2031-07-09', template: {is_active: false}}
  ])('refuses a day $why', async ({date, template}) => {
    const templateId = await existingTemplate({
      recurrence_start_date: '2031-07-09',
      recurrence_end_date: '2031-07-23',
      ...template
    });

    await expect(confirmOccurrence({templateId, date}, NOW)).rejects.toMatchObject({code: 'OCCURRENCE_UNAVAILABLE'});
    await expect(storedSlots()).resolves.toEqual([]);
  });

  it('refuses an occurrence from its start moment on', async () => {
    const templateId = await existingTemplate();
    const occurrence = {templateId, date: '2031-07-02'};

    await expect(confirmOccurrence(occurrence, new Date('2031-07-02T15:00:00Z'))).rejects.toMatchObject({
      code: 'OCCURRENCE_UNAVAILABLE'
    });
    await expect(confirmOccurrence(occurrence, new Date('2031-07-02T14:59:59.999Z'))).resolves.toBeUndefined();
  });

  it('refuses an occurrence of a deleted template', async () => {
    const templateId = await existingTemplate();
    await deleteSlotTemplate(templateId);

    await expect(confirmOccurrence({templateId, date: '2031-07-09'}, NOW)).rejects.toMatchObject({
      code: 'OCCURRENCE_UNAVAILABLE'
    });
  });

  it('refuses an occurrence that is already confirmed, though its slot also takes the time', async () => {
    const templateId = await existingTemplate();
    await confirmOccurrence({templateId, date: '2031-07-09'}, NOW);

    await expect(confirmOccurrence({templateId, date: '2031-07-09'}, NOW)).rejects.toMatchObject({
      code: 'OCCURRENCE_UNAVAILABLE'
    });
    await expect(storedSlots()).resolves.toHaveLength(1);
  });

  it('creates one slot when several requests confirm the occurrence at once, and refuses the others', async () => {
    const templateId = await existingTemplate();

    // Five at once, for several days: that many used to deadlock without end (see the migration of occurrence_date).
    for (const date of ['2031-07-09', '2031-07-16', '2031-07-23', '2031-07-30']) {
      const answers = await Promise.allSettled(
        Array.from({length: 5}, () => confirmOccurrence({templateId, date}, NOW))
      );

      const refusals = answers.filter(answer => answer.status === 'rejected').map(answer => answer.reason);
      expect(refusals).toEqual(Array(4).fill(expect.objectContaining({code: 'OCCURRENCE_UNAVAILABLE'})));
      expect((await storedSlots()).filter(slot => slot.occurrence_date === date)).toHaveLength(1);
    }
  });

  it('refuses with OVERLAP an occurrence that shares time with another slot, and still offers it', async () => {
    const templateId = await existingTemplate();
    await createSlot({
      workout_type_id: SEED_WORKOUT_TYPE_ID,
      location: CLUB_LOCATION.TOP_GUN,
      kyiv_start: '2031-07-09T19:00',
      duration_minutes: 60,
      max_capacity: 1,
      price: PRICE,
      cancellation_deadline_hours: 24
    });

    await expect(confirmOccurrence({templateId, date: '2031-07-09'}, NOW)).rejects.toMatchObject({code: 'OVERLAP'});
    await expect(offeredDates(templateId)).resolves.toContain('2031-07-09');
  });
});

describe('a confirmed day stays settled', () => {
  it('after its slot is moved to another day, which the template still offers', async () => {
    const templateId = await existingTemplate();
    const slotId = await confirmedSlot(templateId, '2031-07-09');

    // To the next Wednesday, at a time that leaves 18:00 free.
    await moveSlot(slotId, '2031-07-16T10:00');

    await expect(offeredDates(templateId)).resolves.toEqual(['2031-07-02', '2031-07-16']);
    await expect(confirmOccurrence({templateId, date: '2031-07-09'}, NOW)).rejects.toMatchObject({
      code: 'OCCURRENCE_UNAVAILABLE'
    });
    await expect(storedSlots()).resolves.toMatchObject([
      {start: '2031-07-16T07:00:00.000Z', slot_template_id: templateId, occurrence_date: '2031-07-09'}
    ]);
  });

  it('after its slot is cancelled, though the time is free again', async () => {
    const templateId = await existingTemplate();
    await cancelAdminSlot(await confirmedSlot(templateId, '2031-07-09'));

    await expect(offeredDates(templateId)).resolves.toEqual(['2031-07-02', '2031-07-16']);
    await expect(confirmOccurrence({templateId, date: '2031-07-09'}, NOW)).rejects.toMatchObject({
      code: 'OCCURRENCE_UNAVAILABLE'
    });
  });
});

describe('the slots of a template', () => {
  it('stay when the template is deleted, and keep their day', async () => {
    const templateId = await existingTemplate();
    const slotId = await confirmedSlot(templateId, '2031-07-09');

    await deleteSlotTemplate(templateId);

    await expect(storedSlots()).resolves.toMatchObject([
      {id: slotId, slot_template_id: null, occurrence_date: '2031-07-09', status: SLOT_STATUS.SCHEDULED}
    ]);
  });

  it('cannot be stored without their day', async () => {
    const {error} = await serviceRole.from('slots').insert({
      workout_type_id: SEED_WORKOUT_TYPE_ID,
      location: CLUB_LOCATION.ALPHA,
      start_time: '2031-07-09T15:00:00Z',
      end_time: '2031-07-09T16:00:00Z',
      price: PRICE,
      slot_template_id: await existingTemplate()
    });

    expect(error?.message).toContain('template_slot_has_occurrence_date');
  });
});
