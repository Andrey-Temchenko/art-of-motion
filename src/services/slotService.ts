import {BOOKING_CANCELLED_BY} from '@/constants/bookingCancelledBy';
import {BOOKING_STATUS} from '@/constants/bookingStatus';
import type {BookingStatusType} from '@/constants/bookingStatus';
import type {ClubLocationType} from '@/constants/locations';
import {SLOT_STATUS} from '@/constants/slotStatus';

import {kyivStartToUtc, toKyivStart} from '@/lib/utils/kyivTime';

import {getRepositories} from '@/repositories';
import type {RepositoryRegistry} from '@/repositories';
import type {
  CreateSlotData,
  OccurrenceKey,
  RawAdminSlotDetails,
  RawSlotData,
  UpdateSlotData
} from '@/repositories/types';

import type {
  BookingState,
  ProcessedAdminBooking,
  ProcessedAdminSlot,
  ProcessedAdminSlotDetails,
  SlotState,
  UpdateSlotInput
} from './types';
import {DomainError} from './types';

/** Postgres's exclusion_violation; on slots it is the constraint `no_overlapping_active_slots`. */
const EXCLUSION_VIOLATION = '23P01';
/** Postgres's unique_violation; on slots it is the index `one_slot_per_occurrence`. */
const UNIQUE_VIOLATION = '23505';
/** Raised by the trigger function `check_slot_capacity_update`. */
const CAPACITY_CHECK_VIOLATION = 'P0004';
/** Raised by the trigger function `refuse_cancelling_started_slot`. */
const CANCELLING_STARTED_SLOT = 'P0007';
const MINUTE_MS = 60 * 1000;

interface CreateSlotInput {
  workout_type_id: string;
  location: string;
  kyiv_start: string;
  duration_minutes: number;
  max_capacity: number;
  price: number;
  cancellation_deadline_hours: number;
}

/** Creates a slot by hand: it belongs to no template, even when one offers the same day and time. */
export async function createSlot(validData: CreateSlotInput, repos = getRepositories()): Promise<void> {
  await insertSlot(validData, undefined, repos);
}

/** Creates the slot of an occurrence. Whether the template offers it is for the caller to check. */
export async function createOccurrenceSlot(
  slot: CreateSlotInput,
  occurrence: OccurrenceKey,
  repos = getRepositories()
): Promise<void> {
  await insertSlot(slot, occurrence, repos);
}

/** The slots that start at `now` or later, earliest first; `now` is a parameter for tests. */
export async function getAdminSlots(now = new Date(), repos = getRepositories()): Promise<ProcessedAdminSlot[]> {
  try {
    const rawSlots = await repos.slot.getAdminSlotsList(now.toISOString());
    return rawSlots.map(slot => {
      const wt = Array.isArray(slot.workout_type) ? slot.workout_type[0] : slot.workout_type;

      return {
        id: slot.id,
        location: slot.location,
        start_time: slot.start_time,
        end_time: slot.end_time,
        max_capacity: slot.max_capacity,
        price: slot.price,
        state: slotStateAt(now, slot),
        workout_title_key: wt?.title || '',
        bookings_count: countConfirmed(slot.bookings)
      };
    });
  } catch {
    throw new Error('Failed to load slots');
  }
}

/**
 * The slot page's data. A booking is cancellable while it is confirmed and its slot has not
 * started, the same rule cancel_booking applies to an admin; `now` is a parameter for tests.
 */
export async function getSlotDetails(
  slotId: string,
  now = new Date(),
  repos = getRepositories()
): Promise<ProcessedAdminSlotDetails | null> {
  try {
    const rawSlot = await repos.slot.getAdminSlotDetails(slotId);
    if (!rawSlot) return null;

    const wt = Array.isArray(rawSlot.workout_type) ? rawSlot.workout_type[0] : rawSlot.workout_type;
    const state = slotStateAt(now, rawSlot);
    const bookings = (rawSlot.bookings || []).map(b => toAdminBooking(b, hasStartedAt(now, rawSlot)));

    return {
      id: rawSlot.id,
      location: rawSlot.location,
      start_time: rawSlot.start_time,
      end_time: rawSlot.end_time,
      kyiv_start: toKyivStart(rawSlot.start_time),
      duration_minutes: Math.round((Date.parse(rawSlot.end_time) - Date.parse(rawSlot.start_time)) / MINUTE_MS),
      max_capacity: rawSlot.max_capacity,
      price: rawSlot.price,
      cancellation_deadline_hours: rawSlot.cancellation_deadline_hours,
      state,
      workout_type_id: rawSlot.workout_type_id,
      workout_title_key: wt?.title || '',
      bookings_count: countConfirmed(rawSlot.bookings),
      bookings,
      lost_places: state.kind === 'cancelled' ? bookings.filter(wasCancelledWithSlot) : []
    };
  } catch {
    throw new Error('Failed to load slot details');
  }
}

/**
 * Cancels the slot, and with it every booking on it. Whether it has started is for the database to
 * say, by its own clock. Cancelling a cancelled slot succeeds and changes nothing.
 */
export async function cancelAdminSlot(slotId: string, repos = getRepositories()): Promise<void> {
  const slot = await repos.slot.getAdminSlotDetails(slotId);
  if (!slot) throw notFoundRefusal();

  try {
    await repos.slot.updateSlotStatus(slotId, SLOT_STATUS.CANCELLED);
  } catch (error) {
    throw translateWriteError(error);
  }
}

/**
 * Saves an admin's edit. A cancelled slot takes none, and one that has started keeps its start, so
 * that started bookings do not become upcoming again; `now` is a parameter for tests.
 */
export async function updateAdminSlot(
  slotId: string,
  updates: UpdateSlotInput,
  now = new Date(),
  repos = getRepositories()
): Promise<void> {
  const slot = await repos.slot.getAdminSlotDetails(slotId);
  if (!slot) throw notFoundRefusal();

  const state = slotStateAt(now, slot);
  if (state.kind === 'cancelled') throw slotCancelledRefusal();

  // A Kyiv start has no seconds and cannot tell the repeated hour in autumn apart, so a start the
  // admin did not change stays the moment it is, not the one computed from what the form showed.
  const isStartUnchanged = updates.kyiv_start === toKyivStart(slot.start_time);
  if (state.kind === 'started' && !isStartUnchanged) throw startedRefusal();

  // Defense-in-depth: the DB trigger `check_slot_capacity_update` also enforces
  // this constraint (ERRCODE P0004) to guard against race conditions where two
  // concurrent requests pass this app-level check. Do NOT remove this check
  // thinking it's redundant with the trigger - the trigger is the safety net,
  // this check refuses before the write is attempted.
  if (updates.max_capacity !== undefined && updates.max_capacity < countConfirmed(slot.bookings)) {
    throw capacityRefusal();
  }

  const start = isStartUnchanged ? new Date(slot.start_time) : kyivStartToUtc(updates.kyiv_start);
  const times = slotTimes(start, updates.duration_minutes);

  const overlappingSlots = await repos.slot.findOverlappingSlots(times.start_time, times.end_time, slotId);
  if (overlappingSlots.length > 0) throw overlapRefusal();

  const dbUpdates: UpdateSlotData = {
    workout_type_id: updates.workout_type_id,
    location: updates.location as ClubLocationType | undefined,
    ...times,
    max_capacity: updates.max_capacity,
    price: updates.price,
    cancellation_deadline_hours: updates.cancellation_deadline_hours
  };

  // Clean up undefined values so Supabase doesn't overwrite columns with null
  const cleanedUpdates = Object.fromEntries(
    Object.entries(dbUpdates).filter(([, v]) => v !== undefined)
  ) as UpdateSlotData;

  try {
    await repos.slot.updateSlot(slotId, cleanedUpdates);
  } catch (error) {
    throw translateWriteError(error);
  }
}

// helper methods

/** How many places of a slot are taken: a cancelled booking holds none. */
function countConfirmed(bookings: {status: BookingStatusType}[]): number {
  return bookings.filter(booking => booking.status === BOOKING_STATUS.CONFIRMED).length;
}

function toAdminBooking(raw: RawAdminSlotDetails['bookings'][number], hasSlotStarted: boolean): ProcessedAdminBooking {
  const profile = Array.isArray(raw.profiles) ? raw.profiles[0] : raw.profiles;
  const state = bookingState(raw);

  return {
    id: raw.id,
    state,
    createdAt: raw.created_at,
    clientName: profile?.full_name || null,
    clientEmail: profile?.email || null,
    isCancellable: state.kind === 'confirmed' && !hasSlotStarted
  };
}

/**
 * A constraint keeps cancelled_by set exactly when the booking is cancelled. A mismatch means a bug
 * in the database, so it is not a state of the booking.
 */
function bookingState({id, status, cancelled_by}: RawAdminSlotDetails['bookings'][number]): BookingState {
  if ((status === BOOKING_STATUS.CANCELLED) !== (cancelled_by !== null)) {
    throw new Error(`booking ${id} is ${status}, cancelled by ${String(cancelled_by)}`);
  }
  return cancelled_by ? {kind: 'cancelled', by: cancelled_by} : {kind: 'confirmed'};
}

/** A booking that the client or an admin had cancelled earlier keeps its author, so it does not count. */
function wasCancelledWithSlot({state}: ProcessedAdminBooking): boolean {
  return state.kind === 'cancelled' && state.by === BOOKING_CANCELLED_BY.SLOT;
}

/** A slot counts as started from the exact moment of its start, as in book_slot and cancel_booking. */
function hasStartedAt(now: Date, slot: Pick<RawSlotData, 'start_time'>): boolean {
  return now >= new Date(slot.start_time);
}

function slotStateAt(
  now: Date,
  slot: Pick<RawSlotData, 'status' | 'start_time' | 'max_capacity' | 'bookings'>
): SlotState {
  if (slot.status === SLOT_STATUS.CANCELLED) return {kind: 'cancelled'};
  if (slot.status === SLOT_STATUS.COMPLETED || hasStartedAt(now, slot)) return {kind: 'started'};
  if (countConfirmed(slot.bookings) >= slot.max_capacity) return {kind: 'full'};
  return {kind: 'bookable'};
}

async function insertSlot(
  slot: CreateSlotInput,
  occurrence: OccurrenceKey | undefined,
  repos: RepositoryRegistry
): Promise<void> {
  const times = slotTimes(kyivStartToUtc(slot.kyiv_start), slot.duration_minutes);

  const overlappingSlots = await repos.slot.findOverlappingSlots(times.start_time, times.end_time);
  if (overlappingSlots.length > 0) throw overlapRefusal();

  try {
    await repos.slot.insertSlot({
      workout_type_id: slot.workout_type_id,
      location: slot.location as CreateSlotData['location'],
      ...times,
      max_capacity: slot.max_capacity,
      price: slot.price,
      status: SLOT_STATUS.SCHEDULED,
      cancellation_deadline_hours: slot.cancellation_deadline_hours,
      occurrence
    });
  } catch (error) {
    throw translateWriteError(error);
  }
}

/** The start and the end of a slot as the database stores them. */
function slotTimes(start: Date, durationMinutes: number): Pick<CreateSlotData, 'start_time' | 'end_time'> {
  return {
    start_time: start.toISOString(),
    end_time: new Date(start.getTime() + durationMinutes * MINUTE_MS).toISOString()
  };
}

function notFoundRefusal() {
  return new DomainError('NOT_FOUND', 'Slot not found');
}

function overlapRefusal() {
  return new DomainError('OVERLAP', 'Another slot that is not cancelled shares this time');
}

/** The one answer to every reason an occurrence cannot be confirmed. */
export function occurrenceRefusal() {
  return new DomainError('OCCURRENCE_UNAVAILABLE', 'The occurrence is already confirmed or no longer offered');
}

function slotCancelledRefusal() {
  return new DomainError('SLOT_CANCELLED', 'The slot is cancelled');
}

function startedRefusal() {
  return new DomainError('STARTED', 'The slot has started');
}

function capacityRefusal() {
  return new DomainError('CAPACITY_BELOW_BOOKINGS', 'The capacity is below the confirmed bookings');
}

/**
 * A write can break a rule that only the database checks, or one checked just before it, when
 * another request gets in between; the database then refuses it. Turns that into the refusal the
 * admin sees, and leaves any other error as it is.
 */
function translateWriteError(error: unknown): unknown {
  const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
  switch (code) {
    case EXCLUSION_VIOLATION:
      return overlapRefusal();
    case UNIQUE_VIOLATION:
      return occurrenceRefusal();
    case CAPACITY_CHECK_VIOLATION:
      return capacityRefusal();
    case CANCELLING_STARTED_SLOT:
      return startedRefusal();
    default:
      return error;
  }
}
