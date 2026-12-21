import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { deleteOrder, fetchOrders } from '../../api/endpoints';
import { queryKeys } from '../../api/queryKeys';
import { useDeleteGate } from '../../auth/usePermission';
import { Button } from '../../components/Button';
import { ConfirmDelete } from '../../components/ConfirmDelete';
import { DataTable, EmptyRow, NameOverDate, SkeletonRows, tableStyles } from '../../components/DataTable';
import { ErrorNotice, Notice } from '../../components/Notice';
import { Num } from '../../components/Num';
import { DEFAULT_PAGE_SIZE, Pagination } from '../../components/Pagination';
import { FootNote, Screen, ScreenHeader } from '../../components/Screen';
import { OrderStatusPill, orderStatusColour } from '../../components/StatusPill';
import { formatDate, plural } from '../../lib/format';
import { useRouteNotice } from '../../lib/notice';
import { SETUP_MODE_DETAIL, SETUP_MODE_LABEL } from '../../lib/setupMode';
import { ORDER_STATUSES, type OrderListItem, type OrderStatus } from '../../api/types';
import { orderDeleteWarning } from './orderCopy';
import styles from './OrderRegister.module.css';

const COLUMNS = 10;
type Filter = 'All' | OrderStatus;
const FILTERS: Filter[] = ['All', ...ORDER_STATUSES];

export function OrderRegister(): JSX.Element {
  const navigate = useNavigate();
  const notice = useRouteNotice();
  const [filter, setFilter] = useState<Filter>('All');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState<number>(DEFAULT_PAGE_SIZE);
  const queryClient = useQueryClient();
  const deleteGate = useDeleteGate();

  /** CR-GOTC-02 R1 — the order waiting on the delete confirmation, and the outcome. */
  const [confirming, setConfirming] = useState<OrderListItem | null>(null);
  const [deleteNotice, setDeleteNotice] = useState<{ variant: 'success' | 'warning'; message: string } | null>(
    null
  );

  const remove = useMutation({
    mutationFn: (order: OrderListItem) => deleteOrder(order.id),
    onSuccess: (_result, order) => {
      setConfirming(null);
      setDeleteNotice({ variant: 'success', message: `${order.code} deleted.` });
      void queryClient.invalidateQueries({ queryKey: queryKeys.allOrders });
      void queryClient.invalidateQueries({ queryKey: queryKeys.allGarments });
      void queryClient.invalidateQueries({ queryKey: queryKeys.allThreadStock });
    },
    onError: (caught: unknown) => {
      setConfirming(null);
      setDeleteNotice({
        variant: 'warning',
        message: caught instanceof ApiError ? caught.message : 'The order could not be deleted.'
      });
    }
  });

  const orders = useQuery({
    queryKey: queryKeys.orders(filter, search, page),
    queryFn: ({ signal }) => fetchOrders({ status: filter, q: search, page, limit }, signal),
    // Filter and search change the key on every keystroke; keep the rows on screen rather
    // than flashing the whole table back to skeletons.
    placeholderData: keepPreviousData
  });

  const items = orders.data?.items ?? [];
  const counts = orders.data?.counts;
  const total = orders.data?.total ?? 0;
  // Skeletons are for the first load only, never for a refilter.
  const showSkeleton = orders.isLoading && orders.data === undefined;

  return (
    <Screen>
      <ScreenHeader
        title="Thread cone orders"
        subline="Every order created from a garment, with its approval record"
        actions={
          <>
            <Button
              onClick={() =>
                navigate(
                  `/orders/print?status=${encodeURIComponent(filter)}&q=${encodeURIComponent(search)}`
                )
              }
            >
              Print list view
            </Button>
            <Button variant="ink" onClick={() => navigate('/garments')}>
              New order from a garment
            </Button>
          </>
        }
      />

      {notice ? <Notice variant={notice.variant}>{notice.message}</Notice> : null}
      {deleteNotice ? <Notice variant={deleteNotice.variant}>{deleteNotice.message}</Notice> : null}
      {confirming ? (
        <ConfirmDelete
          title={`Delete ${confirming.code} — ${confirming.styleNumber}, ${confirming.status.toLowerCase()}?`}
          confirmLabel="Delete order"
          pending={remove.isPending}
          onConfirm={() => remove.mutate(confirming)}
          onCancel={() => setConfirming(null)}
        >
          {orderDeleteWarning(confirming.status)}
        </ConfirmDelete>
      ) : null}
      <ErrorNotice error={orders.error} />

      <div className={styles.filterBar}>
        <div className={styles.chips}>
          {FILTERS.map((option) => (
            <button
              key={option}
              type="button"
              className={`${styles.chip} ${filter === option ? styles.chipActive : ''}`}
              aria-pressed={filter === option}
              onClick={() => {
                setFilter(option);
                setPage(1);
              }}
            >
              {option !== 'All' ? (
                <span
                  className={styles.chipDot}
                  style={{ background: orderStatusColour(option) }}
                />
              ) : null}
              {option}
              <span className={styles.chipCount}>{counts?.[option] ?? 0}</span>
            </button>
          ))}
        </div>

        <div className={styles.search}>
          <input
            className={styles.searchInput}
            placeholder="Search order, style or buyer"
            aria-label="Search order, style or buyer"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
          />
          <span className={styles.resultCount}>
            <span className={styles.resultFigure}>{total}</span> of{' '}
            <span className={styles.resultFigure}>{counts?.All ?? 0}</span> orders
          </span>
        </div>
      </div>

      <DataTable hoverRows clickRows rowHeight="orders" attached>
        <thead>
          <tr>
            <th>Order</th>
            <th>Style</th>
            <th>Garment</th>
            <th>Buyer</th>
            <th className={tableStyles.right}>Qty pcs</th>
            <th className={tableStyles.right}>Cones</th>
            <th>Created by</th>
            <th>Status</th>
            <th>Approved by</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {showSkeleton ? <SkeletonRows rows={5} columns={COLUMNS} /> : null}

          {!showSkeleton && items.length === 0 ? (
            <EmptyRow columns={COLUMNS}>No orders match this filter.</EmptyRow>
          ) : null}

          {items.map((order) => (
            <tr key={order.id} onClick={() => navigate(`/orders/${order.id}`)}>
              <td className={`${tableStyles.mono} ${tableStyles.strong}`}>
                {order.code}
                {/* CR-GOTC-03 R2 — made before every operation was complete. */}
                {(order.incompleteOperationCount ?? 0) > 0 ? (
                  <span
                    className={styles.partial}
                    title={`Built from the data entered so far — ${plural(order.incompleteOperationCount ?? 0, 'operation')} not complete when it was made`}
                  >
                    partial
                  </span>
                ) : null}
                {/* CR-GOTC-04 R2 — what the order was made for. Older orders carry no mode. */}
                {order.setupMode ? (
                  <span
                    className={styles.mode}
                    title={`${SETUP_MODE_LABEL[order.setupMode]} — ${SETUP_MODE_DETAIL[order.setupMode]}`}
                  >
                    {SETUP_MODE_LABEL[order.setupMode].toLowerCase()}
                  </span>
                ) : null}
              </td>
              <td className={tableStyles.mono}>{order.styleNumber}</td>
              <td>{order.garmentName}</td>
              <td>{order.buyer}</td>
              <td className={`${tableStyles.right} ${tableStyles.mono}`}>
                <Num value={order.quantity} />
              </td>
              <td className={`${tableStyles.right} ${tableStyles.mono} ${tableStyles.strong}`}>
                <Num value={order.totalCones} />
              </td>
              <td>
                <NameOverDate name={order.createdByName} date={formatDate(order.createdAt)} />
              </td>
              <td>
                <OrderStatusPill status={order.status} />
              </td>
              <td>
                <NameOverDate
                  name={order.approvedByName}
                  date={order.approvedAt ? formatDate(order.approvedAt) : null}
                  placeholder={
                    order.status === 'Pending approval' ? (
                      <span className={tableStyles.faint}>Awaiting approval</span>
                    ) : (
                      '—'
                    )
                  }
                />
              </td>
              <td className={tableStyles.right}>
                <button
                  type="button"
                  className={`${styles.rowDelete} ${deleteGate.can ? '' : styles.rowDeleteLocked}`}
                  disabled={!deleteGate.can}
                  aria-disabled={!deleteGate.can || undefined}
                  aria-label={`Delete ${order.code}`}
                  {...(deleteGate.can ? {} : { title: deleteGate.hint })}
                  onClick={(event) => {
                    // The row opens the order; this button must not.
                    event.stopPropagation();
                    setDeleteNotice(null);
                    setConfirming(order);
                  }}
                >
                  Delete
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </DataTable>

      <Pagination
        page={page}
        limit={limit}
        total={total}
        noun="orders"
        onPage={setPage}
        onLimit={(next) => {
          setLimit(next);
          setPage(1);
        }}
      />

      <FootNote>
        Select an order to see every operation, thread position and the purchase summary. Only an
        admin can delete an order.
      </FootNote>
    </Screen>
  );
}
