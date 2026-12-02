import { parse as parsePublicSuffix } from 'tldts';
import { QUERY_ERROR_CODES, type ReportQueryScope } from '../lib/reports/query';
import { ReportApiError } from './report-error';
import { decodeCursor } from './cursor';

const CONTROL_CHARS_REGEX = /[\u0000-\u001F\u007F]/;
const MAX_TARGET_URL_LENGTH = 2048;

export interface NormalizedReportTarget {
  targetUrl: string;
  pageKey: string;
  targetHost: string;
  registrableDomain: string;
}

// HU-01/T2: Public Suffix List mantenida (tldts), incluida la sección privada,
// para que *.github.io o *.blogspot.com sean dominios registrables propios.
// Recibe hosts ya normalizados por WHATWG URL, no URLs completas.
const PUBLIC_SUFFIX_OPTIONS = {
  allowPrivateDomains: true,
  extractHostname: false,
  mixedInputs: false,
} as const;

function normalizeHost(hostname: string): string {
  // tldts no ignora el punto final del FQDN ("example.com." → "com.").
  return hostname.toLowerCase().replace(/\.+$/, '');
}

function lookupPublicSuffix(hostname: string) {
  return parsePublicSuffix(normalizeHost(hostname), PUBLIC_SUFFIX_OPTIONS);
}

/**
 * Dominio registrable según la PSL. Cuando no existe (IP, `localhost` o un
 * sufijo público), devuelve el host: la columna no admite nulos y esos hosts
 * solo se consultan por página, porque el modo dominio los rechaza.
 */
export function extractRegistrableDomain(hostname: string): string {
  return lookupPublicSuffix(hostname).domain ?? normalizeHost(hostname);
}

export function normalizeReportTarget(rawUrl: string): NormalizedReportTarget {
  const parsed = new URL(rawUrl.trim());
  const targetHost = parsed.hostname.toLowerCase();
  const pageKey = `${parsed.protocol}//${parsed.host}${parsed.pathname}`;
  const registrableDomain = extractRegistrableDomain(targetHost);

  return {
    targetUrl: pageKey,
    pageKey,
    targetHost,
    registrableDomain,
  };
}

export interface NormalizedReportQuery {
  target: string;
  scope: ReportQueryScope;
  limit: number;
  cursor: { createdAt: string; id: string } | null;
  lookupKey: string;
}

const URL_WITH_SCHEME_REGEX = /^[a-z][a-z0-9+.-]*:\/\//i;

function invalidDomain(message: string): ReportApiError {
  return new ReportApiError(
    400,
    QUERY_ERROR_CODES.INVALID_TARGET_DOMAIN,
    message,
  );
}

/**
 * scope=domain: el host se obtiene con el parser WHATWG (minúsculas, IDN a
 * punycode, sin puerto ni ruta), también cuando se envía un dominio sin
 * esquema, y la clave es su dominio registrable según la PSL. Así coincide
 * con `registrable_domain`, que `normalizeReportTarget` calcula al crear.
 */
function resolveDomainLookupKey(rawTarget: string): string {
  const hasScheme = URL_WITH_SCHEME_REGEX.test(rawTarget);
  let parsed: URL;
  try {
    parsed = new URL(hasScheme ? rawTarget : `http://${rawTarget}`);
  } catch {
    throw invalidDomain('El formato del dominio no es válido.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw invalidDomain(
      'La URL para búsqueda por dominio debe usar http o https.',
    );
  }

  if (parsed.username !== '' || parsed.password !== '') {
    throw invalidDomain('El dominio no puede contener credenciales.');
  }

  const suffixInfo = lookupPublicSuffix(parsed.hostname);
  if (suffixInfo.isIp) {
    throw invalidDomain(
      'Las direcciones IP solo se admiten en consultas con scope=page.',
    );
  }

  if (!suffixInfo.domain) {
    throw invalidDomain(
      'El objetivo de búsqueda no puede ser únicamente un sufijo público.',
    );
  }

  return suffixInfo.domain;
}

export function parseAndValidateQueryParams(
  rawParams: Record<string, unknown> | URLSearchParams,
): NormalizedReportQuery {
  const getParam = (key: string): string => {
    if (rawParams instanceof URLSearchParams) {
      return rawParams.get(key) ?? '';
    }
    const val = rawParams[key];
    if (typeof val === 'number') {
      return String(val);
    }
    return typeof val === 'string' ? val : '';
  };

  const rawScope = getParam('scope').trim().toLowerCase();
  if (rawScope !== 'page' && rawScope !== 'domain') {
    throw new ReportApiError(
      400,
      QUERY_ERROR_CODES.INVALID_SCOPE,
      'El parámetro "scope" es obligatorio y debe ser "page" o "domain".',
    );
  }
  const scope: ReportQueryScope = rawScope;

  const rawTarget = getParam('target').trim();
  if (!rawTarget) {
    throw new ReportApiError(
      400,
      QUERY_ERROR_CODES.MISSING_TARGET,
      'El parámetro "target" es obligatorio.',
    );
  }

  if (
    rawTarget.length > MAX_TARGET_URL_LENGTH ||
    CONTROL_CHARS_REGEX.test(rawTarget)
  ) {
    throw new ReportApiError(
      400,
      QUERY_ERROR_CODES.INVALID_TARGET,
      'El parámetro "target" contiene caracteres de control o supera la longitud máxima permitida.',
    );
  }

  let lookupKey: string;

  if (scope === 'page') {
    let parsed: URL;
    try {
      parsed = new URL(rawTarget);
    } catch {
      throw new ReportApiError(
        400,
        QUERY_ERROR_CODES.INVALID_TARGET_URL,
        'Para scope=page, target debe ser una URL absoluta http o https válida.',
      );
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new ReportApiError(
        400,
        QUERY_ERROR_CODES.INVALID_TARGET_URL,
        'El protocolo de la URL debe ser http o https.',
      );
    }

    if (parsed.username !== '' || parsed.password !== '') {
      throw new ReportApiError(
        400,
        QUERY_ERROR_CODES.INVALID_TARGET_URL,
        'La URL no puede contener credenciales de autenticación.',
      );
    }

    if (!parsed.hostname) {
      throw new ReportApiError(
        400,
        QUERY_ERROR_CODES.INVALID_TARGET_URL,
        'La URL debe incluir un nombre de host válido.',
      );
    }

    lookupKey = `${parsed.protocol}//${parsed.host}${parsed.pathname}`;
  } else {
    lookupKey = resolveDomainLookupKey(rawTarget);
  }

  let limit = 20;
  const rawLimit = getParam('limit').trim();
  if (rawLimit) {
    const parsedLimit = Number(rawLimit);
    if (
      !Number.isInteger(parsedLimit) ||
      parsedLimit < 1 ||
      parsedLimit > 100
    ) {
      throw new ReportApiError(
        400,
        QUERY_ERROR_CODES.INVALID_LIMIT,
        'El parámetro "limit" debe ser un número entero entre 1 y 100.',
      );
    }
    limit = parsedLimit;
  }

  let cursor: { createdAt: string; id: string } | null = null;
  const rawCursor = getParam('cursor').trim();
  if (rawCursor) {
    cursor = decodeCursor(rawCursor);
  }

  return {
    target: rawTarget,
    scope,
    limit,
    cursor,
    lookupKey,
  };
}
