import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Profile } from './profiles';
import { isPostgrestAuthenticationError } from './session';

/** Clasifica el fallo sin conservar mensajes internos de PostgREST. */
export class ProfileQueryError extends Error {
  constructor(readonly authenticationFailed: boolean) {
    super('Unable to retrieve the user profile.');
    this.name = 'ProfileQueryError';
  }
}

export async function getMyProfile(
  client: SupabaseClient,
  userId: string,
): Promise<Profile | null> {
  const { data, error, status } = await client
    .from('profiles')
    .select(
      'id, username, trustLevel:trust_level, isActive:is_active, roleCode:role_code, createdAt:created_at, updatedAt:updated_at',
    )
    .eq('id', userId)
    .eq('is_active', true)
    .maybeSingle<Profile>();

  if (error) {
    throw new ProfileQueryError(isPostgrestAuthenticationError(error, status));
  }

  return data;
}
