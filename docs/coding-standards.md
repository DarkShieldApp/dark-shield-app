# Estándares de código

Usamos TypeScript estricto. Los identificadores y las rutas se escriben en inglés, los comentarios, mensajes de interfaz y documentación en castellano. TypeScript y los contratos JSON usan `camelCase`, los tipos y componentes `PascalCase`, y las columnas y funciones SQL `snake_case`. EditorConfig y Prettier fijan UTF-8 sin BOM, LF, dos espacios y comillas simples.

Los handlers validan las entradas HTTP y devuelven errores con código estable y mensaje en castellano. El servidor verifica la sesión, el perfil y los permisos aplicables. Las operaciones de escritura comprueban las reglas también en PostgreSQL. Las claves secretas solo se usan en módulos marcados `server-only`. Los contratos reutilizables por la extensión residen en `packages/shared`.

Las capas de presentación consumen proyecciones explícitas. Las columnas de identidad, auditoría o almacenamiento requieren una finalidad concreta para aparecer en una respuesta. Cada cambio de contrato actualiza OpenAPI y las pruebas de sus consumidores.

Usamos Vitest para módulos y rutas, pgTAP para integridad y permisos, y una instancia local desechable para la integración con Auth y Storage. El umbral por archivo es del 80 % en líneas, sentencias, funciones y ramas.

Usa `UPPER_SNAKE_CASE` para constantes de dominio y respeta los nombres que exige el framework. Los servicios devuelven proyecciones tipadas. Valida entradas desconocidas antes de utilizarlas y conserva la distinción entre ausencia de datos y fallo de una dependencia. Los comentarios explican invariantes, orden de bloqueos o motivos de seguridad. Las pruebas de frontera deben identificar qué representa cada valor. Prettier y ESLint se ejecutan con `npm run check`.

La normalización por dominio depende de la Public Suffix List incluida en `tldts` con sufijos privados. El equipo revisa la dependencia y `tldts-core` al menos una vez por Sprint, elige versiones con dos semanas de antigüedad como mínimo y verifica la búsqueda y el alta con `reports-query.test.ts` y `reports-api.test.ts`.
