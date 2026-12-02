import 'server-only';

import {
  createServerSecretClient,
  createServerSupabaseClient,
} from './supabase';

export async function authenticateUsername(
  username: string,
  password: string,
): Promise<{ accessToken: string; refreshToken: string } | null> {
  const adminClient = createServerSecretClient();
  const { data: profile, error: profileError } = await adminClient.rpc(
    'lookup_active_username',
    { handle: username },
  );

  if (profileError) {
    throw new Error('No se pudo consultar la cuenta.');
  }

  if (typeof profile !== 'string') {
    return null;
  }

  const { data: userData, error: userError } =
    await adminClient.auth.admin.getUserById(profile);

  if (userError) {
    if (userError.status === 404) {
      return null;
    }

    throw new Error('No se pudo consultar la cuenta.');
  }

  if (!userData.user.email) {
    return null;
  }

  const { data: authData, error: authError } =
    await createServerSupabaseClient().auth.signInWithPassword({
      email: userData.user.email,
      password,
    });

  if (authError) {
    if (
      authError.status === 0 ||
      (authError.status !== undefined && authError.status >= 500)
    ) {
      throw new Error('El servicio de autenticación no está disponible.');
    }

    return null;
  }

  if (!authData.session) {
    return null;
  }

  return {
    accessToken: authData.session.access_token,
    refreshToken: authData.session.refresh_token,
  };
}
