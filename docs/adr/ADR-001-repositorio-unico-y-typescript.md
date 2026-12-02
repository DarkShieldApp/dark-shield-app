## Título

ADR-001 — Repositorio único y TypeScript

## Estado

Adoptada en el esqueleto inicial y revisable por el equipo.

## Fecha

9 de noviembre de 2026.

## Ámbito

Web, extensión, tipos compartidos y herramientas del repositorio.

## Contexto

Las dos aplicaciones del equipo necesitan una instalación reproducible y contratos compatibles.

## Opciones consideradas

Separar repositorios duplicaba configuración. Mezclar aplicaciones dificultaba aislar las API del navegador. JavaScript sin tipos perdía comprobaciones en la extensión. Nx y Turborepo añadían complejidad al arranque.

## Decisión

Usar TypeScript y React en un único repositorio, workspaces npm y un lockfile común. Mantener puntos de entrada y compilaciones propios.

## Consecuencias

Una instalación sirve para ambos productos. Los tipos compartidos requieren una frontera explícita para evitar incorporar lógica exclusiva del servidor al navegador.
