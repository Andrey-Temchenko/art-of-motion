import {describe, it, expect, beforeEach} from 'vitest';

import {BOOKING_CANCELLED_BY} from '@/constants/bookingCancelledBy';
import {BOOKING_STATUS} from '@/constants/bookingStatus';
import {CLUB_LOCATION} from '@/constants/locations';
import {SLOT_STATUS} from '@/constants/slotStatus';

import {createMockRepositories} from '@/repositories/mockRepositories';
import type {MockRepositoryRegistry} from '@/repositories/mockRepositories';
import type {RawAdminSlotDetails} from '@/repositories/types';

import {cancelAdminSlot, createSlot, getAdminSlots, getSlotDetails, updateAdminSlot} from './slotService';

const BEFORE_START = new Date('2026-07-27T09:59:59.999Z');

type RawAdminBooking = RawAdminSlotDetails['bookings'][number];

function slotWithBookings(bookings: Pick<RawAdminBooking, 'status' | 'cancelled_by'>[]) {
  return {
    id: 'slot-1',
    location: CLUB_LOCATION.ALPHA,
    start_time: '2026-07-27T10:00:00.000Z',
    end_time: '2026-07-27T11:00:00.000Z',
    max_capacity: 10,
    price: 500,
    cancellation_deadline_hours: 24,
    status: SLOT_STATUS.SCHEDULED,
    workout_type_id: 'wt-1',
    workout_type: {title: 'mfr'},
    bookings: bookings.map((booking, index) => ({
      ...booking,
      id: `b-${index}`,
      created_at: '2026-07-20T10:00:00.000Z',
      profiles: {id: `client-${index}`, full_name: 'Test User', email: 'user@test.com'}
    }))
  } satisfies RawAdminSlotDetails;
}

/** A failure as the repository throws it: the database's error with its code. */
function databaseError(code: string) {
  return Object.assign(new Error('database error'), {code});
}

// Only what the database cannot produce on demand: a write that another request overtakes, a lost
// connection, and data that a constraint forbids. The rules are tested in supabase/tests/adminSlots.test.ts.
describe('slotService', () => {
  let mockRepos: MockRepositoryRegistry;

  beforeEach(() => {
    mockRepos = createMockRepositories();
  });

  describe('createSlot', () => {
    const validData = {
      workout_type_id: 'wt-1',
      location: CLUB_LOCATION.ALPHA,
      kyiv_start: '2026-07-27T10:00',
      duration_minutes: 60,
      max_capacity: 10,
      price: 500,
      cancellation_deadline_hours: 24
    };

    beforeEach(() => {
      mockRepos.slot.findOverlappingSlots.mockResolvedValue([]);
      mockRepos.slot.insertSlot.mockResolvedValue();
    });

    it('refuses with OVERLAP when another slot takes the time between the check and the insert', async () => {
      mockRepos.slot.insertSlot.mockRejectedValue(databaseError('23P01'));

      await expect(createSlot(validData, mockRepos)).rejects.toMatchObject({name: 'DomainError', code: 'OVERLAP'});
    });

    it.each(['findOverlappingSlots', 'insertSlot'] as const)(
      'lets the error through unwrapped when the connection is lost in %s',
      async method => {
        const error = new Error('connection reset');
        mockRepos.slot[method].mockRejectedValue(error);

        await expect(createSlot(validData, mockRepos)).rejects.toBe(error);
      }
    );
  });

  describe('updateAdminSlot', () => {
    const updates = {
      kyiv_start: '2026-07-27T15:00',
      duration_minutes: 60,
      max_capacity: 2,
      cancellation_deadline_hours: 12
    };

    beforeEach(() => {
      mockRepos.slot.getAdminSlotDetails.mockResolvedValue(slotWithBookings([]));
      mockRepos.slot.findOverlappingSlots.mockResolvedValue([]);
      mockRepos.slot.updateSlot.mockResolvedValue();
    });

    it.each([
      {databaseCode: 'P0004', change: 'a booking', code: 'CAPACITY_BELOW_BOOKINGS'},
      {databaseCode: '23P01', change: 'another slot', code: 'OVERLAP'}
    ])('refuses with $code when $change gets in between the check and the update', async ({databaseCode, code}) => {
      mockRepos.slot.updateSlot.mockRejectedValue(databaseError(databaseCode));

      await expect(updateAdminSlot('slot-1', updates, BEFORE_START, mockRepos)).rejects.toMatchObject({
        name: 'DomainError',
        code
      });
    });

    it.each(['getAdminSlotDetails', 'findOverlappingSlots', 'updateSlot'] as const)(
      'lets the error through unwrapped when the connection is lost in %s',
      async method => {
        const error = new Error('connection reset');
        mockRepos.slot[method].mockRejectedValue(error);

        await expect(updateAdminSlot('slot-1', updates, BEFORE_START, mockRepos)).rejects.toBe(error);
      }
    );
  });

  describe('cancelAdminSlot', () => {
    it('lets the error through unwrapped when the connection is lost in the update', async () => {
      const error = new Error('connection reset');
      mockRepos.slot.getAdminSlotDetails.mockResolvedValue(slotWithBookings([]));
      mockRepos.slot.updateSlotStatus.mockRejectedValue(error);

      await expect(cancelAdminSlot('slot-1', mockRepos)).rejects.toBe(error);
    });
  });

  describe('getAdminSlots', () => {
    it('fails when the connection is lost, instead of showing no slots', async () => {
      mockRepos.slot.getAdminSlotsList.mockRejectedValue(new Error('connection reset'));

      await expect(getAdminSlots(BEFORE_START, mockRepos)).rejects.toThrow('Failed to load slots');
    });
  });

  describe('getSlotDetails', () => {
    it.each([
      {what: 'cancelled by nobody', status: BOOKING_STATUS.CANCELLED, cancelled_by: null},
      {
        what: 'confirmed but cancelled by someone',
        status: BOOKING_STATUS.CONFIRMED,
        cancelled_by: BOOKING_CANCELLED_BY.CLIENT
      }
    ])('fails on a booking $what, which the database forbids', async ({status, cancelled_by}) => {
      mockRepos.slot.getAdminSlotDetails.mockResolvedValue(slotWithBookings([{status, cancelled_by}]));

      await expect(getSlotDetails('slot-1', BEFORE_START, mockRepos)).rejects.toThrow('Failed to load slot details');
    });
  });
});
