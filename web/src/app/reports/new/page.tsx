import {
  createReportHref,
  reportQueryReturn,
} from '../../../lib/reports/search';
import PermissionGuard from '../../../components/PermissionGuard';
import { ReportForm } from '../../../components/ReportForm';
export const metadata = { title: 'Crear reporte' };
export default async function NewReportPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const returnTo = reportQueryReturn((await searchParams).next);
  return (
    <div className="reading">
      <header className="page-heading">
        <h1>Crear reporte</h1>
        <p>
          Describe lo que encontraste y cómo reproducirlo para que otras
          personas puedan revisarlo.
        </p>
      </header>
      <PermissionGuard
        permission="reports.create"
        returnTo={createReportHref(returnTo)}
      >
        <ReportForm returnTo={returnTo} />
      </PermissionGuard>
    </div>
  );
}
