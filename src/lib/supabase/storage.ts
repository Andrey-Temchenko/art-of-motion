import {supabaseConfig} from '@/config/supabase';

export function getSupabasePublicUrl(bucket: string, path: string): string {
  // Remove trailing and leading slashes to prevent double slashes in URL
  const cleanBucket = bucket.replace(/^\/+|\/+$/g, '');
  const cleanPath = path.replace(/^\/+/, '');

  return `${supabaseConfig.url}/storage/v1/object/public/${cleanBucket}/${cleanPath}`;
}
