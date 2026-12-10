# HU-23 — Tabla de trazabilidad Experimento B

Fuentes: `secure_tropos.puml` y `security-dsm.puml`, incluidos sin cambios. Se distinguen pruebas **generadas** de pruebas realmente ejecutadas. El estado global de las pruebas Vitest/pgTAP es pendiente de ejecución en el entorno local del equipo.

## Referencias de archivos

- **SQL**: `supabase/migrations/20261210130000_anti_abuse.sql`.
- **API común**: `web/src/server/anti-abuse.ts`.
- **Reportes**: `web/src/server/reports.ts`, `web/src/app/api/reports/route.ts`.
- **Evidencias**: `web/src/server/evidences.ts`, `web/src/server/evidence-access.ts`, `web/src/app/api/reports/[reportId]/evidences/route.ts` (existente, conserva handler).
- **Valoraciones**: `web/src/server/assessments.ts`, `web/src/lib/reports/assessments.ts`, `web/src/app/api/reports/[reportId]/assessments/route.ts` (existente, reexporta handler).
- **Login**: `web/src/app/api/auth/sign-in/route.ts`, `web/src/server/username-auth.ts`, `web/src/lib/supabase/password-auth.ts`.
- **Admin**: `web/src/server/abuse-admin.ts`, `web/src/app/api/admin/abuse/route.ts`, `web/src/app/admin/abuse/page.tsx`, `web/src/app/admin/abuse/AbusePanel.tsx`.
- **V**: `web/tests/anti-abuse/hu23.test.ts` (Vitest; dobles de RPC).
- **D**: `supabase/tests/database/anti-abuse/hu23.test.sql` (pgTAP; RPC y tablas reales).
- **C**: `supabase/tests/database/anti-abuse/hu23_concurrency.test.sql` (pgTAP + dblink).
- **E**: `web/tests/evidences/evidences-api.test.ts` (Vitest; incluye T2/T7 HU23).
- **S**: `web/scripts/hu23-smoke.cjs` (complementario, guard real y RPC simulada, 4/4 ejecutados).

## Requisitos funcionales

| ID | Implementación | Verificación generada |
|---|---|---|
| RF1 | SQL `abuse_rate`, `create_verified_report`, `confirm_verified_evidence`, `assessment_internal.submit`, `abuse_public_read`; API común, reportes, evidencias, valoraciones | D cuotas exactas 5/20/30/60, RPC de escritura y no inserción; C dos conexiones; V 429 y uso legítimo; E compensación de Storage |
| RF2 | SQL `abuse_login_begin/finish`, reservas y sanciones; login y API común | D 5 fallos, bloqueo, IP independiente, expiración; V éxito, quinto fallo, no consulta Auth bloqueada, no enumeración en respuesta |
| RF3 | SQL `abuse_content_hash`, RPC reportes, `assessment_internal.submit`, `abuse_vote_flags`, `credibility_internal.report_inputs` | D T4 duplicados y T5 cohorte/peso; V 409 y recibos |
| RF4 | SQL `abuse_alerts`, `abuse_reviews`, triggers y RLS | D T6 alerta pendiente, mutaciones denegadas; V admin listado |
| RF5 | SQL `abuse_sanctions`, `abuse_infringe`, `abuse_active`, `abuse_admin_mutate` | D T7 expiración, sanción manual, levantar, conservación; V 429 y lift |
| RF6 | SQL `abuse_admin_list/mutate`, servidor y pantalla admin | D permisos y revisión; V HTTP 401/403/400, listado, lift. Pantalla y navegador aún no ejecutados |

## Secure Tropos: objetivos y mitigaciones

| Mitigación | Actor / objetivo amenazado | Código | Propiedades y pruebas |
|---|---|---|---|
| MM1 Contadores compartidos | Spammer: saturar reportes; Scrapper Malicioso: extraer masivamente; Atacante de la Plataforma: interrumpir servicio | SQL `abuse_actions`, `abuse_rate`, advisory locks, wrappers; API común | P1/P2/P3; D T1/T2/T3, C T1/T2, V T1/T2/T3, S guard |
| MM2 Bloqueo temporal usuario e IP sin enumeración | Atacante: adivinar contraseñas/descubrir cuentas; Saboteador: bloquear usuarios legítimos | SQL `abuse_login_attempts`, `abuse_login_begin/finish`, alcance IP y cuenta/IP; login, HMAC | P1/P2/P3/P7; D RF2 y MM2, V RF2 y T1/T3, S login; límite distribuido/GoTrue directo documentado |
| MM3 Sanciones automáticas temporales y reversibles | Saboteador: provocar bloqueos injustos | SQL `abuse_infringe`, `abuse_sanctions`, `abuse_active`, `abuse_admin_mutate`; admin | P3/P7; D T7/RF5, V T7, E T7; no borrado |
| MM4 Votos coordinados y ponderación por confianza | Manipulador de reputación: validaciones falsas | SQL `assessment_internal.submit`, `abuse_vote_flags`, `credibility_internal.report_inputs`, revisión; valoraciones | P4/P5/P6; D T4/T5/T6 (marca a todos y peso vigente tras descarte), V T4/T5; heurística pendiente de aprobación |
| MM5 Controles en BD, no confiar en cabeceras del cliente | Atacante: eludir controles | SQL grants/RLS, lector NOLOGIN, RPC originales cerradas, `auth.uid()` y permisos; API común y proxy confiable | P1/P2/P4/P6; D MM5/T2/T4, C, V T1 y fail-closed, S; despliegue del ingreso pendiente |
| MM6 Registro inmodificable y datos mínimos | Atacante: borrar su rastro | SQL `abuse_alerts`, `abuse_reviews`, trigger append-only y RLS; admin; HMAC | P6/P7; D T6/MM6, V T6 y RF2 sin contraseña en args, S parcial |

Objetivos legítimos: el consumidor conserva consulta sin bloqueo bajo cuota (T3); el colaborador puede contribuir con identidad y permiso legítimos (T3, RF1 y T7), incluso cambiar de opinión; el administrador supervisa alertas y decide sanciones (T6/T7 y RF6). No se consideran los objetivos del atacante como requisitos funcionales positivos.

## DSM: propiedades y pruebas exactas

| Propiedad del modelo | Test del modelo y verificación | Código | Archivos de test |
|---|---|---|---|
| P1 Contar acciones por identidad dentro de la ventana | **T1**: contador coincide con acciones, identidades separadas, se reinicia al expirar; dos conexiones comparten estado | SQL `abuse_rate`, `abuse_actions`, `abuse_lock`; HMAC | D, C, V, S parcial |
| P2 Sobre el umbral se rechaza (HTTP 429) | **T2**: 6.º reporte, 21.ª evidencia, 31.ª valoración, 61.ª lectura; rechazo y bloqueo; no inserción ni consulta posteriores | SQL `abuse_rate` y wrappers, API común, servicios | D, C, V, E, S parcial |
| P3 Bajo el umbral no se bloquea el uso legítimo | **T3**: solicitudes dentro del límite, lectura normal, acceso exitoso y otro colaborador/IP independientes | SQL `abuse_rate`, login y wrappers; API | D, V, S parcial |
| P4 Se detecta contenido duplicado | **T4**: autor/página, hash normalizado, repetición de voto; 409, sin fila nueva | SQL `abuse_content_hash`, `create_verified_report`, `assessment_internal.submit` | D, V, S solo mapeo HTTP |
| P5 Votos coordinados se marcan como sospechosos | **T5**: tres cuentas distintas votan mismo objetivo en la ventana; marcas para las tres, peso cero hasta descarte, se recupera confianza | SQL `abuse_vote_flags`, `assessment_internal.submit`, `credibility_internal.report_inputs` | D (verificación efectiva), V (recibo; no prueba de detección por sí sola) |
| P6 Eventos sospechosos registrados para revisión admin | **T6**: cuota, duplicado, voto coordinado, alerta pendiente; no-admin no lee ni modifica; append-only | SQL `abuse_alerts`, `abuse_reviews`, RPC admin, triggers; admin API | D, V |
| P7 Restricciones temporales, sin sanción irreversible sin administrador | **T7**: tres infracciones, 24h, bloqueo cruzado, simulación de paso del tiempo, login expira, sanción manual reversible y usuarios/reportes conservados | SQL `abuse_sanctions`, `abuse_active`, `abuse_admin_mutate`; API/admin | D, V, E, S solo mapeo HTTP |

**Estado de verificación:** S pasó 4 escenarios parciales. D/C/V/E son pruebas escritas que no pudieron ejecutarse aquí. Los identificadores T1–T7 no equivalen a siete pruebas superadas. Se requieren los resultados de pgTAP, Vitest y la revisión de la pantalla en la máquina del equipo antes de formular conclusiones comparativas de P10.
