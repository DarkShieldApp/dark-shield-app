export type RoleCode = 'collaborator' | 'developer' | 'admin';

/** Catálogo de roles. Cada capacidad requiere una asignación vigente. */
export type Role = {
  code: RoleCode;
  name: string;
  description: string | null;
};

/** Proyección del perfil propio. Las fechas y el UUID se representan como cadenas. */
export type Profile = {
  id: string;
  username: string | null;
  /** Entero entre 1 y 100 validado en PostgreSQL. */
  trustLevel: number;
  isActive: boolean;
  roleCode: RoleCode;
  createdAt: string;
  updatedAt: string;
};
