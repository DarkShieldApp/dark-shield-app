import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import {
  validateAssistInput,
  type ReportAssistInput,
  type ReportAssistSuggestion,
} from '../../lib/reports/assist';
import { ReportApiError } from '../report-error';
import { authorizeReportCreator } from '../reports';
import {
  DEFAULT_DEEPSEEK_MODEL,
  requestReportSuggestion,
} from './report-assist-core';

export function parseAssistPayload(rawBody: unknown): ReportAssistInput {
  if (typeof rawBody !== 'object' || rawBody === null || Array.isArray(rawBody))
    throw new ReportApiError(
      400,
      'INVALID_PAYLOAD',
      'El cuerpo de la petición debe ser un objeto JSON válido.',
    );
  const record = rawBody as Record<string, unknown>;
  if (Object.keys(record).some((key) => !['notes', 'targetUrl'].includes(key)))
    throw new ReportApiError(
      400,
      'INVALID_PAYLOAD',
      'La petición contiene campos no admitidos.',
    );
  const notes = record.notes ?? '';
  const targetUrl = record.targetUrl ?? '';
  if (typeof notes !== 'string' || typeof targetUrl !== 'string')
    throw new ReportApiError(
      400,
      'INVALID_FIELD_TYPE',
      'Los campos "notes" y "targetUrl" deben ser cadenas de texto.',
    );
  const input = { notes: notes.trim(), targetUrl: targetUrl.trim() };
  const errors = validateAssistInput(input);
  if (Object.keys(errors).length > 0)
    throw new ReportApiError(
      400,
      'VALIDATION_ERROR',
      errors.notes ?? errors.targetUrl ?? 'La petición no es válida.',
    );
  return input;
}

/**
 * Límite de uso para no agotar los créditos de la clave compartida de clase.
 * Se guarda en memoria del proceso: basta para la práctica y se reinicia al
 * arrancar el servidor. En producción iría en la base de datos (HU-23).
 */
export const ASSIST_USER_LIMIT = 5;
export const ASSIST_USER_WINDOW_MS = 10 * 60_000;
export const ASSIST_DEFAULT_DAILY_LIMIT = 50;

const userCalls = new Map<string, number[]>();
let dailyCount = { day: '', count: 0 };

export function resetAssistUsage() {
  userCalls.clear();
  dailyCount = { day: '', count: 0 };
}

function dailyLimit(): number {
  // Una variable vacía (como en .env.example) usa el valor por defecto, no 0.
  const text = process.env.AI_DAILY_LIMIT?.trim();
  const raw = text ? Number(text) : NaN;
  return Number.isInteger(raw) && raw >= 0 ? raw : ASSIST_DEFAULT_DAILY_LIMIT;
}

/** Reserva una llamada o lanza 429 si el usuario o el servidor superan su cupo. */
export function reserveAssistCall(userId: string, now = Date.now()) {
  const day = new Date(now).toISOString().slice(0, 10);
  if (dailyCount.day !== day) dailyCount = { day, count: 0 };
  if (dailyCount.count >= dailyLimit())
    throw new ReportApiError(
      429,
      'AI_DAILY_LIMIT',
      'Se ha alcanzado el límite diario de la ayuda de IA. Rellena el reporte manualmente.',
    );
  const recent = (userCalls.get(userId) ?? []).filter(
    (time) => now - time < ASSIST_USER_WINDOW_MS,
  );
  if (recent.length >= ASSIST_USER_LIMIT)
    throw new ReportApiError(
      429,
      'AI_RATE_LIMITED',
      'Has pedido muchas sugerencias seguidas. Espera unos minutos o rellena el reporte manualmente.',
    );
  recent.push(now);
  userCalls.set(userId, recent);
  dailyCount.count += 1;
}

export interface AssistDependencies {
  authClient?: SupabaseClient;
  fetchImpl?: typeof fetch;
}

/** HU-12: valida, autoriza y pide a la IA un borrador del reporte. */
export async function suggestReport(
  rawBody: unknown,
  accessToken: string | null,
  deps: AssistDependencies = {},
): Promise<{ suggestion: ReportAssistSuggestion; model: string }> {
  const input = parseAssistPayload(rawBody);
  const userId = await authorizeReportCreator(accessToken, deps.authClient);

  const apiKey = process.env.DEEPSEEK_API_KEY?.trim();
  if (!apiKey)
    throw new ReportApiError(
      503,
      'AI_NOT_CONFIGURED',
      'La ayuda de IA no está configurada en el servidor.',
    );
  const model = process.env.DEEPSEEK_MODEL?.trim() || DEFAULT_DEEPSEEK_MODEL;
  // Cada intento cuenta, aunque falle, porque el proveedor puede cobrarlo igual.
  reserveAssistCall(userId);
  const suggestion = await requestReportSuggestion(input, {
    apiKey,
    model,
    fetchImpl: deps.fetchImpl,
  });
  return { suggestion, model };
}
