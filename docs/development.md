# Desarrollo local

## Preparar el clon

Instala Node.js 24 y npm 11 o 12. CI utiliza npm 12.2.1. Desde la raíz ejecuta `npm ci` para instalar los workspaces y la CLI de Supabase con el lockfile común. Los comandos de formato, pruebas unitarias y compilación pueden ejecutarse antes de configurar Supabase.

Con Docker en ejecución, `npm run supabase:start` inicia los servicios del proyecto local y aplica las [migraciones](../supabase/migrations/). `npm run supabase:status` muestra los puntos de acceso y claves locales. Copia [web/.env.example](../web/.env.example) a `web/.env` y completa:

| Variable                               | Valor del entorno local y uso                                                                                             |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`             | URL de la API local que muestra la CLI. Se admite HTTP en loopback.                                                       |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Clave publicable con prefijo `sb_publishable_`. El navegador la utiliza para Auth y las operaciones sujetas a RLS.        |
| `SUPABASE_SECRET_KEY`                  | Clave secreta con prefijo `sb_secret_` del mismo proyecto. Solo se carga en el servidor para las operaciones verificadas. |

Mantén el archivo fuera de Git y evita copiar la salida de la CLI en incidencias. Las variables `NEXT_PUBLIC_*` se incorporan al cliente durante la compilación. Reinicia Next.js tras cambiar el entorno y vuelve a compilar si utilizas `next start`.

## Desarrollar y probar el flujo

1. Ejecuta `npm run supabase:check` para comprobar la conexión con Auth y `npm run dev:web` para servir la aplicación en [localhost:3000](http://localhost:3000).
2. Registra una cuenta ficticia en `/login`. Abre el mensaje de confirmación en el buzón local que indica la CLI. Inicia sesión con correo o nombre de usuario y contraseña. `/profile` muestra el perfil de la cuenta.
3. Crea un reporte desde `/reports/new` con una URL de prueba. Búscalo por página o dominio en `/reports` y aporta una imagen ficticia. Para probar una valoración utiliza una segunda cuenta activa con permiso. La [guía de pruebas](testing.md) automatiza estos recorridos en su propio proyecto.
4. `npm run dev:extension` prepara el popup en un proceso aparte. Consulta las [instrucciones de carga](../extension/README.md). `npm run supabase:stop` detiene los servicios locales de desarrollo.

## Clientes Supabase

El cliente del navegador conserva y renueva la sesión. La API construye un cliente por petición, verifica el Bearer con Auth y consulta el perfil y las capacidades vigentes. Las operaciones privilegiadas se aíslan en módulos `server-only`. Para cambiar el acceso revisa las [decisiones de autorización](adr/README.md), el [dominio](domain-design.md) y las [reglas de persistencia](../supabase/README.md).

Desde la raíz, `npm run check` aplica las comprobaciones estáticas y compila. `npm test` ejecuta Vitest y `npm run test:coverage` exige los umbrales de CI. Los contratos se comprueban y publican en HTML local con los [comandos OpenAPI](api/README.md).
