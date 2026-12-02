# Pruebas y definición de terminado

Ejecuta los comandos desde la raíz con las [dependencias instaladas](development.md). Cada suite responde a una pregunta distinta.

| Comando                                            | Qué verifica                                                                                                                                                                                                 |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run check`                                    | Prettier, ESLint, TypeScript y compilación de los workspaces.                                                                                                                                                |
| `npm test`                                         | Vitest descubre `web/tests/**/*.test.ts`. Las pruebas unitarias, de handlers y de componentes usan datos ficticios y sustituyen las dependencias externas. Las pruebas de interacción montan React en jsdom. |
| `npm run test:coverage`                            | V8 exige al menos el 80 % **por archivo** de sentencias, ramas, funciones y líneas. Genera informes de texto, HTML, LCOV y un resumen JSON.                                                                  |
| `npm run docs:api:lint` y `npm run docs:api:build` | Validación de OpenAPI y generación del manual HTML.                                                                                                                                                          |
| `npm run test:local`                               | pgTAP, integración real de la API con Supabase y recorridos de navegador en un proyecto temporal.                                                                                                            |

La [configuración de Vitest](../web/vitest.config.ts) incluye la lógica de `lib`, `server`, `scripts/lib`, componentes y App Router. Las exclusiones identifican páginas declarativas, el layout, el símbolo gráfico, declaraciones y módulos de reexportación. La suite de integración tiene su propio lanzador. La extensión participa en lint, tipos y build y aún carece de suite Vitest propia.

## PostgreSQL, integración y navegadores

Con Docker en ejecución, instala los navegadores con `npx --no-install playwright install chromium firefox`. En un runner Linux que precise bibliotecas del sistema, usa `npx --no-install playwright install --with-deps chromium firefox`. Después ejecuta `npm run test:local`. El lanzador crea un proyecto con identificador aleatorio, copia configuración, migraciones y fixtures SQL, asigna puertos locales (API 18731, web 3870) y retira el proyecto al finalizar. Ejecuta una instancia del lanzador a la vez.

Las [pruebas pgTAP](../supabase/tests/) comprueban integridad, grants, RLS, permisos efectivos y carreras entre sesiones reales. `npm run test:db` permite aislar esa suite sobre un proyecto local de pruebas ya iniciado. `npm run test:assessments:e2e --workspace @darkshield/web` levanta su propio proyecto y ejecuta solo la integración. Los casos con PostgreSQL, Auth y Storage emplean identidades y archivos sintéticos.

Playwright cubre la consulta pública en Chromium y Firefox y el recorrido autenticado en Chromium. La configuración y los proyectos están en [playwright.config.ts](../web/playwright.config.ts). El runner de integración y el de navegador reciben el entorno del proyecto temporal. La compilación de la batería puede escribir en `web/.next`.

## Integración continua y aceptación

El [workflow](../.github/workflows/ci.yml) ejecuta `check` y `database` en PR hacia `main` y en pushes a esa rama. Ambos instalan desde el lockfile. El primero ejecuta comprobaciones estáticas, documentación HTTP y cobertura. El segundo exige migraciones y suites SQL, instala los dos navegadores y ejecuta la batería local completa. La definición de terminado incluye pruebas del comportamiento y sus límites, verificación de los criterios de aceptación y revisión independiente. Los resultados históricos se conservan en [QA](qa/informe-seguimiento-sprint.md).
