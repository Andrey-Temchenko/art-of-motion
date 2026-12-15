'use server';

import {headers} from 'next/headers';
import {redirect} from 'next/navigation';

import {z} from 'zod';

import {CALLBACK_ADDRESS_PARAM, ROUTES} from '@/config/navigation';
import {siteConfig} from '@/config/site';

import {defineAction, ok} from '@/lib/actions/defineAction';
import {createClient} from '@/lib/supabase/server';
import {googleSignInSchema, loginSchema, registerSchema} from '@/lib/validators/auth';

import {signIn, signOut, signUp, startGoogleSignIn} from '@/services/authService';

import type {AuthActionResponse} from './types';

/** The address of the site the person is on, for the links given to Supabase. */
async function getSiteOrigin(): Promise<string> {
  return (await headers()).get('origin') || siteConfig.baseUrl;
}

/**
 * Starts a sign-in with Google by redirecting there, so it returns only failures. From Google the person
 * comes to the auth callback, which leads them to the requested address, in the language it has.
 */
export const signInWithGoogleAction = defineAction({
  access: 'public',
  input: googleSignInSchema,
  run: async ({requestedAddress}) => {
    const callback = `${await getSiteOrigin()}${ROUTES.AUTH.CALLBACK}`;
    const callbackUrl = `${callback}?${CALLBACK_ADDRESS_PARAM}=${encodeURIComponent(requestedAddress)}`;
    return redirect(await startGoogleSignIn(callbackUrl));
  },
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

export async function resetPassword(data: {email: string}): Promise<AuthActionResponse> {
  const supabase = await createClient();

  const {error} = await supabase.auth.resetPasswordForEmail(data.email, {
    redirectTo: `${await getSiteOrigin()}${ROUTES.AUTH.CALLBACK}?${CALLBACK_ADDRESS_PARAM}=${ROUTES.AUTH.NEW_PASSWORD}`
  });

  if (error) {
    return {error: error.message};
  }

  return {success: true};
}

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

export async function updatePassword(data: {password: string}): Promise<AuthActionResponse> {
  const supabase = await createClient();

  const {error} = await supabase.auth.updateUser({
    password: data.password
  });

  if (error) {
    return {error: error.message};
  }

  return {success: true};
}
