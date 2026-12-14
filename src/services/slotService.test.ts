import {describe, it, expect, vi, beforeEach} from 'vitest';

import {BOOKING_STATUS} from '@/constants/bookingStatus';
import {CLUB_LOCATION} from '@/constants/locations';
import {SLOT_STATUS} from '@/constants/slotStatus';

import {createMockRepositories} from '@/repositories/mockRepositories';
import type {MockRepositoryRegistry} from '@/repositories/mockRepositories';
import type {RawAdminSlotDetails} from '@/repositories/types';

import {createSlot, getAdminSlots, getSlotDetails} from './slotService';
import {DomainError} from './types';

// Mock timezone util
vi.mock('@/lib/utils/timezone', () => ({
  fromKyivTime: vi.fn((timeStr: string) => new Date(`${timeStr}Z`)) // fake conversion for test
}));

describe('slotService', () => {
  let mockRepos: MockRepositoryRegistry;

  beforeEach(() => {
    mockRepos = createMockRepositories();
  });

  describe('createSlot', () => {
    const validData = {
      workout_type_id: 'wt-1',
      location: CLUB_LOCATION.ALPHA,
      start_time: '2026-07-27T10:00:00',
      end_time: '2026-07-27T11:00:00',
      max_capacity: 10,
      price: 500
    };

    it('should successfully create a slot if no overlaps', async () => {
      mockRepos.slot.findOverlappingSlots.mockResolvedValue([]);
      mockRepos.slot.insertSlot.mockResolvedValue();

      await expect(createSlot(validData, mockRepos)).resolves.toBeUndefined();
      expect(mockRepos.slot.findOverlappingSlots).toHaveBeenCalled();
      expect(mockRepos.slot.insertSlot).toHaveBeenCalled();
    });

    it('should throw DomainError(OVERLAP) if overlapping slots exist', async () => {
      mockRepos.slot.findOverlappingSlots.mockResolvedValue([{id: 'slot-1'}]);

      await expect(createSlot(validData, mockRepos)).rejects.toThrow(DomainError);
      await expect(createSlot(validData, mockRepos)).rejects.toMatchObject({code: 'OVERLAP'});
      expect(mockRepos.slot.insertSlot).not.toHaveBeenCalled();
    });

    it('should throw DomainError(DB_ERROR) if overlap check fails', async () => {
      mockRepos.slot.findOverlappingSlots.mockRejectedValue(new Error('Network error'));

      await expect(createSlot(validData, mockRepos)).rejects.toMatchObject({code: 'DB_ERROR'});
      expect(mockRepos.slot.insertSlot).not.toHaveBeenCalled();
    });

    it('should throw DomainError(DB_ERROR) if insert fails', async () => {
      mockRepos.slot.findOverlappingSlots.mockResolvedValue([]);
      mockRepos.slot.insertSlot.mockRejectedValue(new Error('Insert error'));

      await expect(createSlot(validData, mockRepos)).rejects.toMatchObject({code: 'DB_ERROR'});
    });
  });

  describe('getAdminSlots', () => {
    it('should return mapped slots list from repo', async () => {
      const mockRawSlots = [
        {
          id: 'slot-1',
          location: CLUB_LOCATION.ALPHA,
          start_time: '2026-07-27T10:00:00Z',
          end_time: '2026-07-27T11:00:00Z',
          max_capacity: 5,
          price: 100,
          status: SLOT_STATUS.SCHEDULED,
          workout_type: {title: 'Boxing'},
          bookings: [{id: 'b-1', status: BOOKING_STATUS.CONFIRMED}]
        }
      ];
      mockRepos.slot.getAdminSlotsList.mockResolvedValue(mockRawSlots);

      const result = await getAdminSlots(mockRepos);
      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({
        id: 'slot-1',
        location: CLUB_LOCATION.ALPHA,
        start_time: '2026-07-27T10:00:00Z',
        end_time: '2026-07-27T11:00:00Z',
        max_capacity: 5,
        price: 100,
        status: SLOT_STATUS.SCHEDULED,
        workout_title_key: 'Boxing',
        bookings_count: 1
      });
    });

    it('should throw generic Error if repo fails', async () => {
      mockRepos.slot.getAdminSlotsList.mockRejectedValue(new Error('DB connection lost'));

      await expect(getAdminSlots(mockRepos)).rejects.toThrow('Failed to load slots');
    });
  });

  describe('getSlotDetails', () => {
    const START_TIME = '2026-07-27T10:00:00.000Z';

    function slotWithBookings(bookings: {id: string; status: RawAdminSlotDetails['bookings'][number]['status']}[]) {
      return {
        id: 'slot-1',
        location: CLUB_LOCATION.ALPHA,
        start_time: START_TIME,
        end_time: '2026-07-27T11:00:00.000Z',
        max_capacity: 10,
        price: 500,
        status: SLOT_STATUS.SCHEDULED,
        workout_type_id: 'wt-1',
        workout_type: {title: 'mfr'},
        bookings: bookings.map(b => ({
          ...b,
          created_at: '2026-07-20T10:00:00.000Z',
          profiles: {id: `client-of-${b.id}`, full_name: 'Test User', email: 'user@test.com'}
        }))
      } satisfies RawAdminSlotDetails;
    }

    it('offers the admin to cancel only confirmed bookings, while the slot has not started', async () => {
      mockRepos.slot.getAdminSlotDetails.mockResolvedValue(
        slotWithBookings([
          {id: 'confirmed', status: BOOKING_STATUS.CONFIRMED},
          {id: 'cancelled', status: BOOKING_STATUS.CANCELLED}
        ])
      );

      const details = await getSlotDetails('slot-1', new Date('2026-07-27T09:59:59.999Z'), mockRepos);

      expect(details?.bookings.map(b => [b.id, b.isCancellable])).toEqual([
        ['confirmed', true],
        ['cancelled', false]
      ]);
    });

    it('offers no cancellation from the moment the slot starts', async () => {
      mockRepos.slot.getAdminSlotDetails.mockResolvedValue(
        slotWithBookings([{id: 'confirmed', status: BOOKING_STATUS.CONFIRMED}])
      );

      const details = await getSlotDetails('slot-1', new Date(START_TIME), mockRepos);

      expect(details?.bookings[0].isCancellable).toBe(false);
    });
  });
});
