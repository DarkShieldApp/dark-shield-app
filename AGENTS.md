# Desarrollo en Dark-Shield

Antes de editar una operación, comprueba los consumidores, el [contrato HTTP](docs/api/openapi.yaml), el [dominio](docs/domain-design.md), los grants, las políticas RLS y las funciones de escritura. El ConOps y los criterios de aceptación de las HU delimitan el alcance. Una discrepancia de negocio requiere una decisión del equipo.

Sigue los [estándares de código](docs/coding-standards.md), la [arquitectura](docs/architecture.md) y los [ADR](docs/adr/README.md). Para cambios visuales consulta [DESIGN.md](DESIGN.md). Mantén contratos, consumidores, pruebas y documentación en el mismo cambio. Conserva los hechos y el commit de referencia de cada informe histórico.

Desde la raíz ejecuta `npm run check` y `npm run test:coverage`. Verifica los cambios HTTP con `npm run docs:api:lint` y `npm run docs:api:build`. Usa `npm run test:local` para comprobar flujos de escritura en un proyecto Supabase local desechable. Utiliza datos ficticios. Mantén las claves secretas en el servidor y las credenciales fuera de los registros y del repositorio.
