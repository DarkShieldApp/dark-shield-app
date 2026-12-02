# Estrategia y alcance de la apertura

La Práctica 9 trata la apertura como una decisión pendiente del equipo. El repositorio ya es visible públicamente y el árbol contiene la [licencia Apache 2.0](../../LICENSE). El Equipo A definió qué parte del proyecto se distribuiría en la primera publicación formal.

## Objetivo

Queremos que la comunidad pueda examinar qué hace el cliente con la navegación, contribuir al catálogo de patrones y a la compatibilidad con navegadores, y reutilizar el código en otras herramientas. Si se desarrolla la IA, su funcionamiento deberá poder auditarse. La primera publicación propuesta comprende código fuente y un prototipo ejecutable en local.

## Perímetro acordado

| Área                     | Tratamiento previsto para la primera distribución                                                                                                                                                         |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web, extensión y esquema | Publicar la interfaz, el popup, operaciones de reportes y evidencias, migraciones y pruebas compatibles con la configuración de referencia.                                                               |
| IA auxiliar              | Publicar el código, los prompts y la evaluación cuando exista el módulo. El equipo técnico propone alojarlo en el servidor.                                                                               |
| Credibilidad             | Extraer el cálculo de producción a un paquete privado tras una interfaz pública `CredibilityProvider`. Distribuir una implementación de referencia para que el clon funcione por sí solo.                 |
| Seguridad y datos        | Reservar políticas y permisos de producción, autenticación, sesiones, secretos y datos de clientes. Distribuir una configuración mínima que permita evaluar los flujos locales con identidades ficticias. |
| Material académico       | Retirar de la distribución formal los audios, transcripciones e informes internos. Cualquier decisión sobre copias históricas requiere coordinación de los responsables.                                  |

El paquete privado evita desplegar otro servicio para un cálculo sobre agregados. La propuesta exige publicar entradas, garantías y resultados interpretables, conservar los recuentos en la API pública y revisar la exposición de pesos y umbrales. El equipo prevé cambiar los parámetros de producción al separar la implementación. La fórmula y sus parámetros actuales ya son accesibles en el árbol y en su historial. Ninguna de estas medidas por sí sola evita la manipulación por cuentas coordinadas.

## 3. Usuarios y colaboradores potenciales

| Perfil                                         | Qué busca                                                 | Dónde puede aportar                                                                  |
| ---------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Usuario habitual de internet                   | Saber si una web le manipula antes de pagar o registrarse | Uso de la extensión y reportes con evidencias                                        |
| Usuario comprometido con un internet accesible | Señalar patrones y validar los de otros                   | Valoraciones, nuevas categorías de patrones, traducciones                            |
| Desarrollador web o de extensiones             | Un proyecto útil en React/TypeScript                      | `extension/` y la interfaz web                                                       |
| Desarrollador interesado en seguridad          | Revisar la seguridad de la parte publicada                | Revisión de la API y la extensión públicas; comunicación privada de vulnerabilidades |
| Perfil de IA                                   | Un caso real y abierto de análisis de reportes            | El módulo de IA desde su diseño                                                      |
| Creador de productos derivados                 | Reutilizar la base para su propia herramienta             | Forks; mejoras que vuelvan al proyecto                                               |

## Madurez y prioridades

El diagnóstico de P9 partía de fallos de alta de reportes, perfil y permisos de valoración observados al cierre del Sprint 1. El [informe de cierre](../qa/informe-seguimiento-sprint.md) conserva ese estado. La [documentación de dominio](../domain-design.md) describe la política y el comportamiento vigentes. La extensión sigue siendo un popup, la moderación completa queda fuera del incremento y la IA carece de implementación.

Para preparar la apertura se acordó delimitar el módulo privado, probar el recorrido completo desde un clon público y publicar la especificación de la IA antes de implementarla. El README y las primeras contribuciones guiadas deberán facilitar la incorporación a quienes desconozcan el proyecto. El castellano es el idioma actual. La decisión sobre traducciones se mantiene abierta.

## 6. Riesgos

| Riesgo                                                                                         | Mitigación                                                                          |
| ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| El algoritmo ya está en el historial público y puede conservarse en forks o clones             | Cambiar parámetros al separarlo; no confiar en reescribir el historial              |
| La comunidad percibe la puntuación privada como caja negra                                     | Especificación pública del comportamiento y factores visibles en la interfaz        |
| Los forks no reproducen el producto sin el módulo privado                                      | Implementación de referencia funcional y documentada                                |
| La complejidad interna y el idioma frenan las primeras contribuciones                          | Guía de desarrollo, mentoría y tareas iniciales vigentes (`community-readiness.md`) |
| Material interno y datos personales del equipo publicados (`meetings/`, nombres en documentos) | Retirarlo del repositorio y valorar su historial (`technical-readiness.md`)         |

La [preparación técnica](technical-readiness.md) concreta las medidas sobre versiones, permisos y datos. El [plan de lanzamiento](open-source-launch-plan.md) recoge responsables y condiciones para anunciar el proyecto.
