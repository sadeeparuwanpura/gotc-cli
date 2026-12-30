import { Fragment, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { PermissionGate } from '../../auth/usePermission';
import { DataTable, EmptyRow, SkeletonRows, tableStyles } from '../../components/DataTable';
import { Num } from '../../components/Num';
import { OrderStatusPill } from '../../components/StatusPill';
import { formatDate } from '../../lib/format';
import type { ThreadStockGroupDTO, ThreadStockGrouping, ThreadStockLineDTO } from '../../api/types';
import { conesDecimals, CountAction, CountError, CountFigures, type LineCount } from './LineCount';
import { GROUP_HEADER, GROUP_NOUN } from './stockView';
import styles from './ThreadStock.module.css';

const COLUMNS = 10;

interface StockGroupsProps {
  by: ThreadStockGrouping;
  groups: ThreadStockGroupDTO[];
  showSkeleton: boolean;
  searching: boolean;
  count: LineCount;
  gate: PermissionGate;
}

function countIdOf(by: ThreadStockGrouping, group: ThreadStockGroupDTO, line: ThreadStockLineDTO): string {
  return `${by}:${group.key}::${line.orderId}::${line.key}`;
}

/**
 * CR-GOTC-05 — the By colour, By style and By order tabs: the register's order lines grouped
 * another way, every figure from `GET /thread-stock/groups`. A group opens onto its lines, and
 * each line counts exactly as it does on the By thread tab. The column a grouping makes
 * redundant is left out of its lines — a colour's lines do not repeat the colour.
 */
export function StockGroups({ by, groups, showSkeleton, searching, count, gate }: StockGroupsProps): JSX.Element {
  const navigate = useNavigate();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  function toggle(key: string): void {
    const next = new Set(expanded);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setExpanded(next);
  }

  const showColour = by !== 'colour';
  const showOrder = by !== 'order';
  const showStyle = by === 'colour';

  return (
    <DataTable hoverRows attached>
      <thead>
        <tr>
          <th>{GROUP_HEADER[by]}</th>
          <th className={tableStyles.right}>Threads</th>
          {by === 'order' ? <th>Status</th> : <th className={tableStyles.right}>Orders</th>}
          <th className={tableStyles.right}>Cones ordered</th>
          <th className={tableStyles.right}>In production</th>
          <th className={tableStyles.right}>Used</th>
          <th className={tableStyles.right}>Available at end</th>
          <th className={tableStyles.right}>≈ Metres available</th>
          <th>{by === 'order' ? 'Ordered' : 'Last ordered'}</th>
          <th />
        </tr>
      </thead>
      <tbody>
        {showSkeleton ? <SkeletonRows rows={4} columns={COLUMNS} /> : null}

        {!showSkeleton && groups.length === 0 ? (
          <EmptyRow columns={COLUMNS}>
            {searching
              ? `No ${GROUP_NOUN[by]} match this search.`
              : 'No thread has been bought yet. An order joins this register once it is marked as ordered.'}
          </EmptyRow>
        ) : null}

        {groups.map((group) => {
          const open = expanded.has(group.key);
          return (
            <Fragment key={group.key}>
              <tr>
                <td>
                  {by === 'colour' ? (
                    group.label ? (
                      <span className={`${tableStyles.mono} ${tableStyles.strong}`}>{group.label}</span>
                    ) : (
                      <span className={tableStyles.soft}>— no colour yet</span>
                    )
                  ) : (
                    <>
                      <button
                        type="button"
                        className={styles.orderLink}
                        onClick={() => navigate(by === 'style' ? `/garments/${group.key}` : `/orders/${group.key}`)}
                      >
                        {group.label}
                      </button>{' '}
                      <span className={tableStyles.soft}>· {group.detail}</span>
                    </>
                  )}
                </td>
                <td className={`${tableStyles.right} ${tableStyles.mono}`}>
                  <Num value={group.threadCount} />
                </td>
                {by === 'order' ? (
                  <td>{group.status ? <OrderStatusPill status={group.status} /> : '—'}</td>
                ) : (
                  <td className={`${tableStyles.right} ${tableStyles.mono}`}>
                    <Num value={group.orderCount} />
                  </td>
                )}
                <td className={`${tableStyles.right} ${tableStyles.mono} ${tableStyles.strong}`}>
                  <Num value={group.conesOrdered} decimals={conesDecimals(group.conesOrdered)} />
                </td>
                <td className={`${tableStyles.right} ${tableStyles.mono}`}>
                  <Num value={group.conesInProduction} decimals={conesDecimals(group.conesInProduction)} />
                </td>
                <td className={`${tableStyles.right} ${tableStyles.mono}`}>
                  <Num value={group.conesUsed} decimals={conesDecimals(group.conesUsed)} />
                </td>
                <td className={`${tableStyles.right} ${tableStyles.mono} ${tableStyles.strong} ${styles.available}`}>
                  <Num value={group.conesAvailable} decimals={conesDecimals(group.conesAvailable)} />
                </td>
                <td className={`${tableStyles.right} ${tableStyles.mono}`}>
                  <Num value={group.metresAvailable} />
                </td>
                <td className={tableStyles.mono}>{formatDate(group.lastOrderedAt)}</td>
                <td className={tableStyles.right}>
                  <button
                    type="button"
                    className={styles.toggle}
                    aria-expanded={open}
                    onClick={() => toggle(group.key)}
                  >
                    {open ? '▲ close' : group.conesInProduction > 0 ? '▼ count used / left' : '▼ lines'}
                  </button>
                </td>
              </tr>

              {open ? (
                <tr className={styles.historyRow}>
                  <td colSpan={COLUMNS}>
                    <CountError count={count} idPrefix={`${by}:${group.key}::`} />
                    <table className={styles.history}>
                      <thead>
                        <tr>
                          <th>Thread</th>
                          {showColour ? <th>Colour</th> : null}
                          {showOrder ? <th>Order</th> : null}
                          {showStyle ? <th>Style</th> : null}
                          {showOrder ? <th>Status</th> : null}
                          {showOrder ? <th>Ordered</th> : null}
                          <th className={styles.right}>Cones</th>
                          <th className={styles.right}>Used</th>
                          <th className={styles.right}>Left at end</th>
                          <th />
                        </tr>
                      </thead>
                      <tbody>
                        {group.lines.map((line) => {
                          const id = countIdOf(by, group, line);
                          return (
                            <tr key={`${line.orderId}-${line.key}`}>
                              <td>
                                <span className={tableStyles.strong}>
                                  {line.brand} <span className="mono">{line.ticket}</span>
                                </span>{' '}
                                <span className={tableStyles.soft}>· {line.composition}</span>
                              </td>
                              {showColour ? <td className="mono">{line.colour || '—'}</td> : null}
                              {showOrder ? (
                                <td>
                                  <button
                                    type="button"
                                    className={styles.orderLink}
                                    onClick={() => navigate(`/orders/${line.orderId}`)}
                                  >
                                    {line.code}
                                  </button>
                                </td>
                              ) : null}
                              {showStyle ? (
                                <td>
                                  <span className="mono">{line.styleNumber}</span>{' '}
                                  <span className={tableStyles.soft}>· {line.garmentName}</span>
                                </td>
                              ) : null}
                              {showOrder ? (
                                <td>
                                  <OrderStatusPill status={line.status} />
                                </td>
                              ) : null}
                              {showOrder ? <td className="mono">{formatDate(line.orderedAt)}</td> : null}
                              <td className={`${styles.right} mono`}>
                                <Num value={line.cones} />
                              </td>
                              <CountFigures id={id} line={line} count={count} />
                              <CountAction id={id} line={line} count={count} gate={gate} />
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
  );
}
