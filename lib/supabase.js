import { createClient } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

const ExpoSecureStoreAdapter = {
  getItem: async (key) => await SecureStore.getItemAsync(key),
  setItem: async (key, value) => { await SecureStore.setItemAsync(key, value); },
  removeItem: async (key) => { await SecureStore.deleteItemAsync(key); },
};

// expo-secure-store has no working web implementation; fall back to
// window.localStorage there. Guarded for SSR (no `window`) and for Node's
// experimental global `localStorage` stub, which exists but isn't functional.
const hasWebStorage = typeof window !== 'undefined' && !!window.localStorage;
const WebStorageAdapter = {
  getItem: async (key) => (hasWebStorage ? window.localStorage.getItem(key) : null),
  setItem: async (key, value) => { if (hasWebStorage) window.localStorage.setItem(key, value); },
  removeItem: async (key) => { if (hasWebStorage) window.localStorage.removeItem(key); },
};

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage: Platform.OS === 'web' ? WebStorageAdapter : ExpoSecureStoreAdapter,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
