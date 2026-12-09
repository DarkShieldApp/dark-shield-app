# Diseño del dominio

## Identidad y permisos

Auth gestiona el correo, la contraseña, la confirmación y las sesiones. El alta crea un perfil con el mismo UUID y conserva la relación mediante una clave foránea con borrado restringido. PostgreSQL normaliza el nombre solicitado a minúsculas, elimina el prefijo `@` y garantiza la unicidad de los nombres presentes. Un perfil creado por una integración sin nombre puede acceder por correo. La aplicación registra con nombre de usuario.

El nombre canónico admite de 3 a 30 letras ASCII minúsculas, dígitos o guiones bajos. El perfil conserva su nombre durante la recuperación de contraseña y ante posteriores cambios de metadatos de Auth. La confianza inicial es 20 en una escala entera de 1 a 100. Las cuentas nuevas están activas y reciben el rol `collaborator`. La desactivación del perfil conserva el historial y bloquea la colaboración. El visitante anónimo puede consultar reportes.

| Permiso                    | collaborator | developer | admin |
| -------------------------- | ------------ | --------- | ----- |
| `reports.create`           | Sí           | Sí        | Sí    |
| `evidences.add`            | Sí           | Sí        | Sí    |
| `assessments.submit`       | Sí           | Sí        | Sí    |
| `users.read`               | —            | —         | Sí    |
| `users.change_role`        | —            | —         | Sí    |
| `roles.manage_permissions` | —            | —         | Sí    |

Cada fila representa una asignación explícita de la matriz inicial. El alta conserva
el rol `collaborator`. Una operación consulta el perfil activo y las asignaciones
vigentes en PostgreSQL. Las tres capacidades administrativas son fijas.
Un administrador activo puede cambiar el rol de otro perfil o las asignaciones de
colaboración. Cada cambio efectivo registra el actor, objetivo y transición
en la misma transacción. La modificación del rol propio está prohibida. Repetir un cambio ya aplicado conserva la auditoría y las fechas.

La matriz administrativa muestra las asignaciones base. El perfil recibe permisos efectivos mediante `my_permissions()`. Para valorar también se exige el mínimo inclusivo de la política en PostgreSQL. Una política ausente o con umbral nulo deja la valoración indisponible. El mínimo inicial del esquema es 15. Los controles de autoría y visibilidad se aplican al reporte concreto.

## Reportes y búsqueda por página o dominio

El autor procede del Bearer validado por Auth. La categoría pertenece al [catálogo de siete opciones](../web/src/lib/reports/categories.ts), incluida «Otro patrón oscuro». Se recortan los extremos del título (5–120 caracteres), la descripción (15–2000) y los pasos (10–2000). Los dos últimos son columnas independientes. El límite de la URL HTTP(S) normalizada es de 2048 caracteres y se exige un host con al menos un punto y se rechazan credenciales y caracteres de control.

La clave de página contiene protocolo, host, puerto no predeterminado y ruta. La normalización WHATWG conserva las mayúsculas de la ruta y la barra final. La búsqueda por dominio usa `tldts` y la Public Suffix List, incluidos sufijos privados como `github.io`. Una IP solo se consulta por página. Se conservan la página, el host y el dominio registrable. La consulta y el fragmento se descartan antes de la escritura.

La proyección pública excluye autoría, identificadores de perfiles y referencias internas de Storage. Los resultados se ordenan por fecha y, a igualdad de fecha, por UUID descendente. El cursor permite continuar la búsqueda con el mismo alcance y objetivo.

## Evidencias

Cualquier colaborador habilitado puede aportar imágenes a un reporte legible, incluido el propio. Se admiten PNG, JPEG y WebP de hasta 10 MiB por archivo, entre una y cinco declaraciones por envío y hasta cinco evidencias de la misma persona por reporte, incluidas las ocultas. El hash de contenido evita duplicados dentro del mismo reporte. Los PDF quedan fuera del Sprint por los metadatos de las imágenes incrustadas.

El nombre debe ser seguro y tener como máximo 255 caracteres. Se rechazan rutas, nombres ocultos, caracteres de control o bidireccionales y extensiones disfrazadas. Se comprueban tamaño positivo, extensión, MIME y firma del contenido. Una reserva de subida aún no aporta evidencia. Solo se publica la imagen que el servidor ha decodificado, orientado y recodificado sin metadatos, con un límite de 40 millones de píxeles. La [secuencia de publicación](diagrams/evidence-upload.md) describe la limpieza y los casos de fallo.

Una aportación nace visible. Los usuarios autenticados pueden leer imágenes visibles de reportes legibles mediante enlaces de corta duración. El autor de la evidencia y el administrador activo también pueden leer las ocultas según la política. El consumidor anónimo recibe el agregado público. Ocultar una evidencia elimina su aportación al cálculo. La moderación completa corresponde a HU-15.

## Valoraciones y decisiones D1–D6

Las acciones `validate` e `invalidate` expresan apoyo o desacuerdo con un reporte legible. Se necesita un perfil activo, `assessments.submit` y confianza vigente igual o superior al mínimo configurado. Una política ausente o incompleta impide el envío. El cambio concurrente de revisión produce conflicto. El umbral inicial de 15 permite participar a una cuenta nueva de confianza 20. El Sprint carece de evolución automática de confianza.

El PO aprobó las siguientes reglas el 19 de noviembre de 2026:

| Decisión | Efecto                                                                                                                                                |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1       | Cada envío válido añade una fila, incluso si repite la acción. Para cada par de reporte y valorador cuenta solo la última por fecha e identificador.  |
| D2       | El historial se conserva. El Sprint admite cambiar de opinión mediante un nuevo envío y carece de retirada.                                           |
| D3       | Se rechaza la valoración del reporte propio en la transacción. También se excluye cualquier autovaloración histórica del cálculo.                     |
| D4       | Revocar el permiso impide nuevos envíos. Las opiniones anteriores cuentan mientras el perfil esté activo y con su confianza actual.                   |
| D5       | La persona recibe el recibo de su envío. Los demás clientes consultan agregados que preservan la identidad y la confianza individual.                 |
| D6       | Los reportes del Sprint tienen un único régimen de lectura. Añadir estados exige revisar explícitamente la elegibilidad en la operación de escritura. |

## Credibilidad

Para cada reporte, `E` es el número de evidencias visibles. Cada persona activa aporta como máximo un voto con su confianza actual `t` (entero de 1 a 100). La función lineal permite calcular el peso total a partir del número de opiniones y de la suma de confianzas de cada signo. PostgreSQL devuelve los agregados y el servidor aplica la fórmula en TypeScript.

```text
w(t) = 0.25 + 0.75 · (t − 1) / 99
V    = suma de w(t) de las validaciones que cuentan
I    = suma de w(t) de las invalidaciones que cuentan
Ev   = min(0.25 · E, 1)
P    = V + Ev
N    = I
score = clamp(Math.round(100 · (P + 1) / (P + N + 2)), 0, 100)
```

Los dos votos de referencia, uno por signo, dan un 50 sin entradas y limitan el efecto de las primeras aportaciones. **Hay datos suficientes** con al menos dos valoradores distintos y masa `P + N ≥ 1` (tolerancia numérica `1e-9`). Con datos suficientes, el nivel es alto desde 70, bajo por debajo de 40 y medio en la franja restante. Con datos insuficientes el nivel interno es medio y la interfaz muestra «Datos insuficientes».

| Entradas                                            | Puntuación | Interpretación                                                                 |
| --------------------------------------------------- | ---------- | ------------------------------------------------------------------------------ |
| Cuatro evidencias visibles y ninguna opinión        | 67         | Se alcanza el tope de evidencias. Faltan dos valoradores.                      |
| Dos cuentas de confianza 20 validan                 | 64         | Cada una aporta aproximadamente 0,394. La masa conjunta queda por debajo de 1. |
| Las mismas dos validaciones y una evidencia visible | 67         | La masa supera 1. El nivel es medio.                                           |
| Dos cuentas de confianza 100 invalidan              | 25         | Los dos valoradores y la masa permiten asignar nivel bajo.                     |

El cálculo es idempotente para un mismo estado. `updatedAt` identifica la entrada contada más reciente, o la creación del reporte si carece de entradas. Puede mantenerse o retroceder al ocultar evidencias o al cambiar el perfil. El servidor obtiene las sumas de confianza mediante una RPC reservada a su rol y limitada a reportes de lectura pública. La respuesta muestra el nivel, la suficiencia, la fecha y los recuentos de evidencias, validaciones, invalidaciones y personas valoradoras. La tarjeta explica qué pondera cada factor. La puntuación y los pesos precisos se conservan dentro del cálculo. En grupos pequeños, observar un cambio de nivel en el tiempo puede permitir inferencias aproximadas sobre la confianza de una persona. La credibilidad expresa respaldo comunitario y las cuentas múltiples siguen siendo un riesgo.

Un fallo de los agregados permite mostrar los reportes con credibilidad indisponible. Un fallo de recálculo posterior a una evidencia o valoración confirmada conserva el recibo de escritura. Véanse el [contrato HTTP](api/openapi.yaml) y los [límites entre servicios](architecture.md).

## Detección básica de abuso (HU-23 / P10)

La primera versión aplica límites temporales en memoria del proceso por dirección IP: 60 búsquedas de reportes por minuto, 5 reportes por hora, 20 valoraciones por minuto, 10 operaciones de evidencias por minuto y 30 lecturas de evidencias por minuto. Al superar el límite responde `429 RATE_LIMITED` con `Retry-After`. Es una barrera demostrativa contra ráfagas y extracción sencilla; los contadores no se comparten entre instancias ni sobreviven a reinicios, y dependen de que el proxy confiable gestione `X-Forwarded-For`. Para producción se requiere almacenamiento compartido y confianza explícita del proxy.
