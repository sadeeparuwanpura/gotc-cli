import type { ReactNode } from 'react';
import { Button } from './Button';
import styles from './ConfirmDelete.module.css';

interface ConfirmDeleteProps {
  /** "Delete STY-4471 — Men's Crew Neck T-Shirt?" */
  title: string;
  /** What else goes with it, and that it cannot be undone. */
  children: ReactNode;
  confirmLabel: string;
  pending: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * CR-GOTC-02 R1 — every delete asks once, inline, before it is sent. Cancel takes focus (and
 * takes it again when the strip moves to another record), so an Enter pressed out of habit
 * backs out rather than deleting.
 */
export function ConfirmDelete({
  title,
  children,
  confirmLabel,
  pending,
  onConfirm,
  onCancel
}: ConfirmDeleteProps): JSX.Element {
  return (
    <div className={styles.confirm} role="group" aria-label={title}>
      <div className={styles.title}>{title}</div>
      <div className={styles.body}>{children}</div>
      <div className={styles.actions}>
        <Button variant="danger" onClick={onConfirm} disabled={pending}>
          {confirmLabel}
        </Button>
        <Button key={title} autoFocus onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
