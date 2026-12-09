import { submitAssessment } from '../../../../../server/assessments';
import { abuseLimit } from '../../../../../server/abuse-limit';

export async function POST(
  request: Request,
  context: { params: Promise<{ reportId: string }> },
) {
  const limited = abuseLimit(request, 'assessment', 20);
  return limited ?? submitAssessment(request, context);
}
