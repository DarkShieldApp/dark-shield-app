'use client';
import { useState, type FormEvent } from 'react';
import { getAccessToken } from '../../../lib/supabase/session';

type Alert = {
  id: string | number;
  occurred_at: string;
  kind: string;
  objective: string;
  subject: string;
  actor: string | null;
  target: string | null;
  decision: string | null;
};
type Sanction = {
  id: string;
  subject: string;
  actor: string | null;
  scope: string;
  automatic: boolean;
  expires_at: string | null;
  active: boolean;
};
export default function AbusePanel() {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [sanctions, setSanctions] = useState<Sanction[]>([]);
  const [alertCursor, setAlertCursor] = useState('');
  const [sanctionCursor, setSanctionCursor] = useState('');
  const [userId, setUserId] = useState('');
  const [until, setUntil] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(
    'Pulsa Actualizar para cargar las alertas.',
  );
  async function call(path: string, body?: Record<string, unknown>) {
    const token = await getAccessToken();
    if (!token) throw new Error('Sesión no disponible.');
    const response = await fetch('/api/admin/abuse' + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      cache: 'no-store',
    });
    if (!response.ok)
      throw new Error(`Operación rechazada (${response.status}).`);
    return response.json();
  }
  async function load(a = '', s = '') {
    const params = new URLSearchParams();
    if (a) params.set('beforeAlert', a);
    if (s) params.set('beforeSanction', s);
    const data = await call('?' + params);
    setAlerts(data.alerts);
    setSanctions(data.sanctions);
    setAlertCursor(a);
    setSanctionCursor(s);
  }
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setMessage('');
    try {
      await action();
      setMessage('Operación completada.');
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : 'Error de comunicación.',
      );
    } finally {
      setBusy(false);
    }
  }
  function mutate(body: Record<string, unknown>) {
    return run(async () => {
      await call('', body);
      await load(alertCursor, sanctionCursor);
    });
  }
  function impose(event: FormEvent) {
    event.preventDefault();
    if (
      !until &&
      !window.confirm(
        '¿Aplicar una suspensión manual sin fecha de caducidad, reversible por un administrador?',
      )
    )
      return;
    void mutate({
      operation: 'impose',
      userId,
      until: until ? new Date(until).toISOString() : null,
    });
  }
  return (
    <section>
      <h1>Administración anti-abuso (HU-23)</h1>
      <p>
        Alertas de seguridad y suspensiones. No se eliminan cuentas ni
        contribuciones.
      </p>
      <button
        className="btn-primary"
        disabled={busy}
        onClick={() => void run(() => load())}
      >
        Actualizar / primera página
      </button>
      <p role="status" aria-live="polite">
        {message}
      </p>
      <h2>Aplicar suspensión manual de escritura</h2>
      <form onSubmit={impose}>
        <label>
          UUID del usuario{' '}
          <input
            required
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
          />
        </label>{' '}
        <label>
          Caducidad (opcional){' '}
          <input
            type="datetime-local"
            value={until}
            onChange={(e) => setUntil(e.target.value)}
          />
        </label>{' '}
        <button disabled={busy} className="btn-secondary">
          Aplicar
        </button>
      </form>
      <h2>Alertas</h2>
      <p>Los identificadores de red y acceso están seudonimizados.</p>
      <ul>
        {alerts.map((a) => (
          <li key={a.id}>
            <strong>{a.kind}</strong> · {a.objective} ·{' '}
            {new Date(a.occurred_at).toLocaleString()}
            <br />
            Usuario/objetivo: <code>{a.actor ?? a.target ?? a.subject}</code>
            <br />
            {a.decision ?? 'Pendiente de revisión'}{' '}
            {!a.decision && (
              <>
                <button
                  disabled={busy}
                  onClick={() =>
                    void mutate({
                      operation: 'review',
                      alertId: String(a.id),
                      decision: 'confirmed',
                    })
                  }
                >
                  Confirmar
                </button>{' '}
                <button
                  disabled={busy}
                  onClick={() =>
                    void mutate({
                      operation: 'review',
                      alertId: String(a.id),
                      decision: 'dismissed',
                    })
                  }
                >
                  Descartar
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
      {alerts.length === 100 && (
        <button
          disabled={busy}
          onClick={() =>
            void run(() => load(String(alerts.at(-1)!.id), sanctionCursor))
          }
        >
          Más alertas
        </button>
      )}
      <h2>Sanciones y bloqueos</h2>
      <ul>
        {sanctions.map((s) => (
          <li key={s.id}>
            <strong>
              {s.scope} · {s.automatic ? 'Automática' : 'Manual'}
            </strong>{' '}
            · {s.active ? 'Activa' : 'Inactiva'}
            <br />
            <code>{s.actor ?? s.subject}</code>
            <br />
            Caducidad:{' '}
            {s.expires_at
              ? new Date(s.expires_at).toLocaleString()
              : 'Sin caducidad'}{' '}
            {s.active && (
              <button
                disabled={busy}
                onClick={() =>
                  void mutate({ operation: 'lift', sanctionId: s.id })
                }
              >
                Levantar
              </button>
            )}
          </li>
        ))}
      </ul>
      {sanctions.length === 100 && (
        <button
          disabled={busy}
          onClick={() =>
            void run(() => load(alertCursor, sanctions.at(-1)!.id))
          }
        >
          Más sanciones
        </button>
      )}
    </section>
  );
}
