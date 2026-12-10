import {describe, it, expect, vi, beforeEach} from 'vitest';

import {BOOKING_STATUS} from '@/constants/bookingStatus';

import {insertBooking, updateBookingStatus, getClientBookingsList} from './bookingRepository';

// Mock the Supabase server client
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn()
}));

import {createClient} from '@/lib/supabase/server';

describe('bookingRepository', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let mockSupabase: any;

  beforeEach(() => {
    // Setup chainable mock methods
    mockSupabase = {
      from: vi.fn(() => mockSupabase),
      insert: vi.fn(() => mockSupabase),
      upsert: vi.fn(() => mockSupabase),
      update: vi.fn(() => mockSupabase),
      eq: vi.fn(() => mockSupabase),
      select: vi.fn(() => mockSupabase),
      single: vi.fn(() => mockSupabase),
      maybeSingle: vi.fn(() => mockSupabase)
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (createClient as any).mockResolvedValue(mockSupabase);
  });

  describe('insertBooking', () => {
    it('should upsert booking successfully', async () => {
      const mockData = {id: 'b-1'};
      mockSupabase.single.mockResolvedValue({data: mockData, error: null});

      const result = await insertBooking('slot-1', 'client-1');
      expect(result).toEqual(mockData);
      expect(mockSupabase.from).toHaveBeenCalledWith('bookings');
      expect(mockSupabase.upsert).toHaveBeenCalledWith(
        {
          slot_id: 'slot-1',
          client_id: 'client-1',
          status: BOOKING_STATUS.CONFIRMED,
          created_at: expect.any(String)
        },
        {onConflict: 'slot_id,client_id'}
      );
    });

    it('should throw raw error if upsert fails', async () => {
      const dbError = new Error('DB Error');
      mockSupabase.single.mockResolvedValue({error: dbError});

      await expect(insertBooking('slot-1', 'client-1')).rejects.toThrow('DB Error');
    });
  });

  describe('updateBookingStatus', () => {
    it('should update booking status successfully', async () => {
      const mockData = {id: 'b-1'};
      mockSupabase.maybeSingle.mockResolvedValue({data: mockData, error: null});

      const result = await updateBookingStatus('b-1', 'u-1', BOOKING_STATUS.CANCELLED);
      expect(result).toEqual(mockData);
      expect(mockSupabase.from).toHaveBeenCalledWith('bookings');
      expect(mockSupabase.update).toHaveBeenCalledWith({status: BOOKING_STATUS.CANCELLED});

      // We expect eq to have been called twice in a chain: .eq('id', bookingId).eq('client_id', userId)
      expect(mockSupabase.eq).toHaveBeenCalledWith('id', 'b-1');
      expect(mockSupabase.eq).toHaveBeenCalledWith('client_id', 'u-1');
    });

    it('should return null when no row was updated', async () => {
      mockSupabase.maybeSingle.mockResolvedValue({data: null, error: null});

      await expect(updateBookingStatus('b-1', 'u-1', BOOKING_STATUS.CANCELLED)).resolves.toBeNull();
    });

    it('should throw raw error if update fails', async () => {
      const dbError = new Error('Update Error');
      mockSupabase.maybeSingle.mockResolvedValue({error: dbError});

      await expect(updateBookingStatus('b-1', 'u-1', BOOKING_STATUS.CANCELLED)).rejects.toThrow('Update Error');
    });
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
