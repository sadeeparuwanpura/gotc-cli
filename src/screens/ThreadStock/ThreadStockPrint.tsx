import { useQuery } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { fetchThreadStock, fetchThreadStockGroups, WHOLE_SET } from '../../api/endpoints';
import { queryKeys } from '../../api/queryKeys';
import type { ThreadStockGroupDTO, ThreadStockGrouping, ThreadStockLineDTO } from '../../api/types';
import { Sheet, SheetDesk, SheetFooter, sheetStyles } from '../../components/Sheet/Sheet';
import { formatDate, formatDateUpper, formatNumber } from '../../lib/format';
import { GROUP_HEADER, GROUP_NOUN, stockViewFrom } from './stockView';

function cones(value: number): string {
  return formatNumber(value, Number.isInteger(value) ? 0 : 2);
}

/** One line in a group's LINES cell, leaving out what the grouping already says. */
function lineText(by: ThreadStockGrouping, line: ThreadStockLineDTO): string {
  const thread = `${line.ticket} ${line.brand.toUpperCase()}`;
  const colour = by !== 'colour' && line.colour ? ` ${line.colour}` : '';
  const order = by !== 'order' ? ` ${line.code}` : '';
  const left = line.remainingCones === null ? 'running' : cones(line.remainingCones);
  return `${thread}${colour}${order} · ${cones(line.cones)} · ${left}`;
}

function groupName(by: ThreadStockGrouping, group: ThreadStockGroupDTO): string {
  if (by === 'colour') return group.label || '— NO COLOUR YET';
  return `${group.label} · ${group.detail}`;
}

/**
 * CR-GOTC-02 R2 — the thread stock data sheet: every thread bought, how many cones, and how
 * many were left at the end of production, with the orders behind each line. Prints the
 * register exactly as the screen currently searches it.
 *
 * CR-GOTC-05 — and exactly as it is grouped: `?view=colour|style|order` prints that tab, one
 * row per group with its lines; no view is the by-thread sheet it always was.
 */
export function ThreadStockPrint(): JSX.Element {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const search = params.get('q') ?? '';
  const view = stockViewFrom(params.get('view'));
  const byThread = view === 'thread';
  const by = view as ThreadStockGrouping;

  const stock = useQuery({
    queryKey: queryKeys.threadStock(1, search, WHOLE_SET.limit),
    queryFn: ({ signal }) => fetchThreadStock({ ...WHOLE_SET, q: search }, signal),
    enabled: byThread
  });
  const grouped = useQuery({
    queryKey: queryKeys.threadStockGroups(view, 1, search, WHOLE_SET.limit),
    queryFn: ({ signal }) => fetchThreadStockGroups(by, { ...WHOLE_SET, q: search }, signal),
    enabled: !byThread
  });

  const rows = stock.data?.items ?? [];
  const groups = grouped.data?.items ?? [];
  const totals = byThread ? stock.data?.totals : grouped.data?.totals;
  const today = new Date().toISOString();
  const counted = byThread ? `${rows.length} threads` : `${groups.length} ${GROUP_NOUN[by]}`;
  const heading = byThread ? 'THREAD STOCK' : `THREAD STOCK BY ${GROUP_HEADER[by].toUpperCase()}`;

  return (
    <SheetDesk
      label={`Thread stock data sheet · A4 landscape · ${counted}${search ? ` · search "${search}"` : ''}`}
      backLabel="Back to thread stock"
      onBack={() => navigate(byThread ? '/thread-stock' : `/thread-stock?view=${view}`)}
    >
      <Sheet>
        <div className={sheetStyles.head}>
          <div>
            <div className={sheetStyles.title}>{heading} — ORDERED AND AVAILABLE</div>
            <div className={sheetStyles.subtitle}>
              {search ? `Search "${search}"` : 'Every thread bought on a cone order'} · available
              cones were counted when each order's production closed
            </div>
          </div>
          <div className={sheetStyles.headRight}>
            <div className={sheetStyles.headMono}>
              {cones(totals?.conesOrdered ?? 0)} CONES ORDERED · {cones(totals?.conesAvailable ?? 0)}{' '}
              AVAILABLE
            </div>
            <div className={sheetStyles.stamp}>{formatDateUpper(today)}</div>
          </div>
        </div>

        {byThread ? (
          <table className={`${sheetStyles.table} ${sheetStyles.dense}`}>
            <thead>
              <tr>
                <th>THREAD</th>
                <th>TICKET</th>
                <th>COMPOSITION</th>
                <th>COLOUR</th>
                <th className={sheetStyles.right}>ORDERED</th>
                <th className={sheetStyles.right}>IN PRODUCTION</th>
                <th className={sheetStyles.right}>USED</th>
                <th className={sheetStyles.right}>AVAILABLE</th>
                <th className={sheetStyles.right}>≈ METRES</th>
                <th>ORDERS (CONES · LEFT)</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key}>
                  <td className={sheetStyles.strong}>{row.brand.toUpperCase()}</td>
                  <td className={sheetStyles.mono}>{row.ticket}</td>
                  <td>{row.composition}</td>
                  <td className={sheetStyles.mono}>{row.colour || '—'}</td>
                  <td className={`${sheetStyles.right} ${sheetStyles.mono}`}>{cones(row.conesOrdered)}</td>
                  <td className={`${sheetStyles.right} ${sheetStyles.mono}`}>
                    {cones(row.conesInProduction)}
                  </td>
                  <td className={`${sheetStyles.right} ${sheetStyles.mono}`}>{cones(row.conesUsed)}</td>
                  <td className={`${sheetStyles.right} ${sheetStyles.mono} ${sheetStyles.strong}`}>
                    {cones(row.conesAvailable)}
                  </td>
                  <td className={`${sheetStyles.right} ${sheetStyles.mono}`}>
                    {formatNumber(row.metresAvailable)}
                  </td>
                  <td className={sheetStyles.mono}>
                    {row.orders
                      .map(
                        (ref) =>
                          `${ref.code} ${formatDate(ref.orderedAt)} · ${cones(ref.cones)} · ${
                            ref.remainingCones === null ? 'running' : cones(ref.remainingCones)
                          }`
                      )
                      .join(' / ')}
                  </td>
                </tr>
              ))}
              <tr className={sheetStyles.totalRow}>
                <td colSpan={4}>TOTAL · {totals?.threads ?? 0} THREADS · {totals?.orders ?? 0} ORDERS</td>
                <td className={`${sheetStyles.right} ${sheetStyles.mono}`}>{cones(totals?.conesOrdered ?? 0)}</td>
                <td className={`${sheetStyles.right} ${sheetStyles.mono}`}>
                  {cones(totals?.conesInProduction ?? 0)}
                </td>
                <td className={`${sheetStyles.right} ${sheetStyles.mono}`}>{cones(totals?.conesUsed ?? 0)}</td>
                <td className={`${sheetStyles.right} ${sheetStyles.mono}`}>
                  {cones(totals?.conesAvailable ?? 0)}
                </td>
                <td colSpan={2} />
              </tr>
            </tbody>
          </table>
        ) : (
          <table className={`${sheetStyles.table} ${sheetStyles.dense}`}>
            <thead>
              <tr>
                <th>{GROUP_HEADER[by].toUpperCase()}</th>
                <th className={sheetStyles.right}>THREADS</th>
                <th>{by === 'order' ? 'STATUS' : 'ORDERS'}</th>
                <th className={sheetStyles.right}>ORDERED</th>
                <th className={sheetStyles.right}>IN PRODUCTION</th>
                <th className={sheetStyles.right}>USED</th>
                <th className={sheetStyles.right}>AVAILABLE</th>
                <th className={sheetStyles.right}>≈ METRES</th>
                <th>LINES (CONES · LEFT)</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((group) => (
                <tr key={group.key}>
                  <td className={sheetStyles.strong}>{groupName(by, group)}</td>
                  <td className={`${sheetStyles.right} ${sheetStyles.mono}`}>{group.threadCount}</td>
                  <td className={by === 'order' ? sheetStyles.strong : sheetStyles.mono}>
                    {by === 'order' ? (group.status ?? '—').toUpperCase() : group.orderCount}
                  </td>
                  <td className={`${sheetStyles.right} ${sheetStyles.mono}`}>{cones(group.conesOrdered)}</td>
                  <td className={`${sheetStyles.right} ${sheetStyles.mono}`}>
                    {cones(group.conesInProduction)}
                  </td>
                  <td className={`${sheetStyles.right} ${sheetStyles.mono}`}>{cones(group.conesUsed)}</td>
                  <td className={`${sheetStyles.right} ${sheetStyles.mono} ${sheetStyles.strong}`}>
                    {cones(group.conesAvailable)}
                  </td>
                  <td className={`${sheetStyles.right} ${sheetStyles.mono}`}>
                    {formatNumber(group.metresAvailable)}
                  </td>
                  <td className={sheetStyles.mono}>{group.lines.map((line) => lineText(by, line)).join(' / ')}</td>
                </tr>
              ))}
              <tr className={sheetStyles.totalRow}>
                <td colSpan={3}>
                  TOTAL · {groups.length} {GROUP_NOUN[by].toUpperCase()} · {totals?.threads ?? 0} THREADS
                  {/* By order, the groups already are the orders. */}
                  {by === 'order' ? '' : ` · ${totals?.orders ?? 0} ORDERS`}
                </td>
                <td className={`${sheetStyles.right} ${sheetStyles.mono}`}>{cones(totals?.conesOrdered ?? 0)}</td>
                <td className={`${sheetStyles.right} ${sheetStyles.mono}`}>
                  {cones(totals?.conesInProduction ?? 0)}
                </td>
                <td className={`${sheetStyles.right} ${sheetStyles.mono}`}>{cones(totals?.conesUsed ?? 0)}</td>
                <td className={`${sheetStyles.right} ${sheetStyles.mono}`}>
                  {cones(totals?.conesAvailable ?? 0)}
                </td>
                <td colSpan={2} />
              </tr>
            </tbody>
          </table>
        )}

        <SheetFooter
          parts={[
            byThread ? 'THREAD STOCK DATA SHEET' : `THREAD STOCK DATA SHEET · BY ${GROUP_HEADER[by].toUpperCase()}`,
            `GENERATED ${formatDateUpper(today)}`,
            'PAGE 1 OF 1'
          ]}
        />
      </Sheet>
    </SheetDesk>
  );
}
