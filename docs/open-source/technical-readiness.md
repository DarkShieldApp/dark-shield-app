# Preparación técnica y seguridad — Dark-Shield

| Campo    | Valor                                                    |
| -------- | -------------------------------------------------------- |
| Práctica | P9 — Preparación del proyecto para Open Source           |
| Grupo    | Dark-Shield                                              |
| Equipo   | B — Preparación técnica y seguridad                      |
| Fecha    | 27/11/2026                                               |
| Estado   | Propuesta para la puesta en común y revisión del equipo  |
| Base     | `main` (`8c92905`) y entregables de los equipos A, C y D |

## Alcance técnico de la futura distribución

La [estrategia del Equipo A](open-source-strategy.md) delimita el código público, el futuro paquete de credibilidad, la configuración local de referencia y los datos que deben reservarse. El Equipo B propuso conservar npm workspaces, separar el entorno compartido del de desarrollo y preparar una distribución reproducible. El popup se presentará como prototipo. Para el eventual módulo de IA se propuso `web/src/server/ai/`, con las credenciales de proveedor en servidor.

Retirar `meetings/` y `docs/qa/` de una futura distribución requiere revisar archivos versionados, referencias, binarios e historial con los responsables. Añadir rutas a `.gitignore` solo afecta al seguimiento futuro. La fórmula actual ya figura en el historial accesible.

## Secretos, credenciales y datos sensibles

En la revisión del 27/11/2026, la copia analizada solo contiene `web/.env.example` y `extension/.env.example` como archivos de entorno fuera de dependencias y artefactos generados. No aparecen archivos `.env` o `.env.local` reales entre los archivos versionados actuales ni entre las rutas históricas revisadas. Las plantillas web no contienen valores de claves.

Se revisaron las 59 revisiones accesibles desde las referencias Git incluidas en la copia local y 433 objetos de texto históricos distintos mediante patrones de claves Supabase, JWT, tokens GitHub, claves privadas, AWS y OpenAI, sin detectar coincidencias con esos patrones. Es una búsqueda preliminar: se excluyeron 24 objetos binarios o de más de 2 MB y falta contrastar contra todas las ramas remotas del repositorio; no sustituye un escaneo especializado ni acredita que nunca se hayan expuesto credenciales.

La copia de [`8c92905`](https://github.com/DarkShieldApp/dark-shield-app/tree/8c92905/reuniones) contenía diez grabaciones y diez transcripciones en `reuniones/` (hoy `meetings/`) y dos informes en `docs/qa/`, además del algoritmo excluido por el Equipo A. Su publicación supone un riesgo de privacidad y de incumplimiento del alcance acordado.

**Decisión:** antes de anunciar la apertura, ejecutar Gitleaks sobre el árbol actual y todo el historial disponible, revisar manualmente documentación, archivos binarios y artefactos, y verificar las referencias remotas. Si aparecen secretos reales, revocarlos y rotarlos inmediatamente, investigar su uso y sanear el historial cuando proceda. Los maintainers coordinarán la limpieza con los owners; borrar un archivo o reescribir Git no elimina copias, forks ni clones existentes. Activar protección frente a nuevos secretos en GitHub y CI, y habilitar un canal confidencial de vulnerabilidades (`SECURITY.md`). No incluir evidencias, usuarios ni reportes reales en ejemplos o pruebas. Cuando se incorpore el módulo de IA, sus credenciales de proveedor externo se gestionarán exclusivamente mediante variables de entorno en servidor, sin claves incrustadas en el código ni en la extensión.

## Dependencias y licencias de terceros

**Decisión:** mantener las versiones fijadas en `package.json` y `package-lock.json`, instalar con `npm ci` y adoptar la licencia Apache-2.0 para el código propio, acordada por el [Equipo C](community-readiness.md) e incorporada en `LICENSE`.

La revisión de los tres manifiestos y del lockfile de ese commit identificó 23 dependencias directas distintas: 21 MIT y dos Apache-2.0 (TypeScript y Sharp). No se aprecia incompatibilidad directa con la licencia elegida. Sin embargo, las 619 entradas de paquetes del lockfile, incluidas variantes opcionales por plataforma, incorporan otras licencias que requieren revisión:

| Dependencia                               | Licencia declarada | Acción                                                                       |
| ----------------------------------------- | ------------------ | ---------------------------------------------------------------------------- |
| Next.js, React, WXT, Supabase JS y Vitest | MIT                | Conservar avisos de licencia aplicables.                                     |
| TypeScript y Sharp                        | Apache-2.0         | Conservar licencias y avisos exigidos.                                       |
| `@img/sharp-libvips-*`                    | LGPL-3.0-or-later  | Revisar obligaciones si se redistribuyen binarios nativos.                   |
| `lightningcss`, `axe-core`                | MPL-2.0            | Revisar obligaciones sobre archivos cubiertos y modificaciones distribuidas. |
| `caniuse-lite`                            | CC-BY-4.0          | Conservar atribución cuando proceda.                                         |

Generar un inventario/SBOM de la release, comprobar las licencias restantes y conservar los avisos de terceros en los artefactos distribuidos. Ejecutar `npm audit` y habilitar Dependabot para npm y GitHub Actions, con revisión de cambios del lockfile y análisis de dependencias nuevas en PR. Bloquear la release ante vulnerabilidades altas o críticas explotables sin mitigación aprobada. El lockfile permite identificar versiones y licencias declaradas, pero no demuestra ausencia de vulnerabilidades ni cumplimiento completo de redistribución; ambas comprobaciones quedan pendientes.

## Entorno y controles de la versión candidata

La [guía de desarrollo](../development.md) es la referencia para Node, npm, CLI, conexión local y variables. El acceso por nombre y la publicación verificada usan una clave exclusiva de servidor. PostgreSQL conserva la política de confianza. La extensión todavía carece de integración HTTP. Los datos y las credenciales de producción se gestionarán aparte.

La observación de cobertura de P9 se refería a las 921 pruebas Vitest y al 99,29 % de líneas del [cierre del Sprint](../qa/informe-seguimiento-sprint.md). La estrategia vigente y las exclusiones están en [Pruebas](../testing.md). En el candidato público deberán pasar los jobs `check` y `database` con los archivos y la configuración que realmente se distribuirán. La extensión participa en compilación, lint y tipos. Su futura integración necesitará pruebas propias.

## Tres riesgos prioritarios

| Riesgo                                                                   | Responsable y condición previa a la publicación                                                                                                                                                                                      |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| R1 · Material interno o credenciales en árbol, historial y artefactos    | Owners y maintainers de seguridad revisarán el contenido, los avisos y el historial, y coordinarán rotación o saneamiento si procede. Backend verificará la separación de credibilidad y el funcionamiento de la referencia pública. |
| R2 · Regresiones en reportes, permisos, Storage o política de valoración | BD, API y PO comprobarán los casos positivos, negativos y de revocación en las pruebas pgTAP y E2E del candidato. Las observaciones de origen son OBS-01, OBS-02, OBS-05 y OBS-06.                                                   |
| R3 · Integración sin controles suficientes                               | CI y owners comprobarán los dos jobs obligatorios y la revisión por área sobre la rama protegida. Se proponen análisis de secretos, dependencias y CodeQL, revisión de licencias y aprobación separada del despliegue.               |

Los owners verificarán accesos, 2FA y al menos dos responsables de continuidad. La ejecución de PR externas deberá carecer de secretos y permisos de escritura. Web y extensión verificarán el recorrido de incorporación. El [plan de lanzamiento](open-source-launch-plan.md) reúne la decisión de publicación y las dependencias con gobernanza y comunidad.
