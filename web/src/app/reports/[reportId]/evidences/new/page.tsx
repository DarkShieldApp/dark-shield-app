import { notFound } from 'next/navigation';
import PermissionGuard from '../../../../../components/PermissionGuard';
import { isUuid } from '../../../../../lib/uuid';
import EvidenceForm from '../../../EvidenceForm';
import { prepareQueryTarget } from '../../../../../lib/reports/search';
export const metadata = { title: 'Añadir evidencias' };
export default async function EvidencePage({
  params,
  searchParams,
}: {
  params: Promise<{ reportId: string }>;
  searchParams: Promise<{ next?: string }>;
}) {
  const { reportId } = await params;
  if (!isUuid(reportId)) notFound();
  const { next } = await searchParams;
  let returnTo = '/reports';
  if (typeof next === 'string' && next.startsWith('/reports?')) {
    const query = new URLSearchParams(next.slice(9));
    const scope = query.get('scope') === 'domain' ? 'domain' : 'page';
    const target = prepareQueryTarget(query.get('target') ?? '', scope);
    if (target) returnTo += '?' + new URLSearchParams({ scope, target });
  }
  const route =
    '/reports/' +
    reportId +
    '/evidences/new?' +
    new URLSearchParams({ next: returnTo });
  return (
    <div className="reading">
      <header className="page-heading">
        <h1>Añadir evidencias</h1>
        <p>
          Reporte <code>{reportId}</code>
        </p>
      </header>
      <PermissionGuard permission="evidences.add" returnTo={route}>
        <EvidenceForm key={reportId} reportId={reportId} returnTo={returnTo} />
      </PermissionGuard>
    </div>
  );
}
