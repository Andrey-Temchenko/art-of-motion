import {revalidatePath} from 'next/cache';

import type {User} from '@supabase/supabase-js';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {BOOKING_OUTCOME} from '@/constants/bookingOutcome';
import {USER_ROLE} from '@/constants/roles';

import {requireRole} from '@/lib/supabase/session';
import type {Profile} from '@/lib/supabase/types';

import {cancelBooking} from '@/services/bookingService';

import {cancelBookingAction} from './adminSlots';

vi.mock('next/cache', () => ({revalidatePath: vi.fn()}));
vi.mock('@/lib/supabase/session', () => ({requireRole: vi.fn()}));
vi.mock('@/services/bookingService', () => ({cancelBooking: vi.fn()}));
vi.mock('@/services/slotService', () => ({}));

const BOOKING_ID = '22222222-2222-4222-8222-222222222222';
const STALE_PAGES = [
  ['/[locale]/admin/slots/[id]', 'page'],
  ['/[locale]/dashboard/my-bookings', 'page'],
  ['/[locale]/dashboard/schedule', 'page']
];

describe('cancelBookingAction (the admin cancels a client booking)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const user = {id: 'admin-id'} as User;
    vi.mocked(requireRole).mockResolvedValue({user, profile: {id: user.id, role: USER_ROLE.ADMIN} as Profile});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([BOOKING_OUTCOME.CANCELLED, BOOKING_OUTCOME.ALREADY_CANCELLED])(
    'answers %s as success data, and refreshes the slot details, my-bookings and schedule pages',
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
