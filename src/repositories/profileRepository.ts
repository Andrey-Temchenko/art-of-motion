import {createClient} from '@/lib/supabase/server';
import type {Profile, UserRole} from '@/lib/supabase/types';

export async function getProfileById(userId: string): Promise<Profile> {
  const supabase = await createClient();
  const {data: profile, error} = await supabase.from('profiles').select('*').eq('id', userId).single();

  if (error) throw error;
  return profile;
}

export async function getProfileRoleById(userId: string): Promise<UserRole> {
  const supabase = await createClient();
  const {data: profile, error} = await supabase.from('profiles').select('role').eq('id', userId).single();

  if (error) throw error;
  return profile.role;
}
