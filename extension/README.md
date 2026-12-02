# Extensión de navegador

El workspace `@darkshield/extension` usa WXT, React y TypeScript. El [popup](src/entrypoints/popup/) es el único punto de entrada. La [configuración](wxt.config.ts) genera un manifest V3 sin permisos de sitios. El prototipo presenta la interfaz inicial. La consulta de la página visitada, las alertas y la captura pertenecen a historias posteriores.

1. Desde la raíz instala las dependencias con `npm ci`. Para desarrollo, ejecuta `npm run dev:extension` y usa el directorio de salida que informa WXT. La apertura automática del navegador está desactivada.
2. Para obtener el paquete de producción, ejecuta `npm run build:extension`. WXT genera `extension/.output/chrome-mv3/`.
3. En Chrome o Edge, abre el administrador de extensiones, activa el modo de desarrollador y carga ese directorio como extensión descomprimida. Abre el popup desde la barra del navegador. Después de recompilar, recarga la extensión.

`npm run check` incluye ESLint, tipos y compilación de la extensión. Las [decisiones de plataforma](../docs/adr/README.md) y el [sistema de diseño](../DESIGN.md) delimitan su integración.
