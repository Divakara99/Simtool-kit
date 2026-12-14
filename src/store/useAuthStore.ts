import { create } from 'zustand';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import type { Profile } from '../types';

interface AuthState {
  session: Session | null;
  profile: Profile | null;
  initialized: boolean;
  init: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<string | null>;
  signUp: (
    email: string,
    password: string,
    username: string,
    displayName: string,
    gender: 'male' | 'female',
  ) => Promise<string | null>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  updateProfile: (
    patch: Partial<Pick<Profile, 'display_name' | 'about' | 'avatar_url' | 'username' | 'gender'>>,
  ) => Promise<string | null>;
}

let initPromise: Promise<void> | null = null;

async function fetchProfile(userId: string): Promise<Profile | null> {
  const { data } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle();
  return (data as Profile | null) ?? null;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  session: null,
  profile: null,
  initialized: false,

  init: () => {
    if (!initPromise) {
      initPromise = (async () => {
        const { data } = await supabase.auth.getSession();
        set({ session: data.session ?? null, initialized: true });
        if (data.session) {
          const p = await fetchProfile(data.session.user.id);
          set({ profile: p });
        }
        supabase.auth.onAuthStateChange((_event, session) => {
          set({ session: session ?? null });
          if (session) {
            void fetchProfile(session.user.id).then((p) => set({ profile: p }));
          } else {
            set({ profile: null });
          }
        });
      })();
    }
    return initPromise;
  },

  signIn: async (email, password) => {
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) return error.message;
    const { data } = await supabase.auth.getSession();
    if (data.session) {
      const p = await fetchProfile(data.session.user.id);
      set({ profile: p });
    }
    return null;
  },

  signUp: async (email, password, username, displayName, gender) => {
    const cleanUser = username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
    if (cleanUser.length < 3) return 'Username must be at least 3 characters (a-z, 0-9, _).';
    if (gender !== 'male' && gender !== 'female') return 'Please choose Male or Female.';
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: {
          username: cleanUser,
          display_name: displayName.trim() || cleanUser,
          gender,
        },
        emailRedirectTo: undefined,
      },
    });
    if (error) return error.message;
    // mailer_autoconfirm is enabled → session comes back immediately.
    if (data.session) {
      set({ session: data.session });
      const p = await fetchProfile(data.session.user.id);
      set({ profile: p });
    }
    return null;
  },

  signOut: async () => {
    await supabase.auth.signOut();
    set({ session: null, profile: null });
  },

  refreshProfile: async () => {
    const id = get().session?.user.id;
    if (!id) return;
    const p = await fetchProfile(id);
    set({ profile: p });
  },

  updateProfile: async (patch) => {
    const id = get().session?.user.id;
    if (!id) return 'Not signed in';
    const payload: Record<string, unknown> = { ...patch };
    if (patch.username !== undefined) {
      payload.username = patch.username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
    }
    const { error } = await supabase.from('profiles').update(payload).eq('id', id);
    if (error) {
      if (error.code === '23505') return 'That username is already taken.';
      if (error.message?.includes('check')) return 'Username must be 3-20 chars: a-z, 0-9, _.';
      return error.message;
    }
    await get().refreshProfile();
    return null;
  },
}));
