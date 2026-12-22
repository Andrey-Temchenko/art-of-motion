import type {BookingCancelledByType} from '@/constants/bookingCancelledBy';
import type {ClubLocationType} from '@/constants/locations';

export type DashboardStats = {
  totalUsers: number;
  activeBookings: number;
  upcomingSlots: number;
  revenueEstimate: number;
  bookingsByDay: {date: string; count: number}[];
  workoutTypePopularity: {workout: string; value: number}[];
};

export type AdminClientData = {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  totalBookings: number;
  sessionsAttended: number;
  upcomingBookings: number;
  cancelledBookings: number;
  lastBookingAt: string | null;
};

/**
 * What the admin pages show about a slot. The first case that fits wins, in this order: a
 * cancelled slot stays cancelled after its start, and a full one is started once it begins.
 */
export type SlotState =
  | {kind: 'cancelled'}
  /** Its start has been reached, or it is completed. */
  | {kind: 'started'}
  /** Scheduled and not started, but every place is taken. */
  | {kind: 'full'}
  /** Scheduled and not started, with a free place. */
  | {kind: 'bookable'};

export type ProcessedAdminSlot = {
  id: string;
  location: string;
  start_time: string;
  end_time: string;
  max_capacity: number;
  price: number;
  state: SlotState;
  workout: string;
  /** Confirmed bookings only. */
  bookings_count: number;
};

export type ProcessedScheduleSlot = {
  id: string;
  location: string;
  start_time: string;
  end_time: string;
  max_capacity: number;
  price: number;
  workout: string;
  bookings_count: number;
  bookability: Bookability;
};

/**
 * What the client may do about a slot on the schedule right now. Only book_slot decides a booking;
 * this is what the schedule shows. The TypeScript copy of "bookable" stays for display:
 * schedule_slots compares nothing with the current time on purpose.
 */
export type Bookability =
  /**
   * Scheduled, not started, with a free place. Past the cancellation deadline, a booking made
   * now can no longer be cancelled.
   */
  | {kind: 'bookable'; pastCancellationDeadline: boolean}
  /** Scheduled and not started, but every place is taken. */
  | {kind: 'full'}
  /** Scheduled and not started, and the client already holds a place on it, even the last one. */
  | {kind: 'booked_by_you'}
  /** Called off by an admin, whether or not its start has been reached. */
  | {kind: 'cancelled'}
  /** Completed or already started. */
  | {kind: 'not_bookable'};

export type GroupedScheduleSlots = Record<string, ProcessedScheduleSlot[]>;

/**
 * What a client may do about their booking right now. Only cancel_booking decides a cancellation;
 * this is what the bookings page shows.
 */
export type Cancelability =
  /** Confirmed, and the cancellation deadline (an ISO timestamp) has not passed. */
  | {kind: 'cancellable'; until: string}
  /** Confirmed, past the cancellation deadline, which is that many hours before the start. */
  | {kind: 'past_deadline'; deadlineHours: number}
  /** Confirmed, and the slot has begun. */
  | {kind: 'started'}
  | {kind: 'cancelled'; by: BookingCancelledByType};

export type ProcessedClientBooking = {
  id: string;
  cancelability: Cancelability;
  slot: {
    id: string;
    start_time: string;
    end_time: string;
    location: ClubLocationType;
    price: number;
    workout: string;
  };
};

export type ClientBookings = {
  /** Still ahead of the client, earliest first. */
  upcoming: ProcessedClientBooking[];
  /** Started or cancelled, latest start first. */
  history: ProcessedClientBooking[];
};

/** Whether a booking holds its place, or who cancelled it. */
export type BookingState = {kind: 'confirmed'} | {kind: 'cancelled'; by: BookingCancelledByType};

export type ProcessedAdminBooking = {
  id: string;
  state: BookingState;
  createdAt: string;
  clientName: string | null;
  clientEmail: string | null;
  /** Whether the admin may still cancel it: confirmed, and the slot has not started. */
  isCancellable: boolean;
};

export type ProcessedAdminSlotDetails = {
  id: string;
  location: string;
  start_time: string;
  end_time: string;
  /** The start as a clock in Kyiv shows it, `YYYY-MM-DDTHH:mm`. */
  kyiv_start: string;
  duration_minutes: number;
  max_capacity: number;
  price: number;
  cancellation_deadline_hours: number;
  state: SlotState;
  workout_type_id: string;
  workout: string;
  /** Confirmed bookings only. */
  bookings_count: number;
  bookings: ProcessedAdminBooking[];
  /**
   * The bookings cancelled together with the slot: whom the admin has to warn. Empty while the slot
   * is not cancelled.
   */
  lost_places: ProcessedAdminBooking[];
};

export type UpdateSlotInput = {
  workout_type_id?: string;
  location?: string;
  kyiv_start: string;
  duration_minutes: number;
  max_capacity?: number;
  price?: number;
  cancellation_deadline_hours: number;
};

/**
 * What a reset link brings: the token itself, which works in any browser, or a code, which works only in the
 * browser that asked for the link. The email template decides which (docs/development.md).
 */
export type ResetLinkKey = {tokenHash: string} | {code: string};

/** The expected refusals a service throws. A database failure is not one: it goes through unwrapped. */
export type DomainErrorCode =
  | 'OVERLAP'
  | 'NOT_FOUND'
  | 'CAPACITY_BELOW_BOOKINGS'
  | 'STARTED'
  | 'SLOT_CANCELLED'
  | 'OCCURRENCE_UNAVAILABLE'
  | 'INVALID_CREDENTIALS'
  | 'EMAIL_TAKEN'
  | 'WEAK_PASSWORD'
  | 'SAME_PASSWORD'
  | 'RATE_LIMITED';

/**
 * An expected refusal from a service. The action pipeline turns it into a failure with its code;
 * the message is for logs only and never reaches the client.
 */
export class DomainError extends Error {
  constructor(
    public readonly code: DomainErrorCode,
    message: string
  ) {
    super(message);
    this.name = 'DomainError';
  }
}

// Slot Templates

export type ProcessedSlotTemplate = {
  id: string;
  workout_type_id: string;
  workout: string;
  location: string;
  day_of_week: number;
  start_time_local: string;
  duration_minutes: number;
  max_capacity: number;
  price: number;
  cancellation_deadline_hours: number;
  is_active: boolean;
  recurrence_start_date: string;
  recurrence_end_date: string | null;
};

export type ProcessedUpcomingOccurrence = {
  templateId: string;
  /** A Kyiv date, `YYYY-MM-DD`. */
  occurrenceDate: string;
  /** A Kyiv time, `HH:mm`. */
  start_time_local: string;
  workout: string;
  location: string;
  max_capacity: number;
  price: number;
  cancellation_deadline_hours: number;
};
