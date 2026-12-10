import { useRef, useState, type DragEvent } from 'react';
import { useI18n } from '../../i18n/I18nContext.tsx';
import styles from './LogoUpload.module.css';

/** Matches the server's limit for registration logos (server/src/middleware/upload.ts). */
const MAX_BYTES = 5 * 1024 * 1024;
const ACCEPT = 'image/png,image/jpeg,image/svg+xml,image/webp';

interface LogoUploadProps {
  id: string;
  file: File | null;
  /** Data URL of the chosen file, kept by the parent so it survives step changes. */
  preview: string | null;
  onChange: (file: File | null, preview: string | null) => void;
  /** Ids of the label and hint, for the drop zone's accessible name. */
  labelledBy: string;
}

function formatSize(bytes: number) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function UploadIcon() {
  return (
    <svg viewBox="0 0 24 24" width={20} height={20} aria-hidden fill="none">
      <path
        d="M12 16V4m0 0-4 4m4-4 4 4M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" width={16} height={16} aria-hidden fill="none">
      <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" width={14} height={14} aria-hidden fill="none">
      <path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * Optional company logo: click or drag and drop, checked for type and size,
 * with a progress bar while the file is read and a preview once it's ready.
 * The file itself is sent with the registration.
 */
export default function LogoUpload({ id, file, preview, onChange, labelledBy }: LogoUploadProps) {
  const { t } = useI18n();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');
  const [reading, setReading] = useState<{ name: string; size: number; percent: number } | null>(null);

  function choose(next: File | undefined) {
    if (!next) return;
    setError('');
    if (!ACCEPT.split(',').includes(next.type)) {
      setError(t('auth.logoWrongType'));
      return;
    }
    if (next.size > MAX_BYTES) {
      setError(t('auth.logoTooBig'));
      return;
    }

    const reader = new FileReader();
    setReading({ name: next.name, size: next.size, percent: 0 });
    reader.onprogress = (e) => {
      if (e.lengthComputable) setReading((r) => r && { ...r, percent: Math.round((e.loaded / e.total) * 100) });
    };
    reader.onload = () => {
      setReading(null);
      onChange(next, typeof reader.result === 'string' ? reader.result : null);
    };
    reader.onerror = () => {
      setReading(null);
      setError(t('auth.logoReadFailed'));
    };
    reader.readAsDataURL(next);
  }

  function openPicker() {
    inputRef.current?.click();
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    choose(e.dataTransfer.files?.[0]);
  }

  function remove() {
    onChange(null, null);
    setError('');
    if (inputRef.current) inputRef.current.value = '';
  }

  const input = (
    <input
      ref={inputRef}
      id={id}
      type="file"
      accept={ACCEPT}
      className={styles.input}
      aria-describedby={error ? `${id}-error` : file ? undefined : `${id}-hint`}
      aria-labelledby={labelledBy}
      onChange={(e) => {
        choose(e.target.files?.[0]);
        e.target.value = '';
      }}
    />
  );

  return (
    <div className={styles.root}>
      {reading ? (
        <div className={styles.file}>
          <span className={styles.thumb}>
            <UploadIcon />
          </span>
          <span className={styles.fileBody}>
            <span className={styles.fileRow}>
              <span className={styles.fileName}>{reading.name}</span>
              <span className={styles.percent}>{reading.percent}%</span>
            </span>
            <progress className={styles.bar} value={reading.percent} max={100} aria-label={t('auth.logoPreparing')} />
          </span>
        </div>
      ) : file && preview ? (
        <div className={styles.file}>
          <span className={styles.thumb}>
            <img src={preview} alt="" />
          </span>
          <span className={styles.fileBody}>
            <span className={styles.fileName}>{file.name}</span>
            <span className={styles.fileMeta}>
              {formatSize(file.size)}
              <span className={styles.ready}>
                <CheckIcon />
                {t('auth.logoReady')}
              </span>
            </span>
          </span>
          {input}
          <button type="button" className={styles.textButton} onClick={openPicker}>
            {t('auth.logoReplace')}
          </button>
          <button type="button" className={styles.iconButton} onClick={remove} aria-label={t('auth.logoRemove')}>
            <CloseIcon />
          </button>
        </div>
      ) : (
        <label
          className={styles.drop}
          data-dragging={dragging}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
        >
          {input}
          <span className={styles.dropIcon}>
            <UploadIcon />
          </span>
          <span className={styles.dropText}>
            <span className={styles.dropAction}>{t('auth.logoClick')}</span>
            <span className={styles.dragText}> {t('auth.logoDrag')}</span>
          </span>
          <span id={`${id}-hint`} className={styles.hint}>
            {t('auth.logoHint')}
          </span>
        </label>
      )}

      {error ? (
        <p id={`${id}-error`} className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
