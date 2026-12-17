import {
  AuthApiError,
  AuthRetryableFetchError,
  AuthSessionMissingError,
  type AuthError,
  type User
} from '@supabase/supabase-js';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {USER_ROLE, type UserRoleType} from '@/constants/roles';

import {createClient} from './server';
import {getUserProfile, requireRole, requireUser} from './session';
import type {Profile} from './types';

vi.mock('./server', () => ({createClient: vi.fn()}));

const USER = {id: 'person-id'} as User;

const READ_FAILURE = {code: '57014', message: 'canceling statement due to statement timeout'};
/** What the database answers to `.single()` when there is no row. */
const NO_ROWS = {code: 'PGRST116', message: 'Cannot coerce the result to a single JSON object'};

const getUser = vi.fn();
const readProfile = vi.fn();

function signedIn() {
  getUser.mockResolvedValue({data: {user: USER}, error: null});
}

function noUser(error: AuthError) {
  getUser.mockResolvedValue({data: {user: null}, error});
}

function withRole(role: UserRoleType): Profile {
  const profile = {id: USER.id, role} as Profile;
  readProfile.mockResolvedValue({data: profile, error: null});
  return profile;
}

/** What `redirect(path)` throws. */
const redirectTo = (path: string) => ({digest: expect.stringContaining(`;${path};`)});

beforeEach(() => {
  getUser.mockReset();
  readProfile.mockReset();

  const supabase = {
    auth: {getUser},
    from: () => ({select: () => ({eq: () => ({single: readProfile})})})
  };
  vi.mocked(createClient).mockResolvedValue(supabase as never);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

const ENDED_SESSIONS: [string, AuthError][] = [
  ['there is no session', new AuthSessionMissingError()],
  ['the token is not valid', new AuthApiError('Any text', 403, 'bad_jwt')],
  ['the account is deleted', new AuthApiError('Any text', 403, 'user_not_found')],
  ['the account is banned', new AuthApiError('Any text', 400, 'user_banned')],
  ['the session has expired', new AuthApiError('Any text', 400, 'session_expired')],
  ['the session cannot be renewed', new AuthApiError('Any text', 400, 'refresh_token_not_found')],
  ['the session was renewed elsewhere', new AuthApiError('Any text', 400, 'refresh_token_already_used')]
];

const AUTH_FAILURES: [string, AuthError][] = [
  ['Supabase is out of reach', new AuthRetryableFetchError('fetch failed', 0)],
  ['Supabase fails', new AuthApiError('Any text', 500, 'unexpected_failure')],
  ['there are too many requests', new AuthApiError('Any text', 429, 'over_request_rate_limit')]
];

describe('requireUser', () => {
  it('returns the signed-in person', async () => {
    signedIn();

    await expect(requireUser()).resolves.toBe(USER);
  });

  it.each(ENDED_SESSIONS)('leads to the sign-in page when %s', async (_, error) => {
    noUser(error);

    await expect(requireUser()).rejects.toMatchObject(redirectTo('/login'));
  });

  it.each(AUTH_FAILURES)('throws the error when %s', async (_, error) => {
    noUser(error);

    await expect(requireUser()).rejects.toBe(error);
  });
});

describe('requireRole', () => {
  it('returns the person and their profile when the role is allowed', async () => {
    signedIn();
    const profile = withRole(USER_ROLE.ADMIN);

    await expect(requireRole([USER_ROLE.CLIENT, USER_ROLE.ADMIN])).resolves.toEqual({user: USER, profile});
  });

  it.each(ENDED_SESSIONS)('leads to the sign-in page when %s', async (_, error) => {
    noUser(error);

    await expect(requireRole([USER_ROLE.CLIENT])).rejects.toMatchObject(redirectTo('/login'));
  });

  it('leads a client to the dashboard from what only an admin may open', async () => {
    signedIn();
    withRole(USER_ROLE.CLIENT);

    await expect(requireRole([USER_ROLE.ADMIN])).rejects.toMatchObject(redirectTo('/dashboard'));
  });

  it.each(AUTH_FAILURES)('throws the error when %s', async (_, error) => {
    noUser(error);

    await expect(requireRole([USER_ROLE.CLIENT])).rejects.toBe(error);
  });

  it.each([
    ['the profile cannot be read', READ_FAILURE],
    ['the person has no profile', NO_ROWS]
  ])('throws the database error when %s', async (_, error) => {
    signedIn();
    readProfile.mockResolvedValue({data: null, error});

    await expect(requireRole([USER_ROLE.CLIENT, USER_ROLE.ADMIN])).rejects.toBe(error);
  });
});

describe('getUserProfile', () => {
  it('returns the person and their profile', async () => {
    signedIn();
    const profile = withRole(USER_ROLE.ADMIN);

    await expect(getUserProfile()).resolves.toEqual({user: USER, profile});
    expect(console.error).not.toHaveBeenCalled();
  });

  it.each(ENDED_SESSIONS)('returns nobody and logs nothing when %s', async (_, error) => {
    noUser(error);

    await expect(getUserProfile()).resolves.toEqual({user: null, profile: null});
    expect(console.error).not.toHaveBeenCalled();
  });

  it.each([
    ['the profile cannot be read', READ_FAILURE],
    ['the person has no profile', NO_ROWS]
  ])('logs the failure and returns the person without a profile when %s', async (_, error) => {
    signedIn();
    readProfile.mockResolvedValue({data: null, error});

    await expect(getUserProfile()).resolves.toEqual({user: USER, profile: null});
    expect(console.error).toHaveBeenCalledExactlyOnceWith(expect.any(String), error);
  });

  it.each(AUTH_FAILURES)('logs the failure and returns nobody when %s', async (_, error) => {
    noUser(error);

    await expect(getUserProfile()).resolves.toEqual({user: null, profile: null});
    expect(console.error).toHaveBeenCalledExactlyOnceWith(expect.any(String), error);
  });

  it("lets Next.js's own errors through, so that a page that reads cookies is still rendered per request", async () => {
    const bailout = Object.assign(new Error('Dynamic server usage: cookies'), {digest: 'DYNAMIC_SERVER_USAGE'});
    vi.mocked(createClient).mockRejectedValue(bailout);

    await expect(getUserProfile()).rejects.toBe(bailout);
    expect(console.error).not.toHaveBeenCalled();
  });
});
