import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type DragEvent } from 'react';
import { ApiError } from '../../api/client';
import {
  createOperation,
  deleteOperation,
  downloadOperationsTemplate,
  reorderOperations,
  updateOperation,
  updateOperationThread
} from '../../api/endpoints';
import { queryKeys } from '../../api/queryKeys';
import type { PermissionGate } from '../../auth/usePermission';
import { Button } from '../../components/Button';
import { MachineLegend } from '../../components/MachineToken';
import { EmptyState, SectionHead } from '../../components/Screen';
import type { MachineTypeDTO, OperationDTO, ThreadDTO } from '../../api/types';
import { ImportOperations } from './ImportOperations';
import { OperationRow } from './OperationRow';
import styles from './Operations.module.css';

interface OperationsSectionProps {
  garmentId: string;
  operations: OperationDTO[];
  machineTypes: MachineTypeDTO[];
  threads: ThreadDTO[];
  machineChangeovers: number;
  gate: PermissionGate;
  expandedIds: Set<string>;
  onToggleExpanded: (operationId: string) => void;
  onNotice: (message: string) => void;
  onError: (message: string) => void;
}

export function OperationsSection({
  garmentId,
  operations,
  machineTypes,
  threads,
  machineChangeovers,
  gate,
  expandedIds,
  onToggleExpanded,
  onNotice,
  onError
}: OperationsSectionProps): JSX.Element {
  const queryClient = useQueryClient();
  const [dragId, setDragId] = useState<string | null>(null);
  const [flashId, setFlashId] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importFocusUpload, setImportFocusUpload] = useState(false);

  function openImport(focusUpload: boolean): void {
    setImportFocusUpload(focusUpload);
    setImportOpen(true);
  }

  function downloadTemplate(): void {
    downloadOperationsTemplate(garmentId).catch((caught: unknown) => {
      onError(caught instanceof ApiError ? caught.message : 'The template could not be downloaded.');
    });
  }

  /** Any change to an operation can move a cone count, so the calculation is refetched. */
  function invalidate(): void {
    void queryClient.invalidateQueries({ queryKey: queryKeys.operations(garmentId) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.garmentCalculation(garmentId) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.allGarments });
  }

  function report(caught: unknown, fallback: string): void {
    onError(caught instanceof ApiError ? caught.message : fallback);
  }

  const patch = useMutation({
    mutationFn: (input: {
      id: string;
      patch: {
        name?: string;
        machineTypeId?: string | null;
        seamLengthCm?: number;
        notes?: string;
        colourCode?: string;
      };
    }) => updateOperation(input.id, input.patch),
    onSuccess: invalidate,
    onError: (caught) => report(caught, 'That change could not be saved.')
  });

  const assign = useMutation({
    mutationFn: (input: {
      id: string;
      body: { positionId: string; threadId?: string | null; threadsPerPosition?: 1 | 2; colour?: string | null };
    }) => updateOperationThread(input.id, input.body),
    onSuccess: invalidate,
    onError: (caught) => report(caught, 'The thread could not be assigned.')
  });

  const add = useMutation({
    mutationFn: () => createOperation(garmentId, {}),
    onSuccess: (operation) => {
      invalidate();
      setFlashId(operation.id);
      window.setTimeout(() => setFlashId(null), 800);
    },
    onError: (caught) => report(caught, 'The operation could not be added.')
  });

  const remove = useMutation({
    mutationFn: (id: string) => deleteOperation(id),
    onSuccess: invalidate,
    onError: (caught) => report(caught, 'The operation could not be deleted.')
  });

  const reorder = useMutation({
    mutationFn: (orderedIds: string[]) => reorderOperations(garmentId, orderedIds),
    onSuccess: invalidate,
    onError: (caught) => report(caught, 'The sequence could not be saved.')
  });

  /** Reordering persists on drop as one atomic request. */
  function moveTo(sourceId: string, targetId: string): void {
    if (sourceId === targetId) return;
    const ids = operations.map((operation) => operation.id);
    const from = ids.indexOf(sourceId);
    const to = ids.indexOf(targetId);
    if (from < 0 || to < 0) return;

    ids.splice(to, 0, ...ids.splice(from, 1));
    setFlashId(sourceId);
    window.setTimeout(() => setFlashId(null), 800);
    reorder.mutate(ids);
  }

  /** Arrow-key fallback for the drag handle. */
  function moveBy(operationId: string, direction: -1 | 1): void {
    const ids = operations.map((operation) => operation.id);
    const from = ids.indexOf(operationId);
    const to = from + direction;
    if (from < 0 || to < 0 || to >= ids.length) return;
    const target = ids[to];
    if (target) moveTo(operationId, target);
  }

  const addButton = (
    <Button
      variant="ink"
      onClick={() => add.mutate()}
      disabled={!gate.can || add.isPending}
      {...(gate.can ? {} : { title: gate.hint })}
    >
      Add first operation
    </Button>
  );

  return (
    <section id="operations">
      <SectionHead
        title={
          <>
            Operations <span className="mono">{operations.length}</span>
          </>
        }
        hint={
          <>
            {gate.can ? null : <span>{gate.hint} · </span>}
            <MachineLegend machineTypes={machineTypes} />
          </>
        }
      />

      {importOpen ? (
        <ImportOperations
          garmentId={garmentId}
          operationCount={operations.length}
          gate={gate}
          focusUpload={importFocusUpload}
          onClose={() => setImportOpen(false)}
          onNotice={onNotice}
        />
      ) : null}

      {operations.length === 0 ? (
        <div className={styles.emptyCard}>
          <EmptyState
            title="No operations yet"
            body="Create the operation breakdown in one of two ways."
            action={
              <div className={styles.emptyChoices}>
                <div className={styles.emptyChoice}>
                  <div className={styles.emptyChoiceTitle}>Manual entry</div>
                  <p className={styles.emptyChoiceBody}>
                    Add operations one at a time in the table. Pick a machine type and the thread
                    positions appear for you to fill.
                  </p>
                  {addButton}
                </div>
                <div className={styles.emptyChoice}>
                  <div className={styles.emptyChoiceTitle}>Auto fill from Excel</div>
                  <p className={styles.emptyChoiceBody}>
                    Fill the GOTC template in Excel and upload it. Every row is checked before
                    anything is saved.
                  </p>
                  <div className={styles.emptyChoiceActions}>
                    <Button
                      variant="outline"
                      onClick={downloadTemplate}
                      disabled={!gate.can}
                      {...(gate.can ? {} : { title: gate.hint })}
                    >
                      Download template
                    </Button>
                    <Button
                      variant="invert"
                      onClick={() => openImport(true)}
                      disabled={!gate.can}
                      {...(gate.can ? {} : { title: gate.hint })}
                    >
                      Upload filled sheet
                    </Button>
                  </div>
                </div>
              </div>
            }
          />
        </div>
      ) : (
        <div className="scrollX">
          <table className={styles.table}>
          <colgroup>
            <col className={styles.colSeq} />
            <col className={styles.colName} />
            <col className={styles.colMachine} />
            <col className={styles.colSeam} />
            <col className={styles.colThread} />
            <col className={styles.colCode} />
            <col className={styles.colActions} />
          </colgroup>
          <thead>
            <tr>
              <th>#</th>
              <th>Operation</th>
              <th>Machine type</th>
              <th className={styles.thRight}>Seam cm</th>
              <th>Thread</th>
              <th>Colour code</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {operations.map((operation) => (
              <OperationRow
                key={operation.id}
                operation={operation}
                machineTypes={machineTypes}
                threads={threads}
                gate={gate}
                expanded={expandedIds.has(operation.id)}
                flashing={flashId === operation.id}
                dragging={dragId === operation.id}
                onToggle={() => onToggleExpanded(operation.id)}
                onPatch={(body) => patch.mutate({ id: operation.id, patch: body })}
                onPositionPatch={(positionId, patchBody) =>
                  assign.mutate({ id: operation.id, body: { positionId, ...patchBody } })
                }
                onThreadCreated={(positionId, thread) => {
                  void queryClient.invalidateQueries({ queryKey: queryKeys.allThreads });
                  assign.mutate({ id: operation.id, body: { positionId, threadId: thread.id } });
                  onNotice(
                    `${thread.ticket} ${thread.brand} added to the thread library and assigned.`
                  );
                }}
                onDelete={() => remove.mutate(operation.id)}
                onDragStart={(event: DragEvent<HTMLTableRowElement>) => {
                  setDragId(operation.id);
                  event.dataTransfer.effectAllowed = 'move';
                }}
                onDragOver={(event: DragEvent<HTMLTableRowElement>) => {
                  event.preventDefault();
                  event.dataTransfer.dropEffect = 'move';
                }}
                onDrop={(event: DragEvent<HTMLTableRowElement>) => {
                  event.preventDefault();
                  if (dragId) moveTo(dragId, operation.id);
                  setDragId(null);
                }}
                onDragEnd={() => setDragId(null)}
                onMove={(direction) => moveBy(operation.id, direction)}
              />
            ))}
          </tbody>
          </table>
        </div>
      )}

      {operations.length > 0 ? (
        <div className={styles.tableFooter}>
          <div className={styles.tableFooterButtons}>
            <Button
              variant="invert"
              onClick={() => add.mutate()}
              disabled={!gate.can || add.isPending}
              {...(gate.can ? {} : { title: gate.hint })}
            >
              + Add operation
            </Button>
            <Button
              variant="outline"
              onClick={() => openImport(false)}
              disabled={!gate.can}
              {...(gate.can ? {} : { title: gate.hint })}
            >
              Import from Excel
            </Button>
          </div>
          <span className={styles.changeovers}>
            Drag a row to resequence. Machine changeovers:{' '}
            <span className={styles.changeoverCount}>{machineChangeovers}</span>
          </span>
        </div>
      ) : null}
    </section>
  );
}
