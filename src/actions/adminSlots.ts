'use server';

import {z} from 'zod';

import {ROUTES} from '@/config/navigation';

import {BOOKING_OUTCOME} from '@/constants/bookingOutcome';

import {defineAction, fail, ok} from '@/lib/actions/defineAction';
import {uuidSchema} from '@/lib/validators/common';
import {occurrenceSchema, slotSchema} from '@/lib/validators/slots';

import {cancelBooking} from '@/services/bookingService';
import {confirmOccurrence} from '@/services/occurrenceService';
import {createSlot, updateAdminSlot, cancelAdminSlot} from '@/services/slotService';

/** Every page that shows slots, or what can be done with them. */
const SLOT_PAGES = [
  ROUTES.ADMIN.SLOTS,
  ROUTES.DASHBOARD.SCHEDULE,
  ROUTES.DASHBOARD.MY_BOOKINGS,
  ROUTES.ADMIN.SLOT_DETAILS_PATTERN,
  ROUTES.ADMIN.TEMPLATES
];

export const createSlotAction = defineAction({
  access: 'admin',
  input: slotSchema,
  run: async slot => {
    await createSlot(slot);
    return ok();
  },
  domainErrors: ['OVERLAP'],
  invalidates: SLOT_PAGES
});

export const editSlotAction = defineAction({
  access: 'admin',
  input: z.object({slotId: uuidSchema, slot: slotSchema}),
  run: async ({slotId, slot}) => {
    await updateAdminSlot(slotId, slot);
    return ok();
  },
  domainErrors: ['OVERLAP', 'NOT_FOUND', 'CAPACITY_BELOW_BOOKINGS', 'STARTED', 'SLOT_CANCELLED'],
  invalidates: SLOT_PAGES
});

/** Creates the slot a template offers for one day, from the template as it is now. */
export const confirmOccurrenceAction = defineAction({
  access: 'admin',
  input: occurrenceSchema,
  run: async occurrence => {
    await confirmOccurrence(occurrence);
    return ok();
  },
  domainErrors: ['OCCURRENCE_UNAVAILABLE', 'OVERLAP'],
  invalidates: SLOT_PAGES
});

/** Cancels the whole slot, and with it every booking on it. */
export const cancelSlotAction = defineAction({
  access: 'admin',
  input: z.object({slotId: uuidSchema}),
  run: async ({slotId}) => {
    await cancelAdminSlot(slotId);
    return ok();
  },
  domainErrors: ['NOT_FOUND', 'STARTED'],
  invalidates: SLOT_PAGES
});

/**
 * Cancels a client's booking as the admin, through the same cancel_booking as a client: any
 * confirmed booking before its slot starts. Success data says whether this call cancelled it or it
 * was already cancelled, so the admin knows whether the click changed anything.
 */
export const cancelBookingAction = defineAction({
  access: 'admin',
  input: z.object({bookingId: uuidSchema}),
  run: async ({bookingId}) => {
    const outcome = await cancelBooking(bookingId);
    switch (outcome) {
      case BOOKING_OUTCOME.CANCELLED:
      case BOOKING_OUTCOME.ALREADY_CANCELLED:
        return ok(outcome);
      case BOOKING_OUTCOME.STARTED:
      case BOOKING_OUTCOME.NOT_FOUND:
        return fail(outcome);
      case BOOKING_OUTCOME.PAST_DEADLINE:
        // cancel_booking answers PAST_DEADLINE only to clients, so the database did not see an admin.
        throw new Error(`cancel_booking answered ${outcome} to an admin`);
    }
  },
  invalidates: [
    ROUTES.ADMIN.SLOTS,
    ROUTES.ADMIN.SLOT_DETAILS_PATTERN,
    ROUTES.DASHBOARD.MY_BOOKINGS,
    ROUTES.DASHBOARD.SCHEDULE
  ]
});
