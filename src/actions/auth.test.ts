import {headers} from 'next/headers';
import {redirect} from 'next/navigation';

import type {User} from '@supabase/supabase-js';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {USER_ROLE, type UserRoleType} from '@/constants/roles';

import {requireRole} from '@/lib/supabase/session';
import type {Profile} from '@/lib/supabase/types';

import {requestPasswordReset, setNewPassword, startGoogleSignIn} from '@/services/authService';
import {DomainError} from '@/services/types';

import {requestPasswordResetAction, setNewPasswordAction, signInWithGoogleAction} from './auth';

vi.mock('next/headers', () => ({headers: vi.fn()}));
vi.mock('@/lib/supabase/session', () => ({requireRole: vi.fn()}));
vi.mock('@/services/authService', () => ({
  requestPasswordReset: vi.fn(),
  setNewPassword: vi.fn(),
  signIn: vi.fn(),
  signUp: vi.fn(),
  signOut: vi.fn(),
  startGoogleSignIn: vi.fn()
}));

const GOOGLE_URL = 'https://project.supabase.example/auth/v1/authorize?provider=google';

function requestWith(values: Record<string, string>) {
  // `headers()` answers with Next.js's read-only headers, which are standard `Headers` for reading.
  vi.mocked(headers).mockResolvedValue(new Headers(values) as Awaited<ReturnType<typeof headers>>);
}

/** The address Google was asked to return to. */
function callbackUrl(): URL {
  return new URL(vi.mocked(startGoogleSignIn).mock.calls[0][0]);
}

describe('signInWithGoogleAction', () => {
  beforeEach(() => {
    vi.mocked(startGoogleSignIn).mockReset().mockResolvedValue(GOOGLE_URL);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    requestWith({origin: 'https://preview.example'});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("redirects to Google's address", async () => {
    await expect(signInWithGoogleAction({requestedAddress: '/ru'})).rejects.toMatchObject({
      digest: expect.stringContaining(GOOGLE_URL)
    });
  });

  it('asks Google to return to the callback of the site the person is on, with the requested address whole', async () => {
    const requestedAddress = '/ru/dashboard/schedule?week=2&club=alpha';

    await expect(signInWithGoogleAction({requestedAddress})).rejects.toThrow('NEXT_REDIRECT');

    expect(callbackUrl().origin).toBe('https://preview.example');
    expect(callbackUrl().pathname).toBe('/api/auth/callback');
    expect([...callbackUrl().searchParams]).toEqual([['next', requestedAddress]]);
  });

  it('takes nothing from the page the request came from', async () => {
    requestWith({origin: 'https://preview.example', referer: 'https://preview.example/en/login'});

    await expect(signInWithGoogleAction({requestedAddress: '/ru'})).rejects.toThrow('NEXT_REDIRECT');

    expect([...callbackUrl().searchParams]).toEqual([['next', '/ru']]);
  });

  it('answers UNEXPECTED when the sign-in cannot start, and logs the cause', async () => {
    const cause = new Error('Supabase is down');
    vi.mocked(startGoogleSignIn).mockRejectedValue(cause);

    await expect(signInWithGoogleAction({requestedAddress: '/ru'})).resolves.toEqual({
      success: false,
      error: 'UNEXPECTED'
    });
    expect(console.error).toHaveBeenCalledWith(expect.any(String), cause);
  });
});

describe('requestPasswordResetAction', () => {
  beforeEach(() => {
    vi.mocked(requestPasswordReset).mockReset().mockResolvedValue();
    vi.mocked(requireRole).mockReset();
    requestWith({origin: 'https://preview.example'});
  });

  it('asks for a link that leads to the new password page through the callback, without a session', async () => {
    await expect(requestPasswordResetAction({email: 'client@example.com'})).resolves.toEqual({
      success: true,
      data: undefined
    });

    const [email, address] = vi.mocked(requestPasswordReset).mock.calls[0];
    expect(email).toBe('client@example.com');
    expect(address).toBe('https://preview.example/api/auth/callback?next=%2Freset-password%2Fupdate');
    expect(requireRole).not.toHaveBeenCalled();
  });

  it('answers RATE_LIMITED to too many requests', async () => {
    vi.mocked(requestPasswordReset).mockRejectedValue(new DomainError('RATE_LIMITED', 'For logs'));

    await expect(requestPasswordResetAction({email: 'client@example.com'})).resolves.toEqual({
      success: false,
      error: 'RATE_LIMITED'
    });
  });

  it('answers VALIDATION to something that is not an email, and sends nothing', async () => {
    await expect(requestPasswordResetAction({email: 'client'})).resolves.toEqual({
      success: false,
      error: 'VALIDATION'
    });
    expect(requestPasswordReset).not.toHaveBeenCalled();
  });
});

describe('setNewPasswordAction', () => {
  const newPassword = {password: 'new-password', confirmPassword: 'new-password'};

  function signedInAs(role: UserRoleType) {
    const user = {id: 'person-id'} as User;
    vi.mocked(requireRole).mockResolvedValue({user, profile: {id: user.id, role} as Profile});
  }

  beforeEach(() => {
    vi.mocked(setNewPassword).mockReset().mockResolvedValue();
    vi.mocked(requireRole).mockReset();
    signedInAs(USER_ROLE.CLIENT);
  });

  it.each([USER_ROLE.CLIENT, USER_ROLE.ADMIN])('sets the password and answers the role: %s', async role => {
    signedInAs(role);

    await expect(setNewPasswordAction(newPassword)).resolves.toEqual({success: true, data: role});
    expect(setNewPassword).toHaveBeenCalledExactlyOnceWith('new-password');
  });

  it('leads to the sign-in page without a session, and sets nothing', async () => {
    vi.mocked(requireRole).mockImplementation(async () => redirect('/login'));

    await expect(setNewPasswordAction(newPassword)).rejects.toMatchObject({
      digest: expect.stringContaining(';/login;')
    });
    expect(setNewPassword).not.toHaveBeenCalled();
  });

  it.each(['SAME_PASSWORD', 'WEAK_PASSWORD'] as const)('answers %s as a failure', async code => {
    vi.mocked(setNewPassword).mockRejectedValue(new DomainError(code, 'For logs'));

    await expect(setNewPasswordAction(newPassword)).resolves.toEqual({success: false, error: code});
  });

  it('answers VALIDATION when the two passwords differ, and sets nothing', async () => {
    await expect(setNewPasswordAction({...newPassword, confirmPassword: 'other-password'})).resolves.toEqual({
      success: false,
      error: 'VALIDATION'
    });
    expect(setNewPassword).not.toHaveBeenCalled();
  });
});
