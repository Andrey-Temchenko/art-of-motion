'use server';

import {revalidatePath} from 'next/cache';
import {isRedirectError} from 'next/dist/client/components/redirect-error';

import {ROUTES, buildRevalidatePath} from '@/config/navigation';

import type {BookSlotOutcomeType} from '@/constants/bookingOutcome';
import {BOOKING_OUTCOME} from '@/constants/bookingOutcome';

import type {Locale} from '@/lib/i18n/config';
import {defaultLocale, locales} from '@/lib/i18n/config';
import {getDictionary} from '@/lib/i18n/getDictionary';
import {requireUser} from '@/lib/supabase/session';
import {uuidSchema} from '@/lib/validators/common';

import {bookSlot, cancelBooking as cancelBookingService} from '@/services/bookingService';
import type {CancelBookingResult} from '@/services/types';

import type {ActionState} from './types';

export async function bookSlotAction(prevState: ActionState, formData: FormData): Promise<ActionState> {
  const localeForm = formData.get('locale') as string;
  const locale = locales.includes(localeForm as Locale) ? (localeForm as Locale) : defaultLocale;
  const dict = await getDictionary(locale);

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

export async function cancelBookingAction(bookingId: string): Promise<CancelBookingResult> {
  let user;
  try {
    user = await requireUser();
  } catch (error) {
    if (isRedirectError(error)) throw error;
    return {success: false, code: 'UNAUTHORIZED'};
  }

  const result = await cancelBookingService(bookingId, user.id);

  if (result.success) {
    revalidatePath(buildRevalidatePath(ROUTES.DASHBOARD.MY_BOOKINGS), 'page');
    revalidatePath(buildRevalidatePath(ROUTES.DASHBOARD.SCHEDULE), 'page');
  }

  return result;
}
