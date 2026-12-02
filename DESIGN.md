---
version: alpha
name: Dark-Shield
description: Consulta pública y colaboración en reportes de patrones oscuros.
colors:
  canvas: '#F4F7F5'
  surface: '#FFFFFF'
  ink: '#152E2B'
  muted: '#4E6561'
  line: '#CBD8D3'
  edge: '#728781'
  primary: '#10594F'
  deep: '#103F39'
  mint: '#DCEEE5'
  focus: '#995018'
  error: '#942E25'
  success: '#236245'
typography:
  heading:
    fontFamily: system-ui
    fontSize: 3.35rem
    fontWeight: 700
    lineHeight: 1.07
    letterSpacing: -0.05em
  body:
    fontFamily: system-ui
    fontSize: 1rem
    fontWeight: 400
    lineHeight: 1.55
rounded:
  control: 8px
  panel: 14px
spacing:
  xs: 4px
  sm: 8px
  compact: 12px
  md: 16px
  lg: 24px
  xl: 32px
  section: 48px
components:
  primary-button:
    backgroundColor: '{colors.primary}'
    textColor: '{colors.surface}'
    rounded: '{rounded.control}'
  workspace:
    backgroundColor: '{colors.canvas}'
    textColor: '{colors.ink}'
  field:
    backgroundColor: '{colors.surface}'
    textColor: '{colors.ink}'
  field-hint:
    textColor: '{colors.muted}'
  field-outline:
    backgroundColor: '{colors.edge}'
    size: 1px
  focus-ring:
    backgroundColor: '{colors.focus}'
    size: 3px
  panel:
    backgroundColor: '{colors.surface}'
    rounded: '{rounded.panel}'
  divider:
    backgroundColor: '{colors.line}'
    height: 1px
  confirmation:
    textColor: '{colors.success}'
  validation-error:
    textColor: '{colors.error}'
  scope-selected:
    backgroundColor: '{colors.mint}'
    textColor: '{colors.deep}'
---

## Overview

Dark-Shield reúne experiencias que las personas encuentran al navegar. La marca visible conserva el guion del nombre del proyecto. El escudo con la D identifica el servicio y enlaza con la consulta desde la cabecera. Nunca se usa como sello para calificar un sitio. La lectura empieza en el buscador y continúa en los reportes de la comunidad.

## Colors

La página usa el fondo claro `canvas`. Los campos y las superficies de lectura usan `surface`. El verde más oscuro delimita la cabecera del buscador. El verde primario identifica enlaces y acciones. Reservamos el tono menta para una selección o un acento. Los textos secundarios mantienen contraste sobre blanco. Los bordes de campos usan `edge` y las divisiones interiores, `line`. Error, éxito y credibilidad llevan siempre una explicación escrita.

## Typography

La familia del sistema evita descargas externas. Los títulos se alinean a la izquierda y se ajustan entre 2 y 3,35 rem según el ancho disponible. El cuerpo usa interlineado 1,55 y líneas de hasta 65 caracteres. Las cifras de confianza y los factores usan números tabulares para facilitar su comparación. Las rutas, los dominios y los nombres largos pueden partirse.

## Layout

La cabecera y el contenido comparten un eje de 1160 px. La navegación distingue consulta, creación y acceso a la cuenta. A 760 px pasa a dos filas con enlaces siempre visibles. Los formularios de colaboración y el perfil ocupan hasta 760 px. El acceso presenta contexto a la izquierda y un formulario a la derecha, que pasa a una columna en móvil. El buscador apila sus controles de alcance a 660 px y el botón de envío a 440 px.

El [popup del prototipo](extension/README.md) presenta el nombre del producto y su estado de desarrollo. Dispone de menos ancho que la web. Para su adaptación se reserva una columna de unos 320–380 px, con 16 px de margen, marca compacta y cuerpo de al menos 14 px. Las acciones existentes deben quedar al alcance del teclado y el contenido debe poder crecer verticalmente.

## Elevation & Depth

Los bordes separan las superficies. El buscador une una zona oscura de orientación y un formulario blanco. El relieve interior del selector de alcance señala la opción activa. Las tarjetas del listado comparten el mismo nivel visual.

## Shapes

Los controles tienen radio de 8 px y los paneles principales, de 14 px. El escudo es una silueta propia con la inicial recortada. Los símbolos de cuenta y búsqueda se dibujan en línea y acompañan etiquetas de texto. Las imágenes de evidencia proceden de los archivos seleccionados por el usuario.

## Motion & Micro-interaction

El foco visible utiliza un contorno de 3 px. El primer enlace permite saltar al contenido. El orden de tabulación sigue el orden de lectura. Los controles principales tienen un objetivo de 44 px y el selector compacto reserva 40 px más separación. Los avisos de carga y confirmación usan texto anunciado. Se respeta la preferencia de movimiento reducido.

## Voice & Content Strategy

Usamos verbos directos en castellano. «Contraseña actualizada», «Reporte registrado» y «Guardada en el reporte» se muestran tras recibir confirmación. Un error posterior al actualizar los factores conserva el recibo de la aportación. «Datos insuficientes», «Credibilidad no disponible» y una consulta sin coincidencias expresan situaciones distintas. Un reporte describe una experiencia comunitaria.

## Components

- **Consulta.** El usuario elige página o dominio, introduce el destino y consulta. La dirección que se muestra y se conserva para el retorno se normaliza. Los resultados incluyen categoría, extracto, fecha, credibilidad y desglose accesible. Al cargar más se conserva el listado y el foco pasa al primer resultado nuevo.
- **Creación.** Las etiquetas permanecen visibles. Cada error de campo se asocia a su entrada. El primer campo incorrecto recibe el foco. El recibo ofrece añadir evidencias al identificador creado o volver a consultar.
- **Evidencias.** Una ruta identifica un único reporte. Las miniaturas pertenecen a la selección local. Cada archivo muestra validación, subida, confirmación o error. La persona puede retirar elementos locales y reintentar fallos recuperables.
- **Cuenta.** La consulta está disponible para invitados. El acceso, el alta y la recuperación comparten el mismo espacio de formulario. La cuenta muestra el nombre canónico, rol, confianza sobre 100 y acciones efectivas. Un cambio de cuenta descarta el estado personal de la vista anterior.
- **Valoraciones.** Validar e invalidar tienen el mismo peso visual. El control considera permisos efectivos y autoría propia. Durante el envío bloquea ambas acciones. Solo se muestra una credibilidad recalculada por el servidor.

## Do's and Don'ts

Conservar la consulta al volver de una aportación. Distinguir la confianza de una persona de la credibilidad de un reporte. Reservar la acción principal para el siguiente paso de la tarea. Evitar métricas inventadas, urgencia ficticia, colores como única señal y enlaces a funcionalidades pendientes.

La estructura y las referencias de tokens siguen la [especificación de Google](https://github.com/google-labs-code/design.md/blob/main/docs/spec.md). Los fundamentos web se materializan en [globals.css](web/src/app/globals.css).
