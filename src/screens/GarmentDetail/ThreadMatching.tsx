import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ApiError } from '../../api/client';
import { updateGarment } from '../../api/endpoints';
import { queryKeys } from '../../api/queryKeys';
import type { PermissionGate } from '../../auth/usePermission';
import { Button } from '../../components/Button';
import { ConfirmDelete } from '../../components/ConfirmDelete';
import { fieldStyles } from '../../components/Field';
import { Card, CardBody, SectionHead } from '../../components/Screen';
import type { GarmentDTO } from '../../api/types';
import styles from './ThreadMatching.module.css';

/** The server's limit (`THREAD_MATCHING_MAX`); the field stops there rather than being refused. */
const MAX_LENGTH = 2000;

interface ThreadMatchingProps {
  garment: GarmentDTO;
  /** `info` — it is garment information, entered and deleted like the rest of it. */
  gate: PermissionGate;
  onNotice: (message: string) => void;
  onError: (message: string) => void;
}

/**
 * CR-GOTC-04 R3 — "Threads matching requirements": a manual entry space after the garment
 * information and fabrics, before the operations. Once saved it can be edited or deleted;
 * deleting clears it to `''`. Both sheets print it, and a cone order keeps the text it was made
 * with, so deleting it here never changes an order already raised.
 */
export function ThreadMatching({ garment, gate, onNotice, onError }: ThreadMatchingProps): JSX.Element {
  const queryClient = useQueryClient();
  const saved = garment.threadMatchingRequirements ?? '';
  const [draft, setDraft] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const save = useMutation({
    mutationFn: (input: { text: string; message: string }) =>
      updateGarment(garment.id, { threadMatchingRequirements: input.text }),
    onSuccess: (_garment, input) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.garment(garment.id) });
      setDraft(null);
      setConfirming(false);
      onNotice(input.message);
    },
    onError: (caught: unknown) => {
      setConfirming(false);
      onError(caught instanceof ApiError ? caught.message : 'The threads matching requirements could not be saved.');
    }
  });

  function submit(): void {
    if (draft === null) return;
    const text = draft.trim();
    if (text === saved.trim()) {
      setDraft(null);
      return;
    }
    save.mutate({
      text,
      message:
        text === ''
          ? `Threads matching requirements deleted from ${garment.styleNumber}.`
          : `Threads matching requirements saved on ${garment.styleNumber}.`
    });
  }

  return (
    <section id="thread-matching">
      <SectionHead
        title="Threads matching requirements"
        hint={gate.can ? 'Entered by hand · printed on the operation breakdown and the cone order' : gate.hint}
      />

      {confirming ? (
        <ConfirmDelete
          title={`Delete the threads matching requirements for ${garment.styleNumber}?`}
          confirmLabel="Delete requirements"
          pending={save.isPending}
          onConfirm={() =>
            save.mutate({ text: '', message: `Threads matching requirements deleted from ${garment.styleNumber}.` })
          }
          onCancel={() => setConfirming(false)}
        >
          The text is removed from the style and its operation breakdown. Cone orders already made keep
          the copy printed on them. This cannot be undone.
        </ConfirmDelete>
      ) : null}

      <Card>
        <CardBody>
          {draft !== null ? (
            <div className={styles.editor}>
              <textarea
                className={`${fieldStyles.textarea} ${styles.textarea}`}
                aria-label="Threads matching requirements"
                placeholder="How the threads must match — e.g. needle thread to the body shade, contrast bartack on the neck tape."
                maxLength={MAX_LENGTH}
                value={draft}
                autoFocus
                onChange={(event) => setDraft(event.target.value)}
              />
              <div className={styles.actions}>
                <Button variant="ink" onClick={submit} disabled={save.isPending}>
                  Save requirements
                </Button>
                <Button onClick={() => setDraft(null)} disabled={save.isPending}>
                  Cancel
                </Button>
                <span className={styles.count}>
                  {draft.length.toLocaleString('en-US')} / {MAX_LENGTH.toLocaleString('en-US')}
                </span>
              </div>
            </div>
          ) : saved !== '' ? (
            <div className={styles.saved}>
              <p className={styles.text}>{saved}</p>
              <div className={styles.actions}>
                <Button
                  variant="outline"
                  onClick={() => {
                    setConfirming(false);
                    setDraft(saved);
                  }}
                  {...gate.lock}
                >
                  Edit
                </Button>
                <Button variant="quiet" onClick={() => setConfirming(true)} {...gate.lock}>
                  Delete
                </Button>
              </div>
            </div>
          ) : (
            <div className={styles.empty}>
              <span>
                No threads matching requirements yet. Write down how the threads must match the fabric
                and trims — the breakdown and the cone order print it.
              </span>
              <Button variant="invert" onClick={() => setDraft('')} {...gate.lock}>
                + Add requirements
              </Button>
            </div>
          )}
        </CardBody>
      </Card>
    </section>
  );
}
