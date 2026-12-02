export type ReportQueryScope = 'page' | 'domain';

export type ReportCredibilityLevel = 'low' | 'medium' | 'high';

/** Recuentos públicos de las aportaciones que intervienen en el cálculo. */
export interface ReportCredibilityFactors {
  visibleEvidences: number;
  validations: number;
  invalidations: number;
  assessors: number;
}

/** Resumen público. Los pesos y la puntuación exacta permanecen en el servidor. */
export interface ReportCredibilitySummary {
  level: ReportCredibilityLevel;
  updatedAt: string;
  sufficientData: boolean;
  factors: ReportCredibilityFactors;
}

export interface ReportSummaryItem {
  id: string;
  title: string;
  description: string;
  category: string;
  /** Página normalizada sin consulta ni fragmento. */
  targetUrl: string;
  createdAt: string;
  /**
   * HU-01/T7. `null` si no está disponible (reporte sin resultado o fallo del
   * cálculo); el cliente nunca la infiere.
   */
  credibility: ReportCredibilitySummary | null;
}

export interface ReportQueryResult {
  items: ReportSummaryItem[];
  nextCursor: string | null;
}
