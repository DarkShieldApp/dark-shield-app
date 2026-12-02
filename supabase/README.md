# Persistencia en Supabase

El conjunto inicial se aplica sobre un proyecto vacío. Estas seis migraciones sustituyen la secuencia del Sprint y requieren un esquema e historial de migraciones vacíos. Una instalación con el historial anterior necesita una transición coordinada por su operador. PostgreSQL mantiene los perfiles, roles y permisos y el historial de colaboración. Auth conserva las credenciales y Storage las imágenes.

| Orden | Migración   | Responsabilidad                                                       |
| ----- | ----------- | --------------------------------------------------------------------- |
| 1     | identity    | Roles, perfiles, alta de identidad y acceso por nombre                |
| 2     | access      | Política de confianza, permisos efectivos, administración y auditoría |
| 3     | reports     | Reportes normalizados, lectura pública y alta verificada              |
| 4     | evidences   | Metadatos de evidencias, bucket privado, RLS y confirmación           |
| 5     | assessments | Historial, revisión de política y envío concurrente                   |
| 6     | credibility | Agregados de evidencias y valoraciones                                |

## Entorno local

Desde la raíz, `npm ci` instala la CLI fijada. Con Docker en ejecución, `npm run supabase:start` inicia los servicios y aplica las migraciones. `npm run test:db` ejecuta pgTAP y `npm run test:assessments:e2e --workspace @darkshield/web` prueba escrituras con Auth, Storage y PostgREST. Las pruebas de concurrencia necesitan sesiones simultáneas mediante dblink. Usamos únicamente proyectos locales desechables para estas pruebas.

El cliente web usa la URL y la clave publicable del proyecto. El servidor necesita además `SUPABASE_SECRET_KEY` para el acceso por nombre, el alta normalizada de reportes, la confirmación de imágenes y la lectura de agregados de credibilidad. Las claves se configuran localmente a partir de `web/.env.example`. El comando `npm run supabase:check` comprueba la salud de Auth.

En desarrollo, Auth vuelve a `http://localhost:3000/login?emailConfirmed=1` al confirmar el alta y a `/login?resetPassword=1` al recuperar la cuenta. Las redirecciones permitidas se definen en `supabase/config.toml`. Con el servicio de correo local activo, la bandeja de Mailpit permite abrir ambos enlaces sin enviar correo externo. Las plantillas de `supabase/templates/` envían el hash de un solo uso en el fragmento del enlace. La web lo retira de la dirección, lo canjea con Auth según el tipo de correo y vincula la recuperación a la sesión devuelta. Recargar la página requiere solicitar un enlace nuevo. La recuperación actualiza únicamente la contraseña. Para desplegar esta versión, el equipo debe configurar en Auth ambas plantillas y autorizar las direcciones de retorno del entorno.

### Primera cuenta administradora

Una instalación nueva admite cero administradores. Tras el alta real de Auth, el operador SQL
autorizado verificará el proyecto, la identidad y el perfil activo por UUID. En una transacción,
bloqueará la fila del rol admin y el perfil elegido, comprobará que sigue sin existir un
administrador activo y actualizará únicamente el rol de esa fila. Verificará que cambió
exactamente una cuenta y que existe un administrador activo antes de confirmar. Ante cualquier
discrepancia revertirá la transacción. Registrar responsable, autorización y fecha en el
registro operativo del equipo. Este bootstrap de propietario es independiente de la auditoría
de operaciones JWT. La migración y el arranque nunca seleccionan una cuenta para promoverla.

Las suites de identidad comprueban ACL, RPC y auditoría con los roles de la Data API. Las pruebas de concurrencia inspeccionan bloqueos reales y el orden de las operaciones.

## Transacciones y acceso a los datos

La tabla de valoraciones permanece cerrada a los clientes. La RPC bajo `READ COMMITTED` bloquea la política, el perfil, la asignación del permiso y el reporte, en ese orden. Comprueba la revisión observada por el backend y obtiene la identidad de la sesión. La fecha es el máximo entre el reloj real y la fecha anterior del mismo par más un microsegundo. Los índices por reporte y valorador permiten recuperar la última opinión. Una fecha histórica infinita requiere intervención del operador. Las FK restringen el borrado de reportes y perfiles referenciados.

Los cambios administrativos serializan el acceso al rol administrador y revalidan al actor bajo bloqueo. Un cambio efectivo y su fila de auditoría comparten transacción. Los reintentos sin cambio conservan las fechas. La [guía de pruebas](../docs/testing.md) describe el entorno aislado y la [vista de datos](../docs/diagrams/data-model.md) identifica las relaciones principales.
