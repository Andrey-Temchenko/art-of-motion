'use server';

import {headers} from 'next/headers';
import {redirect} from 'next/navigation';

import {z} from 'zod';

import {CALLBACK_ADDRESS_PARAM, ROUTES} from '@/config/navigation';
import {siteConfig} from '@/config/site';

import {defineAction, ok} from '@/lib/actions/defineAction';
import {
  googleSignInSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  updatePasswordSchema
} from '@/lib/validators/auth';

import {requestPasswordReset, setNewPassword, signIn, signOut, signUp, startGoogleSignIn} from '@/services/authService';

/** The auth callback on the site the person is on, for the links given to Supabase. It leads on to `address`. */
async function getCallbackUrl(address: string): Promise<string> {
  const origin = (await headers()).get('origin') || siteConfig.baseUrl;
  return `${origin}${ROUTES.AUTH.CALLBACK}?${CALLBACK_ADDRESS_PARAM}=${encodeURIComponent(address)}`;
}

/**
 * Starts a sign-in with Google by redirecting there, so it returns only failures. From Google the person
 * comes to the auth callback, which leads them to the requested address, in the language it has.
 */
export const signInWithGoogleAction = defineAction({
  access: 'public',
  input: googleSignInSchema,
  run: async ({requestedAddress}) => redirect(await startGoogleSignIn(await getCallbackUrl(requestedAddress))),
  invalidates: []
});

/** Signs a person in with an email and a password. Success data is their role. */
export const signInAction = defineAction({
  access: 'public',
  input: loginSchema,
  run: async credentials => ok(await signIn(credentials)),
  domainErrors: ['INVALID_CREDENTIALS', 'RATE_LIMITED'],
  // As for signing out: what depends on the session is rendered per request.
  invalidates: []
});

/** Registers a person and signs them in. Success data is their role. */
export const signUpAction = defineAction({
  access: 'public',
  input: registerSchema,
  run: async registration => ok(await signUp(registration)),
  domainErrors: ['EMAIL_TAKEN', 'WEAK_PASSWORD', 'RATE_LIMITED'],
  invalidates: []
});

/** Emails a reset link, which leads through the auth callback to the page for a new password. */
export const requestPasswordResetAction = defineAction({
  access: 'public',
  input: resetPasswordSchema,
  run: async ({email}) => {
    await requestPasswordReset(email, await getCallbackUrl(ROUTES.AUTH.NEW_PASSWORD));
    return ok();
  },
  domainErrors: ['RATE_LIMITED'],
  invalidates: []
});

/** Sets a new password for the signed-in person; the reset link has opened their session. Success data is their role. */
export const setNewPasswordAction = defineAction({
  access: 'signedIn',
  input: updatePasswordSchema,
  run: async ({password}, {profile}) => {
    await setNewPassword(password);
    return ok(profile.role);
  },
  domainErrors: ['SAME_PASSWORD', 'WEAK_PASSWORD'],
  invalidates: []
});

/**
 * Signs the person out on this device only. It is public, so a person whose session has already
 * expired is signed out as usual instead of being sent to sign in.
 */
export const signOutAction = defineAction({
  access: 'public',
  input: z.object({}),
  run: async () => {
    await signOut();
    return ok();
  },
  // What depends on the session is rendered per request, so the server keeps no stale page; the screen refreshes.
  invalidates: []
});
