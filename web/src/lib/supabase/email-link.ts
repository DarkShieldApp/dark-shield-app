import 'client-only';
import { createClient } from '@supabase/supabase-js';
import { getSupabaseConfig } from './config';
import { createBrowserSupabaseClient } from './client';
import { updatePassword } from './password-auth';

export const INVALID_EMAIL_LINK =
  'El enlace ha caducado o no es válido. Solicita otro enlace.';

export async function verifyEmailLink(
  hash: string,
  type: 'signup' | 'recovery',
) {
  const { url, publishableKey } = getSupabaseConfig();
  // La actualización usa exclusivamente la sesión que Auth devuelve al canjear
  // este enlace. Un cambio de cuenta en otra pestaña nunca cambia su destinatario.
  const isolated = createClient(url, publishableKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storageKey: 'darkshield-email-link-' + crypto.randomUUID(),
    },
  });
  const { data, error } = await isolated.auth.verifyOtp({
    token_hash: hash,
    type,
  });
  const verified = data.session;
  if (error || !verified) throw new Error(INVALID_EMAIL_LINK);
  const shared = createBrowserSupabaseClient();
  const installed = await shared.auth.setSession({
    access_token: verified.access_token,
    refresh_token: verified.refresh_token,
  });
  if (
    installed.error ||
    installed.data.session?.user.id !== verified.user.id ||
    installed.data.session.access_token !== verified.access_token
  )
    throw new Error(INVALID_EMAIL_LINK);
  return {
    token: verified.access_token,
    userId: verified.user.id,
    type,
    async changePassword(password: string) {
      const current = await shared.auth.getSession();
      if (
        type !== 'recovery' ||
        current.error ||
        current.data.session?.access_token !== verified.access_token ||
        current.data.session.user.id !== verified.user.id ||
        !verified.expires_at ||
        verified.expires_at <= Date.now() / 1000
      )
        throw new Error(INVALID_EMAIL_LINK);
      await updatePassword(password, isolated);
    },
  };
}
