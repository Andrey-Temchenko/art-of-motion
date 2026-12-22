import {isAuthError} from '@supabase/supabase-js';

import type {UserRoleType} from '@/constants/roles';

import {getRepositories} from '@/repositories';
import type {EmailCredentials, RegistrationData} from '@/repositories/types';

import {DomainError, type DomainErrorCode, type ResetLinkKey} from './types';

/** Supabase's error codes that are expected refusals. Its message texts may change, so they are not used. */
const DOMAIN_ERROR_CODES = new Map<string, DomainErrorCode>([
  ['invalid_credentials', 'INVALID_CREDENTIALS'],
  ['user_already_exists', 'EMAIL_TAKEN'],
  ['email_exists', 'EMAIL_TAKEN'],
  ['weak_password', 'WEAK_PASSWORD'],
  ['same_password', 'SAME_PASSWORD'],
  ['over_request_rate_limit', 'RATE_LIMITED'],
  ['over_email_send_rate_limit', 'RATE_LIMITED']
]);

/** Throws an expected refusal of Supabase as a domain error, and any other error as it is. */
function rethrowAsDomainError(error: unknown): never {
  const code = isAuthError(error) && error.code ? DOMAIN_ERROR_CODES.get(error.code) : undefined;
  throw code ? new DomainError(code, `Supabase refused: ${error}`) : error;
}

/** Signs the person in with an email and returns their role. */
export async function signIn(credentials: EmailCredentials, repos = getRepositories()): Promise<UserRoleType> {
  const user = await repos.auth.signInWithPassword(credentials).catch(rethrowAsDomainError);
  return repos.profile.getProfileRoleById(user.id);
}

/** Registers a person, which also signs them in, and returns their role. */
export async function signUp(registration: RegistrationData, repos = getRepositories()): Promise<UserRoleType> {
  const user = await repos.auth.signUp(registration).catch(rethrowAsDomainError);
  return repos.profile.getProfileRoleById(user.id);
}

/** Returns Google's address, where the person signs in. From there they come back to the auth callback. */
export async function startGoogleSignIn(callbackUrl: string, repos = getRepositories()): Promise<string> {
  return repos.auth.getGoogleSignInUrl(callbackUrl);
}

/** Opens the session for the code that Google brought back, and returns the person's role. */
export async function completeSignIn(code: string, repos = getRepositories()): Promise<UserRoleType> {
  const user = await repos.auth.exchangeCode(code);
  return repos.profile.getProfileRoleById(user.id);
}

/**
 * Opens the session for the key in a reset link. A key works once, so this reads nothing else: a failure
 * after the key is spent would cost the person their link.
 */
export async function openResetLink(key: ResetLinkKey, repos = getRepositories()): Promise<void> {
  if ('tokenHash' in key) {
    await repos.auth.verifyResetToken(key.tokenHash);
  } else {
    await repos.auth.exchangeCode(key.code);
  }
}

/**
 * Sends an email with a reset link, which leads to the auth callback. An email without an account is not an
 * error. It is no secret either: Supabase limits repeated requests only for an email that has an account.
 */
export async function requestPasswordReset(
  email: string,
  callbackUrl: string,
  repos = getRepositories()
): Promise<void> {
  await repos.auth.sendPasswordResetEmail(email, callbackUrl).catch(rethrowAsDomainError);
}

/** Sets a new password for the signed-in person. A reset link has signed them in as well. */
export async function setNewPassword(password: string, repos = getRepositories()): Promise<void> {
  await repos.auth.updatePassword(password).catch(rethrowAsDomainError);
}

/**
 * Signs the person out on this device only. Having no session is not an error (the proxy has already
 * removed an expired one). Any failure throws, and the session on this device may still be gone.
 */
export async function signOut(repos = getRepositories()): Promise<void> {
  await repos.auth.signOut();
}
