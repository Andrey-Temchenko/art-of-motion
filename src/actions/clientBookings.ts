'use server';

import {z} from 'zod';

import {ROUTES} from '@/config/navigation';

import {BOOKING_OUTCOME} from '@/constants/bookingOutcome';

import {defineAction, fail, ok} from '@/lib/actions/defineAction';
import {uuidSchema} from '@/lib/validators/common';

import {bookSlot, cancelBooking} from '@/services/bookingService';

/** Books a place on the slot for the signed-in person; an admin may book like a client. */
export const bookSlotAction = defineAction({
  access: 'signedIn',
  input: z.object({slotId: uuidSchema}),
  run: async ({slotId}) => {
    const outcome = await bookSlot(slotId);
    return outcome === BOOKING_OUTCOME.BOOKED ? ok() : fail(outcome);
  },
  invalidates: [ROUTES.DASHBOARD.MY_BOOKINGS, ROUTES.DASHBOARD.SCHEDULE]
});

/**
 * Cancels the signed-in person's booking. Success data says whether this call cancelled it or it was
 * already cancelled, so a double click or a second tab is not an error.
 */
export const cancelBookingAction = defineAction({
  access: 'signedIn',
  input: z.object({bookingId: uuidSchema}),
  run: async ({bookingId}) => {
    const outcome = await cancelBooking(bookingId);
    return outcome === BOOKING_OUTCOME.CANCELLED || outcome === BOOKING_OUTCOME.ALREADY_CANCELLED
      ? ok(outcome)
      : fail(outcome);
  },
  invalidates: [ROUTES.DASHBOARD.MY_BOOKINGS, ROUTES.DASHBOARD.SCHEDULE]
});
