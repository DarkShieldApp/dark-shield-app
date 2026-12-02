# De la valoración a la credibilidad

```mermaid
sequenceDiagram
  actor C as Colaborador
  participant N as API Next.js
  participant A as Auth
  participant P as PostgreSQL
  C->>N: Enviar validate o invalidate con Bearer
  N->>A: Verificar sesión
  N->>P: Comprobar elegibilidad y leer revisión de política
  N->>P: Enviar valoración con la revisión observada
  P->>P: Bloquear política, perfil, permiso y reporte
  alt Elegible y reporte ajeno
    P->>P: Añadir fila al historial
    P-->>N: Recibo
    N->>P: Leer última opinión por persona activa y evidencias visibles
    N->>N: Calcular credibilidad si hay agregados
    N-->>C: Valoración registrada
  else Cambio concurrente o regla incumplida
    P-->>N: Rechazo sin insertar
    N-->>C: Error de la operación
  end
```

El servidor lee los agregados de reportes públicos en lotes de hasta 100 con su credencial de servidor. La consulta entrega nivel, suficiencia, fecha y recuentos. El recálculo tras una escritura aplica la misma [fórmula](../domain-design.md#credibilidad). Los recibos de escritura conservan la precisión de fecha de PostgreSQL.
