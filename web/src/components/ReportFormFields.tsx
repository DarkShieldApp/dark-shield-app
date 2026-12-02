import { REPORT_CATEGORY_OPTIONS } from '../lib/reports/categories';
import type {
  ReportFieldName,
  ReportFormInput,
  ReportValidationErrors,
} from '../lib/reports/validation';

interface FieldProps {
  values: ReportFormInput;
  errors: ReportValidationErrors;
  handleFieldChange: (field: ReportFieldName, value: string) => void;
  handleFieldBlur: (field: ReportFieldName) => void;
}
export function ReportFormFields({
  values,
  errors,
  handleFieldChange,
  handleFieldBlur,
}: FieldProps) {
  return (
    <>
      <div className="form-group">
        <label htmlFor="report-target-url" className="form-label">
          URL de la página afectada
          <span className="required-mark" aria-hidden="true">
            *
          </span>
        </label>
        <input
          id="report-target-url"
          name="targetUrl"
          type="url"
          required
          aria-required="true"
          aria-invalid={Boolean(errors.targetUrl)}
          aria-describedby={errors.targetUrl ? 'error-target-url' : undefined}
          className={`form-control ${errors.targetUrl ? 'form-control-error' : ''}`}
          placeholder="https://ejemplo.com/suscripcion"
          value={values.targetUrl}
          onChange={(e) => handleFieldChange('targetUrl', e.target.value)}
          onBlur={() => handleFieldBlur('targetUrl')}
        />
        <span className="form-hint">
          Introduce la dirección completa (http o https) donde aparece el
          comportamiento.
        </span>
        {errors.targetUrl && (
          <span id="error-target-url" className="field-error" role="alert">
            {errors.targetUrl}
          </span>
        )}
      </div>

      <div className="form-group">
        <label htmlFor="report-category" className="form-label">
          Categoría de Dark Pattern
          <span className="required-mark" aria-hidden="true">
            *
          </span>
        </label>
        <select
          id="report-category"
          name="category"
          required
          aria-required="true"
          aria-invalid={Boolean(errors.category)}
          aria-describedby={errors.category ? 'error-category' : undefined}
          className={`form-control ${errors.category ? 'form-control-error' : ''}`}
          value={values.category}
          onChange={(e) => handleFieldChange('category', e.target.value)}
          onBlur={() => handleFieldBlur('category')}
        >
          <option value="">Selecciona una categoría...</option>
          {REPORT_CATEGORY_OPTIONS.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
        {errors.category && (
          <span id="error-category" className="field-error" role="alert">
            {errors.category}
          </span>
        )}
      </div>

      <div className="form-group">
        <label htmlFor="report-title" className="form-label">
          Título breve del reporte
          <span className="required-mark" aria-hidden="true">
            *
          </span>
        </label>
        <input
          id="report-title"
          name="title"
          type="text"
          required
          aria-required="true"
          aria-invalid={Boolean(errors.title)}
          aria-describedby={errors.title ? 'error-title' : undefined}
          className={`form-control ${errors.title ? 'form-control-error' : ''}`}
          placeholder="Ej. Botón de cancelar suscripción oculto tras cuatro pantallas"
          value={values.title}
          onChange={(e) => handleFieldChange('title', e.target.value)}
          onBlur={() => handleFieldBlur('title')}
        />
        {errors.title && (
          <span id="error-title" className="field-error" role="alert">
            {errors.title}
          </span>
        )}
      </div>

      <div className="form-group">
        <label htmlFor="report-description" className="form-label">
          Descripción del patrón detectado
          <span className="required-mark" aria-hidden="true">
            *
          </span>
        </label>
        <textarea
          id="report-description"
          name="description"
          required
          aria-required="true"
          aria-invalid={Boolean(errors.description)}
          aria-describedby={
            errors.description ? 'error-description' : undefined
          }
          className={`form-control ${errors.description ? 'form-control-error' : ''}`}
          rows={4}
          placeholder="Explica qué ocurre en la interfaz y cómo induce a error o dificulta la elección del usuario."
          value={values.description}
          onChange={(e) => handleFieldChange('description', e.target.value)}
          onBlur={() => handleFieldBlur('description')}
        />
        {errors.description && (
          <span id="error-description" className="field-error" role="alert">
            {errors.description}
          </span>
        )}
      </div>

      <div className="form-group">
        <label htmlFor="report-steps" className="form-label">
          Pasos para reproducirlo
          <span className="required-mark" aria-hidden="true">
            *
          </span>
        </label>
        <textarea
          id="report-steps"
          name="stepsToReproduce"
          required
          aria-required="true"
          aria-invalid={Boolean(errors.stepsToReproduce)}
          aria-describedby={errors.stepsToReproduce ? 'error-steps' : undefined}
          className={`form-control ${errors.stepsToReproduce ? 'form-control-error' : ''}`}
          rows={4}
          placeholder={
            '1. Entrar en la sección de cuenta.\n2. Pulsar en gestionar plan.\n3. Observar que no existe opción directa de baja.'
          }
          value={values.stepsToReproduce}
          onChange={(e) =>
            handleFieldChange('stepsToReproduce', e.target.value)
          }
          onBlur={() => handleFieldBlur('stepsToReproduce')}
        />
        {errors.stepsToReproduce && (
          <span id="error-steps" className="field-error" role="alert">
            {errors.stepsToReproduce}
          </span>
        )}
      </div>
    </>
  );
}
