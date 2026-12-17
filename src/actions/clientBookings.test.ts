import {revalidatePath} from 'next/cache';

import type {User} from '@supabase/supabase-js';
import {beforeEach, describe, expect, it, vi} from 'vitest';

import {BOOKING_OUTCOME} from '@/constants/bookingOutcome';
import {USER_ROLE} from '@/constants/roles';

import {requireRole} from '@/lib/supabase/session';
import type {Profile} from '@/lib/supabase/types';

import {bookSlot, cancelBooking} from '@/services/bookingService';

import {bookSlotAction, cancelBookingAction} from './clientBookings';

vi.mock('next/cache', () => ({revalidatePath: vi.fn()}));
vi.mock('@/lib/supabase/session', () => ({requireRole: vi.fn()}));
vi.mock('@/services/bookingService', () => ({bookSlot: vi.fn(), cancelBooking: vi.fn()}));

const SLOT_ID = '11111111-1111-4111-8111-111111111111';
const BOOKING_ID = '22222222-2222-4222-8222-222222222222';
/** Both show the client's own bookings, so both actions refresh them. */
const STALE_PAGES = [
  ['/[locale]/dashboard/my-bookings', 'page'],
  ['/[locale]/dashboard/schedule', 'page']
];

describe('client booking actions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const user = {id: 'client-id'} as User;
    vi.mocked(requireRole).mockResolvedValue({user, profile: {id: user.id, role: USER_ROLE.CLIENT} as Profile});
  });

  describe('bookSlotAction', () => {
    it('books the slot, answers success and refreshes the bookings and the schedule', async () => {
      vi.mocked(bookSlot).mockResolvedValue(BOOKING_OUTCOME.BOOKED);

      await expect(bookSlotAction({slotId: SLOT_ID})).resolves.toEqual({success: true, data: undefined});
      expect(bookSlot).toHaveBeenCalledWith(SLOT_ID);
      expect(vi.mocked(revalidatePath).mock.calls).toEqual(STALE_PAGES);
    });

    it.each([BOOKING_OUTCOME.SLOT_FULL, BOOKING_OUTCOME.SLOT_NOT_BOOKABLE, BOOKING_OUTCOME.ALREADY_BOOKED])(
      'answers %s as a failure, and refreshes the bookings and the schedule so they show the slot as it is now',
      async outcome => {
        vi.mocked(bookSlot).mockResolvedValue(outcome);

        await expect(bookSlotAction({slotId: SLOT_ID})).resolves.toEqual({success: false, error: outcome});
        expect(vi.mocked(revalidatePath).mock.calls).toEqual(STALE_PAGES);
      }
    );

    it('answers VALIDATION to a slot id that is not a uuid, without asking the booking module', async () => {
      await expect(bookSlotAction({slotId: '42'})).resolves.toEqual({success: false, error: 'VALIDATION'});
      expect(bookSlot).not.toHaveBeenCalled();
    });
  });

  describe('cancelBookingAction', () => {
    it.each([BOOKING_OUTCOME.CANCELLED, BOOKING_OUTCOME.ALREADY_CANCELLED])(
      'answers %s as success data, and refreshes the bookings and the schedule',
      async outcome => {
        vi.mocked(cancelBooking).mockResolvedValue(outcome);

        await expect(cancelBookingAction({bookingId: BOOKING_ID})).resolves.toEqual({success: true, data: outcome});
        expect(cancelBooking).toHaveBeenCalledWith(BOOKING_ID);
        expect(vi.mocked(revalidatePath).mock.calls).toEqual(STALE_PAGES);
      }
    );

    it.each([BOOKING_OUTCOME.PAST_DEADLINE, BOOKING_OUTCOME.STARTED, BOOKING_OUTCOME.NOT_FOUND])(
      'answers %s as a failure, and still refreshes the bookings and the schedule',
      async outcome => {
        vi.mocked(cancelBooking).mockResolvedValue(outcome);

        await expect(cancelBookingAction({bookingId: BOOKING_ID})).resolves.toEqual({success: false, error: outcome});
        expect(vi.mocked(revalidatePath).mock.calls).toEqual(STALE_PAGES);
      }
    );

    it('answers VALIDATION to a booking id that is not a uuid, without asking the booking module', async () => {
      await expect(cancelBookingAction({bookingId: '42'})).resolves.toEqual({success: false, error: 'VALIDATION'});
      expect(cancelBooking).not.toHaveBeenCalled();
    });
  });
});
