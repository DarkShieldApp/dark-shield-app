# API HTTP

[OpenAPI 3.1](openapi.yaml) define las operaciones HTTP de Next.js. En `paths` figuran los métodos, entradas, códigos de estado y respuestas. En `components` se reutilizan esquemas para los campos de dominio, errores y el esquema de seguridad Bearer. Las operaciones públicas declaran su excepción a la autenticación. Auth, Storage y las RPC de PostgreSQL tienen sus propios clientes.

Desde la raíz, ejecuta `npm ci` y después:

```sh
npm run docs:api:lint
npm run docs:api:build
```

El segundo comando aplica la [plantilla Handlebars](redoc-template.hbs) y genera `docs/api/openapi.html` con el bundle de Redoc incrustado. Abre ese archivo localmente para consultar métodos y modelos. Git ignora el HTML generado. Revisa los cambios de contrato con sus handlers, consumidores y pruebas. El [dominio](../domain-design.md) explica cómo interpretar los campos de negocio.
