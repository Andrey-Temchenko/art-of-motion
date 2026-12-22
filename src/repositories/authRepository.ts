import type {User} from '@supabase/supabase-js';

import {createClient} from '@/lib/supabase/server';

import type {EmailCredentials, RegistrationData} from './types';

export async function signInWithPassword({email, password}: EmailCredentials): Promise<User> {
  const supabase = await createClient();
  const {data, error} = await supabase.auth.signInWithPassword({email, password});

  if (error) throw error;
  return data.user;
}

export async function signUp({fullName, email, password}: RegistrationData): Promise<User> {
  const supabase = await createClient();
  const {data, error} = await supabase.auth.signUp({email, password, options: {data: {full_name: fullName}}});

  if (error) throw error;
  if (!data.user) throw new Error('Supabase registered a person but returned no user');
  return data.user;
}

export async function getGoogleSignInUrl(returnTo: string): Promise<string> {
  const supabase = await createClient();
  const {data, error} = await supabase.auth.signInWithOAuth({provider: 'google', options: {redirectTo: returnTo}});

  if (error) throw error;
  return data.url;
}

export async function exchangeCode(code: string): Promise<User> {
  const supabase = await createClient();
  const {data, error} = await supabase.auth.exchangeCodeForSession(code);

  if (error) throw error;
  return data.user;
}

export async function verifyResetToken(tokenHash: string): Promise<void> {
  const supabase = await createClient();
  const {error} = await supabase.auth.verifyOtp({token_hash: tokenHash, type: 'recovery'});

  if (error) throw error;
}

export async function sendPasswordResetEmail(email: string, returnTo: string): Promise<void> {
  const supabase = await createClient();
  const {error} = await supabase.auth.resetPasswordForEmail(email, {redirectTo: returnTo});

  if (error) throw error;
}

export async function updatePassword(password: string): Promise<void> {
  const supabase = await createClient();
  const {error} = await supabase.auth.updateUser({password});

  if (error) throw error;
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  const {error} = await supabase.auth.signOut({scope: 'local'});

  if (error) throw error;
}
