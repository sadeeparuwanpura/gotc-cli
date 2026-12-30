import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { createOrder, fetchCalculation } from '../../api/endpoints';
import { queryKeys } from '../../api/queryKeys';
import type { PermissionGate } from '../../auth/usePermission';
import { Button } from '../../components/Button';
import { fieldStyles } from '../../components/Field';
import { Num } from '../../components/Num';
import { plural, threadName } from '../../lib/format';
import { noticeState } from '../../lib/notice';
import { SETUP_MODE_LABEL } from '../../lib/setupMode';
import type { CalculationDTO, GarmentDTO, MachineSetupMode } from '../../api/types';
import styles from './DocumentOptions.module.css';

interface OrderOptionsProps {
  garment: GarmentDTO;
  calculation: CalculationDTO;
  /** `orders` — "Create cone orders". */
  gate: PermissionGate;
  onClose: () => void;
  onError: (message: string) => void;
}

/** A sample run is a few pieces; the field opens on one and the planner changes it. */
const DEFAULT_SAMPLE_PIECES = '1';

function Preview({ preview }: { preview: CalculationDTO | undefined }): JSX.Element {
  if (!preview) return <div className={styles.figures}>Working out the cones…</div>;
  return (
    <>
      <div className={styles.figures}>
        <span>
          <span className={styles.figure}>
            <Num value={preview.totalCones} flash />
          </span>{' '}
          cones
        </span>
        <span>
          <span className={styles.figure}>
            <Num value={preview.threadCount} />
          </span>{' '}
          thread types
        </span>
      </div>
      {preview.threads.length > 0 ? (
        <div className={styles.lines}>
          {preview.threads.map((thread) => (
            <span key={thread.key} className={styles.lineChip}>
              {thread.cones} × {threadName(thread)}
              {thread.colour ? ` ${thread.colour}` : ''}
            </span>
          ))}
        </div>
      ) : null}
    </>
  );
}

/**
 * CR-GOTC-04 R2 — the cone order is generated for the sample room or the production line.
 *
 * The two differ in which machines must be threaded — one of each type, or every operation's
 * own machines — and in the pieces: a sample run is the few pieces asked for here, the line
 * runs the style's order quantity. Each card previews exactly what its order would buy, from
 * `GET /garments/:id/calculation?setupMode=…`, which is the same function the order calls;
 * nothing is worked out in the browser.
 */
export function OrderOptions({ garment, calculation, gate, onClose, onError }: OrderOptionsProps): JSX.Element {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [pieces, setPieces] = useState(DEFAULT_SAMPLE_PIECES);

  const sampleQuantity = Number(pieces.trim());
  const piecesValid = pieces.trim() !== '' && Number.isInteger(sampleQuantity) && sampleQuantity >= 1;

  // Under the garment's calculation key, so every edit that moves a number refreshes these too.
  const samplePreview = useQuery({
    queryKey: [...queryKeys.garmentCalculation(garment.id), 'order', 'SAMPLE_ROOM', sampleQuantity],
    queryFn: ({ signal }) =>
      fetchCalculation(garment.id, { setupMode: 'SAMPLE_ROOM', quantity: sampleQuantity }, signal),
    enabled: piecesValid,
    placeholderData: keepPreviousData
  });
  /*
   * The garment screen's own figures are the production thread requirement (CR-GOTC-04 R2,
   * 21 Dec), so the production line card shows exactly the "Cones to order" above it. Only a
   * server too old to honour `setupMode` sends something else, and then the card asks itself.
   */
  const screenIsLine = calculation.setupMode === 'PRODUCTION_LINE';
  const linePreview = useQuery({
    queryKey: [...queryKeys.garmentCalculation(garment.id), 'order', 'PRODUCTION_LINE'],
    queryFn: ({ signal }) => fetchCalculation(garment.id, { setupMode: 'PRODUCTION_LINE' }, signal),
    enabled: !screenIsLine
  });

  const create = useMutation({
    mutationFn: (mode: MachineSetupMode) =>
      createOrder(
        mode === 'SAMPLE_ROOM'
          ? { garmentId: garment.id, setupMode: mode, quantity: sampleQuantity }
          : { garmentId: garment.id, setupMode: mode }
      ),
    onSuccess: (created, mode) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.allOrders });
      void queryClient.invalidateQueries({ queryKey: queryKeys.allGarments });
      const left = created.incompleteOperationCount ?? 0;
      navigate(`/orders/${created.id}`, {
        state: noticeState({
          variant: 'success',
          message:
            `${created.code} created for ${created.styleNumber} — ${created.totalCones} cones for the ${SETUP_MODE_LABEL[mode].toLowerCase()}.` +
            (left > 0
              ? ` Built from the data entered so far: ${plural(left, 'operation')} not complete yet ${left === 1 ? 'is' : 'are'} listed on the order.`
              : '')
        })
      });
    },
    // CR-GOTC-03 R2 — only "nothing to order yet" is refused, and it arrives as an ordinary message.
    onError: (caught: unknown) =>
      onError(caught instanceof ApiError ? caught.message : 'The cone order could not be created.')
  });

  const incomplete = calculation.operationCount > 0 ? calculation.incompleteOperations.length : 0;
  const lock = gate.can ? {} : { title: gate.hint };

  return (
    <div className={styles.panel} role="group" aria-label="Thread cone order for the sample room or the production line">
      <div className={styles.head}>
        <span>Create thread cone order — for the sample room or the production line?</span>
        <Button variant="quiet" onClick={onClose} disabled={create.isPending}>
          Close
        </Button>
      </div>

      <div className={styles.choices}>
        <div className={styles.choice}>
          <div className={styles.choiceTitle}>Sample room</div>
          <p className={styles.choiceBody}>
            Thread to sew samples on one machine of each type. Every machine is threaded once, so the
            order is at least the cones to mount; the pieces add only what they consume.
          </p>
          <label className={styles.quantity}>
            <span>Sample pieces</span>
            <input
              className={`${fieldStyles.input} ${fieldStyles.mono} ${fieldStyles.right} ${styles.quantityInput}`}
              inputMode="numeric"
              value={pieces}
              onChange={(event) => setPieces(event.target.value)}
            />
          </label>
          {piecesValid ? (
            <Preview preview={samplePreview.data} />
          ) : (
            <div className={styles.figures}>Enter the pieces to sew — a whole number of 1 or more.</div>
          )}
          <Button
            variant="ink"
            onClick={() => create.mutate('SAMPLE_ROOM')}
            disabled={!gate.can || !piecesValid || create.isPending}
            {...lock}
          >
            Create sample room order
          </Button>
        </div>

        <div className={styles.choice}>
          <div className={styles.choiceTitle}>Production line</div>
          <p className={styles.choiceBody}>
            Thread for the style’s order quantity, with every operation’s machines threaded at once.
            Set the machines per operation under Machine setup.
          </p>
          <div className={styles.quantity}>
            <span>Order quantity</span>
            <span className={styles.figure}>
              <Num value={garment.orderQuantity} />
            </span>
            <span>pcs</span>
          </div>
          <Preview preview={screenIsLine ? calculation : linePreview.data} />
          <Button
            variant="ink"
            onClick={() => create.mutate('PRODUCTION_LINE')}
            disabled={!gate.can || create.isPending}
            {...lock}
          >
            Create production line order
          </Button>
        </div>
      </div>

      {incomplete > 0 && calculation.canCreateOrder ? (
        <div className={styles.note}>
          Built from the data entered so far: {plural(incomplete, 'operation')}{' '}
          {incomplete === 1 ? 'is' : 'are'} not complete yet, so {incomplete === 1 ? 'its' : 'their'} missing
          threads will not be on the order. The order lists {incomplete === 1 ? 'it' : 'them'}.
        </div>
      ) : null}
    </div>
  );
}
