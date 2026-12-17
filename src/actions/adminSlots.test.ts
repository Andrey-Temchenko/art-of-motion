import {revalidatePath} from 'next/cache';

import type {User} from '@supabase/supabase-js';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {BOOKING_OUTCOME} from '@/constants/bookingOutcome';
import {CLUB_LOCATION} from '@/constants/locations';
import {USER_ROLE} from '@/constants/roles';

import {requireRole} from '@/lib/supabase/session';
import type {Profile} from '@/lib/supabase/types';

import {cancelBooking} from '@/services/bookingService';
import {confirmOccurrence} from '@/services/occurrenceService';
import {cancelAdminSlot, createSlot, updateAdminSlot} from '@/services/slotService';
import {DomainError} from '@/services/types';

import {
  cancelBookingAction,
  cancelSlotAction,
  confirmOccurrenceAction,
  createSlotAction,
  editSlotAction
} from './adminSlots';

vi.mock('next/cache', () => ({revalidatePath: vi.fn()}));
vi.mock('@/lib/supabase/session', () => ({requireRole: vi.fn()}));
vi.mock('@/services/bookingService', () => ({cancelBooking: vi.fn()}));
vi.mock('@/services/occurrenceService', () => ({confirmOccurrence: vi.fn()}));
vi.mock('@/services/slotService', () => ({createSlot: vi.fn(), updateAdminSlot: vi.fn(), cancelAdminSlot: vi.fn()}));

const BOOKING_ID = '22222222-2222-4222-8222-222222222222';
const STALE_PAGES = [
  ['/[locale]/admin/slots', 'page'],
  ['/[locale]/admin/slots/[id]', 'page'],
  ['/[locale]/dashboard/my-bookings', 'page'],
  ['/[locale]/dashboard/schedule', 'page']
];

beforeEach(() => {
  vi.resetAllMocks();
  const user = {id: 'admin-id'} as User;
  vi.mocked(requireRole).mockResolvedValue({user, profile: {id: user.id, role: USER_ROLE.ADMIN} as Profile});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('cancelBookingAction (the admin cancels a client booking)', () => {
  it.each([BOOKING_OUTCOME.CANCELLED, BOOKING_OUTCOME.ALREADY_CANCELLED])(
    'answers %s as success data, and refreshes the slot list, slot details, my-bookings and schedule pages',
    async outcome => {
      vi.mocked(cancelBooking).mockResolvedValue(outcome);

      await expect(cancelBookingAction({bookingId: BOOKING_ID})).resolves.toEqual({success: true, data: outcome});
      expect(cancelBooking).toHaveBeenCalledWith(BOOKING_ID);
      expect(vi.mocked(revalidatePath).mock.calls).toEqual(STALE_PAGES);
    }
  );

  it.each([BOOKING_OUTCOME.STARTED, BOOKING_OUTCOME.NOT_FOUND])(
    'answers %s as a failure, and still refreshes the pages',
    async outcome => {
      vi.mocked(cancelBooking).mockResolvedValue(outcome);

      await expect(cancelBookingAction({bookingId: BOOKING_ID})).resolves.toEqual({success: false, error: outcome});
      expect(vi.mocked(revalidatePath).mock.calls).toEqual(STALE_PAGES);
    }
  );

  it('answers UNEXPECTED to PAST_DEADLINE, which the booking module gives only to clients, and logs it', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(cancelBooking).mockResolvedValue(BOOKING_OUTCOME.PAST_DEADLINE);

    await expect(cancelBookingAction({bookingId: BOOKING_ID})).resolves.toEqual({
      success: false,
      error: 'UNEXPECTED'
    });
    expect(consoleError).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({message: expect.stringContaining(BOOKING_OUTCOME.PAST_DEADLINE)})
    );
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('answers VALIDATION to a booking id that is not a uuid, without asking the booking module', async () => {
    await expect(cancelBookingAction({bookingId: '42'})).resolves.toEqual({success: false, error: 'VALIDATION'});
    expect(cancelBooking).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('lets only an admin call it', async () => {
    vi.mocked(cancelBooking).mockResolvedValue(BOOKING_OUTCOME.CANCELLED);

    await cancelBookingAction({bookingId: BOOKING_ID});

    expect(requireRole).toHaveBeenCalledWith([USER_ROLE.ADMIN]);
  });
});

describe('slot actions', () => {
  const SLOT_ID = '33333333-3333-4333-8333-333333333333';
  const SLOT = {
    workout_type_id: '44444444-4444-4444-8444-444444444444',
    location: CLUB_LOCATION.ALPHA,
    kyiv_start: '2026-07-27T18:00',
    duration_minutes: 60,
    max_capacity: 10,
    price: 500,
    cancellation_deadline_hours: 12
  };
  const OCCURRENCE = {templateId: '55555555-5555-4555-8555-555555555555', date: '2026-07-27'};
  const create = () => createSlotAction(SLOT);
  const edit = () => editSlotAction({slotId: SLOT_ID, slot: SLOT});
  const cancel = () => cancelSlotAction({slotId: SLOT_ID});
  const confirm = () => confirmOccurrenceAction(OCCURRENCE);
  const SLOT_PAGES = [
    ['/[locale]/admin/slots', 'page'],
    ['/[locale]/dashboard/schedule', 'page'],
    ['/[locale]/dashboard/my-bookings', 'page'],
    ['/[locale]/admin/slots/[id]', 'page'],
    ['/[locale]/admin/slot-templates', 'page']
  ];

  it.each([
    {name: 'create', act: create, service: createSlot, args: [SLOT]},
    {name: 'edit', act: edit, service: updateAdminSlot, args: [SLOT_ID, SLOT]},
    {name: 'cancel', act: cancel, service: cancelAdminSlot, args: [SLOT_ID]},
    {name: 'confirm an occurrence', act: confirm, service: confirmOccurrence, args: [OCCURRENCE]}
  ])(
    '$name: is for admins only, does its work and refreshes every page that shows slots',
    async ({act, service, args}) => {
      await expect(act()).resolves.toEqual({success: true, data: undefined});

      expect(requireRole).toHaveBeenCalledWith([USER_ROLE.ADMIN]);
      expect(service).toHaveBeenCalledExactlyOnceWith(...args);
      expect(vi.mocked(revalidatePath).mock.calls).toEqual(SLOT_PAGES);
    }
  );

  it.each([
    {name: 'create', act: create, service: createSlot, code: 'OVERLAP' as const},
    {name: 'edit', act: edit, service: updateAdminSlot, code: 'OVERLAP' as const},
    {name: 'edit', act: edit, service: updateAdminSlot, code: 'NOT_FOUND' as const},
    {name: 'edit', act: edit, service: updateAdminSlot, code: 'CAPACITY_BELOW_BOOKINGS' as const},
    {name: 'edit', act: edit, service: updateAdminSlot, code: 'STARTED' as const},
    {name: 'edit', act: edit, service: updateAdminSlot, code: 'SLOT_CANCELLED' as const},
    {name: 'cancel', act: cancel, service: cancelAdminSlot, code: 'NOT_FOUND' as const},
    {name: 'cancel', act: cancel, service: cancelAdminSlot, code: 'STARTED' as const},
    {name: 'confirm', act: confirm, service: confirmOccurrence, code: 'OCCURRENCE_UNAVAILABLE' as const},
    {name: 'confirm', act: confirm, service: confirmOccurrence, code: 'OVERLAP' as const}
  ])('$name: answers the refusal $code with its code, and still refreshes the pages', async ({act, service, code}) => {
    vi.mocked(service).mockRejectedValue(new DomainError(code, 'for the log'));

    await expect(act()).resolves.toEqual({success: false, error: code});
    expect(vi.mocked(revalidatePath).mock.calls).toEqual(SLOT_PAGES);
  });

  it.each([
    {name: 'edit', act: () => editSlotAction({slotId: '42', slot: SLOT}), service: updateAdminSlot},
    {name: 'cancel', act: () => cancelSlotAction({slotId: '42'}), service: cancelAdminSlot}
  ])('$name: answers VALIDATION to a slot id that is not a uuid, and does no work', async ({act, service}) => {
    await expect(act()).resolves.toEqual({success: false, error: 'VALIDATION'});
    expect(service).not.toHaveBeenCalled();
  });
});
