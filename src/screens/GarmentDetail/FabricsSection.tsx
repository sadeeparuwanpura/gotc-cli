import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError } from '../../api/client';
import {
  fetchFabrics,
  setGarmentFabrics,
  WHOLE_SET,
  type GarmentFabricInput
} from '../../api/endpoints';
import { queryKeys } from '../../api/queryKeys';
import type { PermissionGate } from '../../auth/usePermission';
import { Button } from '../../components/Button';
import { ConfirmDelete } from '../../components/ConfirmDelete';
import { Chips, DataTable, tableStyles } from '../../components/DataTable';
import { Field, FormPanel, fieldStyles } from '../../components/Field';
import { Num } from '../../components/Num';
import { PartPicker } from '../../components/PartPicker';
import { SectionHead } from '../../components/Screen';
import type { GarmentDTO, GarmentFabricDTO } from '../../api/types';
import styles from './FabricsSection.module.css';

interface FabricsSectionProps {
  garment: GarmentDTO;
  /** `fabrics` — "library CRUD and part assignment". */
  gate: PermissionGate;
  onNotice: (message: string) => void;
  onError: (message: string) => void;
}

/** The panel's draft: a fabric to add (`entryId` null), or new parts for one already on the style. */
interface Draft {
  entryId: string | null;
  fabricId: string;
  parts: string[];
  custom: string;
}

const NEW_DRAFT: Draft = { entryId: null, fabricId: '', parts: [], custom: '' };

/** What the server keeps for each fabric — the request always carries the whole list. */
function toInput(entry: GarmentFabricDTO): GarmentFabricInput {
  return { fabricId: entry.fabricId, parts: [...entry.parts] };
}

/**
 * CR-GOTC-04 R4 — fabrics are no longer fixed once the style is created. A fabric is added,
 * re-parted or taken off here with the same picker and the same rules as the new-garment
 * screen; each change sends the style's whole fabric list to `PATCH /garments/:id/fabrics`.
 */
export function FabricsSection({ garment, gate, onNotice, onError }: FabricsSectionProps): JSX.Element {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState('');
  const [removing, setRemoving] = useState<GarmentFabricDTO | null>(null);

  // The picker needs the whole library, and only while the panel is open.
  const library = useQuery({
    queryKey: queryKeys.fabrics(1, '', 200),
    queryFn: ({ signal }) => fetchFabrics(WHOLE_SET, signal),
    enabled: draft !== null
  });

  const save = useMutation({
    /** `fromPanel` — whether a refusal belongs in the panel or, for a removal, on the screen. */
    mutationFn: (input: { fabrics: GarmentFabricInput[]; message: string; fromPanel: boolean }) =>
      setGarmentFabrics(garment.id, input.fabrics),
    onSuccess: (_saved, input) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.garment(garment.id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.allGarments });
      // The fabric library's "Used on" column moves with it.
      void queryClient.invalidateQueries({ queryKey: queryKeys.allFabrics });
      setDraft(null);
      setRemoving(null);
      setError('');
      onNotice(input.message);
    },
    onError: (caught: unknown, input) => {
      const message = caught instanceof ApiError ? caught.message : 'The fabrics could not be saved.';
      if (input.fromPanel) {
        setError(message);
      } else {
        setRemoving(null);
        onError(message);
      }
    }
  });

  const assigned = garment.fabrics;
  const onlyFabric = assigned.length <= 1;
  const libraryById = new Map((library.data?.items ?? []).map((fabric) => [fabric.id, fabric]));
  const editing = draft?.entryId ? assigned.find((entry) => entry.id === draft.entryId) ?? null : null;
  const choices = (library.data?.items ?? []).filter(
    (fabric) => !assigned.some((entry) => entry.fabricId === fabric.id)
  );
  const chosen = draft && !editing ? libraryById.get(draft.fabricId) ?? null : null;

  function open(next: Draft): void {
    setRemoving(null);
    setError('');
    setDraft(next);
  }

  function submit(): void {
    if (!draft) return;
    const name = editing?.name ?? chosen?.name ?? 'That fabric';
    // The new-garment screen's messages, one at a time; the server checks the same rules.
    if (!editing && draft.fabricId === '') {
      setError('Pick a fabric from the library.');
      return;
    }
    if (draft.parts.length === 0) {
      setError(`${name} has no garment part assigned.`);
      return;
    }

    const fabrics = editing
      ? assigned.map((entry) =>
          entry.id === editing.id ? { fabricId: entry.fabricId, parts: draft.parts } : toInput(entry)
        )
      : [...assigned.map(toInput), { fabricId: draft.fabricId, parts: draft.parts }];

    save.mutate({
      fabrics,
      message: editing
        ? `Parts for ${name} updated on ${garment.styleNumber}.`
        : `${name} added to ${garment.styleNumber}.`,
      fromPanel: true
    });
  }

  return (
    <section id="fabrics">
      <SectionHead
        title={
          <>
            Fabrics <span className="mono">{assigned.length}</span>
          </>
        }
        hint={gate.can ? undefined : gate.hint}
      />

      {draft ? (
        <FormPanel
          title={editing ? `Parts cut from ${editing.name}` : `Add a fabric to ${garment.styleNumber}`}
          error={error}
          actions={
            <>
              <Button variant="ink" onClick={submit} disabled={save.isPending}>
                {editing ? 'Save parts' : 'Add fabric'}
              </Button>
              <Button
                onClick={() => {
                  setDraft(null);
                  setError('');
                }}
                disabled={save.isPending}
              >
                Cancel
              </Button>
            </>
          }
        >
          <div className={styles.formGrid}>
            {editing ? (
              <div>
                <div className={styles.fabricName}>{editing.name}</div>
                <div className={styles.fabricNote}>
                  {editing.gsm === null ? '—' : editing.gsm} gsm · {editing.colour} · {editing.supplier}
                </div>
              </div>
            ) : (
              <Field label="Fabric" htmlFor="garment-fabric">
                <select
                  id="garment-fabric"
                  className={fieldStyles.select}
                  value={draft.fabricId}
                  onChange={(event) => setDraft({ ...draft, fabricId: event.target.value })}
                >
                  <option value="">Select a fabric</option>
                  {choices.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.name}
                    </option>
                  ))}
                </select>
                <span className={styles.fabricNote}>
                  {chosen
                    ? `${chosen.gsm === null ? '—' : chosen.gsm} gsm · ${chosen.colour} · ${chosen.supplier}`
                    : library.data && choices.length === 0
                      ? 'Every fabric in the library is already on this style.'
                      : 'Pick from the fabric library'}
                </span>
              </Field>
            )}

            <PartPicker
              parts={draft.parts}
              custom={draft.custom}
              label={editing?.name ?? chosen?.name ?? 'the new fabric'}
              onChange={(patch) => setDraft({ ...draft, ...patch })}
            />
          </div>
        </FormPanel>
      ) : null}

      {removing ? (
        <ConfirmDelete
          title={`Take ${removing.name} off ${garment.styleNumber}?`}
          confirmLabel="Remove fabric"
          pending={save.isPending}
          onConfirm={() =>
            save.mutate({
              fabrics: assigned.filter((entry) => entry.id !== removing.id).map(toInput),
              message: `${removing.name} taken off ${garment.styleNumber}.`,
              fromPanel: false
            })
          }
          onCancel={() => setRemoving(null)}
        >
          Its parts ({removing.parts.join(', ')}) come off this style. The fabric stays in the fabric
          library.
        </ConfirmDelete>
      ) : null}

      <DataTable hoverRows>
        <thead>
          <tr>
            <th>Fabric</th>
            <th>Composition</th>
            <th className={tableStyles.right}>GSM</th>
            <th>Colour</th>
            <th>Supplier</th>
            <th>Garment parts</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {assigned.map((fabric) => {
            const removeHint = !gate.can ? gate.hint : onlyFabric ? 'A style keeps at least one fabric.' : undefined;
            return (
              <tr key={fabric.id}>
                <td className={tableStyles.strong}>{fabric.name}</td>
                <td>{fabric.composition}</td>
                <td className={`${tableStyles.right} ${tableStyles.mono}`}>
                  <Num value={fabric.gsm} />
                </td>
                <td>{fabric.colour}</td>
                <td>{fabric.supplier}</td>
                <td>
                  <Chips items={fabric.parts} />
                </td>
                <td>
                  <div className={styles.rowActions}>
                    <button
                      type="button"
                      className={`${styles.action} ${gate.can ? '' : styles.actionLocked}`}
                      disabled={!gate.can}
                      aria-disabled={!gate.can || undefined}
                      {...(gate.can ? {} : { title: gate.hint })}
                      onClick={() =>
                        open({ entryId: fabric.id, fabricId: fabric.fabricId, parts: [...fabric.parts], custom: '' })
                      }
                    >
                      Edit parts
                    </button>
                    <button
                      type="button"
                      className={`${styles.action} ${removeHint ? styles.actionLocked : ''}`}
                      disabled={Boolean(removeHint)}
                      aria-disabled={Boolean(removeHint) || undefined}
                      {...(removeHint ? { title: removeHint } : {})}
                      onClick={() => {
                        setDraft(null);
                        setRemoving(fabric);
                      }}
                    >
                      Remove
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </DataTable>

      <div className={styles.footer}>
        <Button variant="invert" onClick={() => open(NEW_DRAFT)} {...gate.lock}>
          + Add fabric
        </Button>
        <span className={styles.footerNote}>
          Missing a fabric?{' '}
          <a
            href="/fabrics"
            onClick={(event) => {
              event.preventDefault();
              navigate('/fabrics');
            }}
          >
            create it in the fabric library first
          </a>
          .
        </span>
      </div>
    </section>
  );
}
