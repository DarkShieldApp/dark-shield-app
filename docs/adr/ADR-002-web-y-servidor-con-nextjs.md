## Título

ADR-002 — Web y servidor con Next.js

## Estado

Adoptada en el esqueleto inicial y revisable por el equipo.

## Fecha

9 de noviembre de 2026.

## Ámbito

Interfaz web, Route Handlers e integraciones de servidor.

## Contexto

El alcance inicial requiere React y operaciones públicas y protegidas, con un equipo que debe operar el incremento completo.

## Opciones consideradas

React/Vite con Express o Fastify implicaba un servicio adicional. Una API exclusiva de Supabase llevaría reglas propias a cada cliente o a SQL. Un servicio de IA independiente carecía de carga que justificase su despliegue.

## Decisión

Usar Next.js App Router. Las rutas reciben HTTP y delegan autorización, consultas y escrituras en servicios del servidor.

## Consecuencias

Un despliegue reúne interfaz y backend y exige un runtime de servidor. La extensión podrá consumir el contrato HTTP cuando tenga esa funcionalidad.
