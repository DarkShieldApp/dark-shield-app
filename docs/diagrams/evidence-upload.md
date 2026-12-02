# Aportación de una imagen

```mermaid
sequenceDiagram
  actor C as Colaborador
  participant N as API Next.js
  participant S as Storage privado
  participant P as PostgreSQL
  C->>N: Solicitar destinos para el lote con Bearer
  N->>P: Verificar permiso y reporte
  N->>S: Firmar ruta con UUID canónicos del actor y el reporte
  N-->>C: Destino temporal de cada archivo
  C->>S: Subir original a su destino firmado
  C->>N: Confirmar una subida con Bearer
  N->>P: Revalidar acceso
  N->>S: Leer original
  N->>N: Validar, decodificar y recodificar sin metadatos
  N->>S: Guardar copia en verified/
  N->>P: Publicar copia verificada bajo bloqueo
  alt Escritura confirmada
    N->>S: Intentar retirar original
    N->>P: Consultar agregados para el recálculo
    N-->>C: Recibo de creación
  else Rechazo de la escritura
    N->>S: Intentar retirar ambas copias
    N-->>C: Error de confirmación
  end
```

Si el resultado de la transacción es ambiguo, se conserva la copia verificada para evitar romper una referencia confirmada. Una reserva abandonada puede dejar un original sin asociar. Al leer se aplica RLS antes de emitir un enlace firmado de 120 segundos.

Si falta el recibo después de confirmar, la interfaz indica que la imagen podría haberse registrado y permite volver a la consulta. Retirar el archivo de la selección solo libera la copia local. Un enlace de lectura emitido sigue siendo utilizable hasta su vencimiento.
