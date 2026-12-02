# Componentes en ejecución

```mermaid
flowchart LR
  subgraph Browser["Navegador"]
    UI["Web React"]
    Popup["Popup WXT independiente"]
  end
  subgraph Next["Servidor Next.js"]
    API["Route Handlers"]
    S["Servicios y cálculo de credibilidad"]
    API --> S
  end
  subgraph Supabase
    A["Auth"]
    DB["PostgREST y PostgreSQL"]
    Store["Storage privado"]
  end
  UI -->|HTTP público o Bearer| API
  UI -->|Sesión y correo| A
  UI -->|RPC con identidad propia| DB
  UI -->|Subida firmada del original| Store
  S -->|Verificar identidad| A
  S -->|Lecturas y RPC de escritura| DB
  S -->|Verificar y publicar imágenes| Store
```

El navegador recibe una clave publicable. Las operaciones que requieren la clave secreta se ejecutan en el servidor. El popup del Sprint 1 carece de conexión con la API.
