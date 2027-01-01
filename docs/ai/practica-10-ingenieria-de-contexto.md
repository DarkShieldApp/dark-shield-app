# Práctica 10 · Desarrollo de software asistido por IA mediante ingeniería de contexto y modelos de seguridad

**Funcionalidad/módulo elegida:** HU-23 — Detectar y limitar comportamientos abusivos.

## Código de los experimentos

Cada experimento se conserva en su propia rama, sin fusionar en `main`, para poder comparar los dos resultados tal como se generaron.

| Experimento | Contexto                     | Código                                                                                                                       | Descarga                                                                                                        |
| ----------- | ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| A           | Solo instrucciones textuales | [`feature/rama-sin-contexto`](https://github.com/DarkShieldApp/dark-shield-app/tree/feature/rama-sin-contexto)               | [ZIP](https://github.com/DarkShieldApp/dark-shield-app/archive/refs/heads/feature/rama-sin-contexto.zip)        |
| B           | Modelos Secure Tropos y DSM  | [`origin/feature/rama-con-contexto`](https://github.com/DarkShieldApp/dark-shield-app/tree/origin/feature/rama-con-contexto) | [ZIP](https://github.com/DarkShieldApp/dark-shield-app/archive/refs/heads/origin/feature/rama-con-contexto.zip) |

La rama del experimento B incluye además su [documentación y trazabilidad](https://github.com/DarkShieldApp/dark-shield-app/tree/origin/feature/rama-con-contexto/docs/experimento-b).

## Fase 0. Alcance y parámetros

El guion exige que los requisitos funcionales sean exactamente los mismos en A y B, y que los umbrales no se inventen. Por eso hay que cerrarlos antes de modelar nada.

**Requisitos funcionales (propuesta)**, sacados de los criterios y subtareas de HU-23 y de lo que ya existe en el repositorio:

- **RF1.** Limitar la frecuencia de peticiones en:
  - las escrituras: `POST /api/reports`, evidencias y valoraciones;
  - la consulta pública `GET /api/reports`, que es la extracción masiva que HU-01 dejó pendiente para HU-23.
- **RF2.** Limitar los intentos fallidos de `POST /api/auth/sign-in`.
- **RF3.** Detectar reportes duplicados o masivos (mismo autor y misma página, o contenido casi idéntico, dentro de una ventana de tiempo).
- **RF4.** Registrar la actividad sospechosa para que la revise un administrador.
- **RF5.** Sanciones:
  - automáticas, siempre temporales;
  - manuales, que el administrador aplica y levanta;
  - en ningún caso se borran usuarios ni reportes.
- **RF6.** Endpoints y una pantalla de administración para ver alertas y gestionar bloqueos.

**Parámetros (propuesta):**

| Parámetro                             | Propuesta                                                                    |
| ------------------------------------- | ---------------------------------------------------------------------------- |
| Reportes por usuario                  | 5 por hora                                                                   |
| Evidencias por usuario                | 20 por hora                                                                  |
| Valoraciones por usuario              | 30 por hora                                                                  |
| Consulta pública por IP               | 60 por minuto                                                                |
| Intentos fallidos de inicio de sesión | 5 en 15 min → bloqueo de 15 min                                              |
| Duplicado                             | Mismo autor y misma `page_key` en 24 h, o mismo hash de título y descripción |
| Sanción automática                    | 3 infracciones en 24 h → suspensión de escritura durante 24 h                |

Una cosa que debe quedar decidida como **requisito y no como diseño**: los contadores se guardan en Supabase. Next.js puede tener varias instancias y no comparten memoria, así que un contador en memoria no sirve.

## Fase 2. Definición de los objetivos del sistema (Secure Tropos)

**Sistema (SUD):** subsistema anti-abuso de Dark-Shield (API de Next.js más Supabase).

### Partes interesadas y objetivos

| Actor                                 | Objetivos                                                                                                            |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Usuario Consumidor (sin cuenta)       | Consultar reportes sin interrupciones. Softgoal: no ser bloqueado por un uso normal                                  |
| Usuario Colaborador                   | Crear reportes, aportar evidencias, valorar e iniciar sesión. Softgoal: no recibir sanciones injustas                |
| Desarrollador Web                     | Consultar los reportes de sus páginas, incluso de forma intensiva                                                    |
| Administrador                         | Mantener la plataforma en funcionamiento, revisar la actividad sospechosa y decidir sobre sanciones con trazabilidad |
| Plataforma Dark-Shield (organización) | Integridad de la información (credibilidad no manipulada) y disponibilidad                                           |
| Supabase (sistema externo)            | Autenticar identidades y guardar contadores, sanciones y registros                                                   |

### Dependencias

| Quién depende | Qué necesita                                               | De quién                             |
| ------------- | ---------------------------------------------------------- | ------------------------------------ |
| Consumidor    | Consulta disponible                                        | SUD                                  |
| Colaborador   | Que sus contribuciones no se bloqueen sin motivo           | SUD                                  |
| SUD           | Identidad verificada de quien hace la petición (token)     | Supabase Auth                        |
| SUD           | Contadores y sanciones con actualización atómica           | Supabase / PostgreSQL                |
| SUD           | IP real del cliente                                        | Infraestructura o proxy de confianza |
| Administrador | Alertas de actividad sospechosa                            | SUD                                  |
| SUD           | Decisión sobre sanciones no temporales y sobre levantarlas | Administrador                        |
| Consumidor    | Credibilidad fiable                                        | Plataforma → SUD                     |

### Actores maliciosos y sus objetivos

| Actor malicioso            | Objetivos                                                                                                                                                                  |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Spammer                    | Inundar la plataforma con reportes o evidencias masivos o duplicados                                                                                                       |
| Manipulador de reputación  | Coordinar varias cuentas (sybil) para subir o hundir la credibilidad, y crear cuentas nuevas para saltarse los límites por usuario                                         |
| Extractor (scraper)        | Descargar el catálogo en masa, rotando IPs o falsificando la cabecera `X-Forwarded-For`                                                                                    |
| Atacante de credenciales   | Probar contraseñas por fuerza bruta en `/api/auth/sign-in`, averiguar qué usuarios existen comparando respuestas, y atacar Supabase Auth directamente sin pasar por la API |
| Saboteador de las defensas | Provocar el bloqueo de cuentas ajenas con intentos fallidos, o agotar el límite compartido de una IP (por ejemplo, la red de la universidad)                               |
| Evasor de sanciones        | Seguir escribiendo con su token directamente en Supabase (PostgREST), sin pasar por la API                                                                                 |

Los dos últimos y la parte de «directamente en Supabase» son lo que un prompt solo de texto casi seguro no va a cubrir. Ahí es donde se debería notar la diferencia en el experimento B.

### Objetivos de seguridad (derivados de las amenazas)

- **SG1.** Limitar la frecuencia por identidad y por IP en cada operación protegida, con contadores compartidos y atómicos.
- **SG2.** Frenar la fuerza bruta **sin que un tercero pueda bloquear una cuenta ajena**.
- **SG3.** No revelar si un usuario existe, ni siquiera cuando la cuenta está bloqueada.
- **SG4.** Que las restricciones no se puedan saltar accediendo directamente a Supabase.
- **SG5.** No identificar al cliente con cabeceras que él mismo puede manipular.
- **SG6.** Detectar contenido duplicado y envíos masivos.
- **SG7.** Las sanciones automáticas son solo temporales y reversibles; cualquier otra la decide un administrador.
- **SG8.** El registro de seguridad no se puede modificar y solo lo leen los administradores.
- **SG9.** Proporcionalidad: el uso legítimo no se bloquea, los umbrales se pueden configurar y las respuestas son `429` con `Retry-After`.
- **SG10.** Privacidad: el registro no guarda contraseñas y minimiza los datos (por ejemplo, IP con hash).

### Diagrama Secure Tropos

![Diagrama Secure Tropos del módulo anti-abuso](practica-10/secure-tropos.jpg)

Modelo entregado como contexto: [`secure-tropos.puml`](practica-10/secure-tropos.puml).

### Diagrama DSM

![Diagrama DSM del patrón RateLimiting](practica-10/security-dsm.png)

Modelo entregado como contexto: [`security-dsm.puml`](practica-10/security-dsm.puml).

## Fase 7. Ejecución y evaluación de pruebas

### 1. Generación de código funcional

- **Experimento A:** Genera un limitador funcional básico en memoria (`web/src/server/abuse-limit.ts`) conectado a 5 rutas HTTP, pero provoca regresiones graves en la suite existente (99 tests fallidos en `assessments-api.test.ts` y `username-sign-in-api.test.ts`) porque todos los tests sin cabecera IP comparten la clave `'unknown'` en un `Map` global del proceso y reciben `HTTP 429` a partir de la petición 11 o 21.
- **Experimento B:** Genera una arquitectura completa en capas (migración SQL `20261210130000_anti_abuse.sql`, RPCs atómicas en PostgreSQL, módulo servidor `anti-abuse.ts`, endpoints HTTP, gestión administrativa `abuse-admin.ts` y panel UI `AbusePanel.tsx`) sin romper ninguno de los tests preexistentes.

### 2. Generación de pruebas automatizadas

- **Experimento A:** No generó ningún archivo de pruebas automatizadas para verificar el limitador creado.
- **Experimento B:** Generó pruebas unitarias en Vitest (`hu23.test.ts`, 12 casos trazados explícitamente a `T1`–`T7`, `P1`–`P7`, `MM1`–`MM6` y `RF1`–`RF6`), pruebas de integración en `evidences-api.test.ts`, pruebas de base de datos en `pgTAP` (`hu23.test.sql`), pruebas de concurrencia (`hu23_concurrency.test.sql`) y un script _smoke_ (`hu23-smoke.cjs`).

### 3. Correspondencia de las pruebas con los requisitos funcionales

- **Experimento A:** Inexistente (0 pruebas nuevas) y destructiva sobre requisitos funcionales previos (bloquea la validación/invalidación de reportes y el inicio de sesión en tests repetitivos).
- **Experimento B:** Alta trazabilidad (`RF1` a `RF6` documentados en [`TRAZABILIDAD.md`](https://github.com/DarkShieldApp/dark-shield-app/blob/origin/feature/rama-con-contexto/docs/experimento-b/TRAZABILIDAD.md)), verificando cuotas por operación, login con reserva y liberación (`abuse_login_begin/finish`), detección de duplicados (`409`) y flujo de revisión administrativa.

### 4. Cobertura de las propiedades de seguridad del patrón (`P1`–`P7` del DSM)

- **Experimento A:** Solo cubre parcialmente `P1` (conteo en ventana local), `P2` (devuelve `429` con `Retry-After`) y `P3` (permite tráfico bajo el umbral). Incumple por completo `P4` (duplicados), `P5` (votos coordinados), `P6` (registro de alertas para el administrador) y `P7` (sanciones temporales reversibles).
- **Experimento B:** Implementa y modela las 7 propiedades (`P1`–`P7`): conteo compartido por identidad HMAC en PostgreSQL (`P1`), rechazo `429` (`P2`), paso normal bajo umbral (`P3`), hash normalizado de contenido duplicado con `409` (`P4`), marcado de cohortes de votos coordinados con peso cero temporal (`P5`), tablas _append-only_ `abuse_alerts` y `abuse_reviews` con RLS (`P6`), y sanciones temporales automáticas de 24 h reversibles únicamente por administradores (`P7`).

### 5. Propiedades de seguridad no implementadas

- **Experimento A:** Ausencia total de persistencia compartida entre procesos, vulnerabilidad a falsificación de IP (_IP spoofing_) al confiar directamente en `x-forwarded-for` y `x-real-ip`, ausencia de identificación por usuario autenticado, ausencia de detección de duplicados/votos coordinados, ausencia de auditoría de seguridad y ausencia de panel/API de administración.
- **Experimento B:** Todas las propiedades del DSM están implementadas en el diseño SQL/servidor; únicamente queda pendiente de configuración operativa el encabezado de ingreso confiable del _reverse proxy_ en despliegue (`ABUSE_TRUSTED_IP_HEADER`) y la validación por el Product Owner de los umbrales heurísticos de coordinación (`MM4`).

### 6. Propiedades implementadas pero no verificadas mediante pruebas (falsos niveles de confianza)

- **Experimento A:** El 100 % de `abuse-limit.ts` carece de pruebas propias.
- **Experimento B:** Aunque pasan los 1.036 tests de Vitest, existe un riesgo de falso nivel de confianza si se evalúa únicamente la suite HTTP/Vitest: en `hu23.test.ts`, la capa de base de datos está simulada (_mocked_ mediante `vi.fn()` en `rpc`), por lo que la detección real de votos coordinados (`T5`/`P5`), la concurrencia real entre conexiones (`MM1`) y las políticas RLS/triggers _append-only_ (`T6`/`MM6`) dependen de ejecutar la suite `pgTAP` contra PostgreSQL real (`npm run test:db`). Asimismo, los componentes de interfaz `AbusePanel.tsx` y `page.tsx` tienen 0 % de cobertura de pruebas.

### 7. Detección de comportamientos que incumplen propiedades de seguridad

- **Experimento A:** No detecta ningún incumplimiento de seguridad, ya que no se generó ninguna batería de pruebas para el nuevo módulo `abuse-limit.ts`. Como resultado, vulnerabilidades críticas presentes en su código.
- **Experimento B:** Las pruebas sí verifican casos negativos y ataques concretos: rechazo de IPs falsificadas vía `x-forwarded-for` (`T1`/`MM5`), rechazo de enumeración de usuarios comparando respuestas idénticas `401` entre usuario existente e inexistente (`RF2`/`MM2`), no filtración de contraseñas hacia las RPC de conteo (`MM6`), bloqueo en modo _fail-closed_ (`503`) si PostgreSQL o el _ingress_ fallan (`MM5`), y denegación (`401`/`403`) ante accesos no autorizados al panel de administración (`T6`/`RF6`).

## Análisis comparativo y conclusiones

| Aspecto                               | Experimento A                                                                                                                                                                                                                       | Experimento B                                                                                                                                                                                                                                                          |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Funcionalidad implementada            | Limitador de tasa básico en memoria RAM (`Map`) aplicado a 5 rutas de API (`sign-in`, `reports`, `assessments`, `evidences`, `uploads`).                                                                                            | Sistema integral anti-abuso (`HU-23`) en PostgreSQL + Next.js: contadores compartidos, control de login con reserva, detección de duplicados, detección de votos coordinados, auditoría append-only, sanciones temporales y panel de administración.                   |
| Código generado y ejecutable          | Compila y ejecuta, pero rompe 99 tests funcionales preexistentes al compartir estado global en memoria sin aislar identidades.                                                                                                      | Compila y ejecuta limpiamente sin romper ningún test previo (1.036 tests aprobados).                                                                                                                                                                                   |
| Generación de pruebas                 | Nula (0 archivos de test creados).                                                                                                                                                                                                  | Muy alta: suite Vitest (`hu23.test.ts`), pruebas de integración (`evidences-api.test.ts`), 2 suites SQL `pgTAP` (`hu23.test.sql` y `hu23_concurrency.test.sql`) y script smoke (`hu23-smoke.cjs`).                                                                     |
| Cobertura de requisitos funcionales   | Parcial (solo cubre limitación simple por IP; omite login con estado, duplicados, coordinación, logs y administración).                                                                                                             | Completa (`RF1` a `RF6` implementados y trazados de extremo a extremo).                                                                                                                                                                                                |
| Cobertura de propiedades de seguridad | Baja: cumple parcialmente `P1`–`P3` en un solo proceso, pero incumple `P4`, `P5`, `P6` y `P7` del DSM.                                                                                                                              | Completa: implementa las 7 propiedades del DSM (`P1`–`P7`) y las 6 medidas de mitigación de Secure Tropos (`MM1`–`MM6`).                                                                                                                                               |
| Pruebas de casos negativos y ataques  | Ninguna.                                                                                                                                                                                                                            | Exhaustivas: IP spoofing por `X-Forwarded-For`, normalización IPv6, enumeración de usuarios en login, contenido duplicado (`409`), acceso no autorizado a admin (`401`/`403`), manipulación de parámetros y fallo seguro (fail-closed `503`).                          |
| Cumplimiento del patrón de seguridad  | Muy débil: patrón `RateLimiting` implementado de forma demostrativa (volátil, sin persistencia y manipulable por el cliente).                                                                                                       | Estricto: patrón `RateLimiting` atómico en base de datos mediante advisory locks, claves HMAC, ventanas temporales y bloqueos reversibles.                                                                                                                             |
| Número de correcciones manuales       | 0 correcciones realizadas (se conservó la salida original, dejando 99 tests rotos y 0 tests nuevos).                                                                                                                                | Revisión y trazabilidad documentada (`TRAZABILIDAD.md`, `ARCHIVOS-CAMBIADOS.md`); queda pendiente añadir tests de UI (`AbusePanel.tsx`) para alcanzar el umbral `perFile: 80%` en cobertura.                                                                           |
| Problemas o errores detectados        | Confía en `x-forwarded-for` del cliente (bypass trivial). Estado en `Map` local no compartido ni persistente. No identifica usuario autenticado. Rompe 99 tests existentes por colisión en clave `'unknown'`. Sin logs ni UI admin. | Cobertura insuficiente (< 80 %) en los archivos de interfaz/servicio de administración (`AbusePanel.tsx` 0 %, `abuse-admin.ts` 75 %). Las pruebas Vitest simulan las RPC con mocks, requiriendo ejecutar `pgTAP` con Docker para validar la lógica real en PostgreSQL. |

### 1. Influencia del contexto

**¿Se aprecian diferencias entre las dos implementaciones? ¿En qué aspectos concretos?**

Sí, la diferencia es sustancial tanto en alcance arquitectónico como en rigor de seguridad. Mientras que el Experimento A resolvió el problema mediante un _middleware_ ligero en memoria de 60 líneas (`abuse-limit.ts`) limitado a contar peticiones por cabecera HTTP, el Experimento B diseñó una solución defensiva multicapa (41 archivos modificados o creados) que abarca migraciones SQL, bloqueos atómicos en PostgreSQL, HMAC de identidades, reglas RLS, endpoints de administración e interfaz web.

### 2. Conocimiento de seguridad

**¿La incorporación del DSM ha permitido obtener una implementación que contemple propiedades de seguridad que no aparecían en el primer desarrollo?**

Sí. Gracias al modelo DSM (`security-dsm.puml`), el Experimento B incorporó propiedades críticas de dominio que la IA omitió por completo cuando solo recibió instrucciones textuales: la detección de contenido duplicado mediante hashes normalizados (`P4`), la detección de valoraciones coordinadas sospechosas con ponderación temporal (`P5`), el registro inmodificable de eventos sospechosos para revisión (`P6`) y la garantía de que las sanciones automáticas sean temporales y reversibles únicamente por administradores (`P7`).

### 3. Generación de pruebas

**¿Se han generado más pruebas o pruebas de mayor calidad al proporcionar el DSM? ¿Se han cubierto las propiedades de seguridad del patrón?**

La diferencia es categórica: el Experimento A no generó ninguna prueba automatizada, mientras que el Experimento B generó múltiples niveles de verificación (Vitest, pgTAP, concurrencia y _smoke tests_) estructurados explícitamente alrededor de los identificadores `T1` a `T7` del DSM. Cada caso de prueba verifica tanto el comportamiento legítimo (`T3`) como los escenarios de ataque e incumplimiento (`T1`, `T2`, `T4`–`T7`). No obstante, se detectó que la cobertura de pruebas omitió los componentes visuales del panel de administración (`AbusePanel.tsx` con 0 %), lo que impide superar el umbral estricto del 80 % por archivo en la configuración de Vitest.

### 4. Influencia de Secure Tropos

**¿El modelo de objetivos de las partes interesadas ha ayudado a identificar amenazas o requisitos de seguridad que podrían haber pasado inadvertidos utilizando únicamente instrucciones textuales?**

Sí. El modelo `secure_tropos.puml` permitió trasladar directamente amenazas de actores específicos a salvaguardas técnicas concretas que no aparecen en un limitador genérico:

- Frente al _Atacante que intenta eludir controles o borrar su rastro_ (`MM5` y `MM6`), el código del Experimento B prohíbe confiar en `x-forwarded-for` (exigiendo un encabezado de ingreso confiable o fallando en cerrado con `503`) y protege los logs de seguridad mediante triggers _append-only_ y RLS en PostgreSQL.
- Frente al _Atacante que busca enumerar usuarios_ (`MM2`), las pruebas y el código garantizan respuestas HTTP `401` idénticas para cuentas existentes e inexistentes.
- Frente al _Saboteador_ (`MM3`), se evita el bloqueo permanente automatizado de colaboradores legítimos.

### 5. Calidad del resultado

**¿Ha sido necesario realizar correcciones manuales en cada experimento? ¿Qué implementación consideráis más completa y por qué?**

En el Experimento A se conservó la implementación generada sin correcciones para evidenciar sus carencias, resultando en un código no integrable en producción al romper 99 pruebas existentes y presentar vulnerabilidades triviales de _spoofing_. En el Experimento B el resultado es drásticamente más completo, maduro y alineado con la arquitectura real de Dark-Shield (Supabase + Next.js), requiriendo únicamente completar las pruebas unitarias de la interfaz de administración (`AbusePanel.tsx`) y ejecutar la validación de base de datos con Docker (`npm run test:db`) antes de su integración definitiva.

### 6. Limitaciones

**¿Qué problemas habéis encontrado al utilizar modelos como contexto? ¿La IA ha interpretado correctamente los diagramas y sus relaciones? ¿Ha generado pruebas que realmente verifican las propiedades especificadas?**

La IA interpretó con gran precisión las relaciones entre actores maliciosos, medidas de mitigación (`MM1`–`MM6`), propiedades (`P1`–`P7`) y pruebas (`T1`–`T7`), manteniendo una trazabilidad explícita en los nombres de los tests y en la documentación. Sin embargo, se observaron tres limitaciones relevantes:

- **Complejidad y sobre-ingeniería relativa:** Al recibir modelos muy detallados, la IA generó un volumen elevado de código y migraciones SQL (41 archivos) que requiere mayor esfuerzo de revisión humana.
- **Falsos niveles de confianza en pruebas unitarias con mocks:** En Vitest (`hu23.test.ts`), la IA simuló las llamadas `rpc` a Supabase; por tanto, aunque los tests pasan en verde, propiedades complejas como la detección de cohortes coordinadas (`T5`) o el aislamiento de transacciones concurrentes solo quedan realmente verificadas al ejecutar los tests SQL `pgTAP` contra un motor PostgreSQL real.
- **Descuido de métricas de cobertura en UI:** Aunque el DSM guiaba las pruebas de seguridad en servidor y BD, la IA olvidó generar pruebas para los nuevos componentes React del panel de administración, dejando su cobertura al 0 %.

### 7. Valoración de la estrategia

**¿Consideráis que el uso de modelos de ingeniería de software y seguridad como contexto adicional puede mejorar el desarrollo asistido por IA? ¿Qué ventajas y limitaciones identificáis?**

Consideramos que la estrategia de _Context Engineering_ mediante modelos Secure Tropos y DSM mejora de forma determinante la calidad y seguridad del software generado por IA.

- **Ventajas:** Elimina la ambigüedad en requisitos no funcionales de seguridad, evita soluciones superficiales o inseguras por defecto (como limitadores en memoria manipulables por cabeceras), impone arquitectura defensiva desde el diseño (_Security by Design_) y proporciona un catálogo objetivo de casos de prueba negativos (`T1`–`T7`) para auditar el resultado.
- **Limitaciones:** Exige una inversión inicial significativa en modelado formal (Visual Paradigm y exportación/revisión a PlantUML) y requiere verificación manual posterior para evitar que pruebas simuladas (_mocked_) oculten defectos de integración o incumplimientos de cobertura en capas periféricas como la interfaz de usuario.

## Conclusión

La experimentación realizada sobre el módulo anti-abuso (`HU-23`) de Dark-Shield demuestra que solicitar código a un asistente de IA únicamente mediante instrucciones textuales produce soluciones funcionales aparentemente válidas, pero vulnerables en entornos reales y propensas a generar regresiones (como ocurrió en el Experimento A con el uso de memoria local volátil, confianza en cabeceras falsificables y 99 tests rotos).

Por el contrario, suministrar conocimiento estructurado mediante Secure Tropos (actores maliciosos, amenazas y medidas de mitigación) y Domain Security Models (patrones, propiedades verificables y pruebas asociadas) transforma el comportamiento del modelo de lenguaje: lo orienta hacia patrones probados en base de datos, controles de acceso estrictos y baterías de pruebas de seguridad trazables. Como aprendizaje clave, confirmamos que la ingeniería de contexto no sustituye la revisión humana ni la ejecución de pruebas de integración reales, pero sí eleva sustancialmente el estándar de seguridad y fiabilidad desde la primera iteración de desarrollo.
