import 'server-only';

import { createClient } from '@supabase/supabase-js';
import {
  getSupabaseConfig,
  SupabaseConfigurationError,
} from '../lib/supabase/config';

// Cada petición usa un cliente sin privilegios con su propio contexto de sesión.
export function createServerSupabaseClient(accessToken?: string) {
  const { url, publishableKey } = getSupabaseConfig();
  return createClient(url, publishableKey, {
    ...(accessToken
      ? { global: { headers: { Authorization: `Bearer ${accessToken}` } } }
      : {}),
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export function createServerSecretClient() {
  const secretKey = process.env.SUPABASE_SECRET_KEY?.trim();

  if (!secretKey) {
    throw new SupabaseConfigurationError('Falta SUPABASE_SECRET_KEY.');
  }

  if (!/^sb_secret_[A-Za-z0-9_-]+$/.test(secretKey)) {
    throw new SupabaseConfigurationError(
      'SUPABASE_SECRET_KEY debe ser una clave secreta sb_secret_.',
    );
  }

  const { url } = getSupabaseConfig();
  return createClient(url, secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
