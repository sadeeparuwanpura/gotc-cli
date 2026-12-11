import { useQuery } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { fetchThreadStock, WHOLE_SET } from '../../api/endpoints';
import { queryKeys } from '../../api/queryKeys';
import { Sheet, SheetDesk, SheetFooter, sheetStyles } from '../../components/Sheet/Sheet';
import { formatDate, formatDateUpper, formatNumber } from '../../lib/format';

function cones(value: number): string {
  return formatNumber(value, Number.isInteger(value) ? 0 : 2);
}

/**
 * CR-GOTC-02 R2 — the thread stock data sheet: every thread bought, how many cones, and how
 * many were left at the end of production, with the orders behind each line. Prints the
 * register exactly as the screen currently searches it.
 */
export function ThreadStockPrint(): JSX.Element {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const search = params.get('q') ?? '';

  const stock = useQuery({
    queryKey: queryKeys.threadStock(1, search, WHOLE_SET.limit),
    queryFn: ({ signal }) => fetchThreadStock({ ...WHOLE_SET, q: search }, signal)
  });

  const rows = stock.data?.items ?? [];
  const totals = stock.data?.totals;
  const today = new Date().toISOString();

  return (
    <SheetDesk
      label={`Thread stock data sheet · A4 landscape · ${rows.length} threads${search ? ` · search "${search}"` : ''}`}
      backLabel="Back to thread stock"
      onBack={() => navigate('/thread-stock')}
    >
      <Sheet>
        <div className={sheetStyles.head}>
          <div>
            <div className={sheetStyles.title}>THREAD STOCK — ORDERED AND AVAILABLE</div>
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

        <SheetFooter
          parts={['THREAD STOCK DATA SHEET', `GENERATED ${formatDateUpper(today)}`, 'PAGE 1 OF 1']}
        />
      </Sheet>
    </SheetDesk>
  );
}
