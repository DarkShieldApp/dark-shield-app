import 'server-only';

import { isUuid } from '../lib/uuid';
import type { EffectivePermissions } from './authorization';
import { getMyProfile, ProfileQueryError } from './profile-query';
import {
  createAuthenticatedSupabaseClient,
  extractBearerToken,
  isPostgrestAuthenticationError,
  isAuthUnavailable,
  verifyBearer,
} from './session';

export type AssessmentAuthorization =
  | {
      allowed: true;
      assessorId: string;
      trustLevel: number;
      minimumTrustLevel: number;
      revision: string;
    }
  | {
      allowed: false;
      reason:
        | 'UNAUTHENTICATED'
        | 'POLICY_UNAVAILABLE'
        | 'PROFILE_UNAVAILABLE'
        | 'PERMISSION_DENIED'
        | 'INVALID_TRUST_LEVEL'
        | 'INSUFFICIENT_TRUST'
        | 'SERVICE_UNAVAILABLE';
    };

/**
 * Comprueba la elegibilidad vigente para validar o invalidar.
 * La escritura revalida la política, los permisos y la autoría bajo bloqueo.
 * La identidad procede del Bearer y la confianza se consulta en PostgreSQL.
 */
export async function checkAssessmentAuthorization(
  authorizationHeader: string | null,
): Promise<AssessmentAuthorization> {
  try {
    const token = extractBearerToken(authorizationHeader);
    if (!token) return { allowed: false, reason: 'UNAUTHENTICATED' };

    const client = createAuthenticatedSupabaseClient(token);
    const { userId, error } = await verifyBearer(client, token);
    if (isAuthUnavailable(error)) {
      return { allowed: false, reason: 'SERVICE_UNAVAILABLE' };
    }
    if (error || !userId) return { allowed: false, reason: 'UNAUTHENTICATED' };

    const profile = await getMyProfile(client, userId);
    if (!profile || profile.id !== userId || profile.isActive !== true) {
      return { allowed: false, reason: 'PROFILE_UNAVAILABLE' };
    }

    // PostgreSQL deriva el sujeto del Bearer y consulta la matriz vigente.
    const {
      data,
      error: permissionError,
      status,
    } = await client.rpc('my_permissions');
    if (permissionError) {
      return {
        allowed: false,
        reason: isPostgrestAuthenticationError(permissionError, status)
          ? 'UNAUTHENTICATED'
          : 'SERVICE_UNAVAILABLE',
      };
    }
    const {
      data: policy,
      error: policyError,
      status: policyStatus,
    } = await client.rpc('assessment_policy');
    if (policyError)
      return {
        allowed: false,
        reason: isPostgrestAuthenticationError(policyError, policyStatus)
          ? 'UNAUTHENTICATED'
          : 'SERVICE_UNAVAILABLE',
      };
    const minimumTrustLevel = policy?.minimumTrustLevel;
    if (
      typeof minimumTrustLevel !== 'number' ||
      !Number.isInteger(minimumTrustLevel) ||
      minimumTrustLevel < 1 ||
      minimumTrustLevel > 100 ||
      !isUuid(policy?.revision)
    ) {
      return { allowed: false, reason: 'POLICY_UNAVAILABLE' };
    }

    const effective = data as Partial<EffectivePermissions> | null;
    if (
      !Array.isArray(effective?.permissions) ||
      !effective.permissions.every(
        (permission) => typeof permission === 'string',
      ) ||
      !effective.permissions.includes('assessments.submit')
    ) {
      return { allowed: false, reason: 'PERMISSION_DENIED' };
    }

    const trustLevel = profile.trustLevel;
    if (!Number.isInteger(trustLevel) || trustLevel < 1 || trustLevel > 100) {
      return { allowed: false, reason: 'INVALID_TRUST_LEVEL' };
    }
    if (trustLevel < minimumTrustLevel) {
      return { allowed: false, reason: 'INSUFFICIENT_TRUST' };
    }
    return {
      allowed: true,
      assessorId: userId,
      trustLevel,
      minimumTrustLevel,
      revision: policy.revision,
    };
  } catch (error) {
    if (error instanceof ProfileQueryError && error.authenticationFailed) {
      return { allowed: false, reason: 'UNAUTHENTICATED' };
    }
    // Un fallo de configuración, red o consulta impide conceder permiso.
    return { allowed: false, reason: 'SERVICE_UNAVAILABLE' };
  }
}
