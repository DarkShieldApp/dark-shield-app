# Plan de lanzamiento Open Source de Dark-Shield

Actividad 3 de la Práctica 9. Propuesta común de los equipos A, B, C y D, 28 de noviembre de 2026.

## Decisión de lanzamiento

El repositorio es públicamente accesible. Para la asignatura, la apertura formal sigue condicionada a la revisión del contenido que se distribuirá, de los permisos y de la capacidad de mantenimiento. El primer lanzamiento previsto comprende código fuente y un prototipo ejecutable en local. Operar una instancia con usuarios y evidencias exigiría además moderación, medios, financiación y revisión de privacidad y condiciones de uso.

El equipo persigue transparencia sobre el comportamiento del producto, contribuciones al mantenimiento y reutilización por terceros. El acceso al código por sí solo no garantiza comunidad, continuidad económica ni viabilidad legal. El primer paso acordado fue reunir al grupo para delimitar el candidato, auditar su contenido y asignar responsables.

## Acuerdos y condiciones previas

| Área                                                                    | Condición para autorizar el candidato                                                                                                                                                                                                                                                          |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Estrategia · Equipo A](open-source-strategy.md)                        | Distribuir web, popup, esquema y configuración local de referencia. Separar en un paquete privado la credibilidad de producción y publicar interfaz e implementación de referencia. Verificar que un clon público funciona por sí solo. La fórmula actual ya figura en el historial accesible. |
| [Preparación técnica · Equipo B](technical-readiness.md)                | Revisar árbol, historial, binarios y artefactos, apartar reuniones, QA e información privada de la distribución y coordinar cualquier saneamiento. Comprobar licencias transitivas, SBOM, avisos y vulnerabilidades del candidato. Reservar los datos, secretos y protecciones de producción.  |
| Producto                                                                | Verificar creación de reportes, permisos revocados, evidencias y valoraciones con pgTAP y E2E en un entorno limpio. Las OBS-01, OBS-02, OBS-05 y OBS-06 identificaban defectos del cierre del Sprint 1. La [estrategia de pruebas](../testing.md) define los controles actuales.               |
| [Comunidad · Equipo C](community-readiness.md)                          | Distribuir el código propio bajo Apache 2.0 y conservar los avisos de terceros. Probar el arranque desde un clon limpio, confirmar contactos de seguridad y conducta y elegir tareas iniciales que sigan disponibles y tengan mentoría.                                                        |
| [Gobernanza y continuidad · Equipo D](governance-and-sustainability.md) | Verificar owners, 2FA, CODEOWNERS, checks `check` y `database`, revisiones y reglas de fusión en la rama protegida. Acordar responsables y suplentes, incluidos dos maintainers para extensión, y recoger el compromiso de continuidad de al menos dos personas.                               |
| IA                                                                      | Cuando se aborde, publicar implementación, prompts y evaluación, con credenciales en servidor. La primera distribución carece de un módulo de IA.                                                                                                                                              |

## Etapas

1. **Preparación.** El Comité revisará alcance, evidencias de las condiciones anteriores y hallazgos de seguridad. Las cifras del informe de QA corresponden al commit del Sprint 1. La aprobación del candidato requiere resultados propios.
2. **Primera publicación.** El Comité autorizará versión, tag, notas de cambios, artefactos y anuncio del prototipo. Se activarán canales y contribuciones guiadas. Las tres propuestas iniciales de P9 y su situación se conservan en [Comunidad](community-readiness.md#primeras-contribuciones-propuestas-en-p9).
3. **Seguimiento.** El triage será semanal, con cinco días hábiles como objetivo para la primera respuesta a issues. Los maintainers revisarán dependencias y capacidad de atención. Una instancia operada requerirá una decisión posterior.

## Indicadores de salud

| Indicador                                                  | Qué permite detectar                                                                                                                | Actuación si empeora                                                                                                                                                                  |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tiempo hasta primera respuesta a issues                    | Comunidad desatendida o triage sin responsable. Medir mediana mensual frente al objetivo de cinco días hábiles.                     | Activar rotación semanal, nombrar suplente y ajustar capacidad; acusar recibo aunque resolver tarde más.                                                                              |
| Concentración de contribuciones                            | Dependencia de pocas personas, conocimiento concentrado o áreas con un solo maintainer activo.                                      | Repartir revisiones, documentar áreas críticas, ofrecer mentoría y asegurar cobertura de dos personas por área, en especial extensión.                                                |
| Nuevos colaboradores que completan su primera contribución | Fricción de onboarding o dificultad para atraer comunidad. Contar primeras contribuciones completadas, no solo visitas o registros. | Probar README y proceso con alguien externo, mejorar tareas pequeñas y etiquetas, responder dudas y asignar mentoría.                                                                 |
| Actividad de mantenimiento y continuidad                   | Riesgo de abandono, deuda acumulada o incapacidad para atender incidencias/releases.                                                | Revisar carga y prioridades en el Comité, reducir alcance, buscar relevo o financiación y declarar modo de mantenimiento; archivar con aviso si no hay relevo tras el plazo acordado. |

Revisar los indicadores mensualmente durante los primeros seis meses, junto con vulnerabilidades, PR pendientes, dependencias y capacidad de moderación. El volumen bruto de commits no es una medida suficiente de salud.
