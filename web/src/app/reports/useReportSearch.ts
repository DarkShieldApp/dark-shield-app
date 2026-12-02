'use client';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useAuth } from '../../components/AuthProvider';
import { createBrowserSupabaseClient } from '../../lib/supabase/client';
import { isUuid } from '../../lib/uuid';
import {
  resolveQueryState,
  type ReportQueryResult,
} from '../../lib/reports/query';
import {
  REPORTS_PAGE_SIZE,
  fetchReportsPage,
  mergeReportPages,
  prepareQueryTarget,
  type QueryFailure,
  type ReportSearchQuery,
} from '../../lib/reports/search';
export const RESULTS_HEADING_ID = 'report-results-heading';
export function useReportSearch() {
  const { account, session } = useAuth();
  const canAssess =
    account?.authorization.permissions.includes('assessments.submit');
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<'page' | 'domain'>('page');
  const [queryInvalid, setQueryInvalid] = useState(false);
  const [activeQuery, setActiveQuery] = useState<ReportSearchQuery | null>(
    null,
  );
  const [queryLoading, setQueryLoading] = useState(false);
  const [queryResult, setQueryResult] = useState<ReportQueryResult | null>(
    null,
  );
  const [queryError, setQueryError] = useState<QueryFailure | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<QueryFailure | null>(null);
  // Cada petición de foco es un objeto nuevo, para que el efecto se repita.
  const [focusRequest, setFocusRequest] = useState<{ id: string } | null>(null);
  const searchAbort = useRef<AbortController | null>(null);
  const queryView = resolveQueryState({
    isLoading: queryLoading,
    result: queryResult,
    error: queryError,
    query: activeQuery,
  });
  const moreView = moreError ? resolveQueryState({ error: moreError }) : null;
  const moreFailure = moreView?.status === 'error' ? moreView : null;
  useEffect(() => () => searchAbort.current?.abort(), []);

  useEffect(() => {
    if (focusRequest) document.getElementById(focusRequest.id)?.focus();
  }, [focusRequest]);

  function focusQueryInput() {
    document.getElementById('query')?.focus();
  }

  // Consulta de solo lectura (HU-01/T4 y T9): una búsqueda nueva cancela la
  // anterior y su paginación para que no se mezclen respuestas.
  async function runSearch(next: ReportSearchQuery) {
    searchAbort.current?.abort();
    const controller = new AbortController();
    searchAbort.current = controller;
    setActiveQuery(next);
    setQueryLoading(true);
    setQueryResult(null);
    setQueryError(null);
    setLoadingMore(false);
    setMoreError(null);
    const outcome = await fetchReportsPage(next, null, {
      signal: controller.signal,
    });
    if (controller.signal.aborted) return;
    setQueryLoading(false);
    setQueryResult(outcome.result ?? null);
    setQueryError(outcome.error ?? null);
    setFocusRequest({ id: RESULTS_HEADING_ID });
  }

  async function loadMore() {
    const cursor = queryResult?.nextCursor;
    const signal = searchAbort.current?.signal;
    if (!activeQuery || !queryResult || !cursor || loadingMore) return;
    setLoadingMore(true);
    setMoreError(null);
    const outcome = await fetchReportsPage(activeQuery, cursor, { signal });
    if (signal?.aborted) return;
    setLoadingMore(false);
    if (outcome.error) {
      setMoreError(outcome.error);
      return;
    }
    const merged = mergeReportPages(queryResult, outcome.result);
    setQueryResult(merged);
    const firstNew = merged.items[queryResult.items.length];
    if (firstNew) setFocusRequest({ id: `report-${firstNew.id}` });
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const target = prepareQueryTarget(query, scope);
    if (!target) {
      setQueryInvalid(true);
      return;
    }
    setQueryInvalid(false);
    setQuery(target);
    const href = '/reports?' + new URLSearchParams({ scope, target });
    if (location.pathname + location.search !== href)
      window.history.pushState(null, '', href);
    void runSearch({ scope, target });
  }

  useEffect(() => {
    function restore() {
      const params = new URLSearchParams(location.search);
      const scope = params.get('scope') === 'domain' ? 'domain' : 'page';
      const target = prepareQueryTarget(params.get('target') ?? '', scope);
      setScope(scope);
      setQuery(target ?? '');
      setQueryInvalid(false);
      if (target) {
        const safe = '/reports?' + new URLSearchParams({ scope, target });
        if (location.pathname + location.search !== safe)
          window.history.replaceState(null, '', safe);
        void runSearch({ scope, target });
        return;
      }
      searchAbort.current?.abort();
      setQueryLoading(false);
      setActiveQuery(null);
      setQueryResult(null);
      setQueryError(null);
    }
    let active = true;
    void Promise.resolve().then(() => {
      if (active) restore();
    });
    window.addEventListener('popstate', restore);
    return () => {
      active = false;
      window.removeEventListener('popstate', restore);
    };
  }, []);
  const ids = queryResult?.items.map((item) => item.id).join(',') ?? '';
  const token = session?.access_token;
  const [ownership, setOwnership] = useState<{
    ids: string;
    token: string;
    own: string[] | null;
  } | null>(null);
  useEffect(() => {
    if (!canAssess || !token || !ids) return;
    let active = true;
    async function readOwn() {
      const client = createBrowserSupabaseClient();
      const own: string[] = [];
      const list = ids.split(',');
      for (let offset = 0; offset < list.length; offset += 100) {
        const { data, error } = await client.rpc('my_report_ids', {
          candidates: list.slice(offset, offset + 100),
        });
        if (error || !Array.isArray(data) || !data.every(isUuid))
          throw new Error('Autoría no disponible');
        own.push(...data);
      }
      const current = await client.auth.getSession();
      if (
        active &&
        token &&
        !current.error &&
        current.data.session?.access_token === token
      ) {
        setOwnership({ ids, token, own });
      }
    }
    void readOwn().catch(() => {
      if (active) setOwnership({ ids, token, own: null });
    });
    return () => {
      active = false;
    };
  }, [ids, token, canAssess]);
  async function refresh(id: string) {
    if (!activeQuery || !queryResult) return false;
    const signal = searchAbort.current?.signal;
    let cursor: string | null = null;
    for (let n = 0; n < queryResult.items.length; n += REPORTS_PAGE_SIZE) {
      const outcome = await fetchReportsPage(activeQuery, cursor, { signal });
      if (signal?.aborted || !outcome.result) return false;
      const item = outcome.result.items.find((row) => row.id === id);
      if (item) {
        setQueryResult(
          (current) =>
            current && {
              ...current,
              items: current.items.map((row) => (row.id === id ? item : row)),
            },
        );
        return item.credibility != null;
      }
      cursor = outcome.result.nextCursor;
      if (!cursor) break;
    }
    return false;
  }
  const returnTo = activeQuery
    ? '/reports?' +
      new URLSearchParams({
        scope: activeQuery.scope,
        target: activeQuery.target,
      })
    : '/reports';
  return {
    query,
    setQuery,
    scope,
    setScope,
    queryInvalid,
    setQueryInvalid,
    activeQuery,
    queryView,
    moreFailure,
    loadingMore,
    focusQueryInput,
    runSearch,
    loadMore,
    search,
    refresh,
    returnTo,
    ownership:
      canAssess && ownership?.ids === ids && ownership.token === token
        ? ownership
        : null,
  };
}
