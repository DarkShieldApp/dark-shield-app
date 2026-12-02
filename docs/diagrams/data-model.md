# Relaciones de identidad y colaboración

```mermaid
erDiagram
  AUTH_USERS ||--|| PROFILES : "crea al registrarse"
  ROLES ||--o{ PROFILES : asigna
  ROLES ||--o{ ROLE_PERMISSIONS : tiene
  PERMISSIONS ||--o{ ROLE_PERMISSIONS : integra
  PROFILES ||--o{ REPORTS : publica
  REPORTS ||--o{ REPORT_EVIDENCES : contiene
  PROFILES ||--o{ REPORT_EVIDENCES : aporta
  REPORTS ||--o{ REPORT_ASSESSMENTS : recibe
  PROFILES ||--o{ REPORT_ASSESSMENTS : valora
  PROFILES {
    uuid id PK,FK
    text role_code FK
    text username
    smallint trust_level
    boolean is_active
  }
  REPORTS {
    uuid id PK
    uuid author_id FK
  }
  REPORT_EVIDENCES {
    uuid id PK
    uuid report_id FK
    uuid uploaded_by FK
  }
  REPORT_ASSESSMENTS {
    uuid id PK
    uuid report_id FK
    uuid assessor_id FK
  }
```

`AUTH_USERS` representa `auth.users`. Las entidades de colaboración se encuentran en `public`. La política de valoración y la auditoría administrativa se guardan en `private`. El perfil comparte la clave primaria de Auth. La tabla de valoraciones admite varias filas por reporte y valorador para conservar el historial.
