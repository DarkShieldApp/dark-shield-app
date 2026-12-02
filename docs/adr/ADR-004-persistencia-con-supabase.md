## Título

ADR-004 — Persistencia con Supabase

## Estado

Aceptada. El esquema consolidado conserva la plataforma elegida.

## Fecha

9 de noviembre de 2026.

## Ámbito

Identidad, PostgreSQL, Storage y migraciones.

## Contexto

El equipo había elegido Supabase antes de preparar el esqueleto. El ConOps requiere identidad, trazabilidad de aportaciones y acceso condicionado a los datos.

## Opciones consideradas

No consta una comparación formal de proveedores ni la elección de un ORM. Separar identidad técnica y perfil permite desactivar la colaboración y conservar las referencias.

## Decisión

Usar Supabase Auth y PostgreSQL, migraciones SQL versionadas, grants explícitos y RLS. El perfil usa el UUID de Auth. La decisión inicial contemplaba acceso por enlace de correo. El incremento actual usa contraseña y reserva los enlaces para confirmación y recuperación.

## Consecuencias

El proyecto depende de los límites operativos del proveedor. Borrar una identidad referenciada requiere un procedimiento específico. La instalación consolidada parte de un esquema e historial vacíos. Véanse la [guía operativa](../../supabase/README.md) y el ADR de almacenamiento.
