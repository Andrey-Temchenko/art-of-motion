import type {SupabaseClient} from '@supabase/supabase-js';

import type {SlotStatusType} from '@/constants/slotStatus';
import {SLOT_STATUS} from '@/constants/slotStatus';

import type {Database} from '@/types/database.types';

import {createClient} from '@/lib/supabase/server';

import type {CreateSlotData, RawSlotData, RawScheduleSlotData, RawAdminSlotDetails, UpdateSlotData} from './types';

export async function findOverlappingSlots(
  startTime: string,
  endTime: string,
  excludeSlotId?: string
): Promise<{id: string}[]> {
  const supabase = await createClient();
  const STATUS_CANCELLED_STR = SLOT_STATUS.CANCELLED;

  let query = supabase
    .from('slots')
    .select('id')
    .neq('status', STATUS_CANCELLED_STR)
    .lt('start_time', endTime)
    .gt('end_time', startTime);

  if (excludeSlotId) {
    query = query.neq('id', excludeSlotId);
  }

  const {data: overlappingSlots, error: overlapError} = await query;

  if (overlapError) {
    throw overlapError;
  }

  return overlappingSlots || [];
}

export async function insertSlot(slotData: CreateSlotData): Promise<void> {
  const supabase = await createClient();

  const insertPayload: Database['public']['Tables']['slots']['Insert'] = {
    workout_type_id: slotData.workout_type_id,
    location: slotData.location,
    start_time: slotData.start_time,
    end_time: slotData.end_time,
    max_capacity: slotData.max_capacity,
    price: slotData.price,
    status: slotData.status,
    cancellation_deadline_hours: slotData.cancellation_deadline_hours,
    ...slotData.occurrence
  };

  const {error} = await supabase.from('slots').insert(insertPayload);

  if (error) {
    // Rethrow with the original error code so the service layer can tell which rule refused the slot
    throw error;
  }
}

export async function updateSlotStatus(slotId: string, status: SlotStatusType): Promise<void> {
  const supabase = await createClient();

  // RLS does not refuse a forbidden update, it changes no rows; single() makes that an error.
  const {error} = await supabase.from('slots').update({status}).eq('id', slotId).select('id').single();

  if (error) {
    throw error;
  }
}

export async function updateSlot(slotId: string, slotData: UpdateSlotData): Promise<void> {
  const supabase = await createClient();

  // As in updateSlotStatus, single() makes an update that changed no rows an error.
  const {error} = await supabase.from('slots').update(slotData).eq('id', slotId).select('id').single();

  if (error) {
    throw error;
  }
}

export const adminSlotsListQuery = (client: SupabaseClient<Database>, startsFrom: string) =>
  client
    .from('slots')
    .select(
      `
      id,
      location,
      start_time,
      end_time,
      max_capacity,
      price,
      status,
      workout_type:workout_types(title),
      bookings(id, status)
    `
    )
    .gte('start_time', startsFrom)
    .order('start_time', {ascending: true});

/** The slots that start at `startsFrom` or later, earliest first. */
export async function getAdminSlotsList(startsFrom: string): Promise<RawSlotData[]> {
  const supabase = await createClient();
  const slotsQuery = adminSlotsListQuery(supabase, startsFrom);

  const {data, error} = await slotsQuery;

  if (error) throw error;

  return data || [];
}

/** The slots that start in the period; schedule_slots counts their bookings and orders them. */
export async function getScheduleSlotsList(periodStart: string, periodEnd: string): Promise<RawScheduleSlotData[]> {
  const supabase = await createClient();

  const {data, error} = await supabase.rpc('schedule_slots', {period_start: periodStart, period_end: periodEnd});

  if (error) {
    throw error;
  }

  return data;
}

export const adminSlotDetailsQuery = (client: SupabaseClient<Database>, slotId: string) =>
  client
    .from('slots')
    .select(
      `
      id,
      location,
      start_time,
      end_time,
      max_capacity,
      price,
      cancellation_deadline_hours,
      status,
      workout_type_id,
      workout_type:workout_types(title),
      bookings(
        id,
        status,
        cancelled_by,
        created_at,
        profiles(
          id,
          full_name,
          email
        )
      )
    `
    )
    .eq('id', slotId)
    .single();

export async function getAdminSlotDetails(slotId: string): Promise<RawAdminSlotDetails | null> {
  const supabase = await createClient();
  const slotQuery = adminSlotDetailsQuery(supabase, slotId);

  const {data, error} = await slotQuery;

  if (error) {
    if (error.code === 'PGRST116') return null;
    throw error;
  }

  return data;
}
