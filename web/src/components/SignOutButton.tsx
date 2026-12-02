'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from './AuthProvider';

export default function SignOutButton() {
  const { signOut } = useAuth();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <div className="account-exit">
      <button
        disabled={busy}
        className="btn-secondary"
        onClick={async () => {
          setBusy(true);
          setFailed(false);
          try {
            await signOut();
            router.replace('/reports');
          } catch {
            setFailed(true);
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? 'Cerrando sesión…' : 'Cerrar sesión'}
      </button>
      {failed && <p role="alert">No se pudo cerrar la sesión.</p>}
    </div>
  );
}
