# Dark-Shield

Dark-Shield permite consultar posibles _dark patterns_ de una página o dominio y contrastar los reportes con evidencias y valoraciones de la comunidad. La consulta es pública. Con una cuenta activa se puede colaborar según los permisos del perfil. La credibilidad expresa el respaldo disponible y puede cambiar.

El incremento del Sprint 1 comprende HU-14 (roles y permisos), HU-11 (cuentas y sesión), HU-05 (alta de reportes), HU-06 (evidencias), HU-10 (confianza), HU-01 (consulta), HU-08 (valoraciones) y HU-09 (credibilidad). La [web y su API](web/README.md) utilizan [Supabase](supabase/README.md). La [extensión](extension/README.md) ofrece un popup de prototipo. El detalle completo de reportes, la moderación, y los avisos de navegación pertenecen a historias posteriores. La Práctica 11 añade una [ayuda de IA para estructurar reportes](docs/ai/practica-11-integracion-ia.md) (HU-12), opcional y configurable con `DEEPSEEK_API_KEY`.

## Arranque local

Desde la raíz del clon, con Node.js 24, npm 11 o 12 y Docker en ejecución:

```sh
npm ci
npm run supabase:start
```

Copia `web/.env.example` a `web/.env` y completa los tres valores con las claves del proyecto local siguiendo la [guía de desarrollo](docs/development.md). Ejecuta `npm run dev:web` y abre [la consulta local](http://localhost:3000/reports). Para desarrollar el popup por separado, ejecuta `npm run dev:extension`.

## Comprobaciones y colaboración

`npm run check` comprueba formato, lint, tipos y compilación. `npm run test:coverage` mide la cobertura por archivo. El [manual de pruebas](docs/testing.md) explica cómo verificar PostgreSQL, Auth, Storage y los recorridos de navegador.

Consulta el [índice documental](docs/README.md), los [informes de las prácticas](docs/practicas/README.md), las [normas de contribución](CONTRIBUTING.md), el [código de conducta](CODE_OF_CONDUCT.md) y el [procedimiento de seguridad](SECURITY.md). El código se distribuye bajo [Apache License 2.0](LICENSE). La [estrategia de apertura](docs/open-source/open-source-launch-plan.md) recoge las condiciones de la publicación formal prevista en la asignatura.
