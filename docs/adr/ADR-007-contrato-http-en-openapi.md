## Título

ADR-007 — Contrato HTTP en OpenAPI

## Estado

Aplicada en la API y en sus comprobaciones de CI.

## Fecha

No consta una fecha de aprobación independiente.

## Ámbito

Operaciones HTTP de Next.js, consumidores y manual navegable.

## Contexto

Los documentos por HU repetían formatos, permisos y errores. Era difícil saber qué descripción acompañaba al handler vigente.

## Opciones consideradas

Mantener contratos Markdown por historia exige revisar varias copias. Un inventario derivado solo de tipos TypeScript omite estados HTTP y condiciones de acceso.

## Decisión

Mantener una especificación OpenAPI 3.1 para el HTTP público del servidor. Redocly la valida y genera un HTML local con la plantilla del proyecto. Las RPC internas y el modelo físico se documentan en sus respectivos módulos.

## Consecuencias

CI detecta errores estructurales. La coherencia semántica requiere revisar handlers, clientes y pruebas en el mismo cambio. El HTML se regenera y queda fuera de Git. Véase la [guía de la API](../api/README.md).

Cada resumen HTTP incluye `credibility`. Vale `null` si falta el cálculo. El consumidor también interpreta como no disponible un desglose antiguo o incompleto y descarta campos ajenos al contrato. La fórmula interna conserva su precisión.
