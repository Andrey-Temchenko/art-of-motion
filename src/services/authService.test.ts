import {AuthApiError, AuthRetryableFetchError, AuthWeakPasswordError, type User} from '@supabase/supabase-js';
import {beforeEach, describe, expect, it} from 'vitest';

import {USER_ROLE} from '@/constants/roles';

import {createMockRepositories} from '@/repositories/mockRepositories';
import type {MockRepositoryRegistry} from '@/repositories/mockRepositories';

import {
  completeSignIn,
  openResetLink,
  requestPasswordReset,
  setNewPassword,
  signIn,
  signOut,
  signUp,
  startGoogleSignIn
} from './authService';
import {DomainError} from './types';

function person(id: string): User {
  return {id, app_metadata: {}, user_metadata: {}, aud: 'authenticated', created_at: '2026-01-01T00:00:00Z'};
}

describe('authService', () => {
  let mockRepos: MockRepositoryRegistry;

  beforeEach(() => {
    mockRepos = createMockRepositories();
  });

  describe('signIn', () => {
    const credentials = {email: 'client@example.com', password: 'secret-password'};

    it.each([USER_ROLE.CLIENT, USER_ROLE.ADMIN])('returns the role of the person who signed in: %s', async role => {
      mockRepos.auth.signInWithPassword.mockResolvedValue(person('user-1'));
      mockRepos.profile.getProfileRoleById.mockImplementation(async id => {
        if (id !== 'user-1') throw new Error(`Asked for the role of ${id}`);
        return role;
      });

      await expect(signIn(credentials, mockRepos)).resolves.toBe(role);
      expect(mockRepos.auth.signInWithPassword).toHaveBeenCalledWith(credentials);
    });

    it.each([
      ['invalid_credentials', 400, 'INVALID_CREDENTIALS'],
      ['over_request_rate_limit', 429, 'RATE_LIMITED']
    ])("turns Supabase's %s into a domain error", async (supabaseCode, status, code) => {
      mockRepos.auth.signInWithPassword.mockRejectedValue(new AuthApiError('Any text', status, supabaseCode));

      const refusal = signIn(credentials, mockRepos);

      await expect(refusal).rejects.toBeInstanceOf(DomainError);
      await expect(refusal).rejects.toMatchObject({code});
    });

    it.each([
      ['a code it does not expect', new AuthApiError('Invalid login credentials', 500, 'unexpected_failure')],
      ['no code at all', new AuthApiError('Invalid login credentials', 400, undefined)],
      ['a server out of reach', new AuthRetryableFetchError('fetch failed', 0)],
      ['an error from elsewhere', Object.assign(new Error('Not from Supabase auth'), {code: 'invalid_credentials'})]
    ])('lets the error through unchanged: %s', async (_, error) => {
      mockRepos.auth.signInWithPassword.mockRejectedValue(error);

      await expect(signIn(credentials, mockRepos)).rejects.toBe(error);
    });

    it('lets a failure to read the role through unchanged', async () => {
      const error = new Error('Database is down');
      mockRepos.auth.signInWithPassword.mockResolvedValue(person('user-1'));
      mockRepos.profile.getProfileRoleById.mockRejectedValue(error);

      await expect(signIn(credentials, mockRepos)).rejects.toBe(error);
    });
  });

  describe('signUp', () => {
    const registration = {fullName: 'New Client', email: 'new@example.com', password: 'secret-password'};

    it('registers the person and returns their role', async () => {
      mockRepos.auth.signUp.mockResolvedValue(person('user-2'));
      mockRepos.profile.getProfileRoleById.mockResolvedValue(USER_ROLE.CLIENT);

      await expect(signUp(registration, mockRepos)).resolves.toBe(USER_ROLE.CLIENT);
      expect(mockRepos.auth.signUp).toHaveBeenCalledWith(registration);
      expect(mockRepos.profile.getProfileRoleById).toHaveBeenCalledWith('user-2');
    });

    it.each([
      ['user_already_exists', new AuthApiError('Any text', 422, 'user_already_exists'), 'EMAIL_TAKEN'],
      ['email_exists', new AuthApiError('Any text', 422, 'email_exists'), 'EMAIL_TAKEN'],
      ['weak_password', new AuthWeakPasswordError('Any text', 422, ['length']), 'WEAK_PASSWORD'],
      ['over_request_rate_limit', new AuthApiError('Any text', 429, 'over_request_rate_limit'), 'RATE_LIMITED'],
      ['over_email_send_rate_limit', new AuthApiError('Any text', 429, 'over_email_send_rate_limit'), 'RATE_LIMITED']
    ])("turns Supabase's %s into a domain error", async (_, error, code) => {
      mockRepos.auth.signUp.mockRejectedValue(error);

      const refusal = signUp(registration, mockRepos);

      await expect(refusal).rejects.toBeInstanceOf(DomainError);
      await expect(refusal).rejects.toMatchObject({code});
    });

    it('lets any other error through unchanged', async () => {
      const error = new AuthApiError('User already registered', 422, 'signup_disabled');
      mockRepos.auth.signUp.mockRejectedValue(error);

      await expect(signUp(registration, mockRepos)).rejects.toBe(error);
    });
  });

  describe('startGoogleSignIn', () => {
    const callbackUrl = 'https://site.example/api/auth/callback?next=%2Fru';

    it("returns Google's address, which leads back to the callback", async () => {
      mockRepos.auth.getGoogleSignInUrl.mockImplementation(
        async returnTo => `https://google.example/?back=${returnTo}`
      );

      await expect(startGoogleSignIn(callbackUrl, mockRepos)).resolves.toBe(
        `https://google.example/?back=${callbackUrl}`
      );
    });

    it("lets Supabase's error through unchanged, so that its real cause is logged", async () => {
      const error = new AuthApiError('Any text', 500, 'unexpected_failure');
      mockRepos.auth.getGoogleSignInUrl.mockRejectedValue(error);

      await expect(startGoogleSignIn(callbackUrl, mockRepos)).rejects.toBe(error);
    });
  });

  describe('completeSignIn', () => {
    it.each([USER_ROLE.CLIENT, USER_ROLE.ADMIN])(
      'returns the role of the person the code belongs to: %s',
      async role => {
        mockRepos.auth.exchangeCode.mockImplementation(async code => person(`owner-of-${code}`));
        mockRepos.profile.getProfileRoleById.mockImplementation(async id => {
          if (id !== 'owner-of-code-1') throw new Error(`Asked for the role of ${id}`);
          return role;
        });

        await expect(completeSignIn('code-1', mockRepos)).resolves.toBe(role);
      }
    );

    it('lets the refusal of a code through unchanged, and asks for no role', async () => {
      const error = new AuthApiError('Any text', 404, 'flow_state_not_found');
      mockRepos.auth.exchangeCode.mockRejectedValue(error);

      await expect(completeSignIn('code-1', mockRepos)).rejects.toBe(error);
      expect(mockRepos.profile.getProfileRoleById).not.toHaveBeenCalled();
    });
  });

  describe('openResetLink', () => {
    it('opens the session, also while roles cannot be read', async () => {
      mockRepos.auth.exchangeCode.mockResolvedValue(person('user-1'));
      mockRepos.profile.getProfileRoleById.mockRejectedValue(new Error('Database is down'));

      await expect(openResetLink('code-1', mockRepos)).resolves.toBeUndefined();
      expect(mockRepos.auth.exchangeCode).toHaveBeenCalledExactlyOnceWith('code-1');
    });

    it('lets the refusal of a code through unchanged', async () => {
      const error = new AuthApiError('Any text', 404, 'flow_state_not_found');
      mockRepos.auth.exchangeCode.mockRejectedValue(error);

      await expect(openResetLink('code-1', mockRepos)).rejects.toBe(error);
    });
  });

  describe('requestPasswordReset', () => {
    const email = 'client@example.com';
    const callbackUrl = 'https://site.example/api/auth/callback?next=%2Freset-password%2Fupdate';

    it('asks for an email whose link leads to the callback', async () => {
      mockRepos.auth.sendPasswordResetEmail.mockResolvedValue();

      await expect(requestPasswordReset(email, callbackUrl, mockRepos)).resolves.toBeUndefined();
      expect(mockRepos.auth.sendPasswordResetEmail).toHaveBeenCalledExactlyOnceWith(email, callbackUrl);
    });

    it.each(['over_email_send_rate_limit', 'over_request_rate_limit'])(
      "turns Supabase's %s into a domain error",
      async supabaseCode => {
        mockRepos.auth.sendPasswordResetEmail.mockRejectedValue(new AuthApiError('Any text', 429, supabaseCode));

        const refusal = requestPasswordReset(email, callbackUrl, mockRepos);

        await expect(refusal).rejects.toBeInstanceOf(DomainError);
        await expect(refusal).rejects.toMatchObject({code: 'RATE_LIMITED'});
      }
    );

    it('lets any other error through unchanged', async () => {
      const error = new AuthApiError('Email rate limit exceeded', 500, 'unexpected_failure');
      mockRepos.auth.sendPasswordResetEmail.mockRejectedValue(error);

      await expect(requestPasswordReset(email, callbackUrl, mockRepos)).rejects.toBe(error);
    });
  });

  describe('setNewPassword', () => {
    it('sets the password', async () => {
      mockRepos.auth.updatePassword.mockResolvedValue();

      await expect(setNewPassword('new-password', mockRepos)).resolves.toBeUndefined();
      expect(mockRepos.auth.updatePassword).toHaveBeenCalledExactlyOnceWith('new-password');
    });

    it.each([
      ['same_password', new AuthApiError('Any text', 422, 'same_password'), 'SAME_PASSWORD'],
      ['weak_password', new AuthWeakPasswordError('Any text', 422, ['length']), 'WEAK_PASSWORD']
    ])("turns Supabase's %s into a domain error", async (_, error, code) => {
      mockRepos.auth.updatePassword.mockRejectedValue(error);

      const refusal = setNewPassword('new-password', mockRepos);

      await expect(refusal).rejects.toBeInstanceOf(DomainError);
      await expect(refusal).rejects.toMatchObject({code});
    });

    it('lets any other error through unchanged', async () => {
      const error = new AuthApiError('New password should be different', 500, 'unexpected_failure');
      mockRepos.auth.updatePassword.mockRejectedValue(error);

      await expect(setNewPassword('new-password', mockRepos)).rejects.toBe(error);
    });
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
