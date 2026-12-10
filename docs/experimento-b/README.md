# Práctica P10 — Experimento B: HU-23 con Secure Tropos y DSM

## 1. Base del experimento

Implementación independiente sobre el árbol de trabajo de `dark-shield-app(2).zip` (HEAD del ZIP: `main`). Se han utilizado los dos PlantUML suministrados sin modificar su contenido. No se ha reutilizado una implementación del Experimento A ni se ha accedido a su prompt; no se puede certificar equivalencia entre ambos experimentos más allá de los requisitos de este encargo. No se ha enviado nada a GitHub ni a una base de datos real.

Stack real: Next.js 16 App Router, TypeScript, Supabase PostgreSQL 17 y Supabase Auth; Vitest 5 y pgTAP. Se respetan los permisos efectivos, la confianza vigente, el almacenamiento privado de evidencias, las proyecciones públicas y los recibos de las RPC existentes. Las rutas se han obtenido del repositorio, no de las referencias entre corchetes del prompt.

## 2. Contratos y parámetros

| Operación | Identidad | Límite | Ventana | Bloqueo |
|---|---|---:|---:|---|
| `POST /api/reports` | UUID autenticado | 5 | 3600 s | Resto de ventana deslizante |
| `POST /api/reports/[reportId]/evidences` | UUID autenticado | 20 | 3600 s | Resto de ventana deslizante |
| `POST /api/reports/[reportId]/assessments` | UUID autenticado | 30 | 3600 s | Resto de ventana deslizante |
| `GET /api/reports` | HMAC de IP verificada | 60 | 60 s | Resto de ventana deslizante |
| `POST /api/auth/sign-in` | IP y par identificador/IP | 5 fallos | 900 s | 900 s |
| Duplicados de reporte | Autor + page_key o hash normalizado | 1 | 86400 s para autor/página; hash global | HTTP 409 |
| Infracciones de escritura | UUID autenticado | 3 | 86400 s | Suspensión de escritura 86400 s |

Configuración persistente: `private.abuse_rules(objective,scope,max_requests,window_seconds,block_duration)`. `block_duration=0` significa que se usa el resto de la ventana deslizante, no que se ignora el bloqueo. Los rechazos por cuota o suspensión devuelven 429; los duplicados 409. Las ventanas se basan en `clock_timestamp()` de PostgreSQL, no en el reloj de Node. En producción, solo un operador de base de datos autorizado puede ajustar las reglas. Las RPC de administración no permiten cambiar umbrales.

El número máximo se admite; la petición siguiente que lo supera se rechaza. En login el quinto fallo activa el bloqueo. Los accesos exitosos no cuentan como fallos; una reserva pendiente consume provisionalmente un hueco hasta finalizar, evitando que varias peticiones paralelas rebasen el límite. Un fallo de infraestructura cancela la reserva, no se registra como contraseña incorrecta. Si el proceso cae antes de finalizar, la reserva deja de contar al expirar la ventana.

## 3. Diseño e implementación

- **Contadores compartidos:** tabla de acciones con índice `(objective,subject,occurred_at)`, bloqueo asesor transaccional por usuario o IP, y ventanas deslizantes. Las instancias Next.js no mantienen estado anti-abuso en memoria. Un resultado de negocio denegado se devuelve como JSON desde la RPC, en vez de lanzar una excepción que revertiría el contador y la alerta. La API convierte el resultado en HTTP 429/409.
- **Duplicados:** hash SHA-256 de título y descripción normalizados (minúsculas, espacios colapsados y separador inequívoco JSON), más búsqueda por autor/página en 24h. Los bloqueos de identidad y de hash serializan comprobación e inserción. No se crea una fila si hay duplicado.
- **Valoraciones:** se rechaza repetir la última acción del mismo usuario sobre el mismo reporte; cambiar de validate a invalidate o viceversa sigue permitido. El bloqueo por reporte detecta cohortes de cuentas distintas que votan en la misma dirección. Se conserva el historial y se marcan las valoraciones implicadas, no se sanciona automáticamente a las cuentas por una simple coincidencia. La credibilidad sigue ponderando por confianza (HU-09); las valoraciones sospechosas tienen peso cero mientras haya una alerta no descartada. Descartar todas las alertas asociadas restaura el peso vigente. La credibilidad se calcula bajo demanda, sin inventar una puntuación alternativa.
- **Sanciones:** registros de alcance `rate`, `login` o `write`. Las automáticas tienen fecha de caducidad obligatoria y las manuales pueden tener caducidad explícita o permanecer hasta decisión administrativa. Levantar una sanción conserva su historia, autor y fecha. No se desactivan ni borran perfiles, usuarios ni reportes. La expiración se comprueba al consultar; no requiere cron.
- **Auditoría mínima y append-only:** UUID de actor/objetivo cuando procede, HMAC para IP/identificador de acceso, tipo de evento y fecha. No almacena contraseña, token, email/usuario en claro ni contenido completo. RLS sin acceso directo, revocación de grants y trigger que impide UPDATE/DELETE/TRUNCATE del registro y de las decisiones. La revisión se inserta en tabla separada. Un superusuario capaz de cambiar el esquema puede desactivar triggers: no es inmutabilidad criptográfica frente al propietario de la infraestructura.
- **Defensa en profundidad:** las RPC originales de escritura se renombran y se revoca su EXECUTE directo. Las nuevas RPC conservan comprobaciones de permiso y reglas de negocio; la valoración deriva su identidad de `auth.uid()`. Se revocan las lecturas directas de reportes de anon/authenticated. Una vista de proyección con propietario `hu23_report_reader` (NOLOGIN, sin bypass RLS), accesible únicamente al servidor, conserva la política de visibilidad. Las comprobaciones de existencia para evidencias usan una RPC estrecha. El despliegue necesita permisos de migración para crear el rol; el rol no debe concederse al autenticador ni a usuarios de API. La API de lectura aplica la cuota antes de acceder a la vista.
- **Administración:** `GET /api/admin/abuse` lista alertas y sanciones, `POST /api/admin/abuse` acepta `impose`, `lift`, `review`; la identidad y el rol activo se verifican también en SQL. Interfaz `/admin/abuse`, enlazada desde el perfil del administrador, permite paginar, revisar, aplicar y levantar. Se usa el mecanismo Bearer existente, no cookies de sesión implícitas. No se exponen las tablas privadas.

## 4. Decisiones de interpretación y límites (validar con el equipo)

1. El DSM no define una cardinalidad ni duración para voto coordinado. Se reutilizan los valores YA acordados de tres infracciones y la ventana de una hora de valoraciones: tres cuentas distintas con última valoración del mismo sentido sobre el mismo reporte dentro de esa ventana. No se añade otro umbral numérico. Es una heurística, no evidencia concluyente de colusión. Un evento legítimo de mucha participación puede generar alerta; por eso la sanción no es automática y el administrador puede descartarla. El equipo debe validar esta interpretación y el peso cero provisional.
2. El hash idéntico es global, sin ventana, porque el requisito indica «o mismo hash». La ventana de 24h se aplica a autor/página. La normalización detecta diferencias triviales de formato, no similitud semántica ni paráfrasis. No se inventa una distancia de similitud. Un mismo texto legítimo reutilizado para otra página se rechazará según esta interpretación.
3. Login: bloqueo IP + par cuenta/IP, no cuenta global aislada. Así un atacante en otra red no puede bloquear por sí solo todos los accesos de una víctima. La contrapartida es que un atacante distribuido con muchas IP puede continuar intentos y una IP compartida (NAT) puede afectar a personas legítimas. Se unifica el acceso por correo y usuario de la web a la ruta protegida. Respuestas de credenciales genéricas, comprobación ficticia para usuario inexistente, sin prometer igualdad temporal perfecta. La URL pública de Supabase Auth sigue permitiendo llamadas directas al endpoint de GoTrue con la publishable key: la cuota HU-23 se aplica a la API de Next; hay que imponer controles del proveedor o un gateway/hook compatible para cubrir el acceso directo a Auth. No se ha configurado ese despliegue externo ni se afirma haber bloqueado todas las vías de fuerza bruta.
4. La cuota de escritura cuenta las solicitudes autorizadas y válidas que llegan a la RPC; una excepción de las restricciones de negocio revierte la transacción completa. Las peticiones malformadas o no autenticadas siguen rechazándose antes del contador. La creación de una evidencia se cuenta al confirmar la evidencia, no al emitir una URL temporal ni al subir bytes a Storage; las cuotas de carga y el DoS volumétrico requieren defensa adicional en infraestructura. Los rechazos confirmados de evidencia limpian la copia y el temporal conforme al flujo existente. No se eliminan reportes ni usuarios.
5. En producción, configurar el ingreso confiable según el apartado 5. Next.js App Router no proporciona por sí solo una IP remota verificable en el Request estándar. No se acepta arbitrariamente X-Forwarded-For. Si el encabezado confiable no está disponible, falla cerrado (503). La protección frente a DoS distribuido no equivale a protección de red completa. No se aplica una política de retención destructiva a la auditoría sin acuerdo; debe planificarse crecimiento/archivado.
6. Se han adaptado pruebas previas de lectura directa y login por correo que chocaban con los nuevos requisitos, y algunos dobles de prueba. El proyecto original permanece disponible en el ZIP de entrada. La suite histórica completa, el navegador y la migración real están pendientes de ejecución; pueden requerir cambios adicionales de fixtures (p. ej., tests previos que repiten una misma valoración o reportes). No se afirma que toda la CI esté verde.

## 5. Ejecutar localmente (Windows / PowerShell)

Necesitas Node.js 24 y npm 11 conforme a `package.json`, Docker Desktop iniciado y el repositorio descomprimido. Desde la raíz:

```powershell
npm ci
npx supabase start
npx supabase db reset --local
npx supabase status
Copy-Item web/.env.example web/.env.local
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

**Advertencia:** `db reset --local` reinicializa únicamente la base local desechable y borra sus datos. No usar `--linked` ni ejecutar contra producción. Si ya hay datos locales importantes, usar una instancia desechable o aplicar solo la nueva migración tras una copia de seguridad.

Completa `web/.env.local` con API URL, `sb_publishable_...`, `sb_secret_...` de tu Supabase local y el valor aleatorio obtenido como `ABUSE_HMAC_KEY`. Deja `ABUSE_TRUSTED_IP_HEADER` vacío y `ABUSE_LOCAL_MODE=true` para `next dev` local. El modo local representa todas las solicitudes como loopback y **no** funciona en producción. La clave HMAC debe ser la misma en todas las instancias; cambiarla reinicia la identidad efectiva de las cuotas IP/login. No la publiques ni uses prefijo `NEXT_PUBLIC_`.

```powershell
npm run dev:web
```

Entrar en `http://localhost:3000/admin/abuse` con una cuenta cuyo perfil ya tenga rol `admin`. Si no existe un administrador, en una BD local de pruebas el propietario puede asignar el rol a un UUID conocido:

```sql
update public.profiles set role_code = 'admin' where id = 'UUID_REAL_DE_TU_USUARIO';
```

En producción, configurar el proxy para sobrescribir SIEMPRE `X-DarkShield-Client-IP` con la IP del cliente verificada por el ingreso y bloquear el acceso directo al puerto de Next. Ejemplo orientativo para un Nginx que es el ingreso directo (si hay CDN delante, resolver su IP real según su configuración de confianza):

```nginx
location / {
    proxy_set_header X-DarkShield-Client-IP $remote_addr;
    proxy_set_header Host $host;
    proxy_pass http://127.0.0.1:3000;
}
```

Establecer `ABUSE_TRUSTED_IP_HEADER=x-darkshield-client-ip` y `ABUSE_LOCAL_MODE=false`. No usar el ejemplo con un ingreso no confiable ni permitir que el cliente alcance Next sin pasar por ese proxy.

## 6. Pruebas y estado verificable

Desde raíz:

```powershell
# Vitest: pruebas nuevas del Experimento B (dobles de RPC, no prueba de persistencia)
npm run test --workspace @darkshield/web -- tests/anti-abuse/hu23.test.ts
# Vitest: cobertura de integración del servicio de evidencias y compensación de objetos
npm run test --workspace @darkshield/web -- tests/evidences/evidences-api.test.ts
# pgTAP: base real local con migraciones y prueba dblink de concurrencia
npx supabase test db supabase/tests/database/anti-abuse
# Suite completa original + ampliaciones, incluida DB
npm run test
npm run test:db
# Comprobación suplementaria sin dependencias nativas de Vitest
node web/scripts/hu23-smoke.cjs
# Tipos, lint y contrato
npm run typecheck
npm run docs:api:lint
```

Si la versión de CLI instalada no admite una ruta de directorio, `npm run test:db` ejecuta la carpeta de pruebas configurada; también se pueden pasar los archivos individuales a `supabase test db`. La prueba dblink usa las credenciales de la instancia local desechable igual que la prueba de concurrencia previa del repositorio; no ejecutar contra un servidor compartido.

Resultados **realmente obtenidos** en el entorno de generación:

| Comprobación | Resultado |
|---|---|
| Smoke del guard TypeScript real, RPC simuladas | 4/4 escenarios superados (`resultado-smoke.txt`) |
| Sintaxis YAML y respuestas 429 de las cinco rutas y ruta admin | Comprobadas mediante js-yaml |
| TypeScript del proyecto completo | Incompleto: faltan `tldts` y `@playwright/test`; no se informaron errores en archivos HU-23 nuevos (`resultado-typecheck.txt`) |
| Vitest | No pudo arrancar: binding nativo de Rolldown para Linux ausente (ZIP incluye Windows) |
| Instalación de dependencias | DNS de npm no disponible (EAI_AGAIN) |
| pgTAP, migración, dblink y pruebas de navegador | No ejecutadas: Docker, PostgreSQL y CLI funcional no disponibles |

No se han fabricado capturas de resultados ni se afirma que los modelos estén verificados en una BD real. Las pruebas SQL T1–T7 están escritas; su ejecución es el siguiente paso de la fase 7. El smoke es complementario y no sustituye a Vitest ni a las pruebas de PostgreSQL. La migración no está certificada para producción. Se incluye el detalle de trazabilidad y los riesgos en `TRAZABILIDAD.md`.
