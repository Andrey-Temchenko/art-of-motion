import type {ClubLocationType} from '@/constants/locations';
import type {SlotStatusType} from '@/constants/slotStatus';

export type DashboardStats = {
  totalUsers: number;
  activeBookings: number;
  upcomingSlots: number;
  revenueEstimate: number;
  bookingsByDay: {date: string; count: number}[];
  workoutTypePopularity: {name: string; value: number}[];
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

export type ProcessedAdminSlot = {
  id: string;
  location: string;
  start_time: string;
  end_time: string;
  max_capacity: number;
  price: number;
  status: SlotStatusType;
  workout_title_key: string;
  bookings_count: number;
};

export type ProcessedScheduleSlot = {
  id: string;
  location: string;
  start_time: string;
  end_time: string;
  max_capacity: number;
  price: number;
  workout_title_key: string;
  bookings_count: number;
  bookability: Bookability;
};

/**
 * What the client may do about a slot on the schedule right now. Only book_slot decides a booking;
 * this is what the schedule shows. The TypeScript copy of "bookable" and of the cancellation
 * deadline goes away with #7.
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
  /** Cancelled, completed or already started. */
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
  | {kind: 'cancelled'};

export type ProcessedClientBooking = {
  id: string;
  cancelability: Cancelability;
  slot: {
    id: string;
    start_time: string;
    end_time: string;
    location: ClubLocationType;
    price: number;
    workout_title_key: string;
  };
};

export type ProcessedAdminBooking = {
  id: string;
  status: string;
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
  status: SlotStatusType;
  workout_type_id: string;
  workout_title_key: string;
  bookings: ProcessedAdminBooking[];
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

/** The expected refusals a service throws. A database failure is not one: it goes through unwrapped. */
export type DomainErrorCode =
  | 'OVERLAP'
  | 'NOT_FOUND'
  | 'CAPACITY_BELOW_BOOKINGS'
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
  workout_title_key: string;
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
  occurrenceDate: string;
  startUtc: string; // ISO string for serialization to client
  endUtc: string; // ISO string for serialization to client
  workout_type_id: string;
  workout_title_key: string;
  location: string;
  max_capacity: number;
  price: number;
  duration_minutes: number;
  cancellation_deadline_hours: number;
  start_time_local: string;
};
