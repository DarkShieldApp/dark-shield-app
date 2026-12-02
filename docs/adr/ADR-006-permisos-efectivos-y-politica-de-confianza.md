## Título

ADR-006 — Permisos efectivos y política de confianza

## Estado

Aplicada en HU-14 y HU-08 y en el esquema consolidado.

## Fecha

D1–D6 se aprobaron el 19 de noviembre de 2026. No consta una fecha de aprobación independiente del diseño consolidado.

## Ámbito

Operaciones protegidas, administración, política de valoración y clientes.

## Contexto

El rol principal por sí solo resulta insuficiente cuando se revoca una capacidad, cambia el umbral o se desactiva un perfil durante una operación.

## Opciones consideradas

Comprobar solo la interfaz o el backend deja otros caminos de escritura abiertos. Duplicar el mínimo en una variable de entorno puede producir decisiones incompatibles.

## Decisión

Resolver permisos en PostgreSQL, comprobar el Bearer en el backend y revalidar bajo bloqueo al escribir. Para valorar se compara la revisión de la política con la observada antes de la escritura. La matriz administrativa representa asignaciones base.

## Consecuencias

Hay una fuente de elegibilidad para cliente y servidor. Los cambios concurrentes pueden exigir refrescar permisos y reintentar. Las operaciones de gestión se auditan en la misma transacción. La [política del dominio](../domain-design.md) establece valores y reglas.

La decisión D5 reserva al servidor las sumas empleadas en la ponderación. Tanto `anon` como `authenticated` carecen de permiso de ejecución sobre las funciones de agregación. El nivel y los recuentos públicos pueden permitir inferencias aproximadas cuando el grupo es pequeño.
