import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Fragment, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { fetchThreadStock } from '../../api/endpoints';
import { queryKeys } from '../../api/queryKeys';
import { Button } from '../../components/Button';
import { DataTable, EmptyRow, SkeletonRows, tableStyles } from '../../components/DataTable';
import { ErrorNotice } from '../../components/Notice';
import { Num } from '../../components/Num';
import { DEFAULT_PAGE_SIZE, Pagination } from '../../components/Pagination';
import { FootNote, Screen, ScreenHeader } from '../../components/Screen';
import { OrderStatusPill } from '../../components/StatusPill';
import { formatDate } from '../../lib/format';
import listStyles from '../../components/ListFilter.module.css';
import styles from './ThreadStock.module.css';

const COLUMNS = 10;

/** Counts can be fractional (2.5 cones left), so they show two places only when they need them. */
function conesDecimals(value: number): number {
  return Number.isInteger(value) ? 0 : 2;
}

/**
 * CR-GOTC-02 R2 — every thread the factory has bought on a cone order, and what was left on
 * the shelf when each run's production closed. Read only: it is derived from the order
 * snapshots, and the counts are entered on the order itself ("Production complete").
 */
export function ThreadStock(): JSX.Element {
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState<number>(DEFAULT_PAGE_SIZE);
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const stock = useQuery({
    queryKey: queryKeys.threadStock(page, search, limit),
    queryFn: ({ signal }) => fetchThreadStock({ page, limit, q: search }, signal),
    placeholderData: keepPreviousData
  });

  const rows = stock.data?.items ?? [];
  const total = stock.data?.total ?? 0;
  const totals = stock.data?.totals;
  const showSkeleton = stock.isLoading && stock.data === undefined;

  function toggle(key: string): void {
    const next = new Set(expanded);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setExpanded(next);
  }

  return (
    <Screen>
      <ScreenHeader
        title="Thread stock"
        subline="Every thread bought on a cone order, and what was left when production closed"
        actions={
          <Button onClick={() => navigate(`/thread-stock/print?q=${encodeURIComponent(search)}`)}>
            Print data sheet
          </Button>
        }
      />

      <ErrorNotice error={stock.error} />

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
        <input
          className={listStyles.searchInput}
          placeholder="Search thread, colour, order or style"
          aria-label="Search thread, colour, order or style"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(1);
          }}
        />
      </div>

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
                      <span className="mono">{row.ticket}</span> {row.brand}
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
                      {open ? '▲ orders' : '▼ orders'}
                    </button>
                  </td>
                </tr>
                {open ? (
                  <tr className={styles.historyRow}>
                    <td colSpan={COLUMNS}>
                      <table className={styles.history}>
                        <thead>
                          <tr>
                            <th>Order</th>
                            <th>Style</th>
                            <th>Status</th>
                            <th>Ordered</th>
                            <th className={styles.right}>Cones</th>
                            <th className={styles.right}>Left at end</th>
                            <th>Completed</th>
                          </tr>
                        </thead>
                        <tbody>
                          {row.orders.map((ref) => (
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
                              <td className={`${styles.right} mono`}>
                                {ref.remainingCones === null ? (
                                  <span className={tableStyles.faint}>in production</span>
                                ) : (
                                  <Num value={ref.remainingCones} decimals={conesDecimals(ref.remainingCones)} />
                                )}
                              </td>
                              <td className="mono">{ref.completedAt ? formatDate(ref.completedAt) : '—'}</td>
                            </tr>
                          ))}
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

      <Pagination
        page={page}
        limit={limit}
        total={total}
        noun="threads"
        onPage={setPage}
        onLimit={(next) => {
          setLimit(next);
          setPage(1);
        }}
      />

      <FootNote>
        An order joins this register when it is marked as ordered. When its production closes,
        open the order and choose Production complete to count the cones left — those become
        Available at end. Metres available counts each left-over cone as full, so it is an upper
        bound.
      </FootNote>
    </Screen>
  );
}
