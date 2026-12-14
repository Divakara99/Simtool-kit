import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

if (!url || !key) {
  // Surfaced early so a missing .env is obvious in the console.
  console.error('[SIM] Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY');
}

/**
 * Supabase client.
 * `persistSession: true` (default) keeps the user signed in on this device
 * forever — after a panic-lock only the secret trigger is needed to re-enter.
 */
export const supabase = createClient(url, key, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
    storageKey: 'simtoolkit-auth',
  },
  realtime: {
    params: { eventsPerSecond: 20 },
  },
});

export const isSupabaseConfigured = Boolean(url && key);
