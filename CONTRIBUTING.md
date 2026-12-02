# Contribuir a Dark-Shield

## Preparar el cambio

Consulta el [entorno de desarrollo](docs/development.md), los [estándares](docs/coding-standards.md) y el [código de conducta](CODE_OF_CONDUCT.md). El equipo mantiene requisitos y tareas en ClickUp. Las contribuciones externas pueden referenciar una issue de GitHub. Comprueba si ya existe una propuesta y vincula la HU, subtarea o issue real a tu cambio.

Para comunicar un fallo, indica comportamiento esperado y observado, versión, pasos reproducibles con datos ficticios y entorno. Para una mejora, explica a quién beneficia y cómo comprobarla. Utiliza las [plantillas de issues](.github/ISSUE_TEMPLATE/). Consulta en privado los incidentes de [seguridad](SECURITY.md). La propuesta de apertura prevé acordar previamente las funcionalidades y modificaciones sensibles del producto.

## Ramas y commits

Parte de `main` actualizada y crea una rama por tarea. Con permisos de escritura puedes usar el repositorio del equipo. Para contribuir desde un fork, usa el repositorio original como `upstream` y tu fork como `origin`. Sincroniza antes de solicitar revisión.

Usa nombres descriptivos en minúsculas con guiones y los prefijos `feat/`, `fix/`, `docs/`, `test/`, `refactor/`, `chore/` o `ci/`. Agrupa en cada commit un cambio que pueda revisarse por separado. La convención propuesta para el título es `tipo(ámbito): descripción breve`. Revisa el diff y los archivos preparados antes de confirmar. Mantén fuera de Git credenciales, datos personales y artefactos generados.

## Pruebas y revisión

1. Reproduce el problema o concreta los criterios de aceptación. Ajusta consumidores, permisos, pruebas y documentación junto con el cambio. Declara la asistencia de IA cuando lo exija la asignatura y verifica lo que presentes.
2. Ejecuta las [comprobaciones de CI](docs/testing.md). Para cambios HTTP, genera también el manual OpenAPI. Para escrituras, usa el proyecto local desechable.
3. Abre una PR hacia `main` con la [plantilla](.github/pull_request_template.md). Describe el motivo, alcance, pruebas ejecutadas y vínculo con la tarea. Identifica los cambios de contrato y las limitaciones que deba conocer la persona revisora.
4. Solicita revisión independiente y resuelve las observaciones en la misma rama. La DoD requiere criterios de aceptación verificados, pruebas del cambio y CI correcta. El PO valida las funcionalidades. La persona autora revisa también las licencias y avisos de las dependencias añadidas.

La [propuesta de gobernanza para la apertura](docs/open-source/governance-and-sustainability.md) prevé una aprobación del área en cambios ordinarios y dos en BD, RLS, autorización, sesión, credibilidad, CI, dependencias nuevas o tratamiento de evidencias y datos personales. En BD, una corresponde al área. Prevé que el último maintainer que aprueba efectúe el _squash merge_, que la persona autora se abstenga de fusionar su PR y que los bloqueos de seguridad se escalen al Comité. El registro del Sprint 1 se consulta en el [informe de cierre](docs/qa/informe-seguimiento-sprint.md).

## Licencia

Aporta material que tengas derecho a distribuir bajo [Apache License 2.0](LICENSE). Identifica el código de terceros y conserva sus avisos y atribuciones. El proyecto no exige un CLA ni un DCO adicional.
