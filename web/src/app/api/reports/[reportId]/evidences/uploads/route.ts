import { PRIVATE_HEADERS } from '../../../../../../server/http';
import { NextResponse } from 'next/server';
import { extractBearerToken } from '../../../../../../server/session';
import { runEvidenceOperation } from '../../../../../../server/evidence-access';
import { requestEvidenceUploads } from '../../../../../../server/evidences';
import { abuseLimit } from '../../../../../../server/abuse-limit';

interface RouteContext {
  params: Promise<{ reportId: string }>;
}

// HU-06/T4, paso 1: valida lo declarado y devuelve URL firmadas de subida.
export async function POST(request: Request, { params }: RouteContext) {
  const limited = abuseLimit(request, 'evidence-upload-reservation', 10);
  if (limited) return limited;
  const { reportId } = await params;
  const { status, body } = await runEvidenceOperation(201, () =>
    requestEvidenceUploads({
      reportId,
      accessToken: extractBearerToken(request.headers.get('authorization')),
      readBody: () => request.json(),
    }),
  );
  return NextResponse.json(body, {
    status,
    headers: PRIVATE_HEADERS,
  });
}
