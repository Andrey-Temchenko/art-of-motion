import {redirect, unstable_rethrow} from 'next/navigation';
import {cache} from 'react';

import {isAuthError, isAuthSessionMissingError, type User} from '@supabase/supabase-js';

import {ROUTES} from '@/config/navigation';

import {getRepositories} from '@/repositories';

import {createClient} from './server';
import type {UserRole, Profile} from './types';

/** Supabase's error codes that mean the session has ended. Any other error is a failure to find out. */
const ENDED_SESSION_CODES: ReadonlySet<string> = new Set([
  'bad_jwt',
  'user_not_found',
  'user_banned',
  'session_expired',
  'refresh_token_not_found',
  'refresh_token_already_used'
]);

const isEndedSession = (error: unknown): boolean =>
  isAuthSessionMissingError(error) || (isAuthError(error) && ENDED_SESSION_CODES.has(error.code ?? ''));

// `cache` shares one answer, a failure included, between the layout and the page of one render. The next render
// asks again, and outside a render (in an action) nothing is remembered.

/** The signed-in person, or null when there is no session. Throws when Supabase could not tell. */
const getSessionUser = cache(async (): Promise<User | null> => {
  const supabase = await createClient();
  const {
    data: {user},
    error
  } = await supabase.auth.getUser();

  if (error && !isEndedSession(error)) throw error;
  return user;
});

const getProfile = cache((userId: string): Promise<Profile> => getRepositories().profile.getProfileById(userId));

/**
 * Returns the signed-in person or redirects to the sign-in page. A failure to find out throws.
 */
export async function requireUser(): Promise<User> {
  const user = await getSessionUser();
  if (!user) redirect(ROUTES.AUTH.LOGIN);

  return user;
}

/**
 * Returns the person and their profile without redirecting, for pages that are open to everyone. It does not
 * fail either: it logs what it could not read and returns null for it.
 */
export async function getUserProfile(): Promise<{user: User | null; profile: Profile | null}> {
  let user: User | null = null;
  try {
    user = await getSessionUser();
    return {user, profile: user && (await getProfile(user.id))};
  } catch (error) {
    // Reading cookies while Next.js prerenders a page throws its own error, which must reach Next.js.
    unstable_rethrow(error);
    console.error('A public page could not read who is signed in:', error);
    return {user, profile: null};
  }
}

/**
 * Returns the signed-in person when their role is one of the allowed. Without a session it redirects to the
 * sign-in page, with another role to the dashboard. Any other failure, a missing profile included, throws.
 */
export async function requireRole(allowedRoles: UserRole[]): Promise<{user: User; profile: Profile}> {
  const user = await requireUser();
  const profile = await getProfile(user.id);

  if (!allowedRoles.includes(profile.role)) redirect(ROUTES.DASHBOARD.ROOT);

  return {user, profile};
}
