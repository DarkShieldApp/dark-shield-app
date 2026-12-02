# Preparación de la comunidad — Dark-Shield

| Campo       | Valor                                                   |
| ----------- | ------------------------------------------------------- |
| Práctica    | P9 — Preparación del proyecto para Open Source          |
| Grupo       | Dark-Shield                                             |
| Equipo      | C — Licencia, documentación y colaboración              |
| Integrantes | Jorge García Galeote · Mario Polaino Blanco             |
| Fecha       | 26/11/2026                                              |
| Estado      | Propuesta para la puesta en común y revisión del equipo |

## 1. Elección de la licencia

**Decisión: Apache License 2.0 (`Apache-2.0`)** para el código propio que se decida publicar. Su texto íntegro se incorpora en [LICENSE](../../LICENSE), sin modificaciones.

Dark-Shield busca que otras personas auditen, reutilicen y mejoren su software, incluso para construir productos derivados. Una licencia permisiva reduce las barreras a la adopción y concuerda con la [estrategia de apertura](open-source-strategy.md). Frente a MIT, Apache 2.0 aporta una concesión expresa de patentes de los contribuidores en los términos de la licencia, y regula la conservación de avisos y la identificación de cambios en archivos modificados. Frente a GPL, no obliga a publicar bajo la misma licencia las modificaciones de código propio que se redistribuyan. Se acepta que no todas las mejoras de terceros reviertan al proyecto; se fomentará su retorno mediante una comunidad activa y un proceso de contribución sencillo.

### Compatibilidad de dependencias

El 26/11/2026 se revisaron los tres manifiestos `package.json` y el `package-lock.json` de `main`. Las 23 dependencias directas (incluidas las de desarrollo, contando cada paquete distinto una sola vez) declaran MIT, salvo TypeScript 5.9.3 y Sharp 0.35.5, que declaran Apache-2.0. No se identifica una dependencia directa que impida esta licencia para el código propio.

## Incorporación y colaboración

El [README](../../README.md) dirige a desarrollo local, arquitectura, normas de contribución y licencias. Antes del anuncio, una persona ajena a la implementación deberá seguir los pasos desde un clon limpio y registrar los obstáculos. La documentación está en castellano. El Equipo A coordinará una eventual traducción.

Se mantienen las plantillas de [fallos y propuestas](../../.github/ISSUE_TEMPLATE/) y de [pull request](../../.github/pull_request_template.md). Las issues describirán impacto y pasos con datos ficticios. GitHub será el registro público de decisiones y ClickUp el de la planificación interna. Para la apertura se proponen triage semanal rotatorio y un objetivo de primera respuesta de cinco días hábiles. La [gobernanza](governance-and-sustainability.md) define las etiquetas de decisión, la revisión por área, los cambios sensibles y la escalada al Comité.

El [código de conducta](../../CODE_OF_CONDUCT.md) trata la participación en el proyecto. Para abrir la comunidad se verificarán contactos principal y alternativo, suplencias y conflictos de interés. La [política de seguridad](../../SECURITY.md) recoge el procedimiento universitario vigente. El equipo propone habilitar un canal confidencial específico antes del anuncio.

## Primeras contribuciones propuestas en P9

El 26/11/2026 el Equipo C propuso estas tres tareas a partir de las observaciones del Sprint. Las estimaciones excluían el tiempo de incorporación. La propuesta no acredita la creación de issues.

| Propuesta original                | Alcance y criterio de aceptación                                                                                                                     | Mentoría y esfuerzo estimado   | Referencia actual                                                 |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | ----------------------------------------------------------------- |
| GFI-01 · OBS-10 · `bug`           | Sustituir el segundo formulario por navegación accesible al alta real, conservar búsqueda y aportación de evidencias, verificar con datos ficticios. | Interfaz web, 1–2 h            | [Alta canónica](../../web/src/app/reports/new/page.tsx)           |
| GFI-02 · OBS-15 · `documentation` | Registrar la decisión de Storage, sus límites, consecuencias y fuente original, y enlazarla desde arquitectura.                                      | Documentación y BD, 45–60 min  | [ADR-005](../adr/ADR-005-almacenamiento-privado-de-evidencias.md) |
| GFI-03 · OBS-16 · `documentation` | Contrastar métodos, sesión y operaciones de perfil y valoración con los handlers y ofrecer enlaces válidos.                                          | API o documentación, 45–90 min | [Contrato HTTP](../api/openapi.yaml)                              |

El trabajo vigente ya cubre estos tres objetivos. Antes de ofrecer una `good first issue` se comprobarán su vigencia, la disponibilidad de mentoría y posibles asignaciones en ClickUp. Las modificaciones de RLS, autorización o credibilidad requieren la revisión especializada del área.
