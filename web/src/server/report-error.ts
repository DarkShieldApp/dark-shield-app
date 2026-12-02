import type { ReportValidationErrors } from '../lib/reports/validation';

export class ReportApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: ReportValidationErrors;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: ReportValidationErrors,
  ) {
    super(message);
    this.name = 'ReportApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
