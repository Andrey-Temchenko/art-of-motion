import type {Database} from '@/types/database.types';

type DbBookingCancelledBy = Database['public']['Enums']['booking_cancelled_by'];

/**
 * Who cancelled a booking. `satisfies` makes the compiler reject a missing or extra case whenever
 * the database enum changes.
 */
export const BOOKING_CANCELLED_BY = {
  /** The person who holds the booking, even when they are an admin. */
  CLIENT: 'client',
  /** An admin, who cancelled this one booking of someone else. */
  ADMIN: 'admin',
  /** The cancellation of the whole slot. */
  SLOT: 'slot'
} as const satisfies {[By in DbBookingCancelledBy as Uppercase<By>]: By};

export type BookingCancelledByType = (typeof BOOKING_CANCELLED_BY)[keyof typeof BOOKING_CANCELLED_BY];

export const BOOKING_CANCELLED_BY_VALUES = Object.values(BOOKING_CANCELLED_BY) as [
  BookingCancelledByType,
  ...BookingCancelledByType[]
];
