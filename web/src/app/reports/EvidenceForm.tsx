'use client';
import { useEffect, useRef, useMemo, useState, type ChangeEvent } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useAuth } from '../../components/AuthProvider';
import styles from './evidence.module.css';
import {
  ALLOWED_EVIDENCE_TYPES,
  EVIDENCE_MAX_FILE_BYTES,
  EVIDENCE_MAX_FILES,
} from '../../lib/evidences/rules';
import {
  EMPTY_EVIDENCE_SELECTION,
  EVIDENCE_ERROR_MESSAGES,
  addToEvidenceSelection,
  prepareEvidenceFiles,
  removeFromEvidenceSelection,
  type EvidenceSelection,
  type EvidenceSelectionItem,
} from '../../lib/evidences/selection';
import {
  uploadEvidences,
  type EvidenceUploadState,
} from '../../lib/evidences/upload';
const ACCEPTED_TYPES = ALLOWED_EVIDENCE_TYPES.map(
  ({ mimeType }) => mimeType,
).join(',');
const PHASE_LABELS: Record<string, string> = {
  requesting: 'Preparando la subida…',
  uploading: 'Subiendo…',
  confirming: 'Comprobando y guardando…',
  done: 'Guardada en el reporte',
  uncertain:
    'Confirmación incierta. La imagen puede estar guardada. Consulta el recuento o contacta con el equipo antes de repetir la aportación.',
};

function formatFileSize(bytes: number) {
  const [divisor, unit] =
    bytes >= 1024 * 1024
      ? ([1024 * 1024, 'MiB'] as const)
      : bytes >= 1024
        ? ([1024, 'KiB'] as const)
        : ([1, 'B'] as const);
  return `${(bytes / divisor).toLocaleString('es-ES', { maximumFractionDigits: 1 })} ${unit}`;
}

function withoutKey<T>(record: Record<string, T>, key: string) {
  const copy = { ...record };
  delete copy[key];
  return copy;
}

function isBusy(state: EvidenceUploadState | undefined) {
  return (
    state?.phase === 'requesting' ||
    state?.phase === 'uploading' ||
    state?.phase === 'confirming'
  );
}

interface EvidenceFormProps {
  reportId: string;
  returnTo: string;
}
export default function EvidenceForm({
  reportId,
  returnTo,
}: EvidenceFormProps) {
  const { session, reloadAccount, account } = useAuth();
  const allowed = account?.authorization.permissions.includes('evidences.add');
  const controller = useRef(new AbortController());
  const working = useRef(false);
  const [preparing, setPreparing] = useState(false);
  const [selection, setSelection] = useState<EvidenceSelection>(
    EMPTY_EVIDENCE_SELECTION,
  );
  const [uploads, setUploads] = useState<Record<string, EvidenceUploadState>>(
    {},
  );
  const [previews, setPreviews] = useState<Record<string, string>>({});
  // URL de previsualización vivas, para liberarlas al desmontar.
  const previewUrls = useRef(new Set<string>());
  const [fileNotice, setFileNotice] = useState('');
  const fileSummary = useMemo(
    () => selection.items.reduce((sum, { file }) => sum + file.size, 0),
    [selection],
  );
  const pending = selection.items.filter((item) => {
    const state = uploads[item.key];
    return (
      item.status === 'accepted' &&
      (!state || (state.phase === 'error' && state.error.retryable))
    );
  });
  const busy = selection.items.some((item) => isBusy(uploads[item.key]));

  useEffect(() => {
    const active = previewUrls.current;
    const operation = new AbortController();
    controller.current = operation;
    return () => {
      operation.abort();
      active.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  async function selectFiles(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    if (working.current) return;
    working.current = true;
    setPreparing(true);
    let prepared;
    try {
      prepared = await prepareEvidenceFiles(Array.from(input.files ?? []));
    } catch {
      if (!controller.current.signal.aborted)
        setFileNotice('No se pudieron leer los archivos.');
      return;
    } finally {
      working.current = false;
      setPreparing(false);
    }
    if (controller.current.signal.aborted) return;
    input.value = '';
    const { selection: next, duplicates } = addToEvidenceSelection(
      selection,
      prepared,
    );
    const created: Record<string, string> = {};
    for (const { key, file, status } of next.items) {
      if (!previews[key] && status === 'accepted') {
        created[key] = URL.createObjectURL(file);
        previewUrls.current.add(created[key]);
      }
    }
    setPreviews((current) => ({ ...current, ...created }));
    setSelection(next);
    setFileNotice(
      duplicates.length > 0
        ? `${duplicates.length} archivo(s) ya estaban seleccionados y no se han repetido.`
        : '',
    );
  }

  function removeFile(key: string) {
    const preview = previews[key];
    if (preview) {
      URL.revokeObjectURL(preview);
      previewUrls.current.delete(preview);
    }
    setPreviews((current) => withoutKey(current, key));
    setSelection(removeFromEvidenceSelection(selection, key));
    setUploads((current) => withoutKey(current, key));
  }

  async function send(items: readonly EvidenceSelectionItem[]) {
    if (working.current || !allowed || !session || items.length === 0) return;
    working.current = true;
    try {
      await uploadEvidences(reportId, items, {
        getAccessToken: async () => session.access_token,
        fetch: (url, options) =>
          fetch(url, { ...options, signal: controller.current.signal }),
        onChange: (key, state) => {
          if (controller.current.signal.aborted) return;
          setUploads((current) => ({ ...current, [key]: state }));
          if (
            state.phase === 'error' &&
            state.error.code.startsWith('FORBIDDEN')
          )
            reloadAccount();
        },
      });
    } finally {
      working.current = false;
    }
  }

  function statusOf(item: EvidenceSelectionItem) {
    if (item.status === 'rejected') {
      return { text: EVIDENCE_ERROR_MESSAGES[item.code], error: true };
    }
    const state = uploads[item.key];
    if (!state) return { text: 'Lista para subir', error: false };
    if (state.phase === 'error')
      return { text: state.error.message, error: true };
    return { text: PHASE_LABELS[state.phase] ?? '', error: false };
  }

  return (
    <section className={styles.formCard}>
      <div className={styles.cardHeading}>
        <div>
          <h2>Adjunta archivos de apoyo</h2>
          <p>Las capturas ayudan a entender el contexto del reporte.</p>
        </div>
      </div>
      <label className={styles.uploadZone}>
        <input
          type="file"
          accept={ACCEPTED_TYPES}
          multiple
          disabled={busy || preparing}
          onChange={selectFiles}
        />
        <span className={styles.uploadIcon} aria-hidden="true">
          ↑
        </span>
        <b>Seleccionar imágenes</b>
        <small>
          PNG, JPG o WEBP · hasta {EVIDENCE_MAX_FILES} archivos ·{' '}
          {EVIDENCE_MAX_FILE_BYTES / (1024 * 1024)} MiB por archivo
        </small>
      </label>
      {fileNotice && (
        <p className={styles.error} role="status">
          {fileNotice}
        </p>
      )}
      {selection.items.length > 0 && (
        <div className={styles.fileList}>
          <div className={styles.filesHeading}>
            <b>
              Archivos seleccionados <span>{selection.items.length}</span>
            </b>
            <small>{formatFileSize(fileSummary)} en total</small>
          </div>
          {selection.items.map((item) => {
            const { key, file } = item;
            const state = uploads[key];
            const status = statusOf(item);
            const preview = previews[key];
            return (
              <div className={styles.fileRow} key={key}>
                {preview && (
                  <Image
                    src={preview}
                    alt={`Vista previa de ${file.name}`}
                    width={39}
                    height={39}
                    unoptimized
                  />
                )}
                <div className={styles.fileDetails}>
                  <b>{file.name}</b>
                  <small
                    className={status.error ? styles.error : undefined}
                    role={status.error ? 'alert' : 'status'}
                  >
                    {formatFileSize(file.size)} · {status.text}
                  </small>
                </div>
                {state?.phase === 'error' && state.error.retryable && (
                  <button
                    className={styles.secondaryButton}
                    type="button"
                    disabled={!allowed || busy || preparing}
                    onClick={() => send([item])}
                  >
                    Reintentar
                  </button>
                )}
                <button
                  className={styles.removeButton}
                  type="button"
                  title="Retirar de la selección local"
                  aria-label={`Quitar ${file.name}`}
                  disabled={preparing || busy}
                  onClick={() => removeFile(key)}
                >
                  ×
                </button>
              </div>
            );
          })}
        </div>
      )}
      <div className={styles.formActions}>
        <Link href={returnTo} className="btn-secondary">
          Volver a la consulta
        </Link>
        <button
          type="button"
          className={styles.primaryButton}
          disabled={!allowed || preparing || busy || pending.length === 0}
          onClick={() => send(pending)}
        >
          {busy ? 'Subiendo…' : 'Subir evidencias'}
        </button>
      </div>
    </section>
  );
}
