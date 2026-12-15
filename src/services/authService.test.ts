import {AuthApiError} from '@supabase/supabase-js';
import {beforeEach, describe, expect, it} from 'vitest';

import {createMockRepositories} from '@/repositories/mockRepositories';
import type {MockRepositoryRegistry} from '@/repositories/mockRepositories';

import {signOut} from './authService';

describe('authService', () => {
  let mockRepos: MockRepositoryRegistry;

  beforeEach(() => {
    mockRepos = createMockRepositories();
  });

  describe('signOut', () => {
    it('ends the session', async () => {
      mockRepos.auth.signOut.mockResolvedValue();

      await expect(signOut(mockRepos)).resolves.toBeUndefined();
      expect(mockRepos.auth.signOut).toHaveBeenCalledOnce();
    });

    it("lets Supabase's error through unchanged, so that its real cause is logged", async () => {
      const error = new AuthApiError('Database error', 500, 'unexpected_failure');
      mockRepos.auth.signOut.mockRejectedValue(error);

      await expect(signOut(mockRepos)).rejects.toBe(error);
    });
  });
});
