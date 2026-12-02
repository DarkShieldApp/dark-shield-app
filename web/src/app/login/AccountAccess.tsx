'use client';
import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../components/AuthProvider';
import { getSafeReturnPath } from '../../lib/auth/return-path';
import {
  registerWithPassword,
  requestPasswordReset,
  signInWithPassword,
} from '../../lib/supabase/password-auth';
import {
  INVALID_EMAIL_LINK,
  verifyEmailLink,
} from '../../lib/supabase/email-link';
import { AccountFields, type Mode } from './AccountFields';

const titles = {
  login: 'Iniciar sesión',
  register: 'Crear cuenta',
  reset: 'Recuperar contraseña',
  update: 'Cambiar contraseña',
};
const descriptions = {
  login: 'Accede con tu nombre de usuario o correo confirmado.',
  register: 'Confirma tu correo para empezar a colaborar.',
  reset: 'Te enviaremos un enlace al correo de tu cuenta.',
  update: 'Elige una nueva contraseña para tu cuenta.',
};
export default function AccountAccess() {
  const { session, isLoading, error } = useAuth();
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('login');
  const [feedback, setFeedback] = useState<{
    message: string;
    error: boolean;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const [verified, setVerified] = useState<Awaited<
    ReturnType<typeof verifyEmailLink>
  > | null>(null);
  const attempt = useRef<Promise<
    Awaited<ReturnType<typeof verifyEmailLink>>
  > | null>(null);
  const recovering =
    verified?.type === 'recovery' &&
    verified.token === session?.access_token &&
    verified.userId === session?.user.id;
  const displayMode = mode === 'update' && !recovering ? 'reset' : mode;
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const fragment = new URLSearchParams(location.hash.slice(1));
    const recovery = params.get('resetPassword') === '1';
    if (
      !recovery &&
      params.get('emailConfirmed') !== '1' &&
      !fragment.has('type')
    )
      return;
    const type = recovery ? 'recovery' : 'signup';
    const hash = fragment.get('token_hash');
    if (!attempt.current && hash && fragment.get('type') === type) {
      window.history.replaceState(
        null,
        '',
        location.pathname + location.search,
      );
      attempt.current = verifyEmailLink(hash, type);
    }
    let active = true;
    async function consume() {
      try {
        if (!attempt.current) throw new Error(INVALID_EMAIL_LINK);
        const link = await attempt.current;
        if (!active) return;
        if (link.type === 'recovery') {
          setVerified(link);
          setMode('update');
        } else {
          router.replace(
            getSafeReturnPath(params.get('next'), location.origin) ??
              '/profile',
          );
        }
      } catch {
        if (active) {
          setMode(recovery ? 'reset' : 'login');
          setFeedback({ message: INVALID_EMAIL_LINK, error: true });
        }
      }
    }
    void Promise.resolve().then(consume);
    return () => {
      active = false;
    };
  }, [router]);
  function change(next: Mode) {
    setMode(next);
    setFeedback(null);
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked.current) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const field = (name: string) => String(data.get(name) ?? '');
    if (displayMode === 'update' && field('password') !== field('repeat')) {
      setFeedback({ error: true, message: 'Las contraseñas no coinciden.' });
      return;
    }
    setFeedback(null);
    setBusy(true);
    locked.current = true;
    try {
      if (mode === 'login') {
        await signInWithPassword(field('identifier'), field('password'));
        router.replace(
          getSafeReturnPath(
            new URLSearchParams(location.search).get('next'),
            location.origin,
          ) ?? '/reports',
        );
      } else if (mode === 'register') {
        await registerWithPassword(
          field('username'),
          field('email'),
          field('password'),
        );
        form.reset();
        setFeedback({
          error: false,
          message:
            'Comprueba tu bandeja de entrada para confirmar la solicitud de alta.',
        });
      } else if (displayMode === 'reset') {
        await requestPasswordReset(field('email'));
        setFeedback({
          error: false,
          message:
            'Si existe una cuenta con ese correo, recibirás un enlace de recuperación.',
        });
      } else {
        if (!verified || !recovering) return;
        await verified.changePassword(field('password'));
        setVerified(null);
        form.reset();
        window.history.replaceState(null, '', '/login');
        setMode('login');
        setFeedback({
          error: false,
          message: 'Contraseña actualizada. Conservas tu nombre de usuario.',
        });
      }
    } catch (cause) {
      setFeedback({
        error: true,
        message:
          cause instanceof TypeError
            ? 'No se pudo conectar. Comprueba tu conexión.'
            : cause instanceof Error
              ? cause.message
              : 'No se pudo completar la solicitud.',
      });
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  return (
    <div className="account-layout">
      <aside className="account-intro">
        <h1>Tu cuenta en Dark-Shield</h1>
        <p>
          Comparte experiencias, aporta evidencias y valora los reportes de la
          comunidad.
        </p>
        <Link href="/reports">Consultar sin iniciar sesión</Link>
      </aside>
      <section className="form-card">
        <h2>{titles[displayMode]}</h2>
        <p>{descriptions[displayMode]}</p>
        {error && (
          <p role="alert">
            La conexión con el servicio de cuentas no está disponible.
          </p>
        )}
        {feedback && (
          <p
            className={feedback.error ? 'error-summary' : 'success-notice'}
            role={feedback.error ? 'alert' : 'status'}
          >
            {feedback.message}
          </p>
        )}
        {session && !recovering ? (
          <Link className="btn-primary" href="/profile">
            Ir a mi perfil
          </Link>
        ) : (
          <>
            <form onSubmit={submit} key={displayMode}>
              <fieldset disabled={busy || isLoading}>
                <AccountFields mode={displayMode} />
                <button className="btn-primary">
                  {busy
                    ? 'Procesando…'
                    : displayMode === 'reset'
                      ? 'Enviar enlace'
                      : titles[displayMode]}
                </button>
              </fieldset>
            </form>
            <div className="account-links">
              {mode === 'login' ? (
                <>
                  <button disabled={busy} onClick={() => change('reset')}>
                    ¿Olvidaste tu contraseña?
                  </button>
                  <button disabled={busy} onClick={() => change('register')}>
                    Crear cuenta
                  </button>
                </>
              ) : (
                mode !== 'update' && (
                  <button disabled={busy} onClick={() => change('login')}>
                    Volver al acceso
                  </button>
                )
              )}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
