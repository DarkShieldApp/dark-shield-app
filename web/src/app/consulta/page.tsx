import { redirect } from 'next/navigation';
import { isUuid } from '../../lib/uuid';
import { prepareQueryTarget } from '../../lib/reports/search';

export default async function LegacySearch({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const scope = params.scope === 'domain' ? 'domain' : 'page';
  const target =
    typeof params.target === 'string'
      ? prepareQueryTarget(params.target, scope)
      : null;
  const returnTo = target
    ? '/reports?' + new URLSearchParams({ scope, target })
    : '/reports';
  if (isUuid(params.reporte))
    redirect(
      '/reports/' +
        params.reporte +
        '/evidences/new?' +
        new URLSearchParams({ next: returnTo }),
    );
  redirect(returnTo);
}
