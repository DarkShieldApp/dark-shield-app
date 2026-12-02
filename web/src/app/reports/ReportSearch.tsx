'use client';
import { ReportSummaryCard } from '../../components/ReportSummaryCard';
import { Mark } from '../../components/Mark';
import { describeQueryStatus } from '../../lib/reports/search';
import { RESULTS_HEADING_ID, useReportSearch } from './useReportSearch';
import styles from './search.module.css';
const INVALID_QUERY_MESSAGE =
  'Introduce una URL válida con HTTP o HTTPS, sin usuario ni contraseña.';

export default function ReportSearch() {
  const {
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
    ownership,
  } = useReportSearch();
  return (
    <>
      <header className={styles.hero}>
        <div>
          <h1>Consultar reportes</h1>
          <p>
            Explora experiencias de la comunidad sobre posibles patrones oscuros
            en la web.
          </p>
        </div>
        <div className={styles.emblem} aria-hidden="true">
          <Mark />
        </div>
      </header>
      <section className={styles.searchCard}>
        <h2>¿Qué página quieres consultar?</h2>
        <div
          className={styles.scopeSwitch}
          role="group"
          aria-label="Ámbito de búsqueda"
        >
          <button
            type="button"
            className={
              scope === 'page' ? styles.scopeActive : styles.scopeButton
            }
            aria-pressed={scope === 'page'}
            onClick={() => {
              setScope('page');
              setQueryInvalid(false);
            }}
          >
            Página
          </button>
          <button
            type="button"
            className={
              scope === 'domain' ? styles.scopeActive : styles.scopeButton
            }
            aria-pressed={scope === 'domain'}
            onClick={() => {
              setScope('domain');
              setQueryInvalid(false);
            }}
          >
            Dominio
          </button>
        </div>
        <form className={styles.searchForm} onSubmit={search}>
          <label className={styles.inputLabel} htmlFor="query">
            {scope === 'page' ? 'URL de página' : 'Dominio o URL'}
          </label>

          <input
            id="query"
            aria-invalid={queryInvalid}
            aria-describedby="query-hint"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setQueryInvalid(false);
            }}
            placeholder={
              scope === 'page' ? 'https://ejemplo.com/pagina' : 'ejemplo.com'
            }
          />
          <button className={styles.primaryButton} type="submit">
            Consultar <span>→</span>
          </button>
        </form>
        <div className={styles.searchHint} id="query-hint">
          {scope === 'page'
            ? 'La búsqueda ignora los parámetros y fragmentos de la URL.'
            : 'Incluye páginas del mismo dominio registrable.'}
        </div>
      </section>
      <div className={styles.listHeading}>
        <div>
          <h2 id={RESULTS_HEADING_ID} tabIndex={-1}>
            Reportes de la comunidad
          </h2>
          <p>
            {activeQuery
              ? `Resultados para ${activeQuery.scope === 'page' ? 'la página' : 'el dominio'} ${activeQuery.target}`
              : ''}
          </p>
        </div>
        {queryView.status === 'success' && (
          <span className={styles.order}>Más recientes primero</span>
        )}
      </div>
      <p className={styles.srOnly} role="status">
        {queryInvalid ? INVALID_QUERY_MESSAGE : describeQueryStatus(queryView)}
      </p>
      {!queryInvalid && queryView.status === 'success' ? (
        <>
          <ul
            className={styles.reportList}
            aria-labelledby={RESULTS_HEADING_ID}
          >
            {queryView.items.map((item) => (
              <li key={item.id}>
                <ReportSummaryCard
                  report={item}
                  returnTo={returnTo}
                  ownershipFailed={ownership?.own === null}
                  own={ownership?.own?.includes(item.id) ?? null}
                  onSaved={() => refresh(item.id)}
                />
              </li>
            ))}
          </ul>
          {(queryView.nextCursor || moreFailure) && (
            <div className={styles.loadMore}>
              {moreFailure && (
                <p className={styles.error}>{moreFailure.message}</p>
              )}
              {queryView.nextCursor &&
                (!moreFailure || moreFailure.canRetry) && (
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    disabled={loadingMore}
                    onClick={loadMore}
                  >
                    {loadingMore
                      ? 'Cargando…'
                      : moreFailure
                        ? 'Reintentar'
                        : 'Cargar más'}
                  </button>
                )}
            </div>
          )}
        </>
      ) : (
        <section
          className={styles.emptyCard}
          aria-labelledby="query-state-title"
          aria-busy={queryView.status === 'loading'}
        >
          <span className={styles.emptyIcon} aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
            >
              <circle cx="10.5" cy="10.5" r="6.5" />
              <path d="m16 16 5 5" />
            </svg>
          </span>
          {queryInvalid ? (
            <>
              <h3 id="query-state-title">Revisa la dirección</h3>
              <p>{INVALID_QUERY_MESSAGE}</p>
              <button
                type="button"
                className={styles.textButton}
                onClick={focusQueryInput}
              >
                Corregir la dirección <span>→</span>
              </button>
            </>
          ) : queryView.status === 'loading' ? (
            <>
              <h3 id="query-state-title">Buscando reportes…</h3>
              <p>
                Consultando los reportes publicados para {activeQuery?.target}.
              </p>
            </>
          ) : queryView.status === 'empty' ? (
            <>
              <h3 id="query-state-title">Sin reportes para esta búsqueda</h3>
              <p>
                {queryView.message} Que no haya reportes no significa que la
                página esté libre de patrones oscuros.
              </p>
              <button
                type="button"
                className={styles.textButton}
                onClick={focusQueryInput}
              >
                Probar otra dirección <span>→</span>
              </button>
            </>
          ) : queryView.status === 'error' ? (
            <>
              <h3 id="query-state-title">No se pudo completar la consulta</h3>
              <p>{queryView.message}</p>
              {queryView.canRetry && activeQuery ? (
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={() => void runSearch(activeQuery)}
                >
                  Reintentar
                </button>
              ) : (
                <button
                  type="button"
                  className={styles.textButton}
                  onClick={focusQueryInput}
                >
                  Corregir la búsqueda <span>→</span>
                </button>
              )}
            </>
          ) : (
            <>
              <h3 id="query-state-title">Empieza con una búsqueda</h3>
              <p>
                Introduce la dirección de una página para buscar reportes
                relacionados.
              </p>
              <button
                type="button"
                className={styles.textButton}
                onClick={focusQueryInput}
              >
                Introducir una dirección <span>→</span>
              </button>
            </>
          )}
        </section>
      )}
    </>
  );
}
