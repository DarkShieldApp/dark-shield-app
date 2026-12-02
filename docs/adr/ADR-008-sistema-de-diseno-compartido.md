## Título

ADR-008 — Sistema de diseño compartido

## Estado

Aplicada en la interfaz del incremento.

## Fecha

No consta una fecha de aprobación independiente.

## Ámbito

Web responsive, estados de interacción y criterios de diseño para el popup.

## Contexto

La consulta pública y las operaciones autenticadas comparten navegación, mensajes y controles con estados distintos según sesión, permiso y disponibilidad.

## Opciones consideradas

Estilizar cada pantalla por separado aumenta divergencias de contraste, foco y composición. Compartir componentes dependientes de Next.js acoplaría el popup a la web.

## Decisión

Mantener tokens y reglas de composición en [DESIGN.md](../../DESIGN.md), implementarlos en los estilos web y aplicar el mismo vocabulario visual a la extensión con los controles que necesite.

## Consecuencias

Los cambios visuales se contrastan con los tokens, los estados y el comportamiento responsive. La afinidad visual no amplía las capacidades del popup.
