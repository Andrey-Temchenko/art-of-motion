import type {Database} from '@/types/database.types';

type DbBookingOutcome = Database['public']['Enums']['booking_outcome'];

/**
 * What book_slot and cancel_booking answer. Each key equals its value, so `satisfies` makes the
 * compiler reject a missing or extra case whenever the database enum changes.
 */
export const BOOKING_OUTCOME = {
  BOOKED: 'BOOKED',
  SLOT_NOT_BOOKABLE: 'SLOT_NOT_BOOKABLE',
  SLOT_FULL: 'SLOT_FULL',
  ALREADY_BOOKED: 'ALREADY_BOOKED',
  CANCELLED: 'CANCELLED',
  PAST_DEADLINE: 'PAST_DEADLINE',
  ALREADY_CANCELLED: 'ALREADY_CANCELLED',
  NOT_FOUND: 'NOT_FOUND',
  STARTED: 'STARTED'
} as const satisfies {[Outcome in DbBookingOutcome]: Outcome};

export type BookingOutcomeType = (typeof BOOKING_OUTCOME)[keyof typeof BOOKING_OUTCOME];

export const BOOKING_OUTCOME_VALUES = Object.values(BOOKING_OUTCOME) as [BookingOutcomeType, ...BookingOutcomeType[]];

/** The outcomes book_slot can answer. */
export const BOOK_SLOT_OUTCOME_VALUES = [
  BOOKING_OUTCOME.BOOKED,
  BOOKING_OUTCOME.SLOT_NOT_BOOKABLE,
  BOOKING_OUTCOME.SLOT_FULL,
  BOOKING_OUTCOME.ALREADY_BOOKED
] as const;

export type BookSlotOutcomeType = (typeof BOOK_SLOT_OUTCOME_VALUES)[number];

/**
 * The outcomes cancel_booking can answer. PAST_DEADLINE goes only to clients and STARTED only to
 * admins: a client's booking whose slot has started is past its deadline as well.
 */
export const CANCEL_BOOKING_OUTCOME_VALUES = [
  BOOKING_OUTCOME.CANCELLED,
  BOOKING_OUTCOME.PAST_DEADLINE,
  BOOKING_OUTCOME.STARTED,
  BOOKING_OUTCOME.ALREADY_CANCELLED,
  BOOKING_OUTCOME.NOT_FOUND
] as const;

export type CancelBookingOutcomeType = (typeof CANCEL_BOOKING_OUTCOME_VALUES)[number];
