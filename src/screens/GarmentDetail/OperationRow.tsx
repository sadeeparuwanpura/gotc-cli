import { Fragment, useEffect, useState, type DragEvent, type ReactNode } from 'react';
import {
  BODY_PART_MAX,
  PLM_COLUMNS,
  PLM_SPEC_FIELDS,
  type MachineTypeDTO,
  type OperationCompleteness,
  type OperationDTO,
  type PlmSpecField,
  type ThreadDTO
} from '../../api/types';
import { Num } from '../../components/Num';
import { CommitTextInput } from '../../components/Field';
import { formatNumber, threadName, zeroPad } from '../../lib/format';
import type { PermissionGate } from '../../auth/usePermission';
import { NewThreadForm } from './NewThreadForm';
import styles from './Operations.module.css';

const NEW_THREAD = '__new__';

/** CR-GOTC-02 R3 — the PLM's own column names label its spec in the thread panel. */
const PLM_LABELS = Object.fromEntries(
  PLM_COLUMNS.map((column) => [column.key, column.header])
) as Record<PlmSpecField, string>;

/** "(2 threads)" only appears when the server actually wrote it — a plain string split. */
const THREADS_MARKER = '(2 threads)';

interface PositionPatch {
  threadId?: string | null;
  threadsPerPosition?: 1 | 2;
  colour?: string | null;
}

interface OperationRowProps {
  operation: OperationDTO;
  machineTypes: MachineTypeDTO[];
  threads: ThreadDTO[];
  gate: PermissionGate;
  /** CR-GOTC-06 — the `<datalist>` of body parts the section renders once for every row. */
  bodyPartListId: string;
  expanded: boolean;
  flashing: boolean;
  dragging: boolean;
  onToggle: () => void;
  onPatch: (patch: {
    name?: string;
    machineTypeId?: string | null;
    seamLengthCm?: number;
    notes?: string;
    colourCode?: string;
    section?: string;
  }) => void;
  onPositionPatch: (positionId: string, patch: PositionPatch) => void;
  onThreadCreated: (positionId: string, thread: ThreadDTO) => void;
  onDelete: () => void;
  onDragStart: (event: DragEvent<HTMLTableRowElement>) => void;
  onDragOver: (event: DragEvent<HTMLTableRowElement>) => void;
  onDrop: (event: DragEvent<HTMLTableRowElement>) => void;
  onDragEnd: () => void;
  onMove: (direction: -1 | 1) => void;
}

/** Highlights the literal "(2 threads)" marker the server writes into the summary string. */
function renderSummary(summary: string): ReactNode {
  if (!summary.includes(THREADS_MARKER)) return summary;
  const parts = summary.split(THREADS_MARKER);
  const nodes: ReactNode[] = [];
  parts.forEach((part, index) => {
    nodes.push(<span key={`text-${index}`}>{part}</span>);
    if (index < parts.length - 1) {
      nodes.push(
        <span key={`marker-${index}`} className={styles.threadsMarker}>
          {THREADS_MARKER}
        </span>
      );
    }
  });
  return nodes;
}

export function OperationRow({
  operation,
  machineTypes,
  threads,
  gate,
  bodyPartListId,
  expanded,
  flashing,
  dragging,
  onToggle,
  onPatch,
  onPositionPatch,
  onThreadCreated,
  onDelete,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  onMove
}: OperationRowProps): JSX.Element {
  /*
   * Text fields commit on blur, not per keystroke. Saving as you type fired a PATCH at every
   * pause and each success invalidated the operations query — when the refetch landed it
   * replaced what had been typed since with the older server value, so edits silently
   * reverted. `CommitTextInput` owns its own draft and only syncs from props when unfocused.
   * The name field also carries the small save icon, so the commit is not invisible.
   */
  const [seam, setSeam] = useState(String(operation.seamLengthCm));
  const [seamEditing, setSeamEditing] = useState(false);
  const [newThreadFor, setNewThreadFor] = useState<string | null>(null);

  useEffect(() => {
    if (seamEditing) return;
    setSeam(String(operation.seamLengthCm));
  }, [operation.seamLengthCm, seamEditing]);

  function commitSeam(): void {
    setSeamEditing(false);
    const parsed = Number(seam.trim());
    if (!Number.isFinite(parsed) || parsed < 0 || parsed === operation.seamLengthCm) {
      setSeam(String(operation.seamLengthCm));
      return;
    }
    onPatch({ seamLengthCm: parsed });
  }

  const seamValue = Number(seam);
  const seamInvalid = !Number.isFinite(seamValue) || seamValue <= 0;
  const machineType = machineTypes.find((entry) => entry.id === operation.machineTypeId) ?? null;

  /*
   * A deployed client can be newer than the server it talks to, and dereferencing a field the
   * API does not send yet takes the screen down — fall back to the old single-chip reading.
   */
  const completeness: OperationCompleteness = operation.completeness ?? {
    noMachineType: !operation.machineTypeId,
    positionsWithoutThread: 0,
    positionsWithoutColour: 0
  };

  const chips: string[] = [];
  if (completeness.noMachineType) chips.push('no machine');
  if (completeness.positionsWithoutThread > 0) chips.push('incomplete');
  if (operation.positions.length > 0 && completeness.positionsWithoutColour === operation.positions.length) {
    chips.push('no colour code');
  } else if (completeness.positionsWithoutColour > 0) {
    chips.push(
      completeness.positionsWithoutColour === 1
        ? '1 position has no colour'
        : `${completeness.positionsWithoutColour} positions have no colour`
    );
  }

  return (
    <>
      <tr
        className={`${styles.row} ${dragging ? styles.rowDragging : ''} ${flashing ? 'rowFlash' : ''}`}
        draggable={gate.can}
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDrop={onDrop}
        onDragEnd={onDragEnd}
      >
        <td>
          <div className={styles.seqCell}>
            <span
              className={styles.handle}
              title="Drag to reorder"
              role="button"
              tabIndex={gate.can ? 0 : -1}
              aria-label={`Reorder ${operation.name || 'operation'} — use the arrow keys`}
              onKeyDown={(event) => {
                if (!gate.can) return;
                if (event.key === 'ArrowUp') {
                  event.preventDefault();
                  onMove(-1);
                }
                if (event.key === 'ArrowDown') {
                  event.preventDefault();
                  onMove(1);
                }
              }}
            >
              ⠿
            </span>
            <span className={styles.seq}>{zeroPad(operation.sequence)}</span>
          </div>
        </td>

        <td className={styles.bodyPartCell}>
          <CommitTextInput
            className={styles.bodyPartInput}
            placeholder="Body part"
            title={gate.can ? operation.section || 'The part of the garment this operation sews' : gate.hint}
            ariaLabel={`Body part of operation ${operation.sequence}`}
            value={operation.section ?? ''}
            list={bodyPartListId}
            maxLength={BODY_PART_MAX}
            disabled={!gate.can}
            onCommit={(value) => onPatch({ section: value.toUpperCase() })}
          />
        </td>

        <td>
          <CommitTextInput
            saveIcon
            className={styles.nameInput}
            placeholder="Name this operation"
            ariaLabel={`Operation ${operation.sequence} name`}
            value={operation.name}
            disabled={!gate.can}
            {...(gate.can ? {} : { title: gate.hint })}
            onCommit={(value) => onPatch({ name: value })}
          />
        </td>

        <td>
          <div className={styles.machineCell}>
            <span
              className={styles.machineSwatch}
              style={machineType ? { background: machineType.colour } : undefined}
            />
            <select
              className={styles.machineSelect}
              value={operation.machineTypeId ?? ''}
              disabled={!gate.can}
              aria-label={`Machine type for operation ${operation.sequence}`}
              {...(gate.can ? {} : { title: gate.hint })}
              onChange={(event) =>
                onPatch({ machineTypeId: event.target.value === '' ? null : event.target.value })
              }
            >
              <option value="">Select machine type</option>
              {machineTypes.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name}
                </option>
              ))}
            </select>
          </div>
        </td>

        <td>
          <input
            className={styles.seamInput}
            inputMode="decimal"
            aria-label={`Seam length for operation ${operation.sequence}`}
            value={seam}
            disabled={!gate.can}
            {...(gate.can ? {} : { title: gate.hint })}
            onChange={(event) => setSeam(event.target.value)}
            onFocus={() => setSeamEditing(true)}
            onBlur={commitSeam}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur();
              if (event.key === 'Escape') {
                setSeam(String(operation.seamLengthCm));
                setSeamEditing(false);
                event.currentTarget.blur();
              }
            }}
          />
          {seamInvalid ? <div className={styles.seamError}>must be &gt; 0</div> : null}
        </td>

        <td>
          <div className={styles.threadCell}>
            <div className={styles.threadSummary} title={operation.threadSummary}>
              {renderSummary(operation.threadSummary) || (operation.machineTypeId ? '' : 'No machine type selected')}
            </div>
            {chips.length > 0 ? (
              <div className={styles.completenessChips}>
                {chips.map((chip) => (
                  <span key={chip} className={styles.incomplete}>
                    {chip}
                  </span>
                ))}
              </div>
            ) : null}
          </div>
        </td>

        <td>
          <CommitTextInput
            className={styles.colourInput}
            placeholder="Colour"
            title={
              gate.can
                ? "Colour code for every position on this operation. Override one position in the thread panel."
                : gate.hint
            }
            ariaLabel={`Colour code for operation ${operation.sequence}`}
            value={operation.colourCode ?? ''}
            disabled={!gate.can}
            onCommit={(value) => onPatch({ colourCode: value.toUpperCase() })}
          />
        </td>

        <td>
          <div className={styles.actionCell}>
            <button
              type="button"
              className={styles.toggle}
              aria-expanded={expanded}
              onClick={onToggle}
            >
              {expanded ? '▲ threads' : '▼ threads'}
            </button>
            <button
              type="button"
              className={styles.delete}
              aria-label={`Delete operation ${operation.sequence}`}
              disabled={!gate.can}
              {...(gate.can ? {} : { title: gate.hint })}
              onClick={onDelete}
            >
              ✕
            </button>
          </div>
        </td>
      </tr>

      {expanded ? (
        <tr className={styles.panelRow}>
          <td colSpan={8}>
            <div
              className={styles.panel}
              style={{ ['--machine-colour' as string]: machineType?.colour ?? 'var(--line)' }}
            >
              <div>
                <div className={styles.panelHeading}>
                  {machineType
                    ? `Thread positions defined by ${machineType.name} — ${machineType.positions
                        .map(
                          (position) =>
                            `${position.count} ${position.position.toLowerCase().replace('_', ' ')}`
                        )
                        .join(', ')}`
                    : 'Pick a machine type and the thread positions appear for you to fill.'}
                </div>

                {machineType ? (
                  <table className={styles.positionTable}>
                    <thead>
                      <tr>
                        <th>Position</th>
                        <th>Count</th>
                        <th>Thread</th>
                        <th>Threads</th>
                        <th>Colour</th>
                        <th>Ratio m/m</th>
                        <th>m per garment</th>
                      </tr>
                    </thead>
                    <tbody>
                      {operation.positions.map((position) => {
                        const threadsPerPosition = position.threadsPerPosition ?? 1;
                        const isBobbin = position.position === 'BOBBIN';

                        return (
                          <tr key={position.id}>
                            <td className="mono">{position.position}</td>
                            <td className="mono">{position.count}</td>
                            <td>
                              <select
                                className={styles.threadSelect}
                                value={
                                  newThreadFor === position.id ? NEW_THREAD : position.threadId ?? ''
                                }
                                disabled={!gate.can}
                                aria-label={`Thread at ${position.position}`}
                                {...(gate.can ? {} : { title: gate.hint })}
                                onChange={(event) => {
                                  if (event.target.value === NEW_THREAD) {
                                    setNewThreadFor(position.id);
                                    return;
                                  }
                                  setNewThreadFor(null);
                                  onPositionPatch(position.id, {
                                    threadId: event.target.value === '' ? null : event.target.value
                                  });
                                }}
                              >
                                <option value="">— unassigned —</option>
                                {threads.map((thread) => (
                                  <option key={thread.id} value={thread.id}>
                                    {threadName(thread)} · {thread.composition} ·{' '}
                                    {formatNumber(thread.coneYieldM)} m
                                  </option>
                                ))}
                                <option value={NEW_THREAD}>+ New thread…</option>
                              </select>
                            </td>
                            <td>
                              {isBobbin ? (
                                <span
                                  className={styles.bobbinFixed}
                                  title="A bobbin always carries one thread."
                                >
                                  1
                                </span>
                              ) : (
                                <div className={styles.threadsToggle}>
                                  {([1, 2] as const).map((value) => (
                                    <button
                                      key={value}
                                      type="button"
                                      className={`${styles.threadsButton} ${
                                        threadsPerPosition === value ? styles.threadsButtonActive : ''
                                      }`}
                                      aria-pressed={threadsPerPosition === value}
                                      disabled={!gate.can}
                                      aria-disabled={!gate.can || undefined}
                                      title={
                                        !gate.can
                                          ? gate.hint
                                          : value === 2
                                            ? 'Run two threads through this needle, looper or spreader to fully cover the stitch.'
                                            : undefined
                                      }
                                      onClick={() => {
                                        if (threadsPerPosition !== value) {
                                          onPositionPatch(position.id, { threadsPerPosition: value });
                                        }
                                      }}
                                    >
                                      {value}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </td>
                            <td>
                              <CommitTextInput
                                className={styles.colourOverrideInput}
                                placeholder={operation.colourCode || 'Colour'}
                                title={
                                  gate.can
                                    ? "Leave blank to use the operation's colour code."
                                    : gate.hint
                                }
                                ariaLabel={`Colour override at ${position.position}`}
                                value={position.colourOverride ?? ''}
                                disabled={!gate.can}
                                onCommit={(value) => {
                                  const trimmed = value.trim();
                                  onPositionPatch(position.id, {
                                    colour: trimmed === '' ? null : trimmed.toUpperCase()
                                  });
                                }}
                              />
                            </td>
                            <td className={`mono ${styles.posRatio}`}>
                              {position.consumptionRatio.toFixed(1)}
                            </td>
                            <td className={`mono ${styles.posMetres}`}>
                              <Num value={position.metresPerGarment} decimals={2} />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                ) : null}

                {newThreadFor ? (
                  <NewThreadForm
                    onCreated={(thread) => {
                      onThreadCreated(newThreadFor, thread);
                      setNewThreadFor(null);
                    }}
                    onCancel={() => setNewThreadFor(null)}
                  />
                ) : null}
              </div>

              <div>
                {operation.plm ? (
                  <>
                    <div className={styles.notesLabel}>
                      PLM spec{operation.section ? ` · ${operation.section}` : ''}
                    </div>
                    <dl className={styles.plmSpec}>
                      {PLM_SPEC_FIELDS.filter((field) => operation.plm?.[field]).map((field) => (
                        <Fragment key={field}>
                          <dt>{PLM_LABELS[field]}</dt>
                          <dd>{operation.plm?.[field]}</dd>
                        </Fragment>
                      ))}
                      {operation.plm.criticalOperation ? (
                        <>
                          <dt>Critical</dt>
                          <dd className={styles.critical}>Critical operation</dd>
                        </>
                      ) : null}
                    </dl>
                  </>
                ) : null}
                <div className={styles.notesLabel}>Operation notes</div>
                <CommitTextInput
                  multiline
                  className={styles.notes}
                  placeholder="Stitch density, allowance, changeover note"
                  ariaLabel={`Notes for operation ${operation.sequence}`}
                  value={operation.notes}
                  disabled={!gate.can}
                  {...(gate.can ? {} : { title: gate.hint })}
                  onCommit={(value) => onPatch({ notes: value })}
                />
                <div className={styles.operationTotal}>
                  <span>Operation total</span>
                  <span>
                    <span className={styles.operationTotalValue}>
                      <Num value={operation.operationMetres} decimals={2} />
                    </span>{' '}
                    m / garment
                  </span>
                </div>
              </div>
            </div>
          </td>
        </tr>
      ) : null}
    </>
  );
}
