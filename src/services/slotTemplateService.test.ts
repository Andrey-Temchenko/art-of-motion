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

describe('slotTemplateService', () => {
  let mockRepos: MockRepositoryRegistry;

  beforeEach(() => {
    mockRepos = createMockRepositories();
  });

  describe('getAllSlotTemplates', () => {
    it('should map and return all templates successfully', async () => {
      const rawData = [
        {
          id: 't-1',
          workout_type_id: 'wt-1',
          workout_type: {title: 'Boxing'},
          location: CLUB_LOCATION.ALPHA,
          day_of_week: DAY_OF_WEEK.MONDAY,
          start_time_local: '10:00',
          duration_minutes: 60,
          max_capacity: 10,
          price: 500,
          cancellation_deadline_hours: 12,
          is_active: true,
          recurrence_start_date: '2026-07-27',
          recurrence_end_date: null,
          created_at: '2026-07-01T00:00:00Z'
        }
      ];
      mockRepos.slotTemplate.getAllSlotTemplates.mockResolvedValue(rawData);

      const result = await getAllSlotTemplates(mockRepos);

      expect(mockRepos.slotTemplate.getAllSlotTemplates).toHaveBeenCalled();
      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({
        id: 't-1',
        workout_type_id: 'wt-1',
        workout_title_key: 'Boxing',
        location: CLUB_LOCATION.ALPHA,
        day_of_week: DAY_OF_WEEK.MONDAY,
        start_time_local: '10:00',
        duration_minutes: 60,
        max_capacity: 10,
        price: 500,
        cancellation_deadline_hours: 12,
        is_active: true,
        recurrence_start_date: '2026-07-27',
        recurrence_end_date: null
      });
    });

    it('should throw an Error if repo fails', async () => {
      mockRepos.slotTemplate.getAllSlotTemplates.mockRejectedValue(new Error('DB Error'));

      await expect(getAllSlotTemplates(mockRepos)).rejects.toThrow('Failed to load slot templates');
    });
  });

  describe('createSlotTemplate', () => {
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

    it('should create template successfully', async () => {
      mockRepos.slotTemplate.insertSlotTemplate.mockResolvedValue();

      await expect(createSlotTemplate(validData, mockRepos)).resolves.toBeUndefined();
      expect(mockRepos.slotTemplate.insertSlotTemplate).toHaveBeenCalledWith({
        ...validData,
        is_active: true
      });
    });

    it('lets the database error through unwrapped if insert fails', async () => {
      const databaseError = new Error('Insert error');
      mockRepos.slotTemplate.insertSlotTemplate.mockRejectedValue(databaseError);

      await expect(createSlotTemplate(validData, mockRepos)).rejects.toBe(databaseError);
    });
  });

  describe('updateSlotTemplate', () => {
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

    it('should update template successfully', async () => {
      mockRepos.slotTemplate.updateSlotTemplate.mockResolvedValue();

      await expect(updateSlotTemplate('t-1', validData, mockRepos)).resolves.toBeUndefined();
      expect(mockRepos.slotTemplate.updateSlotTemplate).toHaveBeenCalledWith('t-1', validData);
    });

    it('lets the database error through unwrapped if update fails', async () => {
      const databaseError = new Error('Update error');
      mockRepos.slotTemplate.updateSlotTemplate.mockRejectedValue(databaseError);

      await expect(updateSlotTemplate('t-1', validData, mockRepos)).rejects.toBe(databaseError);
    });
  });

  describe('toggleSlotTemplateActive', () => {
    it('should toggle template state successfully', async () => {
      mockRepos.slotTemplate.toggleSlotTemplateActive.mockResolvedValue(true);

      const result = await toggleSlotTemplateActive('t-1', mockRepos);

      expect(mockRepos.slotTemplate.toggleSlotTemplateActive).toHaveBeenCalledWith('t-1');
      expect(result).toBe(true);
    });

    it('lets the database error through unwrapped if toggle fails', async () => {
      const databaseError = new Error('Toggle error');
      mockRepos.slotTemplate.toggleSlotTemplateActive.mockRejectedValue(databaseError);

      await expect(toggleSlotTemplateActive('t-1', mockRepos)).rejects.toBe(databaseError);
    });
  });

  describe('deleteSlotTemplate', () => {
    it('should delete template successfully', async () => {
      mockRepos.slotTemplate.deleteSlotTemplate.mockResolvedValue();

      await expect(deleteSlotTemplate('t-1', mockRepos)).resolves.toBeUndefined();
      expect(mockRepos.slotTemplate.deleteSlotTemplate).toHaveBeenCalledWith('t-1');
    });

    it('lets the database error through unwrapped if delete fails', async () => {
      const databaseError = new Error('Delete error');
      mockRepos.slotTemplate.deleteSlotTemplate.mockRejectedValue(databaseError);

      await expect(deleteSlotTemplate('t-1', mockRepos)).rejects.toBe(databaseError);
    });
  });
});
