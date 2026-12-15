'use server';

import {headers} from 'next/headers';
import {redirect} from 'next/navigation';

import {z} from 'zod';

import {ROUTES} from '@/config/navigation';
import {siteConfig} from '@/config/site';

import {USER_ROLE, type UserRoleType} from '@/constants/roles';

import {defineAction, ok} from '@/lib/actions/defineAction';
import {createClient} from '@/lib/supabase/server';
import {getUserRoleServer} from '@/lib/supabase/session';

import {signOut} from '@/services/authService';

import type {AuthActionResponse} from './types';

export async function signInWithGoogle(formData?: FormData): Promise<void> {
  const supabase = await createClient();
  const headersList = await headers();
  const origin = headersList.get('origin') || siteConfig.baseUrl;

  let localePrefix = '';
  const referer = headersList.get('referer');
  if (referer) {
    try {
      const match = new URL(referer).pathname.match(/^\/([a-z]{2})(?:\/|$)/);
      if (match) localePrefix = match[0].replace(/\/$/, '');
    } catch {}
  }

  const redirectUrl = formData?.get('redirectUrl') as string | undefined;
  const nextParam = redirectUrl ? `?next=${encodeURIComponent(redirectUrl)}` : '';

  const {data, error} = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: `${origin}/api/auth/callback${nextParam}`
    }
  });

  if (error) {
    console.error('Google OAuth error:', error.message);
    return redirect(`${localePrefix}/login?error=Could not authenticate+with+Google`);
  }

  if (data.url) {
    redirect(data.url);
  }
}

export async function signInWithEmail(data: {email: string; password: string}): Promise<AuthActionResponse> {
  const supabase = await createClient();

  const {data: authData, error} = await supabase.auth.signInWithPassword({
    email: data.email,
    password: data.password
  });

  if (error) {
    return {error: error.message};
  }

  let role: UserRoleType = USER_ROLE.CLIENT;
  if (authData.user) {
    role = await getUserRoleServer(authData.user.id);
  }

  return {success: true, role};
}

export async function signUpWithEmail(data: {
  fullName: string;
  email: string;
  password: string;
}): Promise<AuthActionResponse> {
  const supabase = await createClient();

  const {data: authData, error} = await supabase.auth.signUp({
    email: data.email,
    password: data.password,
    options: {
      data: {
        full_name: data.fullName
      }
    }
  });

  if (error) {
    return {error: error.message};
  }

  let role: UserRoleType = USER_ROLE.CLIENT;
  if (authData.user) {
    role = await getUserRoleServer(authData.user.id);
  }

  return {success: true, role};
}

export async function resetPassword(data: {email: string}): Promise<AuthActionResponse> {
  const supabase = await createClient();

  const headersList = await headers();
  const origin = headersList.get('origin') || siteConfig.baseUrl;

  const {error} = await supabase.auth.resetPasswordForEmail(data.email, {
    redirectTo: `${origin}/api/auth/callback?next=${ROUTES.AUTH.RESET_PASSWORD}/update`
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
