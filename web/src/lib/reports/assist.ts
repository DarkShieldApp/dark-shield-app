import { REPORT_CATEGORY_VALUES, type ReportCategory } from './categories';
import { validateTargetUrl } from './validation';

/**
 * HU-12. Contrato de la ayuda de IA para estructurar un reporte. Lo comparten
 * el formulario (cliente) y la ruta `/api/reports/assist` (servidor).
 */
export interface ReportAssistInput {
  /** Relato libre del colaborador sobre lo que ha visto. */
  notes: string;
  /** URL opcional; solo se envía su origen y ruta al proveedor. */
  targetUrl: string;
}

export type ReportAssistConfidence = 'low' | 'medium' | 'high';

export interface ReportAssistSuggestion {
  category: ReportCategory;
  title: string;
  description: string;
  stepsToReproduce: string;
  confidence: ReportAssistConfidence;
  /** Datos que faltan en el relato; vacío si no falta nada relevante. */
  missingInfo: string;
}

export const ASSIST_NOTES_MIN_LENGTH = 15;
export const ASSIST_NOTES_MAX_LENGTH = 2000;

export type ReportAssistErrors = Partial<
  Record<keyof ReportAssistInput, string>
>;

export function validateAssistInput(
  input: ReportAssistInput,
): ReportAssistErrors {
  const errors: ReportAssistErrors = {};
  const length = Array.from(input.notes.trim()).length;
  if (length < ASSIST_NOTES_MIN_LENGTH)
    errors.notes = `Describe lo que has visto con al menos ${ASSIST_NOTES_MIN_LENGTH} caracteres para pedir ayuda a la IA.`;
  else if (length > ASSIST_NOTES_MAX_LENGTH)
    errors.notes = `El relato no puede superar los ${ASSIST_NOTES_MAX_LENGTH} caracteres.`;
  if (input.targetUrl.trim()) {
    const urlError = validateTargetUrl(input.targetUrl);
    if (urlError) errors.targetUrl = urlError;
  }
  return errors;
}

/** Origen y ruta, sin consulta ni fragmento: pueden llevar datos personales. */
export function redactTargetUrl(rawUrl: string): string {
  if (!rawUrl.trim()) return '';
  try {
    const url = new URL(rawUrl.trim());
    return url.origin + url.pathname;
  } catch {
    return '';
  }
}

export function isReportCategory(value: unknown): value is ReportCategory {
  return (
    typeof value === 'string' &&
    (REPORT_CATEGORY_VALUES as readonly string[]).includes(value)
  );
}
