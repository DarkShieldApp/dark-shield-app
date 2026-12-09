'use client';

import { useState } from 'react';
import {
  ASSIST_NOTES_MAX_LENGTH,
  isReportCategory,
  validateAssistInput,
  type ReportAssistSuggestion,
} from '../lib/reports/assist';
import { getCategoryLabel } from '../lib/reports/categories';

const CONFIDENCE_LABELS = { low: 'baja', medium: 'media', high: 'alta' };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readSuggestion(raw: unknown): ReportAssistSuggestion | null {
  if (!isRecord(raw) || !isRecord(raw.suggestion)) return null;
  const s = raw.suggestion;
  if (
    !isReportCategory(s.category) ||
    typeof s.title !== 'string' ||
    typeof s.description !== 'string' ||
    typeof s.stepsToReproduce !== 'string'
  )
    return null;
  return {
    category: s.category,
    title: s.title,
    description: s.description,
    stepsToReproduce: s.stepsToReproduce,
    confidence:
      s.confidence === 'high' || s.confidence === 'medium'
        ? s.confidence
        : 'low',
    missingInfo: typeof s.missingInfo === 'string' ? s.missingInfo : '',
  };
}

interface Props {
  targetUrl: string;
  accessToken: string | null;
  disabled?: boolean;
  onApply: (suggestion: ReportAssistSuggestion) => void;
}

/**
 * HU-12. Propone un borrador con IA a partir del relato libre. La sugerencia
 * nunca se envía sola: el colaborador decide si la aplica y la revisa.
 */
export function ReportAssistPanel({
  targetUrl,
  accessToken,
  disabled = false,
  onApply,
}: Props) {
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [suggestion, setSuggestion] = useState<ReportAssistSuggestion | null>(
    null,
  );

  async function requestSuggestion() {
    setError(null);
    setSuggestion(null);
    const errors = validateAssistInput({ notes, targetUrl });
    if (errors.notes || errors.targetUrl) {
      setError(errors.notes ?? errors.targetUrl ?? null);
      return;
    }
    if (!accessToken) {
      setError('Inicia sesión para pedir ayuda a la IA.');
      return;
    }
    setLoading(true);
    try {
      const response = await fetch('/api/reports/assist', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ notes, targetUrl }),
      });
      const raw: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const message =
          isRecord(raw) &&
          isRecord(raw.error) &&
          typeof raw.error.message === 'string'
            ? raw.error.message
            : 'La ayuda de IA no está disponible. Rellena el reporte manualmente.';
        setError(message);
        return;
      }
      const parsed = readSuggestion(raw);
      if (!parsed) {
        setError(
          'La IA devolvió una respuesta inesperada. Rellena el reporte manualmente.',
        );
        return;
      }
      setSuggestion(parsed);
    } catch {
      setError(
        'No se pudo contactar con la ayuda de IA. Rellena el reporte manualmente.',
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="form-group" aria-labelledby="report-assist-title">
      <h2 id="report-assist-title" className="form-label">
        ¿Prefieres contarlo con tus palabras? (opcional)
      </h2>
      <p className="form-hint">
        La IA propone categoría, título, descripción y pasos. Revisa siempre la
        propuesta antes de enviar el reporte. No incluyas datos personales.
      </p>
      <textarea
        id="report-assist-notes"
        className="form-control"
        rows={3}
        maxLength={ASSIST_NOTES_MAX_LENGTH}
        placeholder="Ej.: al ir a pagar me sumaron 4 € de «gastos de gestión» que no aparecían antes"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        disabled={disabled || loading}
      />
      <div className="actions-row">
        <button
          type="button"
          className="btn-secondary"
          onClick={requestSuggestion}
          disabled={disabled || loading}
        >
          {loading ? 'Pidiendo sugerencia...' : 'Sugerir con IA'}
        </button>
      </div>

      {error && (
        <div className="error-summary" role="alert">
          {error}
        </div>
      )}

      {suggestion && (
        <div className="notice" role="status">
          <p>
            <strong>Propuesta de la IA</strong> (confianza{' '}
            {CONFIDENCE_LABELS[suggestion.confidence]})
          </p>
          <p>Categoría: {getCategoryLabel(suggestion.category)}</p>
          <p>Título: {suggestion.title}</p>
          <p>Descripción: {suggestion.description}</p>
          <p>Pasos: {suggestion.stepsToReproduce}</p>
          {suggestion.missingInfo && (
            <p>Información que falta: {suggestion.missingInfo}</p>
          )}
          <div className="actions-row">
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                onApply(suggestion);
                setSuggestion(null);
              }}
            >
              Usar propuesta
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setSuggestion(null)}
            >
              Descartar
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
