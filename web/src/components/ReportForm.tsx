'use client';

import { useState, useRef, type FormEvent } from 'react';
import { ReportFormFields } from './ReportFormFields';
import { ReportAssistPanel } from './ReportAssistPanel';
import type { ReportAssistSuggestion } from '../lib/reports/assist';
import {
  validateReportField,
  validateReportForm,
  type ReportFieldName,
  type ReportFormInput,
  type ReportValidationErrors,
} from '../lib/reports/validation';
import { useAuth } from './AuthProvider';
import Link from 'next/link';
import { isUuid } from '../lib/uuid';
import { prepareQueryTarget } from '../lib/reports/search';

const INITIAL_VALUES: ReportFormInput = {
  targetUrl: '',
  category: '',
  title: '',
  description: '',
  stepsToReproduce: '',
};

const FIELD_ELEMENT_IDS: Record<ReportFieldName, string> = {
  targetUrl: 'report-target-url',
  category: 'report-category',
  title: 'report-title',
  description: 'report-description',
  stepsToReproduce: 'report-steps',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function ReportForm({
  returnTo = null,
}: { returnTo?: string | null } = {}) {
  const { session, account, reloadAccount } = useAuth();
  const allowed = account?.authorization.permissions.includes('reports.create');
  const locked = useRef(false);
  const [returnPath, setReturnPath] = useState('/reports');
  const [values, setValues] = useState<ReportFormInput>(INITIAL_VALUES);
  const [errors, setErrors] = useState<ReportValidationErrors>({});
  const [touched, setTouched] = useState<
    Partial<Record<ReportFieldName, boolean>>
  >({});
  const [hasSubmitAttempt, setHasSubmitAttempt] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [createdReportId, setCreatedReportId] = useState<string | null>(null);

  function handleFieldChange(field: ReportFieldName, nextValue: string) {
    setValues((prev) => ({ ...prev, [field]: nextValue }));
    setServerError(null);
    setCreatedReportId(null);

    if (touched[field] || hasSubmitAttempt) {
      const errorMessage = validateReportField(field, nextValue);
      setErrors((prev) => {
        const updated = { ...prev };
        if (errorMessage) {
          updated[field] = errorMessage;
        } else {
          delete updated[field];
        }
        return updated;
      });
    }
  }

  function handleFieldBlur(field: ReportFieldName) {
    setTouched((prev) => ({ ...prev, [field]: true }));
    const errorMessage = validateReportField(field, values[field]);
    setErrors((prev) => {
      const updated = { ...prev };
      if (errorMessage) {
        updated[field] = errorMessage;
      } else {
        delete updated[field];
      }
      return updated;
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked.current || !allowed) return;
    setHasSubmitAttempt(true);
    setServerError(null);
    setCreatedReportId(null);

    const result = validateReportForm(values);
    setErrors(result.errors);

    if (!result.valid) {
      const firstInvalidField = (
        Object.keys(FIELD_ELEMENT_IDS) as ReportFieldName[]
      ).find((field) => Boolean(result.errors[field]));
      if (firstInvalidField) {
        document.getElementById(FIELD_ELEMENT_IDS[firstInvalidField])?.focus();
      }
      return;
    }

    locked.current = true;
    setIsSubmitting(true);
    try {
      const accessToken = session?.access_token;
      if (!accessToken) {
        setServerError('Inicia sesión para enviar el reporte.');
        return;
      }

      const response = await fetch('/api/reports', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify(values),
      });

      const raw: unknown = await response.json();
      const payload = isRecord(raw) ? raw : {};
      const error = isRecord(payload.error) ? payload.error : {};
      const report = isRecord(payload.report) ? payload.report : {};

      if (!response.ok) {
        if (response.status === 403) reloadAccount();
        if (isRecord(error.details)) {
          const fields: ReportValidationErrors = {};
          for (const field of Object.keys(
            INITIAL_VALUES,
          ) as ReportFieldName[]) {
            const message = error.details[field];
            if (typeof message === 'string') fields[field] = message;
          }
          setErrors(fields);
        }
        setServerError(
          typeof error.message === 'string'
            ? error.message
            : 'No se pudo registrar el reporte en el servidor.',
        );
        return;
      }

      if (
        response.status !== 201 ||
        !isUuid(report.id) ||
        typeof report.createdAt !== 'string' ||
        !Number.isFinite(Date.parse(report.createdAt))
      ) {
        setServerError(
          'No se pudo confirmar el registro. Consulta la página antes de volver a enviarlo.',
        );
        return;
      }
      const target = prepareQueryTarget(values.targetUrl, 'page');
      setReturnPath(
        returnTo ??
          (target
            ? '/reports?' + new URLSearchParams({ scope: 'page', target })
            : '/reports'),
      );
      setCreatedReportId(report.id);
      setValues(INITIAL_VALUES);
      setErrors({});
      setTouched({});
      setHasSubmitAttempt(false);
    } catch {
      setServerError(
        'No se pudo confirmar el envío. Consulta la página antes de intentarlo de nuevo.',
      );
    } finally {
      locked.current = false;
      setIsSubmitting(false);
    }
  }

  /** HU-12: el borrador de la IA rellena el formulario, que sigue siendo editable. */
  function handleApplySuggestion(suggestion: ReportAssistSuggestion) {
    const next: ReportFormInput = {
      ...values,
      category: suggestion.category,
      title: suggestion.title,
      description: suggestion.description,
      stepsToReproduce: suggestion.stepsToReproduce,
    };
    setValues(next);
    setServerError(null);
    const fields: ReportFieldName[] = [
      'category',
      'title',
      'description',
      'stepsToReproduce',
    ];
    setErrors((prev) => {
      const updated = { ...prev };
      for (const field of fields) {
        const message = validateReportField(field, next[field]);
        if (message) updated[field] = message;
        else delete updated[field];
      }
      return updated;
    });
    setTouched((prev) => ({
      ...prev,
      ...Object.fromEntries(fields.map((field) => [field, true])),
    }));
  }

  function handleReset() {
    setValues(INITIAL_VALUES);
    setErrors({});
    setTouched({});
    setHasSubmitAttempt(false);
    setServerError(null);
    setCreatedReportId(null);
  }

  const errorCount = Object.keys(errors).length;

  if (createdReportId)
    return (
      <section className="notice success" role="status">
        <h2>Reporte registrado</h2>
        <p>
          Puedes adjuntar imágenes a este reporte o volver a consultar la
          página.
        </p>
        <div className="actions-row">
          {account?.authorization.permissions.includes('evidences.add') && (
            <Link
              className="btn-primary"
              href={
                '/reports/' +
                createdReportId +
                '/evidences/new?' +
                new URLSearchParams({ next: returnPath })
              }
            >
              Añadir evidencias
            </Link>
          )}
          <Link className="btn-secondary" href={returnPath}>
            Volver a la consulta
          </Link>
        </div>
      </section>
    );
  return (
    <form className="form-card" onSubmit={handleSubmit} noValidate>
      {hasSubmitAttempt && errorCount > 0 && (
        <div className="error-summary" role="alert">
          Revisa los campos marcados ({errorCount}{' '}
          {errorCount === 1 ? 'error pendiente' : 'errores pendientes'}) antes
          de enviar el reporte.
        </div>
      )}

      {serverError && (
        <div className="error-summary" role="alert">
          {serverError}
        </div>
      )}

      <ReportAssistPanel
        targetUrl={values.targetUrl}
        accessToken={session?.access_token ?? null}
        disabled={isSubmitting || !allowed}
        onApply={handleApplySuggestion}
      />

      <ReportFormFields
        {...{ values, errors, handleFieldChange, handleFieldBlur }}
      />

      <div className="actions-row">
        <button
          type="submit"
          className="btn-primary"
          disabled={isSubmitting || !allowed}
        >
          {isSubmitting ? 'Enviando reporte...' : 'Enviar reporte'}
        </button>
        <button
          type="button"
          className="btn-secondary"
          onClick={handleReset}
          disabled={isSubmitting}
        >
          Limpiar formulario
        </button>
      </div>
    </form>
  );
}
