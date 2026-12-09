import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { ApiError } from '../../api/client';
import { updateOperation } from '../../api/endpoints';
import { queryKeys } from '../../api/queryKeys';
import type { PermissionGate } from '../../auth/usePermission';
import { EmptyRow } from '../../components/DataTable';
import { MachineToken } from '../../components/MachineToken';
import { Num } from '../../components/Num';
import { SectionHead } from '../../components/Screen';
import { zeroPad } from '../../lib/format';
import type { CalculationDTO, MachineSetup as MachineSetupData, MachineSetupMode, OperationDTO } from '../../api/types';
import styles from './MachineSetup.module.css';

interface MachineSetupProps {
  garmentId: string;
  calculation: CalculationDTO;
  operations: OperationDTO[];
  gate: PermissionGate;
  onError: (message: string) => void;
}

/** "UPPER_LOOPER" → "upper looper" — the same rule the thread panel's heading already uses. */
function positionWords(position: string): string {
  return position.toLowerCase().replace('_', ' ');
}

function lineChipText(line: { cones: number; ticket: number; brand: string; colour: string }): string {
  return `${line.cones} × ${line.ticket} ${line.brand} ${line.colour}`;
}

/**
 * A number input that commits on blur or Enter, like the operations table's seam field —
 * integer 1–50, reverting silently to the last saved value when the draft is out of range.
 */
function MachinesInput({
  operation,
  gate,
  onCommit
}: {
  operation: OperationDTO;
  gate: PermissionGate;
  onCommit: (machines: number) => void;
}): JSX.Element {
  const [text, setText] = useState(String(operation.machines ?? 1));
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (editing) return;
    setText(String(operation.machines ?? 1));
  }, [operation.machines, editing]);

  function commit(): void {
    setEditing(false);
    const parsed = Number(text.trim());
    if (
      !Number.isInteger(parsed) ||
      parsed < 1 ||
      parsed > 50 ||
      parsed === (operation.machines ?? 1)
    ) {
      setText(String(operation.machines ?? 1));
      return;
    }
    onCommit(parsed);
  }

  return (
    <input
      className={styles.machinesInput}
      inputMode="numeric"
      aria-label={`Machines for operation ${operation.sequence}`}
      value={text}
      disabled={!gate.can}
      {...(gate.can ? {} : { title: gate.hint })}
      onChange={(event) => setText(event.target.value)}
      onFocus={() => setEditing(true)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur();
        if (event.key === 'Escape') {
          setText(String(operation.machines ?? 1));
          setEditing(false);
          event.currentTarget.blur();
        }
      }}
    />
  );
}

const EMPTY_TEXT = 'Pick machine types, threads and seam lengths, and the cones to mount appear here.';

/**
 * R5 — pure cone-mounting figures, no metres. Reads only `calculation.machineSetup`, which an
 * older server does not send yet; rendering nothing then is safer than taking the screen down.
 */
export function MachineSetup({
  garmentId,
  calculation,
  operations,
  gate,
  onError
}: MachineSetupProps): JSX.Element {
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<MachineSetupMode>('SAMPLE_ROOM');

  function invalidate(): void {
    void queryClient.invalidateQueries({ queryKey: queryKeys.operations(garmentId) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.garmentCalculation(garmentId) });
  }

  const patchMachines = useMutation({
    mutationFn: (input: { id: string; machines: number }) =>
      updateOperation(input.id, { machines: input.machines }),
    onSuccess: invalidate,
    onError: (caught: unknown) =>
      onError(caught instanceof ApiError ? caught.message : 'The machine count could not be saved.')
  });

  const machineSetup = calculation.machineSetup ?? null;
  if (!machineSetup) return <></>;

  const setup: MachineSetupData = mode === 'SAMPLE_ROOM' ? machineSetup.sampleRoom : machineSetup.productionLine;
  const operationById = new Map(operations.map((operation) => [operation.id, operation]));

  return (
    <section id="machine-setup">
      <SectionHead
        title="Machine setup"
        hint="Cones to mount on each machine before sewing. No thread length involved."
      />

      <div className={styles.modeRow}>
        <button
          type="button"
          className={`${styles.modeButton} ${mode === 'SAMPLE_ROOM' ? styles.modeButtonActive : ''}`}
          aria-pressed={mode === 'SAMPLE_ROOM'}
          onClick={() => setMode('SAMPLE_ROOM')}
        >
          Sample room — one machine of each type
        </button>
        <button
          type="button"
          className={`${styles.modeButton} ${mode === 'PRODUCTION_LINE' ? styles.modeButtonActive : ''}`}
          aria-pressed={mode === 'PRODUCTION_LINE'}
          onClick={() => setMode('PRODUCTION_LINE')}
        >
          Production line — machines per operation
        </button>
      </div>

      <div className="scrollX">
        {mode === 'SAMPLE_ROOM' ? (
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Machine</th>
                <th>Operations</th>
                <th>Cones to mount</th>
                <th className={styles.right}>Cones</th>
              </tr>
            </thead>
            <tbody>
              {setup.groups.length === 0 ? (
                <EmptyRow columns={4}>{EMPTY_TEXT}</EmptyRow>
              ) : (
                <>
                  {setup.groups.map((group, index) => (
                    <tr key={`${group.machineTypeId}-${group.operationSequences.join(',')}-${index}`}>
                      <td>
                        <div className={styles.machineCell}>
                          <MachineToken colour={group.machineTypeColour} name={group.machineTypeName} wide />
                          <span>{group.machineTypeName}</span>
                          {group.rethread ? (
                            <span className={styles.rethreadTag}>
                              re-thread · adds cones only for the positions that change
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="mono">{group.operationSequences.map((seq) => zeroPad(seq)).join(', ')}</td>
                      <td>
                        <div className={styles.itemChips}>
                          {group.items.map((item, itemIndex) => (
                            <span key={itemIndex} className={styles.itemChip}>
                              <span className={styles.itemPosition}>{positionWords(item.position)}</span>
                              <span className={styles.itemText}>{lineChipText(item)}</span>
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className={`${styles.right} mono`}>
                        <Num value={group.cones} flash />
                      </td>
                    </tr>
                  ))}
                  <tr className={styles.totalRow}>
                    <td className={styles.totalLabel}>Cones to issue to the line</td>
                    <td colSpan={2}>
                      <div className={styles.lineChips}>
                        {setup.lines.map((line) => (
                          <span key={line.key} className={styles.lineChip}>
                            {lineChipText(line)}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className={styles.right}>
                      <span className={styles.totalCones}>
                        <Num value={setup.totalCones} flash /> cones
                      </span>
                    </td>
                  </tr>
                </>
              )}
            </tbody>
          </table>
        ) : (
          <table className={styles.table}>
            <thead>
              <tr>
                <th>#</th>
                <th>Operation</th>
                <th>Machine</th>
                <th className={styles.right}>Machines</th>
                <th className={styles.right}>Cones per machine</th>
                <th className={styles.right}>Cones</th>
              </tr>
            </thead>
            <tbody>
              {setup.groups.length === 0 ? (
                <EmptyRow columns={6}>{EMPTY_TEXT}</EmptyRow>
              ) : (
                <>
                  {setup.groups.map((group) => {
                    const operation = group.operationId ? operationById.get(group.operationId) ?? null : null;
                    const conesPerMachine = group.items.reduce((sum, item) => sum + item.cones, 0);

                    return (
                      <tr key={group.operationId ?? group.operationSequences.join(',')}>
                        <td className="mono">{zeroPad(group.operationSequences[0] ?? 0)}</td>
                        <td>{operation?.name ?? '—'}</td>
                        <td>
                          <div className={styles.machineCell}>
                            <MachineToken colour={group.machineTypeColour} name={group.machineTypeName} wide />
                            <span>{group.machineTypeName}</span>
                          </div>
                        </td>
                        <td className={styles.right}>
                          {operation ? (
                            <MachinesInput
                              operation={operation}
                              gate={gate}
                              onCommit={(machines) => patchMachines.mutate({ id: operation.id, machines })}
                            />
                          ) : (
                            <span className="mono">{group.machines}</span>
                          )}
                        </td>
                        <td className={`${styles.right} mono`}>
                          <Num value={conesPerMachine} flash />
                        </td>
                        <td className={`${styles.right} mono`}>
                          <Num value={group.cones} flash />
                        </td>
                      </tr>
                    );
                  })}
                  <tr className={styles.totalRow}>
                    <td className={styles.totalLabel} colSpan={3}>
                      Cones to issue to the line
                    </td>
                    <td colSpan={2}>
                      <div className={styles.lineChips}>
                        {setup.lines.map((line) => (
                          <span key={line.key} className={styles.lineChip}>
                            {lineChipText(line)}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className={styles.right}>
                      <span className={styles.totalCones}>
                        <Num value={setup.totalCones} flash /> cones
                      </span>
                    </td>
                  </tr>
                </>
              )}
            </tbody>
          </table>
        )}
      </div>

      {mode === 'SAMPLE_ROOM' ? (
        <div className={styles.note}>
          These are the cones GOTC already counts as the minimum on the cone order, listed by machine.
        </div>
      ) : null}
    </section>
  );
}
