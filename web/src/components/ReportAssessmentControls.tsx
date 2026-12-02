'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from './AuthProvider';
import { getAccessToken } from '../lib/supabase/session';
import {
  sendReportAssessment,
  type AssessmentAction,
  type AssessmentOutcome,
} from '../lib/reports/assessments';
import styles from './ReportAssessmentControls.module.css';

interface ControlProps {
  reportId: string;
  own?: boolean | null;
  ownershipFailed?: boolean;
  onSaved?: () => Promise<boolean>;
  returnTo?: string;
}
export function ReportAssessmentControls({ reportId, ...props }: ControlProps) {
  const auth = useAuth();
  // Cada cuenta y reporte mantienen su propio recibo.
  return (
    <AssessmentControls
      key={`${reportId}:${auth.sessionGeneration}`}
      reportId={reportId}
      auth={auth}
      {...props}
    />
  );
}

function AssessmentControls({
  reportId,
  auth,
  own,
  ownershipFailed,
  onSaved,
  returnTo = '/reports',
}: ControlProps & {
  auth: ReturnType<typeof useAuth>;
}) {
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<AssessmentOutcome | null>(null);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const canAssess =
    auth.account?.authorization.permissions.includes('assessments.submit');
  const locked = useRef(false);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  async function submit(action: AssessmentAction) {
    if (locked.current || disabled) return;
    locked.current = true;
    setPending(true);
    setFeedback(null);
    setRefreshFailed(false);
    try {
      const token = await getAccessToken();
      if (token && token !== auth.session?.access_token)
        throw new Error('La sesión ha cambiado.');
      if (!active.current) return;
      const outcome = await sendReportAssessment(reportId, action, token);
      if (!active.current) return;
      setFeedback(outcome);
      if (outcome.kind === 'error') auth.reloadAccount();
      if (outcome.kind === 'success' && onSaved) {
        const updated = await onSaved().catch(() => false);
        if (active.current) setRefreshFailed(!updated);
      }
    } catch {
      if (active.current)
        setFeedback({
          kind: 'error',
          requiresLogin: false,
          message:
            'No se pudo comprobar la sesión. No se ha enviado ninguna valoración. Inténtalo más tarde.',
        });
    } finally {
      locked.current = false;
      if (active.current) setPending(false);
    }
  }

  const needsLogin =
    !auth.session || (feedback?.kind === 'error' && feedback.requiresLogin);
  const disabled =
    pending ||
    auth.isLoading ||
    auth.accountLoading ||
    !canAssess ||
    own !== false ||
    !auth.session ||
    Boolean(auth.error);
  return (
    <section
      className={styles.controls}
      aria-label="Valorar este reporte"
      aria-busy={pending}
    >
      <div className={styles.actions}>
        <button
          type="button"
          disabled={disabled}
          onClick={() => void submit('validate')}
        >
          Validar reporte
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => void submit('invalidate')}
        >
          Invalidar reporte
        </button>
      </div>
      <p
        className={styles.status}
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {pending
          ? 'Guardando valoración…'
          : auth.isLoading
            ? 'Comprobando sesión…'
            : feedback?.kind === 'success'
              ? `${feedback.action === 'validate' ? 'Validación' : 'Invalidación'} registrada.`
              : !auth.session
                ? 'Inicia sesión para validar o invalidar reportes.'
                : own
                  ? 'No puedes valorar tu propio reporte.'
                  : !canAssess
                    ? 'Tu cuenta no está habilitada para valorar.'
                    : ownershipFailed
                      ? 'No se pudo comprobar la autoría. Vuelve a abrir la consulta.'
                      : own === null
                        ? 'Verificando la autoría del reporte.'
                        : ''}
      </p>
      {refreshFailed && (
        <p role="status">
          La valoración se guardó. Vuelve a consultar la página para actualizar
          su credibilidad.
        </p>
      )}
      {auth.account?.authorization.permissions.includes('evidences.add') && (
        <Link
          className={styles.login}
          href={
            '/reports/' +
            reportId +
            '/evidences/new?' +
            new URLSearchParams({ next: returnTo })
          }
        >
          Añadir evidencias
        </Link>
      )}
      {auth.error ? (
        <p className={styles.error} role="alert">
          No se pudo comprobar la sesión. Inténtalo más tarde.
        </p>
      ) : (
        feedback?.kind === 'error' && (
          <p className={styles.error} role="alert">
            {feedback.message}
          </p>
        )
      )}
      {!auth.isLoading && needsLogin && (
        <Link
          className={styles.login}
          href={'/login?next=' + encodeURIComponent(returnTo)}
        >
          Iniciar sesión para valorar
        </Link>
      )}
    </section>
  );
}
