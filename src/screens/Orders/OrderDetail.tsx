import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ApiError } from '../../api/client';
import {
  approveOrder,
  completeOrder,
  deleteOrder,
  fetchOrder,
  placeOrder,
  rejectOrder,
  updateRemaining,
  type RemainingInput
} from '../../api/endpoints';
import { queryKeys } from '../../api/queryKeys';
import type { OrderDTO, OrderLineDTO } from '../../api/types';
import { useDeleteGate, usePermission } from '../../auth/usePermission';
import { Button } from '../../components/Button';
import { ConfirmDelete } from '../../components/ConfirmDelete';
import { DataTable, tableStyles } from '../../components/DataTable';
import { FormPanel, fieldStyles } from '../../components/Field';
import { Notice } from '../../components/Notice';
import { bodyPartRows } from '../../lib/bodyParts';
import { noticeState } from '../../lib/notice';
import { orderDeleteWarning } from './orderCopy';
import { Sheet, SheetFooter, sheetStyles } from '../../components/Sheet/Sheet';
import { OrderStatusPill } from '../../components/StatusPill';
import {
  describeMissing,
  formatDate,
  formatDateUpper,
  formatNumber,
  plural,
  threadName,
  zeroPad
} from '../../lib/format';
import { useRouteNotice } from '../../lib/notice';
import { SETUP_MODE_DETAIL, SETUP_MODE_LABEL } from '../../lib/setupMode';
import sheetDesk from '../../components/Sheet/Sheet.module.css';
import styles from './OrderDetail.module.css';

/** CR-GOTC-02 R2 — a count is entered per order line, keyed like the purchase summary. */
function lineKey(line: OrderLineDTO): string {
  return `${line.threadId}|${line.colour}`;
}

/** Opens the count with what was recorded before, or blank for a first count. */
function countDrafts(order: OrderDTO): Record<string, string> {
  return Object.fromEntries(
    order.lines.map((line) => [
      lineKey(line),
      line.remainingCones === null || line.remainingCones === undefined ? '' : String(line.remainingCones)
    ])
  );
}

export function OrderDetail(): JSX.Element {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const routeNotice = useRouteNotice();
  const approveGate = usePermission('approve');
  const ordersGate = usePermission('orders');
  const deleteGate = useDeleteGate();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  /** CR-GOTC-02 R2 — the cones-left count, open while it is being entered. */
  const [counts, setCounts] = useState<Record<string, string> | null>(null);
  const [countError, setCountError] = useState('');

  const order = useQuery({
    queryKey: queryKeys.order(id),
    queryFn: ({ signal }) => fetchOrder(id, signal),
    enabled: id !== ''
  });

  function afterTransition(): void {
    void queryClient.invalidateQueries({ queryKey: queryKeys.order(id) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.allOrders });
    // Placing, completing or recounting an order moves the thread stock register.
    void queryClient.invalidateQueries({ queryKey: queryKeys.allThreadStock });
  }

  function reportFailure(caught: unknown, fallback: string): void {
    setError(caught instanceof ApiError ? caught.message : fallback);
  }

  const approve = useMutation({
    mutationFn: () => approveOrder(id),
    onSuccess: afterTransition,
    onError: (caught) => reportFailure(caught, 'The order could not be approved.')
  });
  const reject = useMutation({
    mutationFn: () => rejectOrder(id),
    onSuccess: afterTransition,
    onError: (caught) => reportFailure(caught, 'The order could not be rejected.')
  });
  const place = useMutation({
    mutationFn: () => placeOrder(id),
    onSuccess: afterTransition,
    onError: (caught) => reportFailure(caught, 'The order could not be marked as ordered.')
  });

  /** CR-GOTC-02 R2 — the first count completes the order; a later one corrects it. */
  const count = useMutation({
    mutationFn: (input: { completed: boolean; body: RemainingInput }) =>
      input.completed ? updateRemaining(id, input.body) : completeOrder(id, input.body),
    onSuccess: (updated, input) => {
      setCounts(null);
      setCountError('');
      setNotice(
        input.completed
          ? `Cones left on ${updated.code} updated.`
          : `${updated.code} completed. Its left-over cones are now in the thread stock register.`
      );
      afterTransition();
    },
    onError: (caught: unknown) => {
      setCountError(caught instanceof ApiError ? caught.message : 'The count could not be saved.');
    }
  });

  /** CR-GOTC-02 R1 — Admin only, at any status. */
  const remove = useMutation({
    mutationFn: () => deleteOrder(id),
    onSuccess: () => {
      const code = order.data?.code ?? 'The order';
      queryClient.removeQueries({ queryKey: queryKeys.order(id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.allOrders });
      void queryClient.invalidateQueries({ queryKey: queryKeys.allGarments });
      void queryClient.invalidateQueries({ queryKey: queryKeys.allThreadStock });
      navigate('/orders', { state: noticeState({ variant: 'success', message: `${code} deleted.` }) });
    },
    onError: (caught) => {
      setConfirmingDelete(false);
      reportFailure(caught, 'The order could not be deleted.');
    }
  });

  if (!order.data) {
    return <div />;
  }

  const record = order.data;
  const decidable = record.status === 'Draft' || record.status === 'Pending approval';
  const completed = record.status === 'Completed';
  const bought = record.status === 'Ordered' || completed;

  function submitCount(): void {
    if (!counts) return;
    setCountError('');
    const lines: RemainingInput['lines'] = [];
    for (const line of record.lines) {
      const text = (counts[lineKey(line)] ?? '').trim();
      const cones = Number(text);
      if (text === '' || !Number.isFinite(cones) || cones < 0) {
        setCountError(
          `Enter the cones left for ${threadName(line)}${line.colour ? ` ${line.colour}` : ''} — 0 if none.`
        );
        return;
      }
      lines.push({ threadId: line.threadId, colour: line.colour, cones });
    }
    count.mutate({ completed, body: { lines } });
  }

  const approvalLine =
    record.status === 'Approved' || bought
      ? `Approved by ${record.approvedByName ?? '—'} · ${formatDate(record.approvedAt)}`
      : record.status === 'Rejected'
        ? `Rejected by ${record.approvedByName ?? '—'} · ${formatDate(record.approvedAt)}`
        : record.status === 'Pending approval'
          ? 'Awaiting approval'
          : 'Not submitted';

  const stamp =
    record.status === 'Approved' || bought
      ? `APPROVED BY ${(record.approvedByName ?? '').toUpperCase()} ${formatDateUpper(record.approvedAt)}`
      : 'UNAPPROVED';

  // One THREAD VARIETY column per position slot, widest row wins.
  const varietyColumns = Array.from({ length: record.maxCells }, (_, index) => index);

  /** CR-GOTC-02 R2 — the sheet grows a LEFT AT END column once production has been counted. */
  const counted = record.lines.some(
    (line) => line.remainingCones !== null && line.remainingCones !== undefined
  );

  /** CR-GOTC-03 R2 — operations that were not complete when the order was made. */
  const incomplete = record.incompleteOperations ?? [];

  /**
   * CR-GOTC-04 R2 — the sample room or the production line. Null on an order made before it,
   * which then prints exactly as it always did. A production line order prints each
   * operation's machines, because they decide how many cones stand threaded at once.
   */
  const setupMode = record.setupMode ?? null;
  const productionLine = setupMode === 'PRODUCTION_LINE';
  const modeStamp = setupMode
    ? `${SETUP_MODE_LABEL[setupMode]} — ${SETUP_MODE_DETAIL[setupMode]}`.toUpperCase()
    : null;
  /** CR-GOTC-04 R3 — frozen with the order, so editing the style never changes this paper. */
  const threadMatching = (record.threadMatchingRequirements ?? '').trim();

  return (
    <>
      <div className={styles.chrome} data-print="hide">
        <div className={styles.chromeTop}>
          <div>
            <div className={styles.identity}>
              <span className={styles.code}>{record.code}</span>
              <span className={styles.garmentName}>{record.garmentName}</span>
              <span className={styles.styleNumber}>{record.styleNumber}</span>
              <OrderStatusPill status={record.status} />
            </div>
            <div className={styles.meta}>
              <span className={styles.metaItem}>{record.buyer}</span>
              {setupMode ? (
                <span className={styles.metaItem}>
                  {SETUP_MODE_LABEL[setupMode]} — {SETUP_MODE_DETAIL[setupMode]}
                </span>
              ) : null}
              <span className={styles.metaItem}>
                Qty <span className={styles.metaFigure}>{formatNumber(record.quantity)}</span> pcs
              </span>
              <span className={styles.metaItem}>
                Wastage <span className={styles.metaFigure}>{record.wastagePercent}%</span>
              </span>
              <span className={styles.metaItem}>
                Created by {record.createdByName} · {formatDate(record.createdAt)}
              </span>
              <span className={styles.metaItem}>{approvalLine}</span>
              {completed ? (
                <span className={styles.metaItem}>
                  Completed by {record.completedByName ?? '—'} · {formatDate(record.completedAt)}
                </span>
              ) : null}
            </div>
          </div>

          <div className={styles.actions}>
            <Button onClick={() => navigate('/orders')}>All orders</Button>
            <Button onClick={() => navigate(`/garments/${record.garmentId}`)}>Open garment</Button>

            {decidable ? (
              <>
                <Button
                  variant="danger"
                  onClick={() => reject.mutate()}
                  disabled={!approveGate.can || reject.isPending}
                  {...(approveGate.can ? {} : { title: approveGate.hint })}
                >
                  Reject
                </Button>
                <Button
                  variant="ok"
                  onClick={() => approve.mutate()}
                  disabled={!approveGate.can || approve.isPending}
                  {...(approveGate.can ? {} : { title: approveGate.hint })}
                >
                  Approve order
                </Button>
              </>
            ) : null}

            {record.status === 'Approved' ? (
              <Button
                variant="ink"
                onClick={() => place.mutate()}
                disabled={!approveGate.can || place.isPending}
                {...(approveGate.can ? {} : { title: approveGate.hint })}
              >
                Mark as ordered
              </Button>
            ) : null}

            {bought ? (
              <Button
                variant={completed ? 'outline' : 'ink'}
                onClick={() => {
                  setCountError('');
                  setCounts(countDrafts(record));
                }}
                disabled={!ordersGate.can || counts !== null}
                {...(ordersGate.can ? {} : { title: ordersGate.hint })}
              >
                {completed ? 'Edit cones left' : 'Production complete'}
              </Button>
            ) : null}

            <Button variant="outline" onClick={() => window.print()}>
              Print
            </Button>
            <Button
              variant="quiet"
              onClick={() => setConfirmingDelete(true)}
              disabled={!deleteGate.can || remove.isPending}
              {...(deleteGate.can ? {} : { title: deleteGate.hint })}
            >
              Delete
            </Button>
          </div>
        </div>

        {record.note ? <div className={styles.noteStrip}>{record.note}</div> : null}
      </div>

      <div className={sheetDesk.desk}>
        {routeNotice ? <Notice variant={routeNotice.variant}>{routeNotice.message}</Notice> : null}
        {notice ? <Notice variant="success">{notice}</Notice> : null}
        {error ? <Notice variant="warning">{error}</Notice> : null}

        {incomplete.length > 0 ? (
          <div data-print="hide">
            <Notice variant="warning">
              Built from the data entered so far: {plural(incomplete.length, 'operation')} of{' '}
              {record.rows.length} {incomplete.length === 1 ? 'was' : 'were'} not complete when this
              order was made, so {incomplete.length === 1 ? 'its' : 'their'} missing threads are not on
              it. The sheet lists {incomplete.length === 1 ? 'it' : 'them'} under NOT YET ON THIS ORDER.
            </Notice>
          </div>
        ) : null}

        {confirmingDelete ? (
          <div data-print="hide">
            <ConfirmDelete
              title={`Delete ${record.code} — ${record.styleNumber}, ${record.status.toLowerCase()}?`}
              confirmLabel="Delete order"
              pending={remove.isPending}
              onConfirm={() => remove.mutate()}
              onCancel={() => setConfirmingDelete(false)}
            >
              {orderDeleteWarning(record.status)}
            </ConfirmDelete>
          </div>
        ) : null}

        {counts ? (
          <div data-print="hide" className={styles.countPanel}>
            <FormPanel
              title={
                completed
                  ? `Cones left at the end of production — ${record.code}`
                  : `Production complete — count the cones left on ${record.code}`
              }
              error={countError}
              actions={
                <>
                  <Button variant="ink" onClick={submitCount} disabled={count.isPending}>
                    {completed ? 'Save count' : 'Complete order'}
                  </Button>
                  <Button
                    onClick={() => {
                      setCounts(null);
                      setCountError('');
                    }}
                    disabled={count.isPending}
                  >
                    Cancel
                  </Button>
                </>
              }
            >
              <span className={fieldStyles.hint}>
                Count every cone of each thread left over from this run, with a part-used cone as a
                fraction (2.5). What is left joins the thread stock register for future orders.
              </span>
              <DataTable>
                <thead>
                  <tr>
                    <th>Thread</th>
                    <th>Colour</th>
                    <th className={tableStyles.right}>Ordered</th>
                    <th className={tableStyles.right}>Cones left</th>
                  </tr>
                </thead>
                <tbody>
                  {record.lines.map((line) => {
                    const key = lineKey(line);
                    return (
                      <tr key={key}>
                        <td className={tableStyles.strong}>
                          {threadName(line)}{' '}
                          <span className={tableStyles.soft}>· {line.composition}</span>
                        </td>
                        <td className={tableStyles.mono}>{line.colour || '—'}</td>
                        <td className={`${tableStyles.right} ${tableStyles.mono}`}>
                          {formatNumber(line.cones)}
                        </td>
                        <td className={tableStyles.right}>
                          <input
                            className={`${fieldStyles.input} ${styles.countInput}`}
                            inputMode="decimal"
                            aria-label={`Cones left of ${threadName(line)} ${line.colour}`}
                            value={counts[key] ?? ''}
                            onChange={(event) => setCounts({ ...counts, [key]: event.target.value })}
                            onKeyDown={(event) => {
                              if (event.key === 'Enter') submitCount();
                            }}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </DataTable>
            </FormPanel>
          </div>
        ) : null}

        <Sheet>
          <div className={sheetStyles.head}>
            <div>
              <div className={sheetStyles.title}>
                {record.garmentName.toUpperCase()} — THREAD ORDER
              </div>
              <div className={sheetStyles.subtitle}>
                Order {record.code} · Style {record.styleNumber} · Buyer {record.buyer} · Quantity{' '}
                {formatNumber(record.quantity)} pcs
              </div>
            </div>
            <div className={sheetStyles.headRight}>
              <div>For project managers</div>
              {modeStamp ? <div className={sheetStyles.headMono}>{modeStamp}</div> : null}
              <div className={sheetStyles.headMono}>
                WASTAGE {record.wastagePercent}% · {formatNumber(record.totalCones)} CONES
              </div>
              {incomplete.length > 0 ? (
                <div className={sheetStyles.headMono}>
                  PARTIAL · {incomplete.length} OF {record.rows.length} OPERATIONS INCOMPLETE
                </div>
              ) : null}
              <div className={sheetStyles.stamp}>{stamp}</div>
            </div>
          </div>

          {threadMatching ? (
            <div className={sheetStyles.noteBlock}>
              <div className={sheetStyles.summaryLabel}>THREADS MATCHING REQUIREMENTS</div>
              <p className={sheetStyles.prose}>{threadMatching}</p>
            </div>
          ) : null}

          <table className={`${sheetStyles.table} ${sheetStyles.dense}`}>
            <thead>
              <tr>
                <th style={{ width: '44px' }}>#</th>
                <th>ACTION</th>
                <th style={{ width: '190px' }}>MACHINE TYPE</th>
                {productionLine ? (
                  <th style={{ width: '80px' }} className={sheetStyles.right}>
                    MACHINES
                  </th>
                ) : null}
                {varietyColumns.map((index) => (
                  <th key={index} style={{ width: '190px' }}>
                    THREAD VARIETY
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {record.rows.map((row) => (
                <tr key={row.sequence}>
                  <td className={`${sheetStyles.mono} ${sheetStyles.strong}`}>
                    {zeroPad(row.sequence)}
                  </td>
                  <td>{row.name}</td>
                  <td>{row.machineName}</td>
                  {productionLine ? (
                    <td className={`${sheetStyles.right} ${sheetStyles.mono}`}>
                      {row.machineName ? formatNumber(row.machines ?? 1) : '—'}
                    </td>
                  ) : null}
                  {varietyColumns.map((index) => (
                    <td key={index} className={sheetStyles.mono}>
                      {row.cells[index] ?? ''}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>

          {incomplete.length > 0 ? (
            <div className={sheetStyles.summaryRule}>
              <div className={sheetStyles.summaryLabel}>
                NOT YET ON THIS ORDER — INCOMPLETE WHEN IT WAS MADE
              </div>
              <table className={`${sheetStyles.table} ${sheetStyles.dense}`}>
                <thead>
                  <tr>
                    <th style={{ width: '44px' }}>#</th>
                    <th>ACTION</th>
                    <th>MISSING</th>
                  </tr>
                </thead>
                <tbody>
                  {incomplete.map((operation) => (
                    <tr key={operation.sequence}>
                      <td className={`${sheetStyles.mono} ${sheetStyles.strong}`}>
                        {zeroPad(operation.sequence)}
                      </td>
                      <td>{operation.name}</td>
                      <td>{describeMissing(operation.completeness).toUpperCase()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          <div className={sheetStyles.summaryRule}>
            <div className={sheetStyles.summaryLabel}>PURCHASE SUMMARY</div>
            <table className={`${sheetStyles.table} ${sheetStyles.dense}`}>
              <thead>
                <tr>
                  {/* CR-GOTC-06 R3 — the factory's format: the body part, then the thread that sews it. */}
                  <th>BODY PART</th>
                  <th>THREAD</th>
                  <th style={{ width: '80px' }}>TICKET</th>
                  <th style={{ width: '60px' }}>TEX</th>
                  <th>COMPOSITION</th>
                  <th style={{ width: '110px' }}>COLOUR</th>
                  <th style={{ width: '120px' }} className={sheetStyles.right}>
                    TOTAL METRES
                  </th>
                  <th style={{ width: '90px' }} className={sheetStyles.right}>
                    CONES
                  </th>
                  {counted ? (
                    <th style={{ width: '110px' }} className={sheetStyles.right}>
                      LEFT AT END
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {bodyPartRows(record.lines).map(({ line, bodyPart, metres, conesSpan }) => (
                  <tr key={`${line.threadId}|${line.colour}|${bodyPart}`}>
                    <td className={sheetStyles.strong}>{bodyPart || '—'}</td>
                    <td className={sheetStyles.strong}>{line.brand.toUpperCase()}</td>
                    <td className={sheetStyles.mono}>{line.ticket}</td>
                    <td className={sheetStyles.mono}>{line.tex ?? '—'}</td>
                    <td>{line.composition}</td>
                    <td>{line.colour || '—'}</td>
                    <td className={`${sheetStyles.right} ${sheetStyles.mono}`}>
                      {formatNumber(metres)}
                    </td>
                    {/* Bought once per thread and colour, whatever body parts it sews. */}
                    {conesSpan > 0 ? (
                      <td
                        rowSpan={conesSpan}
                        className={`${sheetStyles.right} ${sheetStyles.mono} ${sheetStyles.strong}`}
                      >
                        {formatNumber(line.cones)}
                      </td>
                    ) : null}
                    {counted && conesSpan > 0 ? (
                      <td rowSpan={conesSpan} className={`${sheetStyles.right} ${sheetStyles.mono}`}>
                        {line.remainingCones === null || line.remainingCones === undefined
                          ? '—'
                          : formatNumber(line.remainingCones, Number.isInteger(line.remainingCones) ? 0 : 2)}
                      </td>
                    ) : null}
                  </tr>
                ))}
                <tr className={sheetStyles.totalRow}>
                  <td colSpan={6}>ORDER TOTAL</td>
                  <td className={`${sheetStyles.right} ${sheetStyles.mono}`}>
                    {formatNumber(record.totalMetres)}
                  </td>
                  <td className={`${sheetStyles.right} ${sheetStyles.mono}`}>
                    {formatNumber(record.totalCones)}
                  </td>
                  {counted ? <td /> : null}
                </tr>
              </tbody>
            </table>
          </div>

          <SheetFooter
            parts={[
              `${record.code} · ${record.styleNumber} · THREAD CONE ORDER${setupMode ? ` · ${SETUP_MODE_LABEL[setupMode].toUpperCase()}` : ''}`,
              stamp,
              'PAGE 1 OF 1'
            ]}
          />
        </Sheet>
      </div>
    </>
  );
}
