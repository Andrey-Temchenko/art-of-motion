import {createClient} from '@/lib/supabase/server';

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  const {error} = await supabase.auth.signOut({scope: 'local'});

  if (error) throw error;
}
