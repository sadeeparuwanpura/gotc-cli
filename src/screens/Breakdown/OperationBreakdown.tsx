import { useQuery } from '@tanstack/react-query';
import { Fragment } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { fetchCalculation, fetchGarment, fetchOperations } from '../../api/endpoints';
import { queryKeys } from '../../api/queryKeys';
import { Sheet, SheetDesk, SheetFooter, sheetStyles } from '../../components/Sheet/Sheet';
import { formatDateUpper, formatNumber, zeroPad } from '../../lib/format';
import type { OperationDTO } from '../../api/types';

/**
 * For sewing technicians on the floor. The three-column table still needs no thread data —
 * an unassigned position prints as "—" and an operation with no machine type contributes no
 * cells, so an incomplete garment prints as it always did.
 *
 * The MACHINE SETUP block below it does read the calculation, for the sample-room cones to
 * mount. That fetch is additional and must not block the sheet: while it is loading, or on a
 * server too old to send `machineSetup`, the block is simply omitted.
 */
export function OperationBreakdown(): JSX.Element {
  const { id = '' } = useParams();
  const navigate = useNavigate();

  const garment = useQuery({
    queryKey: queryKeys.garment(id),
    queryFn: ({ signal }) => fetchGarment(id, signal),
    enabled: id !== ''
  });
  const operations = useQuery({
    queryKey: queryKeys.operations(id),
    queryFn: ({ signal }) => fetchOperations(id, signal),
    enabled: id !== ''
  });
  const calculation = useQuery({
    queryKey: queryKeys.garmentCalculation(id),
    queryFn: ({ signal }) => fetchCalculation(id, {}, signal),
    enabled: id !== ''
  });

  if (!garment.data) {
    return <div />;
  }

  const record = garment.data;
  const rows = operations.data ?? [];
  const machineCount = new Set(
    rows.map((operation) => operation.machineTypeId).filter(Boolean)
  ).size;
  const today = new Date().toISOString();

  /**
   * One THREAD VARIETY column per position slot, the widest row deciding the count — the
   * same rule the cone order sheet follows, so the two documents line up.
   *
   * The sheet still does not *depend* on thread data: an unassigned position formats as "—"
   * and an operation with no machine type contributes no cells, so an incomplete garment
   * prints as it always did, with the columns simply empty.
   *
   * The fallback exists for the same reason `usageOf` does on the machine-types screen: a
   * deployed client can be newer than the server it talks to, and dereferencing a field the
   * API does not send yet takes the whole page down. Here it degrades to the three-column
   * sheet the spec originally described.
   */
  const cellsOf = (operation: OperationDTO): string[] => operation.threadCells ?? [];

  const maxCells = rows.reduce((widest, operation) => Math.max(widest, cellsOf(operation).length), 0);
  const varietyColumns = Array.from({ length: maxCells }, (_, index) => index);

  // Omitted while loading or on a server too old to send it — never blocks the sheet itself.
  const sampleRoomSetup = calculation.data?.machineSetup?.sampleRoom ?? null;

  return (
    <SheetDesk
      label={`Operation breakdown sheet · A4 landscape · ${record.styleNumber}`}
      backLabel="Back to garment"
      onBack={() => navigate(`/garments/${record.id}`)}
    >
      <Sheet>
        <div className={sheetStyles.head}>
          <div>
            <div className={sheetStyles.title}>
              {record.name.toUpperCase()} — OPERATION BREAKDOWN
            </div>
            <div className={sheetStyles.subtitle}>
              Style {record.styleNumber} · Buyer {record.buyer} · {record.garmentType}
            </div>
          </div>
          <div className={sheetStyles.headRight}>
            <div>For sewing technicians</div>
            <div className={sheetStyles.headMono}>
              {rows.length} operations · {machineCount} machine types
            </div>
          </div>
        </div>

        <table className={`${sheetStyles.table} ${sheetStyles.dense}`}>
          <thead>
            <tr>
              <th style={{ width: '44px' }}>#</th>
              <th>ACTION</th>
              <th style={{ width: '190px' }}>MACHINE TYPE</th>
              {varietyColumns.map((index) => (
                <th key={index} style={{ width: '190px' }}>
                  THREAD VARIETY
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((operation, rowIndex) => {
              // CR-GOTC-02 R3 — the PLM's section headings, above the first operation of each.
              const section = operation.section ?? '';
              const previous = rowIndex > 0 ? (rows[rowIndex - 1]?.section ?? '') : null;
              return (
                <Fragment key={operation.id}>
                  {section !== '' && section !== previous ? (
                    <tr className={sheetStyles.sectionRow}>
                      <td colSpan={3 + varietyColumns.length}>{section.toUpperCase()}</td>
                    </tr>
                  ) : null}
                  <tr>
                    <td className={`${sheetStyles.mono} ${sheetStyles.strong}`}>
                      {zeroPad(operation.sequence)}
                    </td>
                    <td>{operation.name}</td>
                    <td>{operation.machineTypeName ?? '—'}</td>
                    {varietyColumns.map((index) => (
                      <td key={index} className={sheetStyles.mono}>
                        {cellsOf(operation)[index] ?? ''}
                      </td>
                    ))}
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
        </table>

        {sampleRoomSetup ? (
          <div className={sheetStyles.summaryRule}>
            <div className={sheetStyles.summaryLabel}>MACHINE SETUP — CONES TO MOUNT</div>
            <table className={`${sheetStyles.table} ${sheetStyles.dense}`}>
              <thead>
                <tr>
                  <th>MACHINE</th>
                  <th>OPERATIONS</th>
                  <th style={{ width: '110px' }} className={sheetStyles.right}>
                    CONES
                  </th>
                </tr>
              </thead>
              <tbody>
                {sampleRoomSetup.groups.map((group, index) => (
                  <tr key={`${group.machineTypeId}-${group.operationSequences.join(',')}-${index}`}>
                    <td className={sheetStyles.strong}>{group.machineTypeName.toUpperCase()}</td>
                    <td className={sheetStyles.mono}>
                      {group.operationSequences.map((seq) => zeroPad(seq)).join(', ')}
                    </td>
                    <td className={`${sheetStyles.right} ${sheetStyles.mono}`}>
                      {formatNumber(group.cones)}
                    </td>
                  </tr>
                ))}
                <tr className={sheetStyles.totalRow}>
                  <td colSpan={2}>CONES TO ISSUE TO THE LINE</td>
                  <td className={`${sheetStyles.right} ${sheetStyles.mono}`}>
                    {formatNumber(sampleRoomSetup.totalCones)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        ) : null}

        <SheetFooter
          parts={[
            `${record.styleNumber} · OPERATION BREAKDOWN`,
            `GENERATED ${formatDateUpper(today)}`,
            'PAGE 1 OF 1'
          ]}
        />
      </Sheet>
    </SheetDesk>
  );
}
