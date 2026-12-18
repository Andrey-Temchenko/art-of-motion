import {describe, it, expect} from 'vitest';

import {createMockRepositories} from '@/repositories/mockRepositories';

import {getWorkoutTypes} from './workoutTypeService';

// Only a failure of the database. Who reads the workout types is tested in supabase/tests/workoutTypes.test.ts.
describe('workoutTypeService', () => {
  describe('getWorkoutTypes', () => {
    it('should throw Error if repo fails', async () => {
      const mockRepos = createMockRepositories();
      mockRepos.workoutType.getAllWorkoutTypes.mockRejectedValue(new Error('DB Error'));

      await expect(getWorkoutTypes(mockRepos)).rejects.toThrow('Failed to get workout types: DB Error');
    });
  });
});
