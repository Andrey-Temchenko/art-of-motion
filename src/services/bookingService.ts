import type {BookSlotOutcomeType} from '@/constants/bookingOutcome';
import {BOOK_SLOT_OUTCOME_VALUES, BOOKING_OUTCOME} from '@/constants/bookingOutcome';
import type {BookingStatusType} from '@/constants/bookingStatus';
import {BOOKING_STATUS} from '@/constants/bookingStatus';
import {DATE_FORMATS} from '@/constants/dateFormats';

import {formatBookingCreatedMessage, formatBookingCancelledMessage} from '@/lib/telegram/messages';
import {notifyAdmin} from '@/lib/telegram/notifyAdmin';
import {getNextWeekRange} from '@/lib/utils/date';
import {formatKyivTime} from '@/lib/utils/timezone';

import {getRepositories} from '@/repositories';

import type {GroupedScheduleSlots, ProcessedClientBooking, CancelBookingResult, ProcessedScheduleSlot} from './types';

/**
 * Books the slot for the signed-in client. Expected refusals come back as the outcome;
 * only unexpected failures (database down, a bug in book_slot) throw.
 */
export async function bookSlot(slotId: string, repos = getRepositories()): Promise<BookSlotOutcomeType> {
  const result = await repos.booking.bookSlot(slotId);
  const outcome = BOOK_SLOT_OUTCOME_VALUES.find(value => value === result.outcome);

  if (!outcome) {
    throw new Error(`book_slot answered an unexpected outcome: ${String(result.outcome)}`);
  }

  if (outcome === BOOKING_OUTCOME.BOOKED) {
    const {client_name, client_phone, workout_title, club, start_time} = result;
    // The composite type makes every field nullable, but book_slot fills them from NOT NULL
    // columns on BOOKED. Missing details mean a bug in book_slot, so they are not an outcome.
    if (!client_name || !workout_title || !club || !start_time) {
      throw new Error('book_slot answered BOOKED without the notification details');
    }

    void notifyAdmin(
      formatBookingCreatedMessage({
        clientName: client_name,
        clientPhone: client_phone,
        workoutTitle: workout_title,
        club,
        startTime: start_time
      })
    );
  }

  return outcome;
}

export async function getScheduleSlots(userId: string, repos = getRepositories()): Promise<GroupedScheduleSlots> {
  const {startDate, endDate} = getNextWeekRange();

  const rawSlots = await repos.slot.getScheduleSlotsList(startDate.toISOString(), endDate.toISOString());

  const groupedSlots: GroupedScheduleSlots = {};

  rawSlots.forEach(slot => {
    const wt = Array.isArray(slot.workout_type) ? slot.workout_type[0] : slot.workout_type;
    const workout_title_key = wt?.title || '';

    const confirmedBookings = (slot.bookings || []).filter(b => b.status === BOOKING_STATUS.CONFIRMED);
    const bookings_count = confirmedBookings.length;
    const is_full = bookings_count >= slot.max_capacity;
    const is_booked_by_user = confirmedBookings.some(b => b.client_id === userId);

    const processedSlot: ProcessedScheduleSlot = {
      id: slot.id,
      location: slot.location,
      start_time: slot.start_time,
      end_time: slot.end_time,
      max_capacity: slot.max_capacity,
      price: slot.price,
      status: slot.status,
      workout_title_key,
      bookings_count,
      is_full,
      is_booked_by_user
    };

    const dateKey = formatKyivTime(slot.start_time, DATE_FORMATS.ISO_DATE);
    if (!groupedSlots[dateKey]) {
      groupedSlots[dateKey] = [];
    }
    groupedSlots[dateKey].push(processedSlot);
  });

  return groupedSlots;
}

export async function cancelBooking(
  bookingId: string,
  userId: string,
  repos = getRepositories()
): Promise<CancelBookingResult> {
  let bookingData;
  try {
    bookingData = await repos.booking.updateBookingStatus(bookingId, userId, BOOKING_STATUS.CANCELLED);
  } catch (error: unknown) {
    const err = error as {code?: string; message?: string};
    if (err.code === 'P0002' || err.message?.includes('CANCELLATION_NOT_ALLOWED')) {
      return {success: false, code: 'CANCELLATION_NOT_ALLOWED'};
    }
    return {success: false, code: 'UNKNOWN'};
  }

  // Nothing changed: RLS only lets a client cancel their own confirmed booking before the deadline.
  if (!bookingData) {
    return {success: false, code: 'CANCELLATION_NOT_ALLOWED'};
  }

  if (bookingData.profiles && bookingData.slots) {
    const wt = Array.isArray(bookingData.slots.workout_type)
      ? bookingData.slots.workout_type[0]
      : bookingData.slots.workout_type;

    void notifyAdmin(
      formatBookingCancelledMessage({
        clientName: bookingData.profiles.full_name,
        workoutTitle: wt?.title || 'Workout',
        club: bookingData.slots.location,
        startTime: bookingData.slots.start_time
      })
    );
  }

  return {success: true};
}

export async function getClientBookings(userId: string, repos = getRepositories()): Promise<ProcessedClientBooking[]> {
  const rawBookings = await repos.booking.getClientBookingsList(userId);

  const processedBookings: ProcessedClientBooking[] = rawBookings
    .map(b => {
      const slot = Array.isArray(b.slots) ? b.slots[0] : b.slots;
      const wt = slot?.workout_types as {title: string} | {title: string}[] | null | undefined;
      const workoutTitle = Array.isArray(wt) ? wt[0]?.title : wt?.title;

      return {
        id: b.id,
        status: b.status as BookingStatusType,
        slot: {
          id: slot?.id || '',
          start_time: slot?.start_time || '',
          end_time: slot?.end_time || '',
          location: (slot?.location || '') as ProcessedClientBooking['slot']['location'],
          price: slot?.price || 0,
          cancellation_deadline_hours: slot?.cancellation_deadline_hours ?? 24,
          workout_title_key: workoutTitle || ''
        }
      };
    })
    .sort((a, b) => new Date(a.slot.start_time).getTime() - new Date(b.slot.start_time).getTime());

  return processedBookings;
}
