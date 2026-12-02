'use client';

import {
  loadProfileData,
  ProfileAccessDenied,
  type ProfileData,
} from '../app/profile/profile-data';
import type { Session } from '@supabase/supabase-js';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { createBrowserSupabaseClient } from '../lib/supabase/client';

interface AuthContextValue {
  session: Session | null;
  isLoading: boolean;
  error: Error | null;
  account: ProfileData | null;
  accountLoading: boolean;
  sessionGeneration: number;
  lastAuthorization: ProfileData['authorization'] | null;
  accountRestricted: boolean;
  reloadAccount: () => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function toError(error: unknown): Error {
  return error instanceof Error ? error : new Error('Error de autenticación.');
}

// Este identificador solo delimita la vida del estado local. La autorización se consulta al servidor.
function sessionId(token: string): string | null {
  try {
    const payload: unknown = JSON.parse(
      atob(token.split('.')[1]!.replaceAll('-', '+').replaceAll('_', '/')),
    );
    return typeof payload === 'object' &&
      payload !== null &&
      'session_id' in payload &&
      typeof payload.session_id === 'string' &&
      payload.session_id
      ? payload.session_id
      : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [{ session, generation: sessionGeneration }, setIdentity] = useState<{
    session: Session | null;
    generation: number;
  }>({ session: null, generation: 0 });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const [record, setRecord] = useState<{
    generation: number;
    retained: ProfileData['authorization'] | null;
    restricted: boolean;
    token: string;
    revision: number;
    account: ProfileData | null;
  } | null>(null);

  useEffect(() => {
    let active = true;
    let subscription: { unsubscribe: () => void } | undefined;

    async function subscribeToSession() {
      try {
        await Promise.resolve();
        if (!active) {
          return;
        }

        const { data } = createBrowserSupabaseClient().auth.onAuthStateChange(
          (_event, currentSession) => {
            if (!currentSession) setRecord(null);
            setIdentity((previous) => {
              const old = previous.session;
              const oldId = old && sessionId(old.access_token);
              const nextId =
                currentSession && sessionId(currentSession.access_token);
              const same =
                old &&
                currentSession &&
                old.user.id === currentSession.user.id &&
                (old.access_token === currentSession.access_token ||
                  (oldId && oldId === nextId));
              return {
                session: currentSession,
                generation: same
                  ? previous.generation
                  : previous.generation + 1,
              };
            });
            setIsLoading(false);
            setError(null);
          },
        );
        subscription = data.subscription;
      } catch (authError) {
        if (active) {
          setError(toError(authError));
          setIsLoading(false);
        }
      }
    }

    void subscribeToSession();

    return () => {
      active = false;
      subscription?.unsubscribe();
    };
  }, []);

  const signOut = useCallback(async () => {
    try {
      const { error: signOutError } =
        await createBrowserSupabaseClient().auth.signOut();
      if (signOutError) {
        throw signOutError;
      }
    } catch (authError) {
      const nextError = toError(authError);
      setError(nextError);
      throw nextError;
    }
  }, []);

  const token = session?.access_token;
  const userId = session?.user.id;
  const [revision, setRevision] = useState(0);
  const reloadAccount = useCallback(() => setRevision((n) => n + 1), []);
  useEffect(() => {
    if (!token || !userId) return;
    let active = true;
    const finish = (account: ProfileData | null, restricted = false) => {
      if (!active) return;
      const verified =
        account?.profile.id === userId && account.profile.isActive
          ? account
          : null;
      setRecord((previous) => ({
        generation: sessionGeneration,
        token,
        revision,
        account: verified,
        restricted,
        retained:
          verified?.authorization ??
          (!account && !restricted && previous?.generation === sessionGeneration
            ? previous.retained
            : null),
      }));
    };
    void loadProfileData(token).then(
      (account) => finish(account),
      (cause) => finish(null, cause instanceof ProfileAccessDenied),
    );
    window.addEventListener('focus', reloadAccount);
    return () => {
      active = false;
      window.removeEventListener('focus', reloadAccount);
    };
  }, [token, userId, sessionGeneration, revision, reloadAccount]);
  const currentRecord =
    record &&
    record.generation === sessionGeneration &&
    record.token === token &&
    record.revision === revision
      ? record
      : null;
  const account = currentRecord?.account ?? null;
  const accountLoading = !!token && !currentRecord;
  const lastAuthorization =
    record?.generation === sessionGeneration ? record.retained : null;
  const accountRestricted = currentRecord?.restricted ?? false;
  const value = useMemo(
    () => ({
      session,
      isLoading,
      error,
      signOut,
      account,
      accountLoading,
      sessionGeneration,
      lastAuthorization,
      accountRestricted,
      reloadAccount,
    }),
    [
      session,
      isLoading,
      error,
      signOut,
      account,
      accountLoading,
      sessionGeneration,
      lastAuthorization,
      accountRestricted,
      reloadAccount,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const auth = useContext(AuthContext);
  if (!auth) {
    throw new Error('useAuth debe usarse dentro de AuthProvider.');
  }
  return auth;
}
