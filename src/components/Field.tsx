import { useEffect, useRef, useState, type ReactNode } from 'react';
import styles from './Field.module.css';

export { styles as fieldStyles };

interface FieldProps {
  label: string;
  htmlFor?: string;
  hint?: ReactNode;
  error?: string;
  children: ReactNode;
}

export function Field({ label, htmlFor, hint, error, children }: FieldProps): JSX.Element {
  return (
    <div className={styles.field}>
      <label className={styles.label} htmlFor={htmlFor}>
        {label}
      </label>
      {children}
      {hint ? <span className={styles.hint}>{hint}</span> : null}
      {error ? <span className={styles.fieldError}>{error}</span> : null}
    </div>
  );
}

export function FormPanel({
  title,
  error,
  actions,
  children
}: {
  title: string;
  error?: string;
  actions: ReactNode;
  children: ReactNode;
}): JSX.Element {
  return (
    <div className={styles.panel}>
      <div className={styles.panelHead}>{title}</div>
      <div className={styles.panelBody}>
        {children}
        {error ? (
          <div className={styles.errorBox} role="alert">
            {error}
          </div>
        ) : null}
      </div>
      <div className={styles.panelActions}>{actions}</div>
    </div>
  );
}

interface CommitInputProps {
  value: number;
  decimals?: number;
  disabled?: boolean;
  title?: string;
  ariaLabel: string;
  className?: string;
  onCommit: (value: number) => void;
}

/**
 * A numeric input that reports on blur or Enter, not on every keystroke — the inline
 * consumption-ratio and cone-yield edits write straight through to master data.
 */
export function CommitNumberInput({
  value,
  decimals = 1,
  disabled = false,
  title,
  ariaLabel,
  className,
  onCommit
}: CommitInputProps): JSX.Element {
  const [draft, setDraft] = useState(String(value));
  const [editing, setEditing] = useState(false);

  // Never overwrite what someone is typing: a refetch landing mid-edit would otherwise
  // replace the draft with the older server value.
  useEffect(() => {
    if (editing) return;
    setDraft(String(value));
  }, [value, editing]);

  function commit(): void {
    setEditing(false);
    const parsed = Number(draft);
    if (!Number.isFinite(parsed) || parsed === value) {
      setDraft(String(value));
      return;
    }
    onCommit(Number(parsed.toFixed(decimals)));
  }

  return (
    <input
      className={`${styles.input} ${styles.mono} ${styles.right} ${className ?? ''}`}
      value={draft}
      disabled={disabled}
      title={title}
      aria-label={ariaLabel}
      aria-disabled={disabled ? true : undefined}
      inputMode="decimal"
      onChange={(event) => setDraft(event.target.value)}
      onFocus={() => setEditing(true)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.currentTarget.blur();
        }
        if (event.key === 'Escape') {
          setDraft(String(value));
        }
      }}
    />
  );
}

interface CommitTextProps {
  value: string;
  placeholder?: string;
  disabled?: boolean;
  title?: string;
  ariaLabel: string;
  className?: string;
  multiline?: boolean;
  /** Show the small save icon beside the field while the draft differs from the saved value. */
  saveIcon?: boolean;
  /** The id of a `<datalist>` of suggestions. Single-line fields only. */
  list?: string;
  maxLength?: number;
  onCommit: (value: string) => void;
}

/** A 13px floppy in the current ink — the only icon in the app, so it is drawn, not imported. */
function SaveGlyph(): JSX.Element {
  return (
    <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" focusable="false">
      <g fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round">
        <path d="M2.7 2.7h8L13.3 5.3v8H2.7z" />
        <path d="M5.6 2.7v3.4h4.3V2.7" />
        <path d="M5 9.4h6v3.9H5z" />
      </g>
    </svg>
  );
}

/**
 * A text field that reports **once, on blur or Enter** — never per keystroke.
 *
 * Saving as you type was wrong twice over here. It fired a PATCH at every pause in typing,
 * and each success invalidated the operations query; when the refetch landed the row's props
 * changed and the older server value replaced the characters typed since, so text silently
 * reverted. Committing on blur means one request per edit, and the draft is only synced from
 * props while the field is not focused.
 *
 * `multiline` renders a textarea, where Enter has to insert a newline, so it commits on blur
 * alone.
 *
 * With `saveIcon`, a small save button appears beside the field whenever the draft differs
 * from the saved value — the unsaved marker and a second way to commit for anyone who does
 * not think to press Enter. It runs the same `commit`, so there is still one code path.
 */
export function CommitTextInput({
  value,
  placeholder,
  disabled = false,
  title,
  ariaLabel,
  className,
  multiline = false,
  saveIcon = false,
  list,
  maxLength,
  onCommit
}: CommitTextProps): JSX.Element {
  const [draft, setDraft] = useState(value);
  const [editing, setEditing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  // What was last sent or last received. Clicking the icon commits and then blurs, and blur
  // commits too — comparing against the live prop would send that one edit twice, because the
  // server has not answered yet and `value` is still the old name.
  const committed = useRef(value);

  useEffect(() => {
    if (editing) return;
    setDraft(value);
    committed.current = value;
  }, [value, editing]);

  function commit(): void {
    setEditing(false);
    const next = draft.trim();
    if (next === committed.current.trim()) {
      setDraft(committed.current);
      return;
    }
    committed.current = next;
    onCommit(next);
  }

  const shared = {
    value: draft,
    disabled,
    title,
    placeholder,
    'aria-label': ariaLabel,
    'aria-disabled': disabled ? true : undefined,
    onFocus: () => setEditing(true),
    onBlur: commit
  } as const;

  if (multiline) {
    return (
      <textarea
        {...shared}
        className={className ?? styles.textarea}
        onChange={(event) => setDraft(event.target.value)}
      />
    );
  }

  const field = (
    <input
      {...shared}
      ref={inputRef}
      list={list}
      maxLength={maxLength}
      className={className ?? styles.input}
      onChange={(event) => setDraft(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          event.currentTarget.blur();
        }
        if (event.key === 'Escape') {
          setDraft(value);
          setEditing(false);
          event.currentTarget.blur();
        }
      }}
    />
  );

  if (!saveIcon) return field;

  return (
    <div className={styles.commitRow}>
      {field}
      {!disabled && draft.trim() !== value.trim() ? (
        <button
          type="button"
          className={styles.saveIcon}
          title="Save"
          aria-label={`Save ${ariaLabel}`}
          // Hold the focus: letting mousedown blur the field would commit from `onBlur`,
          // unmount the button and lose the click that was meant to do the saving.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            commit();
            inputRef.current?.blur();
          }}
        >
          <SaveGlyph />
        </button>
      ) : null}
    </div>
  );
}
