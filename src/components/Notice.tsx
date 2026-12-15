import type { ReactNode } from 'react';
import { ApiError } from '../api/client';
import type { IncompleteOperationRef } from '../api/types';
import { describeMissing } from '../lib/format';
import styles from './Notice.module.css';

interface NoticeProps {
  variant: 'success' | 'warning';
  children: ReactNode;
}

/** The notice strip. Copy comes from the API or the spec — never reworded here. */
export function Notice({ variant, children }: NoticeProps): JSX.Element {
  return (
    <div className={`${styles.notice} ${styles[variant]}`} role="status">
      {children}
    </div>
  );
}

/**
 * Surfaces a failed read. Without it a dropped request leaves the previous rows on
 * screen with nothing to say they are stale.
 */
export function ErrorNotice({ error }: { error: unknown }): JSX.Element | null {
  if (!error) return null;
  return (
    <Notice variant="warning">
      {error instanceof ApiError ? error.message : 'That list could not be loaded.'}
    </Notice>
  );
}

interface PartialDataNoteProps {
  operations: IncompleteOperationRef[];
  onJump: (operationId: string) => void;
}

/**
 * CR-GOTC-03 R2 — replaces the old BLOCKED banner. A cone order no longer waits for every
 * operation to be complete; this says the figures below are built from the data entered so
 * far, and names what is still missing. Each link expands that operation's thread panel.
 */
export function PartialDataNote({ operations, onJump }: PartialDataNoteProps): JSX.Element {
  return (
    <div className={`${styles.notice} ${styles.blocked}`} role="status">
      <span className={styles.tag}>PARTIAL</span>
      <div className={styles.blockedBody}>
        <div>
          Built from the data entered so far.{' '}
          <span className={styles.count}>{operations.length}</span>{' '}
          {operations.length === 1 ? 'operation is' : 'operations are'} not complete yet:{' '}
          {operations.map((operation, index) => {
            const missing = describeMissing(operation.completeness);
            return (
              <span key={operation.id}>
                <button type="button" className={styles.link} onClick={() => onJump(operation.id)}>
                  <span className="mono">{String(operation.sequence).padStart(2, '0')}</span>{' '}
                  {operation.name}
                </button>
                {missing ? <span className={styles.separator}> ({missing})</span> : null}
                {index < operations.length - 1 ? <span className={styles.separator}>, </span> : null}
              </span>
            );
          })}
        </div>
        <div className={styles.aside}>
          A cone order can still be created now. It lists only the threads already assigned, and
          names these operations so it is not mistaken for the whole style.
        </div>
      </div>
    </div>
  );
}
