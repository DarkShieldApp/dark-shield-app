export type Mode = 'login' | 'register' | 'reset' | 'update';
export function AccountFields({ mode }: { mode: Mode }) {
  return (
    <>
      {mode === 'login' && (
        <label>
          Nombre de usuario o correo
          <input name="identifier" autoComplete="username" required />
        </label>
      )}
      {mode === 'register' && (
        <label>
          Nombre de usuario
          <input
            name="username"
            autoComplete="username"
            minLength={3}
            maxLength={30}
            pattern="[a-zA-Z0-9_]{3,30}"
            required
          />
          <small>De 3 a 30 letras, números o guiones bajos.</small>
        </label>
      )}
      {(mode === 'register' || mode === 'reset') && (
        <label>
          Correo electrónico
          <input name="email" type="email" autoComplete="email" required />
        </label>
      )}
      {mode !== 'reset' && (
        <label>
          {mode === 'update' ? 'Nueva contraseña' : 'Contraseña'}
          <input
            name="password"
            type="password"
            autoComplete={
              mode === 'login' ? 'current-password' : 'new-password'
            }
            required
          />
        </label>
      )}
      {mode === 'update' && (
        <label>
          Confirmar nueva contraseña
          <input
            name="repeat"
            type="password"
            autoComplete="new-password"
            required
          />
        </label>
      )}
    </>
  );
}
