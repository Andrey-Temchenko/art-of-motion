import {createClient} from '@supabase/supabase-js';
import {afterEach, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';

import {DAY_OF_WEEK} from '@/constants/dayOfWeek';
import {CLUB_LOCATION} from '@/constants/locations';

import type {Database} from '@/types/database.types';

import {createClient as createServerClient} from '@/lib/supabase/server';

import {deleteSlotTemplate, toggleSlotTemplateActive, updateSlotTemplate} from '@/services/slotTemplateService';

// The service works as the signed-in person, so RLS applies: the admin, unless a test signs in the client.
vi.mock('@/lib/supabase/server', () => ({createClient: vi.fn()}));

// Seeded fixtures (supabase/seed.sql).
const SEED_WORKOUT_TYPE_ID = '2335f652-e898-40d7-9486-a6a20f05b91a';
const MISSING_TEMPLATE_ID = '00000000-0000-4000-8000-000000000000';
/** Only the templates of this file have this price, so it finds them and cleans them up. */
const PRICE = 4321.07;

type ServerClient = Awaited<ReturnType<typeof createServerClient>>;

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const noSession = {auth: {autoRefreshToken: false, persistSession: false}};
const serviceRole = createClient<Database>(supabaseUrl, process.env.SUPABASE_SECRET_KEY!, noSession);
const admin = createClient<Database>(supabaseUrl, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, noSession);
const client = createClient<Database>(supabaseUrl, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, noSession);

/** What the template form sends. */
const TEMPLATE = {
  workout_type_id: SEED_WORKOUT_TYPE_ID,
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

/** An active template already in the database, written the way a trusted context (seed, service role) does. */
async function existingTemplate(): Promise<string> {
  const {data, error} = await serviceRole.from('slot_templates').insert(TEMPLATE).select('id').single();
  if (error) throw error;
  return data.id;
}

async function storedTemplate(id: string) {
  const {data, error} = await serviceRole.from('slot_templates').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
}

beforeAll(async () => {
  const {error: adminError} = await admin.auth.signInWithPassword({
    email: process.env.TEST_ADMIN_EMAIL ?? 'admin@test.com',
    password: process.env.TEST_ADMIN_PASSWORD ?? 'TestPass123!'
  });
  if (adminError) throw adminError;
  const {error: clientError} = await client.auth.signInWithPassword({
    email: process.env.TEST_USER_EMAIL ?? 'user@test.com',
    password: process.env.TEST_USER_PASSWORD ?? 'TestPass123!'
  });
  if (clientError) throw clientError;
});

beforeEach(() => {
  vi.mocked(createServerClient).mockResolvedValue(admin as ServerClient);
});

afterEach(async () => {
  const {error} = await serviceRole.from('slot_templates').delete().eq('price', PRICE);
  if (error) throw error;
});

describe('an admin changes a template', () => {
  it('stores an edit', async () => {
    const templateId = await existingTemplate();

    await updateSlotTemplate(templateId, {...TEMPLATE, max_capacity: 7});

    await expect(storedTemplate(templateId)).resolves.toMatchObject({max_capacity: 7});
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
    vi.mocked(createServerClient).mockResolvedValue(client as ServerClient);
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
