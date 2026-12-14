import type {BookSlotOutcomeType, CancelBookingOutcomeType} from '@/constants/bookingOutcome';
import {BOOK_SLOT_OUTCOME_VALUES, BOOKING_OUTCOME, CANCEL_BOOKING_OUTCOME_VALUES} from '@/constants/bookingOutcome';
import type {BookingStatusType} from '@/constants/bookingStatus';
import {BOOKING_STATUS} from '@/constants/bookingStatus';
import {DATE_FORMATS} from '@/constants/dateFormats';

import {formatBookingCreatedMessage, formatBookingCancelledMessage} from '@/lib/telegram/messages';
import {notifyAdmin} from '@/lib/telegram/notifyAdmin';
import {getNextWeekRange} from '@/lib/utils/date';
import {formatKyivTime} from '@/lib/utils/timezone';

import {getRepositories} from '@/repositories';
import type {RawBookingData, RawBookingResult} from '@/repositories/types';

import type {Cancelability, GroupedScheduleSlots, ProcessedClientBooking, ProcessedScheduleSlot} from './types';

/**
 * Books the slot for the signed-in client. Expected refusals come back as the outcome;
 * only unexpected failures (database down, a bug in book_slot) throw.
 */
export async function bookSlot(slotId: string, repos = getRepositories()): Promise<BookSlotOutcomeType> {
  const result = await repos.booking.bookSlot(slotId);
  const outcome = narrowOutcome(result, BOOK_SLOT_OUTCOME_VALUES, 'book_slot');

  if (outcome === BOOKING_OUTCOME.BOOKED) {
    const details = notificationDetails(result, 'book_slot');
    void notifyAdmin(formatBookingCreatedMessage(details));
  }

  return outcome;
}

/**
 * Cancels the booking as the signed-in user: a client cancels their own booking before its
 * cancellation deadline, an admin any booking before its slot starts (cancel_booking picks the
 * rules). Expected refusals come back as the outcome; only unexpected failures (database down, a
 * bug in cancel_booking) throw. The admin is notified only about cancellations a client makes.
 */
export async function cancelBooking(bookingId: string, repos = getRepositories()): Promise<CancelBookingOutcomeType> {
  const result = await repos.booking.cancelBooking(bookingId);
  const outcome = narrowOutcome(result, CANCEL_BOOKING_OUTCOME_VALUES, 'cancel_booking');

  if (outcome === BOOKING_OUTCOME.CANCELLED && !result.cancelled_by_admin) {
    const details = notificationDetails(result, 'cancel_booking');
    void notifyAdmin(formatBookingCancelledMessage(details));
  }

  return outcome;
}

type BookingFunctionName = 'book_slot' | 'cancel_booking';

/** The booking function's outcome, narrowed to the cases it can answer; any other is a bug in it. */
function narrowOutcome<Outcome extends RawBookingResult['outcome']>(
  result: RawBookingResult,
  values: readonly Outcome[],
  functionName: BookingFunctionName
): Outcome {
  const outcome = values.find(value => value === result.outcome);
  if (!outcome) {
    throw new Error(`${functionName} answered an unexpected outcome: ${String(result.outcome)}`);
  }
  return outcome;
}

/**
 * The admin notification details of a booking function's answer. The composite type makes every
 * field nullable, but the functions fill them from NOT NULL columns whenever something
 * changed. Missing details mean a bug in the function, so they are not an outcome.
 */
function notificationDetails(result: RawBookingResult, functionName: BookingFunctionName) {
  const {outcome, client_name, client_phone, workout_title, club, start_time} = result;
  if (!client_name || !workout_title || !club || !start_time) {
    throw new Error(`${functionName} answered ${String(outcome)} without the notification details`);
  }
  return {clientName: client_name, clientPhone: client_phone, workoutTitle: workout_title, club, startTime: start_time};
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

/**
 * The client's bookings, earliest first, each with what the client may do about it at `now`.
 * The deadline comes from my_bookings; the only time logic here is comparing `now` with it and
 * with the start, because time passes while the page is open. cancel_booking still decides.
 */
export async function getClientBookings(
  userId: string,
  now = new Date(),
  repos = getRepositories()
): Promise<ProcessedClientBooking[]> {
  const rawBookings = await repos.booking.getClientBookingsList(userId);
  return rawBookings.map(raw => toClientBooking(raw, now));
}

/**
 * The view makes every column nullable, but each one comes from a NOT NULL column through inner
 * joins. A missing value means a bug in my_bookings, so it is not a state of the booking.
 */
function toClientBooking(raw: RawBookingData, now: Date): ProcessedClientBooking {
  const {
    id,
    status,
    slot_id,
    start_time,
    end_time,
    location,
    price,
    cancellation_deadline_hours,
    cancellable_until,
    workout_title
  } = raw;
  if (
    !id ||
    !status ||
    !slot_id ||
    !start_time ||
    !end_time ||
    !location ||
    price === null ||
    cancellation_deadline_hours === null ||
    !cancellable_until ||
    !workout_title
  ) {
    throw new Error(`my_bookings answered booking ${String(id)} without its slot`);
  }

  return {
    id,
    cancelability: cancelabilityAt(now, {
      status,
      start: new Date(start_time),
      until: new Date(cancellable_until),
      deadlineHours: cancellation_deadline_hours
    }),
    slot: {id: slot_id, start_time, end_time, location, price, workout_title_key: workout_title}
  };
}

/** Strictly before the deadline, as in cancel_booking. */
function cancelabilityAt(
  now: Date,
  booking: {status: BookingStatusType; start: Date; until: Date; deadlineHours: number}
): Cancelability {
  if (booking.status === BOOKING_STATUS.CANCELLED) return {kind: 'cancelled'};
  if (now >= booking.start) return {kind: 'started'};
  if (now >= booking.until) return {kind: 'past_deadline', deadlineHours: booking.deadlineHours};
  return {kind: 'cancellable', until: booking.until.toISOString()};
}
