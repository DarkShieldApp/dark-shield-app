'use client';
import Link from 'next/link';
import { hasPermission } from '../lib/auth/permissions';
import SignOutButton from './SignOutButton';
import { Fragment, type ReactNode } from 'react';
import { useAuth } from './AuthProvider';
import type { PermissionCode } from '../lib/auth/permissions';

export default function PermissionGuard({
  children,
  permission,
  returnTo,
}: {
  children: ReactNode;
  permission?: PermissionCode;
  returnTo: string;
}) {
  const {
    session,
    isLoading,
    accountLoading,
    account,
    error,
    reloadAccount,
    sessionGeneration,
    lastAuthorization,
    accountRestricted,
  } = useAuth();
  const checking = isLoading || accountLoading;
  const unavailable =
    !!error || (!!session && !account && !checking && !accountRestricted);
  const known =
    !!lastAuthorization &&
    (!permission || hasPermission(lastAuthorization, permission));
  const notice = checking ? (
    <p role="status">Comprobando acceso…</p>
  ) : unavailable ? (
    <section className="notice" role="alert">
      <h2>Perfil no disponible</h2>
      <p>Comprueba la conexión o el estado de tu cuenta.</p>
      <button className="btn-secondary" onClick={reloadAccount}>
        Volver a comprobar
      </button>
      {session && <SignOutButton />}
    </section>
  ) : null;
  if (notice && !known) return notice;
  if (!session)
    return (
      <section className="notice">
        <h2>Inicia sesión para continuar</h2>
        <p>Podrás volver a esta página después de identificarte.</p>
        <Link
          className="btn-primary"
          href={'/login?next=' + encodeURIComponent(returnTo)}
        >
          Iniciar sesión
        </Link>
      </section>
    );
  if (
    accountRestricted ||
    (!notice &&
      permission &&
      !hasPermission(account?.authorization, permission))
  )
    return (
      <section className="notice">
        <h2>Acceso restringido</h2>
        <p>Tu cuenta no tiene permiso para esta acción.</p>
        <Link href="/profile">Consultar mis permisos</Link>
      </section>
    );
  return (
    <Fragment key={sessionGeneration}>
      {notice}
      {children}
    </Fragment>
  );
}
