import { useQuery } from '@tanstack/react-query';
import { Fragment, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { fetchThreadStock, fetchThreadStockGroups } from '../../api/endpoints';
import { queryKeys } from '../../api/queryKeys';
import type { ThreadStockGrouping, ThreadStockOrderRef, ThreadStockRow } from '../../api/types';
import { usePermission } from '../../auth/usePermission';
import { Button } from '../../components/Button';
import { DataTable, EmptyRow, SkeletonRows, tableStyles } from '../../components/DataTable';
import { ErrorNotice, Notice } from '../../components/Notice';
import { Num } from '../../components/Num';
import { DEFAULT_PAGE_SIZE, Pagination } from '../../components/Pagination';
import { FootNote, Screen, ScreenHeader } from '../../components/Screen';
import { OrderStatusPill } from '../../components/StatusPill';
import { formatDate } from '../../lib/format';
import listStyles from '../../components/ListFilter.module.css';
import {
  conesDecimals,
  CountAction,
  CountError,
  CountFigures,
  useLineCount,
  type CountableLine
} from './LineCount';
import { StockGroups } from './StockGroups';
import { GROUP_NOUN, STOCK_TABS, stockViewFrom, type StockView } from './stockView';
import styles from './ThreadStock.module.css';

const COLUMNS = 10;

function countIdOf(row: ThreadStockRow, ref: ThreadStockOrderRef): string {
  return `thread:${row.key}::${ref.orderId}`;
}

function countable(row: ThreadStockRow, ref: ThreadStockOrderRef): CountableLine {
  return { ...ref, threadId: row.threadId, ticket: row.ticket, brand: row.brand, colour: row.colour };
}

/**
 * CR-GOTC-02 R2 — every thread the factory has bought on a cone order, and what was left on
 * the shelf when each run's production closed. The register itself is derived from the order
 * snapshots; the counts are entered here, one order line at a time, as cones used or cones
 * left — or for a whole order at once with "Production complete" on the order.
 *
 * CR-GOTC-05 — tabs read the same lines by thread, by colour, by style or by order. The tab
 * travels in the address (`?view=`), so Back and the printed data sheet keep it.
 */
export function ThreadStock(): JSX.Element {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const view = stockViewFrom(params.get('view'));
  const ordersGate = usePermission('orders');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState<number>(DEFAULT_PAGE_SIZE);
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState('');

  const count = useLineCount({ onStart: () => setNotice(''), onCounted: setNotice });

  const byThread = view === 'thread';

  const stock = useQuery({
    queryKey: queryKeys.threadStock(page, search, limit),
    queryFn: ({ signal }) => fetchThreadStock({ page, limit, q: search }, signal),
    placeholderData: (previous) => previous,
    enabled: byThread
  });

  const grouped = useQuery({
    queryKey: queryKeys.threadStockGroups(view, page, search, limit),
    queryFn: ({ signal }) =>
      fetchThreadStockGroups(view as ThreadStockGrouping, { page, limit, q: search }, signal),
    // Keep the last page while the next loads — but never show one grouping's rows under another's.
    placeholderData: (previous) => (previous?.by === view ? previous : undefined),
    enabled: !byThread
  });

  const active = byThread ? stock : grouped;
  const rows = stock.data?.items ?? [];
  const groups = grouped.data?.items ?? [];
  const total = active.data?.total ?? 0;
  const totals = active.data?.totals;
  const showSkeleton = active.isLoading && active.data === undefined;

  function changeView(next: StockView): void {
    setParams(next === 'thread' ? {} : { view: next }, { replace: true });
    setPage(1);
    count.cancel();
  }

  function toggle(key: string): void {
    const next = new Set(expanded);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setExpanded(next);
  }

  const printQuery = new URLSearchParams({ ...(byThread ? {} : { view }), q: search }).toString();

  return (
    <Screen>
      <ScreenHeader
        title="Thread stock"
        subline="Every thread bought on a cone order, and what was left when production closed"
        actions={<Button onClick={() => navigate(`/thread-stock/print?${printQuery}`)}>Print data sheet</Button>}
      />

      <ErrorNotice error={active.error} />
      {notice ? <Notice variant="success">{notice}</Notice> : null}

      <div className={styles.stats}>
        <div className={styles.stat}>
          <div className={styles.statLabel}>Cones ordered</div>
          <div className={styles.statValue}>
            <Num value={totals?.conesOrdered ?? 0} decimals={conesDecimals(totals?.conesOrdered ?? 0)} />
          </div>
          <div className={styles.statNote}>
            {totals ? `${totals.threads} threads · ${totals.orders} orders` : ' '}
          </div>
        </div>
        <div className={styles.stat}>
          <div className={styles.statLabel}>In production</div>
          <div className={styles.statValue}>
            <Num
              value={totals?.conesInProduction ?? 0}
              decimals={conesDecimals(totals?.conesInProduction ?? 0)}
            />
          </div>
          <div className={styles.statNote}>ordered, not yet counted</div>
        </div>
        <div className={styles.stat}>
          <div className={styles.statLabel}>Used</div>
          <div className={styles.statValue}>
            <Num value={totals?.conesUsed ?? 0} decimals={conesDecimals(totals?.conesUsed ?? 0)} />
          </div>
          <div className={styles.statNote}>on completed orders</div>
        </div>
        <div className={styles.stat}>
          <div className={styles.statLabel}>Available at end</div>
          <div className={`${styles.statValue} ${styles.available}`}>
            <Num
              value={totals?.conesAvailable ?? 0}
              decimals={conesDecimals(totals?.conesAvailable ?? 0)}
            />
          </div>
          <div className={styles.statNote}>left over, ready for future orders</div>
        </div>
      </div>

      <div className={listStyles.filterBar}>
        <div className={styles.tabs} role="group" aria-label="Group the thread stock">
          {STOCK_TABS.map((tab) => (
            <button
              key={tab.view}
              type="button"
              className={`${styles.tab} ${view === tab.view ? styles.tabActive : ''}`}
              aria-pressed={view === tab.view}
              onClick={() => changeView(tab.view)}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <input
          className={`${listStyles.searchInput} ${styles.search}`}
          placeholder="Search thread, colour, order or style"
          aria-label="Search thread, colour, order or style"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(1);
          }}
        />
      </div>

      {byThread ? (
        <DataTable hoverRows attached>
          <thead>
            <tr>
              <th>Thread</th>
              <th>Colour</th>
              <th className={tableStyles.right}>Orders</th>
              <th className={tableStyles.right}>Cones ordered</th>
              <th className={tableStyles.right}>In production</th>
              <th className={tableStyles.right}>Used</th>
              <th className={tableStyles.right}>Available at end</th>
              <th className={tableStyles.right}>≈ Metres available</th>
              <th>Last ordered</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {showSkeleton ? <SkeletonRows rows={4} columns={COLUMNS} /> : null}

            {!showSkeleton && rows.length === 0 ? (
              <EmptyRow columns={COLUMNS}>
                {search
                  ? 'No ordered threads match this search.'
                  : 'No thread has been bought yet. An order joins this register once it is marked as ordered.'}
              </EmptyRow>
            ) : null}

            {rows.map((row) => {
              const open = expanded.has(row.key);
              return (
                <Fragment key={row.key}>
                  <tr>
                    <td>
                      <span className={tableStyles.strong}>
                        {row.brand} <span className="mono">{row.ticket}</span>
                      </span>{' '}
                      <span className={tableStyles.soft}>· {row.composition}</span>
                    </td>
                    <td className={tableStyles.mono}>{row.colour || '—'}</td>
                    <td className={`${tableStyles.right} ${tableStyles.mono}`}>
                      <Num value={row.orderCount} />
                    </td>
                    <td className={`${tableStyles.right} ${tableStyles.mono} ${tableStyles.strong}`}>
                      <Num value={row.conesOrdered} decimals={conesDecimals(row.conesOrdered)} />
                    </td>
                    <td className={`${tableStyles.right} ${tableStyles.mono}`}>
                      <Num value={row.conesInProduction} decimals={conesDecimals(row.conesInProduction)} />
                    </td>
                    <td className={`${tableStyles.right} ${tableStyles.mono}`}>
                      <Num value={row.conesUsed} decimals={conesDecimals(row.conesUsed)} />
                    </td>
                    <td className={`${tableStyles.right} ${tableStyles.mono} ${tableStyles.strong} ${styles.available}`}>
                      <Num value={row.conesAvailable} decimals={conesDecimals(row.conesAvailable)} />
                    </td>
                    <td className={`${tableStyles.right} ${tableStyles.mono}`}>
                      <Num value={row.metresAvailable} />
                    </td>
                    <td className={tableStyles.mono}>{formatDate(row.lastOrderedAt)}</td>
                    <td className={tableStyles.right}>
                      <button
                        type="button"
                        className={styles.toggle}
                        aria-expanded={open}
                        onClick={() => toggle(row.key)}
                      >
                        {open ? '▲ close' : row.conesInProduction > 0 ? '▼ count used / left' : '▼ orders'}
                      </button>
                    </td>
                  </tr>
                  {open ? (
                    <tr className={styles.historyRow}>
                      <td colSpan={COLUMNS}>
                        <CountError count={count} idPrefix={`thread:${row.key}::`} />
                        <table className={styles.history}>
                          <thead>
                            <tr>
                              <th>Order</th>
                              <th>Style</th>
                              <th>Status</th>
                              <th>Ordered</th>
                              <th className={styles.right}>Cones</th>
                              <th className={styles.right}>Used</th>
                              <th className={styles.right}>Left at end</th>
                              <th>Completed</th>
                              <th />
                            </tr>
                          </thead>
                          <tbody>
                            {row.orders.map((ref) => {
                              const id = countIdOf(row, ref);
                              const line = countable(row, ref);
                              return (
                                <tr key={`${ref.orderId}-${row.key}`}>
                                  <td>
                                    <button
                                      type="button"
                                      className={styles.orderLink}
                                      onClick={() => navigate(`/orders/${ref.orderId}`)}
                                    >
                                      {ref.code}
                                    </button>
                                  </td>
                                  <td>
                                    <span className="mono">{ref.styleNumber}</span>{' '}
                                    <span className={tableStyles.soft}>· {ref.garmentName}</span>
                                  </td>
                                  <td>
                                    <OrderStatusPill status={ref.status} />
                                  </td>
                                  <td className="mono">{formatDate(ref.orderedAt)}</td>
                                  <td className={`${styles.right} mono`}>
                                    <Num value={ref.cones} />
                                  </td>
                                  <CountFigures id={id} line={line} count={count} />
                                  <td className="mono">{ref.completedAt ? formatDate(ref.completedAt) : '—'}</td>
                                  <CountAction id={id} line={line} count={count} gate={ordersGate} />
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </DataTable>
      ) : (
        // Keyed by grouping, so a colour's open panel does not stay open under another tab.
        <StockGroups
          key={view}
          by={view}
          groups={groups}
          showSkeleton={showSkeleton}
          searching={search !== ''}
          count={count}
          gate={ordersGate}
        />
      )}

      <Pagination
        page={page}
        limit={limit}
        total={total}
        noun={byThread ? 'threads' : GROUP_NOUN[view]}
        onPage={setPage}
        onLimit={(next) => {
          setLimit(next);
          setPage(1);
        }}
      />

      <FootNote>
        An order joins this register when it is marked as ordered. When its production closes,
        open a thread's orders and choose Count: enter the cones used or the cones left (the other
        follows from what was ordered). Once every thread on an order is counted, the order is
        Completed. Metres available counts each left-over cone as full, so it is an upper bound.
        The tabs read the same order lines by thread, colour, style or order, so every tab adds up
        to the same cones; a line can be counted from any of them.
      </FootNote>
    </Screen>
  );
}
