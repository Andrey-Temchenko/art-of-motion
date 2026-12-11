import type {SupabaseClient} from '@supabase/supabase-js';

import {BOOKING_STATUS} from '@/constants/bookingStatus';

import type {Database} from '@/types/database.types';

import {createAdminClient} from '@/lib/supabase/admin';
import {createClient} from '@/lib/supabase/server';

import type {RawBookingData, RawBookingResult} from './types';

/** Books the slot for the signed-in user; book_slot decides the outcome. */
export async function bookSlot(slotId: string): Promise<RawBookingResult> {
  const supabase = await createClient();

  const {data, error} = await supabase.rpc('book_slot', {slot_id: slotId});

  if (error) {
    throw error;
  }

  return data;
}

/** Cancels the booking for the signed-in user; cancel_booking decides the outcome. */
export async function cancelBooking(bookingId: string): Promise<RawBookingResult> {
  const supabase = await createClient();

  const {data, error} = await supabase.rpc('cancel_booking', {booking_id: bookingId});

  if (error) {
    throw error;
  }

  return data;
}

export const clientBookingsListQuery = (client: SupabaseClient<Database>, userId: string) =>
  client
    .from('bookings')
    .select(
      `
      id,
      status,
      slots (
        id,
        start_time,
        end_time,
        location,
        price,
        cancellation_deadline_hours,
        workout_types (title)
      )
    `
    )
    .eq('client_id', userId);

export async function getClientBookingsList(userId: string): Promise<RawBookingData[]> {
  const supabase = await createClient();
  const bookingsQuery = clientBookingsListQuery(supabase, userId);

  const {data, error} = await bookingsQuery;

  if (error) {
    throw error;
  }

  return data || [];
}

export async function cancelBookingAsAdmin(bookingId: string): Promise<void> {
  const adminClient = createAdminClient();
  const {error} = await adminClient.from('bookings').update({status: BOOKING_STATUS.CANCELLED}).eq('id', bookingId);

  if (error) {
    throw error;
  }
}
