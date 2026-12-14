import {describe, it, expect, vi, beforeEach} from 'vitest';

import {BOOKING_STATUS} from '@/constants/bookingStatus';
import {CLUB_LOCATION} from '@/constants/locations';
import {SLOT_STATUS} from '@/constants/slotStatus';

import {notifyAdmin} from '@/lib/telegram/notifyAdmin';

import {createMockRepositories} from '@/repositories/mockRepositories';
import type {MockRepositoryRegistry} from '@/repositories/mockRepositories';
import type {RawScheduleSlotData} from '@/repositories/types';

import {getScheduleSlots} from './bookingService';

vi.mock('@/lib/telegram/notifyAdmin', () => ({notifyAdmin: vi.fn()}));

// Mock the date utility to return a stable date for schedule grouping
vi.mock('@/lib/utils/date', () => ({
  getNextWeekRange: vi.fn(() => ({
    startDate: new Date('2026-07-27T00:00:00Z'),
    endDate: new Date('2026-08-02T23:59:59Z')
  }))
}));

/**
 * Repository rows in shapes the generated types rule out: a join returned as an array, or a missing join as null.
 * The service still guards against them, so these tests feed them in on purpose.
 */
function asRowsOutsideGeneratedTypes<Row>(rows: unknown[]): Row[] {
  return rows as Row[];
}

describe('bookingService', () => {
  let mockRepos: MockRepositoryRegistry;

  beforeEach(() => {
    vi.mocked(notifyAdmin).mockClear();
    mockRepos = createMockRepositories();
  });

  describe('getScheduleSlots', () => {
    it('should group and map raw slots correctly, including is_full and is_booked_by_user logic', async () => {
      // Mock some raw data from the repository
      mockRepos.slot.getScheduleSlotsList.mockResolvedValue(
        asRowsOutsideGeneratedTypes<RawScheduleSlotData>([
          {
            id: 'slot-1',
            location: CLUB_LOCATION.ALPHA,
            start_time: '2026-07-27T10:00:00Z', // In Kyiv time, this is 13:00 on 2026-07-27
            end_time: '2026-07-27T11:00:00Z',
            max_capacity: 10,
            price: 500,
            status: SLOT_STATUS.SCHEDULED,
            workout_type: {title: 'Yoga'},
            bookings: [{client_id: 'user-1', status: BOOKING_STATUS.CONFIRMED}]
          },
          {
            id: 'slot-2',
            location: CLUB_LOCATION.TOP_GUN,
            start_time: '2026-07-27T12:00:00Z', // Also 2026-07-27 Kyiv time
            end_time: '2026-07-27T13:00:00Z',
            max_capacity: 1, // small capacity
            price: 600,
            status: SLOT_STATUS.SCHEDULED,
            workout_type: [{title: 'Crossfit'}], // handling array case
            bookings: [{client_id: 'user-2', status: BOOKING_STATUS.CONFIRMED}]
          }
        ])
      );

      const result = await getScheduleSlots('user-1', mockRepos);

      // We expect the slots to be grouped by Kyiv date: '2026-07-27'
      const dateKey = '2026-07-27';
      expect(result).toHaveProperty(dateKey);

      const daySlots = result[dateKey];
      expect(daySlots).toHaveLength(2);

      // Check slot-1
      const slot1 = daySlots.find(s => s.id === 'slot-1');
      expect(slot1).toBeDefined();
      expect(slot1?.workout_title_key).toBe('Yoga'); // Extracted from object
      expect(slot1?.bookings_count).toBe(1);
      expect(slot1?.is_full).toBe(false); // 1 < 10
      expect(slot1?.is_booked_by_user).toBe(true); // user-1 is booked

      // Check slot-2
      const slot2 = daySlots.find(s => s.id === 'slot-2');
      expect(slot2).toBeDefined();
      expect(slot2?.workout_title_key).toBe('Crossfit'); // Extracted from array
      expect(slot2?.bookings_count).toBe(1);
      expect(slot2?.is_full).toBe(true); // 1 >= 1 capacity
      expect(slot2?.is_booked_by_user).toBe(false); // booked by user-2, not user-1
    });

    it('should handle null/missing bookings gracefully', async () => {
      mockRepos.slot.getScheduleSlotsList.mockResolvedValue(
        asRowsOutsideGeneratedTypes<RawScheduleSlotData>([
          {
            id: 'slot-3',
            start_time: '2026-07-28T10:00:00Z',
            end_time: '2026-07-28T11:00:00Z',
            max_capacity: 5,
            price: 100,
            status: SLOT_STATUS.SCHEDULED,
            workout_type: null,
            bookings: null // Database returns null sometimes for empty arrays via Supabase joins
          }
        ])
      );

      const result = await getScheduleSlots('user-1', mockRepos);
      const dateKey = '2026-07-28';
      const slot = result[dateKey][0];

      expect(slot.workout_title_key).toBe('');
      expect(slot.bookings_count).toBe(0);
      expect(slot.is_full).toBe(false);
      expect(slot.is_booked_by_user).toBe(false);
    });
  });
});
