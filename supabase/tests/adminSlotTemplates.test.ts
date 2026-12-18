import {beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';

import type {DayOfWeekType} from '@/constants/dayOfWeek';
import {DAY_OF_WEEK} from '@/constants/dayOfWeek';
import {CLUB_LOCATION} from '@/constants/locations';

import {
  createSlotTemplate,
  deleteSlotTemplate,
  getAllSlotTemplates,
  toggleSlotTemplateActive,
  updateSlotTemplate
} from '@/services/slotTemplateService';

import {
  actAs,
  admin,
  cleanUpAfterEach,
  client,
  PERMISSION_DENIED,
  SEED_WORKOUT_TYPE,
  serviceRole,
  signInSeededPeople
} from './helpers';

// The service works as the signed-in person, so RLS applies: the admin, unless a test signs in the client.
vi.mock('@/lib/supabase/server', () => ({createClient: vi.fn()}));

const MISSING_TEMPLATE_ID = '00000000-0000-4000-8000-000000000000';
/** Only the templates of this file have this price, so it finds them and cleans them up. */
const PRICE = 4321.07;
/** The price a template of this file gets by an edit. */
const EDITED_PRICE = 4321.08;

/** What the template form sends. */
const TEMPLATE = {
  workout_type_id: SEED_WORKOUT_TYPE.id,
  location: CLUB_LOCATION.ALPHA,
  day_of_week: DAY_OF_WEEK.WEDNESDAY,
  start_time_local: '18:00',
  duration_minutes: 60,
  max_capacity: 10,
  price: PRICE,
  cancellation_deadline_hours: 24,
  recurrence_start_date: '2031-01-01',
  recurrence_end_date: null
};

/** Another seeded workout (supabase/seed.sql). */
const OTHER_WORKOUT_TYPE = {id: '393035ad-ff6d-4c1e-9b13-8658e3aed383', title: 'trx'};

/** Every value but the price differs from `TEMPLATE`, and from the column's default where there is one. */
const OTHER_TEMPLATE = {
  workout_type_id: OTHER_WORKOUT_TYPE.id,
  location: CLUB_LOCATION.TOP_GUN,
  day_of_week: DAY_OF_WEEK.FRIDAY,
  start_time_local: '09:30',
  duration_minutes: 45,
  max_capacity: 7,
  price: PRICE,
  cancellation_deadline_hours: 12,
  recurrence_start_date: '2031-02-01',
  recurrence_end_date: '2031-06-30'
};

/** An active template already in the database, written the way a trusted context (seed, service role) does. */
async function existingTemplate(
  change: {day_of_week?: DayOfWeekType; start_time_local?: string} = {}
): Promise<string> {
  const {data, error} = await serviceRole
    .from('slot_templates')
    .insert({...TEMPLATE, ...change})
    .select('id')
    .single();
  if (error) throw error;
  return data.id;
}

async function storedTemplate(id: string) {
  const {data, error} = await serviceRole.from('slot_templates').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
}

/** The templates of this file, as the database holds them. */
async function storedTemplates() {
  const {data, error} = await serviceRole.from('slot_templates').select('*').eq('price', PRICE);
  if (error) throw error;
  return data;
}

/** The templates of this file, as the service lists them. */
async function listedTemplates() {
  const templates = await getAllSlotTemplates();
  return templates.filter(({price}) => price === PRICE);
}

beforeAll(signInSeededPeople);

beforeEach(() => {
  actAs(admin);
});

cleanUpAfterEach({price: PRICE});
cleanUpAfterEach({price: EDITED_PRICE});

describe('an admin creates a template', () => {
  it('stores it with the values given, and active', async () => {
    await createSlotTemplate(OTHER_TEMPLATE);

    await expect(storedTemplates()).resolves.toEqual([
      expect.objectContaining({...OTHER_TEMPLATE, start_time_local: '09:30:00', is_active: true})
    ]);
  });
});

describe('an admin reads the templates', () => {
  it('sees them by weekday and then by start time', async () => {
    const wednesdayEvening = await existingTemplate({day_of_week: DAY_OF_WEEK.WEDNESDAY, start_time_local: '18:00'});
    const fridayMorning = await existingTemplate({day_of_week: DAY_OF_WEEK.FRIDAY, start_time_local: '08:00'});
    const mondayEvening = await existingTemplate({day_of_week: DAY_OF_WEEK.MONDAY, start_time_local: '20:00'});
    const wednesdayMorning = await existingTemplate({day_of_week: DAY_OF_WEEK.WEDNESDAY, start_time_local: '09:00'});

    const templates = await listedTemplates();

    expect(templates.map(({id}) => id)).toEqual([mondayEvening, wednesdayMorning, wednesdayEvening, fridayMorning]);
  });

  it("sees the values of each, with its workout's title", async () => {
    const templateId = await existingTemplate();
    await createSlotTemplate(OTHER_TEMPLATE);

    const templates = await listedTemplates();

    expect(templates).toEqual([
      {
        ...TEMPLATE,
        id: templateId,
        start_time_local: '18:00:00',
        is_active: true,
        workout_title_key: SEED_WORKOUT_TYPE.title
      },
      {
        ...OTHER_TEMPLATE,
        id: expect.any(String),
        start_time_local: '09:30:00',
        is_active: true,
        workout_title_key: OTHER_WORKOUT_TYPE.title
      }
    ]);
  });
});

describe('an admin changes a template', () => {
  it('stores an edit of every value', async () => {
    const templateId = await existingTemplate();

    const edited = {...OTHER_TEMPLATE, price: EDITED_PRICE};

    await updateSlotTemplate(templateId, edited);

    await expect(storedTemplate(templateId)).resolves.toMatchObject({...edited, start_time_local: '09:30:00'});
  });

  it('deactivates an active template and activates it again', async () => {
    const templateId = await existingTemplate();

    await expect(toggleSlotTemplateActive(templateId)).resolves.toBe(false);
    await expect(storedTemplate(templateId)).resolves.toMatchObject({is_active: false});

    await expect(toggleSlotTemplateActive(templateId)).resolves.toBe(true);
    await expect(storedTemplate(templateId)).resolves.toMatchObject({is_active: true});
  });
});

describe('a template that is already gone', () => {
  it('cannot be edited or toggled: both fail', async () => {
    await expect(updateSlotTemplate(MISSING_TEMPLATE_ID, TEMPLATE)).rejects.toThrow();
    await expect(toggleSlotTemplateActive(MISSING_TEMPLATE_ID)).rejects.toThrow();
  });

  it('can be deleted again: it is what the admin wanted', async () => {
    const templateId = await existingTemplate();
    await deleteSlotTemplate(templateId);
    await expect(storedTemplate(templateId)).resolves.toBeNull();

    await expect(deleteSlotTemplate(templateId)).resolves.toBeUndefined();
  });
});

// The actions let only an admin in; here the database alone has to stop the client.
describe('a client who reaches the admin functions', () => {
  beforeEach(() => {
    actAs(client);
  });

  it('sees no templates', async () => {
    await existingTemplate();

    await expect(getAllSlotTemplates()).resolves.toEqual([]);
  });

  it('cannot create a template: it fails, and nothing is stored', async () => {
    await expect(createSlotTemplate(TEMPLATE)).rejects.toMatchObject({code: PERMISSION_DENIED});
    await expect(storedTemplates()).resolves.toEqual([]);
  });

  // The policy hides the template, so to the client it is already gone: nothing is deleted, and nothing fails.
  it('cannot delete a template: it stays', async () => {
    const templateId = await existingTemplate();
    const before = await storedTemplate(templateId);

    await deleteSlotTemplate(templateId);

    await expect(storedTemplate(templateId)).resolves.toEqual(before);
  });

  it('cannot edit a template: it fails, and the template stays', async () => {
    const templateId = await existingTemplate();
    const before = await storedTemplate(templateId);

    await expect(updateSlotTemplate(templateId, {...TEMPLATE, max_capacity: 7})).rejects.toThrow();
    await expect(storedTemplate(templateId)).resolves.toEqual(before);
  });

  it('cannot toggle a template: it fails, and the template stays', async () => {
    const templateId = await existingTemplate();
    const before = await storedTemplate(templateId);

    await expect(toggleSlotTemplateActive(templateId)).rejects.toThrow();
    await expect(storedTemplate(templateId)).resolves.toEqual(before);
  });
});
