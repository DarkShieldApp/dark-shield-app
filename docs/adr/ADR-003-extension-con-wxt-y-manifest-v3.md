## Título

ADR-003 — Extensión con WXT y Manifest V3

## Estado

Adoptada para el esqueleto de la extensión.

## Fecha

9 de noviembre de 2026.

## Ámbito

Popup y empaquetado inicial para Chrome y Edge.

## Contexto

El ConOps contempla un cliente complementario que consulte información sobre la página visitada. El Sprint 1 necesita un punto de partida instalable.

## Opciones consideradas

Mantener el manifest y la recarga manualmente aumentaba el mantenimiento. Solicitar permisos globales desde el arranque excedía las historias implementadas.

## Decisión

Generar Manifest V3 con WXT, React y TypeScript. El popup inicial se distribuye sin permisos de sitios ni scripts inyectados.

## Consecuencias

WXT añade su cadena de compilación. La compatibilidad con otros navegadores y los permisos de futuras interacciones requieren evaluación específica.
