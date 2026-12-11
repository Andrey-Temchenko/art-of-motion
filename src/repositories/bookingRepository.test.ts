import {describe, it, expect, vi, beforeEach} from 'vitest';
import type {Mock} from 'vitest';

import {BOOKING_STATUS} from '@/constants/bookingStatus';

import {getClientBookingsList} from './bookingRepository';

// Mock the Supabase server client
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn()
}));

import {createClient} from '@/lib/supabase/server';

describe('bookingRepository', () => {
  let mockSupabase: Record<string, Mock>;

  beforeEach(() => {
    // Setup chainable mock methods
    mockSupabase = {
      from: vi.fn(() => mockSupabase),
      insert: vi.fn(() => mockSupabase),
      eq: vi.fn(() => mockSupabase),
      select: vi.fn(() => mockSupabase),
      single: vi.fn(() => mockSupabase)
    };
    vi.mocked(createClient, {partial: true}).mockResolvedValue(mockSupabase);
  });

  describe('getClientBookingsList', () => {
    it('should return bookings array on success', async () => {
      const mockData = [{id: 'b-1', status: BOOKING_STATUS.CONFIRMED}];
      mockSupabase.eq.mockResolvedValue({data: mockData, error: null});

      const result = await getClientBookingsList('u-1');

      expect(mockSupabase.from).toHaveBeenCalledWith('bookings');
      expect(mockSupabase.select).toHaveBeenCalled(); // Should contain the complex query string
      expect(mockSupabase.eq).toHaveBeenCalledWith('client_id', 'u-1');
      expect(result).toEqual(mockData);
    });

    it('should return empty array if data is null', async () => {
      mockSupabase.eq.mockResolvedValue({data: null, error: null});

      const result = await getClientBookingsList('u-1');
      expect(result).toEqual([]);
    });

    it('should throw raw error if select fails', async () => {
      const dbError = new Error('Select Error');
      mockSupabase.eq.mockResolvedValue({data: null, error: dbError});

      await expect(getClientBookingsList('u-1')).rejects.toThrow('Select Error');
    });
  });
});
