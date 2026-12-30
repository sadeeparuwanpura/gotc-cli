import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { countOrderLine } from '../../api/endpoints';
import { queryKeys } from '../../api/queryKeys';
import type { OrderStatus } from '../../api/types';
import type { PermissionGate } from '../../auth/usePermission';
import { Button } from '../../components/Button';
import { tableStyles } from '../../components/DataTable';
import { fieldStyles } from '../../components/Field';
import { Num } from '../../components/Num';
import { threadName } from '../../lib/format';
import styles from './ThreadStock.module.css';

/** Counts can be fractional (2.5 cones left), so they show two places only when they need them. */
export function conesDecimals(value: number): number {
  return Number.isInteger(value) ? 0 : 2;
}

/** What counting one order line needs, whichever tab it is shown on. */
export interface CountableLine {
  orderId: string;
  code: string;
  status: OrderStatus;
  threadId: string;
  ticket: number;
  brand: string;
  colour: string;
  remainingCones: number | null;
  usedCones?: number | null;
}

/** One order line being counted: whichever of the two figures was typed last is the one sent. */
export interface CountDraft {
  id: string;
  used: string;
  left: string;
  edited: 'used' | 'left';
}

export interface LineCount {
  counting: CountDraft | null;
  error: string;
  pending: boolean;
  start: (id: string, line: CountableLine) => void;
  change: (draft: CountDraft) => void;
  save: (line: CountableLine) => void;
  cancel: () => void;
}

/**
 * CR-GOTC-02 R2 — one order line counted at a time, as cones used or cones left; the server
 * works out the other. Moved out of the By thread table (CR-GOTC-05) so every tab counts a line
 * the same way. One count is open at a time, across the whole screen.
 */
export function useLineCount({
  onStart,
  onCounted
}: {
  onStart: () => void;
  onCounted: (message: string) => void;
}): LineCount {
  const queryClient = useQueryClient();
  const [counting, setCounting] = useState<CountDraft | null>(null);
  const [error, setError] = useState('');

  const count = useMutation({
    mutationFn: (input: { line: CountableLine; draft: CountDraft }) => {
      const text = (input.draft.edited === 'used' ? input.draft.used : input.draft.left).trim();
      const value = Number(text);
      if (text === '' || !Number.isFinite(value) || value < 0) {
        throw new Error('Enter the cones used or the cones left — a number of 0 or more.');
      }
      const target = { threadId: input.line.threadId, colour: input.line.colour };
      return countOrderLine(
        input.line.orderId,
        input.draft.edited === 'used' ? { ...target, usedCones: value } : { ...target, remainingCones: value }
      );
    },
    onSuccess: (order, input) => {
      setCounting(null);
      setError('');
      onCounted(
        `${order.code} · ${threadName(input.line)} ${input.line.colour} counted.` +
          (input.line.status === 'Ordered' && order.status === 'Completed'
            ? ` Every thread on ${order.code} is now counted, so the order is Completed.`
            : '')
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.allThreadStock });
      void queryClient.invalidateQueries({ queryKey: queryKeys.allOrders });
      void queryClient.invalidateQueries({ queryKey: queryKeys.order(order.id) });
    },
    onError: (caught: unknown) => {
      // An ApiError carries the server's copy; a plain Error is the number check above.
      setError(caught instanceof Error ? caught.message : 'The count could not be saved.');
    }
  });

  return {
    counting,
    error,
    pending: count.isPending,
    start: (id, line) => {
      setError('');
      onStart();
      setCounting({
        id,
        used: line.usedCones === null || line.usedCones === undefined ? '' : String(line.usedCones),
        left: line.remainingCones === null ? '' : String(line.remainingCones),
        edited: 'left'
      });
    },
    change: setCounting,
    save: (line) => {
      if (counting) count.mutate({ line, draft: counting });
    },
    cancel: () => setCounting(null)
  };
}

/** The Used and Left at end cells: the two inputs while this line is being counted. */
export function CountFigures({ id, line, count }: { id: string; line: CountableLine; count: LineCount }): JSX.Element {
  const editing = count.counting?.id === id ? count.counting : null;

  if (editing) {
    return (
      <>
        <td className={styles.right}>
          <input
            className={`${fieldStyles.input} ${styles.countInput}`}
            inputMode="decimal"
            placeholder="used"
            aria-label={`Cones used on ${line.code}`}
            value={editing.used}
            onChange={(event) => count.change({ ...editing, used: event.target.value, left: '', edited: 'used' })}
            onKeyDown={(event) => {
              if (event.key === 'Enter') count.save(line);
              if (event.key === 'Escape') count.cancel();
            }}
          />
        </td>
        <td className={styles.right}>
          <input
            autoFocus
            className={`${fieldStyles.input} ${styles.countInput}`}
            inputMode="decimal"
            placeholder="left"
            aria-label={`Cones left at the end on ${line.code}`}
            value={editing.left}
            onChange={(event) => count.change({ ...editing, left: event.target.value, used: '', edited: 'left' })}
            onKeyDown={(event) => {
              if (event.key === 'Enter') count.save(line);
              if (event.key === 'Escape') count.cancel();
            }}
          />
        </td>
      </>
    );
  }

  return (
    <>
      <td className={`${styles.right} mono`}>
        {line.usedCones === null || line.usedCones === undefined ? (
          '—'
        ) : (
          <Num value={line.usedCones} decimals={conesDecimals(line.usedCones)} />
        )}
      </td>
      <td className={`${styles.right} mono`}>
        {line.remainingCones === null ? (
          <span className={tableStyles.faint}>in production</span>
        ) : (
          <Num value={line.remainingCones} decimals={conesDecimals(line.remainingCones)} />
        )}
      </td>
    </>
  );
}

/** Count / Edit count, or Save and Cancel while counting. Gated by `orders`. */
export function CountAction({
  id,
  line,
  count,
  gate
}: {
  id: string;
  line: CountableLine;
  count: LineCount;
  gate: PermissionGate;
}): JSX.Element {
  const editing = count.counting?.id === id;

  return (
    <td className={styles.right}>
      {editing ? (
        <span className={styles.countActions}>
          <Button variant="ink" onClick={() => count.save(line)} disabled={count.pending}>
            Save
          </Button>
          <Button onClick={count.cancel} disabled={count.pending}>
            Cancel
          </Button>
        </span>
      ) : (
        <button
          type="button"
          className={styles.toggle}
          disabled={!gate.can}
          aria-disabled={!gate.can || undefined}
          {...(gate.can ? {} : { title: gate.hint })}
          onClick={() => count.start(id, line)}
        >
          {line.remainingCones === null ? 'Count' : 'Edit count'}
        </button>
      )}
    </td>
  );
}

/** The count's refusal, shown inside the panel whose line is being counted. */
export function CountError({ count, idPrefix }: { count: LineCount; idPrefix: string }): JSX.Element | null {
  if (!count.error || !count.counting?.id.startsWith(idPrefix)) return null;
  return (
    <div className={styles.countError} role="alert">
      {count.error}
    </div>
  );
}
