import {BOOKING_STATUS} from '@/constants/bookingStatus';
import type {ClubLocationType} from '@/constants/locations';
import {SLOT_STATUS} from '@/constants/slotStatus';

import {kyivStartToUtc, toKyivStart} from '@/lib/utils/kyivTime';

import {getRepositories} from '@/repositories';
import type {CreateSlotData, UpdateSlotData} from '@/repositories/types';

import type {ProcessedAdminSlot, ProcessedAdminSlotDetails, UpdateSlotInput} from './types';
import {DomainError} from './types';

/** Postgres's exclusion_violation; on slots it is the constraint `no_overlapping_active_slots`. */
const EXCLUSION_VIOLATION = '23P01';
/** Raised by the trigger function `check_slot_capacity_update`. */
const CAPACITY_CHECK_VIOLATION = 'P0004';
const MINUTE_MS = 60 * 1000;

interface CreateSlotInput {
  workout_type_id: string;
  location: string;
  kyiv_start: string;
  duration_minutes: number;
  max_capacity: number;
  price: number;
  cancellation_deadline_hours: number;
  slot_template_id?: string;
}

export async function createSlot(validData: CreateSlotInput, repos = getRepositories()): Promise<void> {
  const times = slotTimes(kyivStartToUtc(validData.kyiv_start), validData.duration_minutes);

  const overlappingSlots = await repos.slot.findOverlappingSlots(times.start_time, times.end_time);
  if (overlappingSlots.length > 0) throw overlapRefusal();

  try {
    await repos.slot.insertSlot({
      workout_type_id: validData.workout_type_id,
      location: validData.location as CreateSlotData['location'],
      ...times,
      max_capacity: validData.max_capacity,
      price: validData.price,
      status: SLOT_STATUS.SCHEDULED,
      cancellation_deadline_hours: validData.cancellation_deadline_hours,
      slot_template_id: validData.slot_template_id
    });
  } catch (error) {
    throw translateWriteError(error);
  }
}

export async function getAdminSlots(repos = getRepositories()): Promise<ProcessedAdminSlot[]> {
  try {
    const rawSlots = await repos.slot.getAdminSlotsList();
    return rawSlots.map(slot => {
      const wt = Array.isArray(slot.workout_type) ? slot.workout_type[0] : slot.workout_type;

      return {
        id: slot.id,
        location: slot.location,
        start_time: slot.start_time,
        end_time: slot.end_time,
        max_capacity: slot.max_capacity,
        price: slot.price,
        status: slot.status,
        workout_title_key: wt?.title || '',
        bookings_count: slot.bookings?.filter(b => b.status === BOOKING_STATUS.CONFIRMED).length || 0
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
    const hasStarted = now.getTime() >= new Date(rawSlot.start_time).getTime();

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
      status: rawSlot.status,
      workout_type_id: rawSlot.workout_type_id,
      workout_title_key: wt?.title || '',
      bookings: (rawSlot.bookings || []).map(b => {
        const profile = Array.isArray(b.profiles) ? b.profiles[0] : b.profiles;
        return {
          id: b.id,
          status: b.status,
          createdAt: b.created_at,
          clientName: profile?.full_name || null,
          clientEmail: profile?.email || null,
          isCancellable: b.status === BOOKING_STATUS.CONFIRMED && !hasStarted
        };
      })
    };
  } catch {
    throw new Error('Failed to load slot details');
  }
}

export async function cancelAdminSlot(slotId: string, repos = getRepositories()): Promise<void> {
  const slot = await repos.slot.getAdminSlotDetails(slotId);
  if (!slot) throw notFoundRefusal();

  await repos.slot.updateSlotStatus(slotId, SLOT_STATUS.CANCELLED);
}

export async function updateAdminSlot(
  slotId: string,
  updates: UpdateSlotInput,
  repos = getRepositories()
): Promise<void> {
  const slot = await repos.slot.getAdminSlotDetails(slotId);
  if (!slot) throw notFoundRefusal();

  const confirmedCount = (slot.bookings || []).filter(b => b.status === BOOKING_STATUS.CONFIRMED).length;

  // Defense-in-depth: the DB trigger `check_slot_capacity_update` also enforces
  // this constraint (ERRCODE P0004) to guard against race conditions where two
  // concurrent requests pass this app-level check. Do NOT remove this check
  // thinking it's redundant with the trigger - the trigger is the safety net,
  // this check refuses before the write is attempted.
  if (updates.max_capacity !== undefined && updates.max_capacity < confirmedCount) {
    throw capacityRefusal();
  }

  // A Kyiv start has no seconds and cannot tell the repeated hour in autumn apart, so a start the
  // admin did not change stays the moment it is, not the one computed from what the form showed.
  const isStartUnchanged = updates.kyiv_start === toKyivStart(slot.start_time);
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

function capacityRefusal() {
  return new DomainError('CAPACITY_BELOW_BOOKINGS', 'The capacity is below the confirmed bookings');
}

/**
 * A write can still break a rule checked just before it, when another request gets in between; the
 * database then refuses it. Turns that into the same refusal, and leaves any other error as it is.
 */
function translateWriteError(error: unknown): unknown {
  const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
  switch (code) {
    case EXCLUSION_VIOLATION:
      return overlapRefusal();
    case CAPACITY_CHECK_VIOLATION:
      return capacityRefusal();
    default:
      return error;
  }
}
