import 'server-only';

/** Limitador demostrativo por proceso; sustituir por almacenamiento compartido. */
const windows = new Map<string, number[]>();
const MAX_BUCKETS = 5_000;

function clientKey(request: Request) {
  // En despliegue, el proxy de confianza debe sobrescribir estos encabezados.
  const forwarded = request.headers
    .get('x-forwarded-for')
    ?.split(',')[0]
    ?.trim();
  return forwarded || request.headers.get('x-real-ip') || 'unknown';
}

export function abuseLimit(
  request: Request,
  action: string,
  max: number,
  windowMs = 60_000,
): Response | null {
  const now = Date.now();
  const key = `${action}:${clientKey(request)}`;
  const recent = (windows.get(key) ?? []).filter(
    (time) => now - time < windowMs,
  );
  if (recent.length >= max) {
    windows.set(key, recent);
    const retryAfter = Math.max(
      1,
      Math.ceil((windowMs - (now - recent[0]!)) / 1000),
    );
    return Response.json(
      {
        error: {
          code: 'RATE_LIMITED',
          message: 'Demasiadas solicitudes. Inténtalo de nuevo más tarde.',
        },
      },
      {
        status: 429,
        headers: {
          'Cache-Control': 'private, no-store',
          'Retry-After': String(retryAfter),
        },
      },
    );
  }
  recent.push(now);
  windows.set(key, recent);
  if (windows.size > MAX_BUCKETS) {
    for (const [bucket, timestamps] of windows) {
      if (!timestamps.some((time) => now - time < windowMs))
        windows.delete(bucket);
      if (windows.size <= MAX_BUCKETS) break;
    }
  }
  return null;
}
