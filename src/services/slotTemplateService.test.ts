import {describe, it, expect, beforeEach} from 'vitest';

import {DAY_OF_WEEK} from '@/constants/dayOfWeek';
import {CLUB_LOCATION} from '@/constants/locations';

import {createMockRepositories} from '@/repositories/mockRepositories';
import type {MockRepositoryRegistry} from '@/repositories/mockRepositories';

import {
  getAllSlotTemplates,
  createSlotTemplate,
  updateSlotTemplate,
  toggleSlotTemplateActive,
  deleteSlotTemplate
} from './slotTemplateService';

// Only failures of the database. The rules are tested in supabase/tests/adminSlotTemplates.test.ts.
describe('slotTemplateService', () => {
  const validData = {
    workout_type_id: 'wt-1',
    location: CLUB_LOCATION.ALPHA,
    day_of_week: DAY_OF_WEEK.MONDAY,
    start_time_local: '10:00',
    duration_minutes: 60,
    max_capacity: 10,
    price: 500,
    cancellation_deadline_hours: 12,
    recurrence_start_date: '2026-07-27',
    recurrence_end_date: null
  };

  let mockRepos: MockRepositoryRegistry;

  beforeEach(() => {
    mockRepos = createMockRepositories();
  });

  describe('getAllSlotTemplates', () => {
    it('should throw an Error if repo fails', async () => {
      mockRepos.slotTemplate.getAllSlotTemplates.mockRejectedValue(new Error('DB Error'));

      await expect(getAllSlotTemplates(mockRepos)).rejects.toThrow('Failed to load slot templates');
    });
  });

  describe('createSlotTemplate', () => {
    it('lets the database error through unwrapped if insert fails', async () => {
      const databaseError = new Error('Insert error');
      mockRepos.slotTemplate.insertSlotTemplate.mockRejectedValue(databaseError);

      await expect(createSlotTemplate(validData, mockRepos)).rejects.toBe(databaseError);
    });
  });

  describe('updateSlotTemplate', () => {
    it('lets the database error through unwrapped if update fails', async () => {
      const databaseError = new Error('Update error');
      mockRepos.slotTemplate.updateSlotTemplate.mockRejectedValue(databaseError);

      await expect(updateSlotTemplate('t-1', validData, mockRepos)).rejects.toBe(databaseError);
    });
  });

  describe('toggleSlotTemplateActive', () => {
    it('lets the database error through unwrapped if toggle fails', async () => {
      const databaseError = new Error('Toggle error');
      mockRepos.slotTemplate.toggleSlotTemplateActive.mockRejectedValue(databaseError);

      await expect(toggleSlotTemplateActive('t-1', mockRepos)).rejects.toBe(databaseError);
    });
  });

  describe('deleteSlotTemplate', () => {
    it('lets the database error through unwrapped if delete fails', async () => {
      const databaseError = new Error('Delete error');
      mockRepos.slotTemplate.deleteSlotTemplate.mockRejectedValue(databaseError);

      await expect(deleteSlotTemplate('t-1', mockRepos)).rejects.toBe(databaseError);
    });
  });
});
