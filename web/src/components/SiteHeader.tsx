'use client';
import Link from 'next/link';
import { Suspense } from 'react';
import { createReportHref, reportQueryReturn } from '../lib/reports/search';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from './AuthProvider';
import { Mark } from './Mark';
import styles from './SiteHeader.module.css';

function CreateReportLink({ path }: { path: string }) {
  const params = useSearchParams();
  const returnTo =
    path === '/reports' ? reportQueryReturn('/reports?' + params) : null;
  return (
    <Link
      href={createReportHref(returnTo)}
      aria-current={path === '/reports/new' ? 'page' : undefined}
    >
      Crear reporte
    </Link>
  );
}

export default function SiteHeader() {
  const path = usePathname();
  const router = useRouter();
  const { session, account, isLoading } = useAuth();
  return (
    <header className={styles.bar}>
      <div className={styles.inner}>
        <Link
          className={styles.brand}
          href="/reports"
          aria-label="Dark-Shield, consulta de reportes"
        >
          <Mark />
          Dark-Shield
        </Link>
        <nav aria-label="Principal" className={styles.nav}>
          <Link
            href="/reports"
            aria-current={path === '/reports' ? 'page' : undefined}
          >
            Consultar reportes
          </Link>
          <Suspense fallback={<Link href="/reports/new">Crear reporte</Link>}>
            <CreateReportLink path={path} />
          </Suspense>
        </nav>
        <div className={styles.account}>
          {isLoading ? (
            <span>Comprobando sesión…</span>
          ) : (
            <Link
              onClick={(event) => {
                if (
                  session ||
                  path === '/login' ||
                  event.ctrlKey ||
                  event.metaKey ||
                  event.shiftKey ||
                  event.altKey
                )
                  return;
                event.preventDefault();
                router.push(
                  '/login?next=' +
                    encodeURIComponent(location.pathname + location.search),
                );
              }}
              href={
                session
                  ? '/profile'
                  : path === '/login'
                    ? '/login'
                    : '/login?next=' + encodeURIComponent(path)
              }
              aria-current={
                path === (session ? '/profile' : '/login') ? 'page' : undefined
              }
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                aria-hidden="true"
              >
                <circle cx="12" cy="8" r="3.3" />
                <path d="M5 20v-1a7 7 0 0 1 14 0v1" />
              </svg>
              <span>
                {session
                  ? account?.profile.username
                    ? '@' + account.profile.username
                    : 'Mi perfil'
                  : 'Iniciar sesión'}
              </span>
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
