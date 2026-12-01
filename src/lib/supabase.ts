import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let clientInstance: SupabaseClient | null = null;
let cachedConfig: { url: string; anonKey: string } | null = null;

export function initBrowserSupabaseClient(url?: string, anonKey?: string): SupabaseClient | null {
  const resolvedUrl = (url || import.meta.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const resolvedKey = (anonKey || import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();
  if (!resolvedUrl || !resolvedKey) return null;

  if (clientInstance && cachedConfig?.url === resolvedUrl && cachedConfig?.anonKey === resolvedKey) {
    return clientInstance;
  }

  cachedConfig = { url: resolvedUrl, anonKey: resolvedKey };
  clientInstance = createClient(resolvedUrl, resolvedKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  return clientInstance;
}

export function getBrowserSupabaseClient(): SupabaseClient | null {
  if (clientInstance) return clientInstance;
  return initBrowserSupabaseClient();
}
