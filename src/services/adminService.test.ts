import {describe, it, expect, beforeEach} from 'vitest';

import {createMockRepositories} from '@/repositories/mockRepositories';
import type {MockRepositoryRegistry} from '@/repositories/mockRepositories';
import type {RawDashboardStats, RawAdminClientData} from '@/repositories/types';

import {getAdminDashboardStats, getAdminClientsList} from './adminService';

describe('adminService', () => {
  let mockRepos: MockRepositoryRegistry;

  beforeEach(() => {
    mockRepos = createMockRepositories();
  });

  describe('getAdminDashboardStats', () => {
    it('should handle null/undefined values correctly', async () => {
      const rawStats: RawDashboardStats = {
        kpis: {
          total_clients: null,
          active_bookings: null,
          upcoming_slots: null,
          revenue_estimate: null
        },
        volume: [{week_start: null, bookings_count: null}],
        popularity: [{title: null, bookings_count: null}]
      };

      mockRepos.admin.getAdminDashboardStats.mockResolvedValue(rawStats);

      const result = await getAdminDashboardStats(mockRepos);

      expect(result).toEqual({
        totalUsers: 0,
        activeBookings: 0,
        upcomingSlots: 0,
        revenueEstimate: 0,
        bookingsByDay: [{date: '', count: 0}],
        workoutTypePopularity: [{name: 'Unknown', value: 0}]
      });
    });

    it('should throw an error if repo fails', async () => {
      mockRepos.admin.getAdminDashboardStats.mockRejectedValue(new Error('Repo failed'));
      await expect(getAdminDashboardStats(mockRepos)).rejects.toThrow(
        'Failed to load admin dashboard stats: Repo failed'
      );
    });
  });

  describe('getAdminClientsList', () => {
    it('should handle missing data with defaults', async () => {
      const rawClients: RawAdminClientData[] = [
        {
          client_id: null,
          full_name: null,
          email: null,
          phone: null,
          total_bookings: null,
          sessions_attended: null,
          upcoming_bookings: null,
          cancelled_bookings: null,
          last_booking_at: null
        }
      ];

      mockRepos.admin.getAdminClientsList.mockResolvedValue(rawClients);

      const result = await getAdminClientsList(mockRepos);

      expect(result[0]).toEqual({
        id: '',
        fullName: '',
        email: null,
        phone: null,
        totalBookings: 0,
        sessionsAttended: 0,
        upcomingBookings: 0,
        cancelledBookings: 0,
        lastBookingAt: null
      });
    });

    it('should throw an error if repo fails', async () => {
      mockRepos.admin.getAdminClientsList.mockRejectedValue(new Error('Network issue'));
      await expect(getAdminClientsList(mockRepos)).rejects.toThrow('Failed to fetch admin clients: Network issue');
    });
  });
});
