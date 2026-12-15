import {isAuthError} from '@supabase/supabase-js';

import type {UserRoleType} from '@/constants/roles';

import {getRepositories} from '@/repositories';
import type {EmailCredentials, RegistrationData} from '@/repositories/types';

import {DomainError, type DomainErrorCode} from './types';

/** Supabase's error codes that are expected refusals. Its message texts may change, so they are not used. */
const DOMAIN_ERROR_CODES = new Map<string, DomainErrorCode>([
  ['invalid_credentials', 'INVALID_CREDENTIALS'],
  ['user_already_exists', 'EMAIL_TAKEN'],
  ['email_exists', 'EMAIL_TAKEN'],
  ['weak_password', 'WEAK_PASSWORD'],
  ['over_request_rate_limit', 'RATE_LIMITED'],
  ['over_email_send_rate_limit', 'RATE_LIMITED']
]);

/** Turns an expected refusal of Supabase into a domain error; any other error stays as it is. */
function toDomainError(error: unknown): unknown {
  const code = isAuthError(error) && error.code ? DOMAIN_ERROR_CODES.get(error.code) : undefined;
  return code ? new DomainError(code, `Supabase refused: ${error}`) : error;
}

/** Signs the person in with an email and returns their role. */
export async function signIn(credentials: EmailCredentials, repos = getRepositories()): Promise<UserRoleType> {
  const user = await repos.auth.signInWithPassword(credentials).catch(error => {
    throw toDomainError(error);
  });
  return repos.profile.getProfileRoleById(user.id);
}

/** Registers a person, which also signs them in, and returns their role. */
export async function signUp(registration: RegistrationData, repos = getRepositories()): Promise<UserRoleType> {
  const user = await repos.auth.signUp(registration).catch(error => {
    throw toDomainError(error);
  });
  return repos.profile.getProfileRoleById(user.id);
}

/** Returns Google's address, where the person signs in. From there they come back to the auth callback. */
export async function startGoogleSignIn(callbackUrl: string, repos = getRepositories()): Promise<string> {
  return repos.auth.getGoogleSignInUrl(callbackUrl);
}

/** Opens the session for the code that Google or a reset link brought back, and returns the person's role. */
export async function completeSignIn(code: string, repos = getRepositories()): Promise<UserRoleType> {
  const user = await repos.auth.exchangeCode(code);
  return repos.profile.getProfileRoleById(user.id);
}

/**
 * Signs the person out on this device only. Having no session is not an error (the proxy has already
 * removed an expired one). Any failure throws, and the session on this device may still be gone.
 */
export async function signOut(repos = getRepositories()): Promise<void> {
  await repos.auth.signOut();
}
