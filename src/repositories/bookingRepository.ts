import type {SupabaseClient} from '@supabase/supabase-js';

import type {Database} from '@/types/database.types';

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
    .from('my_bookings')
    .select(
      'id, status, slot_id, start_time, end_time, location, price, cancellation_deadline_hours, cancellable_until, workout_title, cancelled_by'
    )
    .eq('client_id', userId)
    .order('start_time');

export async function getClientBookingsList(userId: string): Promise<RawBookingData[]> {
  const supabase = await createClient();
  const bookingsQuery = clientBookingsListQuery(supabase, userId);

  const {data, error} = await bookingsQuery;

  if (error) {
    throw error;
  }

  return data || [];
}
