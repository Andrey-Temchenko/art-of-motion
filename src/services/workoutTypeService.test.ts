import {describe, it, expect, beforeEach} from 'vitest';

import {createMockRepositories} from '@/repositories/mockRepositories';
import type {MockRepositoryRegistry} from '@/repositories/mockRepositories';

import {getWorkoutTypes} from './workoutTypeService';

describe('workoutTypeService', () => {
  let mockRepos: MockRepositoryRegistry;

  beforeEach(() => {
    mockRepos = createMockRepositories();
  });

  describe('getWorkoutTypes', () => {
    it('should return workout types from repo', async () => {
      const mockTypes = [
        {
          id: 'wt-1',
          title: 'Boxing',
          description: null,
          duration_minutes: 60,
          default_price: 500,
          image_url: null,
          created_at: '2026-07-01T00:00:00Z'
        }
      ];
      mockRepos.workoutType.getAllWorkoutTypes.mockResolvedValue(mockTypes);

      const result = await getWorkoutTypes(mockRepos);
      expect(result).toEqual(mockTypes);
      expect(mockRepos.workoutType.getAllWorkoutTypes).toHaveBeenCalled();
    });

    it('should throw Error if repo fails', async () => {
      mockRepos.workoutType.getAllWorkoutTypes.mockRejectedValue(new Error('DB Error'));

      await expect(getWorkoutTypes(mockRepos)).rejects.toThrow('Failed to get workout types: DB Error');
    });
  });
});
