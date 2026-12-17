import {createClient} from '@/lib/supabase/server';

import type {RawSlotTemplateData, CreateSlotTemplateData, OccurrenceKey, UpdateSlotTemplateData} from './types';
import {allSlotTemplatesQuery} from './types';

// Every query runs as the signed-in person, so RLS applies. RLS does not refuse a forbidden update, it
// changes no rows; single() after an update makes that an error.

export async function getAllSlotTemplates(): Promise<RawSlotTemplateData[]> {
  const supabase = await createClient();
  const {data, error} = await allSlotTemplatesQuery(supabase)
    .order('day_of_week', {ascending: true})
    .order('start_time_local', {ascending: true});

  if (error) throw error;

  return data || [];
}

export async function getSlotTemplate(id: string): Promise<RawSlotTemplateData | null> {
  const supabase = await createClient();
  const {data, error} = await allSlotTemplatesQuery(supabase).eq('id', id).maybeSingle();

  if (error) throw error;

  return data;
}

export async function insertSlotTemplate(templateData: CreateSlotTemplateData): Promise<void> {
  const supabase = await createClient();

  const {error} = await supabase.from('slot_templates').insert(templateData);

  if (error) throw error;
}

export async function updateSlotTemplate(id: string, templateData: UpdateSlotTemplateData): Promise<void> {
  const supabase = await createClient();

  const {error} = await supabase.from('slot_templates').update(templateData).eq('id', id).select('id').single();

  if (error) throw error;
}

export async function toggleSlotTemplateActive(id: string): Promise<boolean> {
  const supabase = await createClient();

  // First get current state
  const {data: current, error: fetchError} = await supabase
    .from('slot_templates')
    .select('is_active')
    .eq('id', id)
    .single();

  if (fetchError) throw fetchError;

  const newState = !(current as {is_active: boolean}).is_active;

  const {error: updateError} = await supabase
    .from('slot_templates')
    .update({is_active: newState})
    .eq('id', id)
    .select('id')
    .single();

  if (updateError) throw updateError;

  return newState;
}

export async function deleteSlotTemplate(id: string): Promise<void> {
  const supabase = await createClient();

  const {error} = await supabase.from('slot_templates').delete().eq('id', id);

  if (error) throw error;
}

export async function getSettledOccurrences(templateIds: string[], fromDate: string): Promise<OccurrenceKey[]> {
  const supabase = await createClient();

  const {data, error} = await supabase
    .from('slots')
    .select('slot_template_id, occurrence_date')
    .in('slot_template_id', templateIds)
    .gte('occurrence_date', fromDate);

  if (error) throw error;

  // The filters above leave no nulls; the generated types cannot tell.
  return data.flatMap(({slot_template_id, occurrence_date}) =>
    slot_template_id && occurrence_date ? [{slot_template_id, occurrence_date}] : []
  );
}
