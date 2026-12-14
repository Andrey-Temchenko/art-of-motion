'use server';

import {revalidatePath} from 'next/cache';
import {isRedirectError} from 'next/dist/client/components/redirect-error';

import {ROUTES, buildRevalidatePath} from '@/config/navigation';

import type {BookSlotOutcomeType, CancelBookingOutcomeType} from '@/constants/bookingOutcome';
import {BOOKING_OUTCOME} from '@/constants/bookingOutcome';

import {getDictionary} from '@/lib/i18n/getDictionary';
import {toLocale} from '@/lib/i18n/toLocale';
import {requireUser} from '@/lib/supabase/session';
import {uuidSchema} from '@/lib/validators/common';

import {bookSlot, cancelBooking} from '@/services/bookingService';

import type {ActionState} from './types';

export async function bookSlotAction(prevState: ActionState, formData: FormData): Promise<ActionState> {
  const dict = await getDictionary(toLocale(formData.get('locale')));

  try {
    await requireUser();
  } catch (error) {
    if (isRedirectError(error)) throw error;
    return {
      success: false,
      message: dict.dashboardArea.booking.errorUnauthorized
    };
  }

  const slotIdResult = uuidSchema.safeParse(formData.get('slot_id'));

  if (!slotIdResult.success) {
    return {
      success: false,
      message: dict.dashboardArea.booking.errorInvalidSlot
    };
  }

  let outcome: BookSlotOutcomeType;
  try {
    outcome = await bookSlot(slotIdResult.data);
  } catch (error) {
    console.error('Booking a slot failed:', error);
    return {success: false, message: dict.dashboardArea.booking.errorDatabase};
  }

  const messages: Record<BookSlotOutcomeType, string> = {
    [BOOKING_OUTCOME.BOOKED]: dict.dashboardArea.booking.successBooked,
    [BOOKING_OUTCOME.SLOT_NOT_BOOKABLE]: dict.dashboardArea.booking.errorSlotNotBookable,
    [BOOKING_OUTCOME.SLOT_FULL]: dict.dashboardArea.booking.errorSlotFull,
    [BOOKING_OUTCOME.ALREADY_BOOKED]: dict.dashboardArea.booking.errorAlreadyBooked
  };
  const booked = outcome === BOOKING_OUTCOME.BOOKED;

  if (booked) {
    revalidatePath(buildRevalidatePath(ROUTES.DASHBOARD.SCHEDULE), 'page');
  }

  return {success: booked, message: messages[outcome]};
}

/**
 * Cancels the signed-in client's booking. An already cancelled booking counts as done, so a
 * double click or a second tab ends in the same state without an error.
 */
export async function cancelBookingAction(bookingId: string, locale: string): Promise<ActionState> {
  const dict = await getDictionary(toLocale(locale));

  try {
    await requireUser();
  } catch (error) {
    if (isRedirectError(error)) throw error;
    return {success: false, message: dict.dashboardArea.booking.errorUnauthorized};
  }

  // A malformed id cannot name any booking.
  const bookingIdResult = uuidSchema.safeParse(bookingId);
  if (!bookingIdResult.success) {
    return {success: false, message: dict.dashboardArea.booking.errorBookingNotFound};
  }

  let outcome: CancelBookingOutcomeType;
  try {
    outcome = await cancelBooking(bookingIdResult.data);
  } catch (error) {
    console.error('Cancelling a booking failed:', error);
    return {success: false, message: dict.dashboardArea.booking.errorCancelFailed};
  }

  // Every outcome is the database's current answer, so a refusal also means the page is stale.
  revalidatePath(buildRevalidatePath(ROUTES.DASHBOARD.MY_BOOKINGS), 'page');
  revalidatePath(buildRevalidatePath(ROUTES.DASHBOARD.SCHEDULE), 'page');

  const results: Record<CancelBookingOutcomeType, ActionState> = {
    [BOOKING_OUTCOME.CANCELLED]: {success: true, message: dict.dashboardArea.booking.successCancelled},
    [BOOKING_OUTCOME.ALREADY_CANCELLED]: {success: true, message: dict.dashboardArea.booking.successCancelled},
    [BOOKING_OUTCOME.PAST_DEADLINE]: {success: false, message: dict.dashboardArea.booking.errorCancelPastDeadline},
    // cancel_booking answers STARTED only to admins; a started booking is past its deadline anyway.
    [BOOKING_OUTCOME.STARTED]: {success: false, message: dict.dashboardArea.booking.errorCancelPastDeadline},
    [BOOKING_OUTCOME.NOT_FOUND]: {success: false, message: dict.dashboardArea.booking.errorBookingNotFound}
  };

  return results[outcome];
}
