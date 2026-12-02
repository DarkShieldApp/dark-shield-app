## Título

ADR-005 — Almacenamiento privado de evidencias

## Estado

Aceptada para HU-06/T1 según la respuesta 5 de la [PR #13](https://github.com/DarkShieldApp/dark-shield-app/pull/13#issuecomment-6991438382).

## Fecha

18 de noviembre de 2026.

## Ámbito

Imágenes de reportes, metadatos, Storage y API.

## Contexto

El equipo necesitaba transferir imágenes sin publicar el bucket ni persistir enlaces reutilizables. La [observación OBS-15](../qa/informe-seguimiento-sprint.md) identificó el comentario de la PR como entregable original.

## Opciones consideradas

Un servicio adicional requería otra integración de identidad y acceso. Un bucket público impediría aplicar las reglas de lectura a cada solicitud.

## Decisión

Usar el bucket privado `report-evidences`, guardar la referencia del objeto, firmar URLs bajo demanda y configurar tipos y tamaño también en Storage. La respuesta 5 la documentó Ildefonso Ruiz. La implementación actual separa original y copia verificada y comprueba el contenido antes de publicar.

## Consecuencias

Se pueden conceder lecturas temporales y restringir la escritura definitiva. Storage y PostgreSQL no comparten transacción. Las subidas interrumpidas pueden dejar objetos sin asociar. Véase la [secuencia de confirmación](../diagrams/evidence-upload.md).
