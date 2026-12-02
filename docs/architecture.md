# Arquitectura de Dark-Shield

Next.js aloja la interfaz web y el backend HTTP en un proceso de servidor. WXT compila un segundo cliente, el popup de la extensión. Ambos se desarrollan en el monorepositorio npm. El workspace `@darkshield/shared` contiene tipos de la consulta pública. El popup actual puede ejecutarse sin sesión ni conexión al backend. El ConOps contempla consulta desde el navegador e IA auxiliar en historias posteriores.

## Componentes y comunicaciones

La [vista de componentes](diagrams/components.md) sitúa las fronteras de ejecución. La web delega las operaciones HTTP en `web/src/app/api` y los servicios correspondientes en `web/src/server`. Los formularios y clientes reutilizan reglas puras de `web/src/lib`. [Web](../web/README.md) y [extensión](../extension/README.md) describen sus puntos de entrada.

El cliente de navegador gestiona alta, confirmación, recuperación y renovación con Supabase Auth. El acceso por correo utiliza Auth directamente. El acceso por nombre pasa por el handler de acceso. El perfil en PostgreSQL conserva el nombre canónico. El proveedor de sesión vuelve a consultar el perfil y los permisos efectivos al recuperar el foco o renovar el token. Durante la comprobación y ante un fallo temporal, conserva en memoria el editor de la misma sesión y bloquea los envíos nuevos. El cierre, un inicio de sesión independiente o una denegación confirmada descartan ese estado. Las peticiones en curso usan las credenciales con las que se iniciaron. En la búsqueda, la RPC `my_report_ids` devuelve al propio usuario solo sus identificadores entre los candidatos, para habilitar las acciones que correspondan.

## Lecturas y escrituras

La consulta anónima proyecta las columnas públicas y pagina por fecha y UUID. Una consulta de agregados por página permite calcular la credibilidad en TypeScript sin enviar las valoraciones individuales al cliente. Una vez confirmada una aportación, su recibo sigue siendo válido aunque falle el recálculo posterior. Los [contratos](api/openapi.yaml) describen los errores y la [especificación de dominio](domain-design.md) establece cómo interpretarlos.

En las operaciones protegidas se verifica el Bearer con Auth. Se utiliza un cliente con la identidad del actor para consultar perfil, permisos y datos sujetos a RLS. El acceso por nombre, la creación normalizada de reportes y la publicación de imágenes saneadas requieren pasos restringidos al servidor. En las escrituras verificadas PostgreSQL bloquea y comprueba de nuevo los datos de autorización. Las claves secretas permanecen en módulos `server-only`.

Las [relaciones persistidas](diagrams/data-model.md), la [secuencia de valoración](diagrams/assessment.md) y la [publicación de evidencias](diagrams/evidence-upload.md) muestran qué comprobaciones pertenecen a cada servicio. Las [migraciones y pruebas SQL](../supabase/README.md) concretan grants, políticas y funciones. Las alternativas evaluadas figuran en el [índice de ADR](adr/README.md).

La API consulta los reportes con el rol de visitante. Para calcular la credibilidad usa una segunda conexión de servidor, limitada en este flujo a la RPC de agregados. PostgreSQL filtra los identificadores según los permisos de lectura de `anon`. Si el cálculo falla, la API entrega los reportes con `credibility: null`.
