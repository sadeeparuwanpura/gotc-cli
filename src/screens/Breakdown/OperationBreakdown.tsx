import { useQuery } from '@tanstack/react-query';
import { Fragment } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { fetchCalculation, fetchGarment, fetchOperations } from '../../api/endpoints';
import { queryKeys } from '../../api/queryKeys';
import { SetupModeSwitch } from '../../components/SetupModeSwitch';
import { Sheet, SheetDesk, SheetFooter, sheetStyles } from '../../components/Sheet/Sheet';
import { formatDateUpper, formatNumber, zeroPad } from '../../lib/format';
import {
  GARMENT_SCREEN_MODE,
  SETUP_MODE_LABEL,
  SETUP_MODE_SLUG,
  setupModeFromSlug
} from '../../lib/setupMode';
import type { MachineSetupItem, OperationDTO } from '../../api/types';

/** `NEEDLE 2 × 160 GRAMAX WHITE` — what one position needs mounted, in the sheet's capitals. */
function mountText(item: MachineSetupItem): string {
  const colour = item.colour ? ` ${item.colour}` : '';
  return `${item.position.replace('_', ' ')} ${item.cones} × ${item.ticket} ${item.brand.toUpperCase()}${colour}`;
}

/**
 * For sewing technicians on the floor — CR-GOTC-04 R1 makes it for the sample room or the
 * production line (`?mode=sample-room` | `?mode=production-line`; anything else, including the
 * old address with no mode, is the sample room sheet it always was).
 *
 * The operations table still needs no thread data — an unassigned position prints as "—" and
 * an operation with no machine type contributes no cells, so an incomplete garment prints as it
 * always did. The production line adds each operation's MACHINES column.
 *
 * The MACHINES and MACHINE SETUP blocks below it read the calculation — the chosen mode's
 * allocation and cones to mount. That fetch is additional and must not block the sheet: while
 * it is loading, or on a server too old to send a figure, that block is simply omitted.
 */
export function OperationBreakdown(): JSX.Element {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const mode = setupModeFromSlug(searchParams.get('mode'));
  const productionLine = mode === 'PRODUCTION_LINE';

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
    // Same query as the garment screen's — the two share this cache entry.
    queryFn: ({ signal }) => fetchCalculation(id, { setupMode: GARMENT_SCREEN_MODE }, signal),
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
  const modeLabel = SETUP_MODE_LABEL[mode];
  const modeUpper = modeLabel.toUpperCase();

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
  const fixedColumns = productionLine ? 4 : 3;

  // Omitted while loading or on a server too old to send it — never blocks the sheet itself.
  const machineSetup = calculation.data?.machineSetup ?? null;
  const setup = machineSetup ? (productionLine ? machineSetup.productionLine : machineSetup.sampleRoom) : null;
  const allocation = setup?.allocation ?? null;
  const totalMachines = setup?.totalMachines ?? null;
  const operationName = new Map(rows.map((operation) => [operation.id, operation.name]));

  const threadMatching = (record.threadMatchingRequirements ?? '').trim();

  return (
    <SheetDesk
      label={`Operation breakdown sheet · ${modeLabel} · A4 landscape · ${record.styleNumber}`}
      backLabel="Back to garment"
      onBack={() => navigate(`/garments/${record.id}`)}
      extra={
        <SetupModeSwitch
          short
          mode={mode}
          onChange={(next) => setSearchParams({ mode: SETUP_MODE_SLUG[next] }, { replace: true })}
        />
      }
    >
      <Sheet>
        <div className={sheetStyles.head}>
          <div>
            <div className={sheetStyles.title}>
              {record.name.toUpperCase()} — OPERATION BREAKDOWN · {modeUpper}
            </div>
            <div className={sheetStyles.subtitle}>
              Style {record.styleNumber} · Buyer {record.buyer} · {record.garmentType}
            </div>
          </div>
          <div className={sheetStyles.headRight}>
            <div>For sewing technicians — {modeLabel.toLowerCase()}</div>
            <div className={sheetStyles.headMono}>
              {rows.length} operations · {machineCount} machine types
              {totalMachines !== null
                ? ` · ${formatNumber(totalMachines)} ${totalMachines === 1 ? 'machine' : 'machines'}${productionLine ? ' on the line' : ''}`
                : ''}
            </div>
          </div>
        </div>

        {/* CR-GOTC-04 R3 — where the garment screen has it: before the operations. */}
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
            {rows.map((operation, rowIndex) => {
              // CR-GOTC-02 R3 — the PLM's section headings, above the first operation of each.
              const section = operation.section ?? '';
              const previous = rowIndex > 0 ? (rows[rowIndex - 1]?.section ?? '') : null;
              return (
                <Fragment key={operation.id}>
                  {section !== '' && section !== previous ? (
                    <tr className={sheetStyles.sectionRow}>
                      <td colSpan={fixedColumns + varietyColumns.length}>{section.toUpperCase()}</td>
                    </tr>
                  ) : null}
                  <tr>
                    <td className={`${sheetStyles.mono} ${sheetStyles.strong}`}>
                      {zeroPad(operation.sequence)}
                    </td>
                    <td>{operation.name}</td>
                    <td>{operation.machineTypeName ?? '—'}</td>
                    {productionLine ? (
                      <td className={`${sheetStyles.right} ${sheetStyles.mono}`}>
                        {operation.machineTypeId ? formatNumber(operation.machines ?? 1) : '—'}
                      </td>
                    ) : null}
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

        {allocation && totalMachines !== null ? (
          <div className={sheetStyles.summaryRule}>
            <div className={sheetStyles.summaryLabel}>
              {productionLine ? 'MACHINES ON THE LINE' : 'MACHINES IN THE SAMPLE ROOM — ONE OF EACH TYPE'}
            </div>
            <table className={`${sheetStyles.table} ${sheetStyles.dense}`}>
              <thead>
                <tr>
                  <th>MACHINE TYPE</th>
                  <th style={{ width: '110px' }}>CODE</th>
                  <th>OPERATIONS</th>
                  <th style={{ width: '110px' }} className={sheetStyles.right}>
                    MACHINES
                  </th>
                </tr>
              </thead>
              <tbody>
                {allocation.length === 0 ? (
                  <tr>
                    <td colSpan={4}>No operation has a machine type yet.</td>
                  </tr>
                ) : null}
                {allocation.map((entry) => (
                  <tr key={entry.machineTypeId}>
                    <td className={sheetStyles.strong}>{entry.machineTypeName.toUpperCase()}</td>
                    <td className={sheetStyles.mono}>{entry.machineTypeCode}</td>
                    <td className={sheetStyles.mono}>
                      {entry.operationSequences.map((sequence) => zeroPad(sequence)).join(', ')}
                    </td>
                    <td className={`${sheetStyles.right} ${sheetStyles.mono}`}>{formatNumber(entry.machines)}</td>
                  </tr>
                ))}
                <tr className={sheetStyles.totalRow}>
                  <td colSpan={3}>{productionLine ? 'MACHINES ON THE LINE' : 'MACHINES IN THE SAMPLE ROOM'}</td>
                  <td className={`${sheetStyles.right} ${sheetStyles.mono}`}>{formatNumber(totalMachines)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        ) : null}

        {setup ? (
          <div className={sheetStyles.summaryRule}>
            <div className={sheetStyles.summaryLabel}>MACHINE SETUP — CONES TO MOUNT</div>
            <table className={`${sheetStyles.table} ${sheetStyles.dense}`}>
              <thead>
                {productionLine ? (
                  <tr>
                    <th style={{ width: '44px' }}>#</th>
                    <th>ACTION</th>
                    <th style={{ width: '190px' }}>MACHINE</th>
                    <th style={{ width: '80px' }} className={sheetStyles.right}>
                      MACHINES
                    </th>
                    <th>CONES TO MOUNT, PER MACHINE</th>
                    <th style={{ width: '90px' }} className={sheetStyles.right}>
                      CONES
                    </th>
                  </tr>
                ) : (
                  <tr>
                    <th style={{ width: '220px' }}>MACHINE</th>
                    <th style={{ width: '130px' }}>OPERATIONS</th>
                    <th>CONES TO MOUNT</th>
                    <th style={{ width: '90px' }} className={sheetStyles.right}>
                      CONES
                    </th>
                  </tr>
                )}
              </thead>
              <tbody>
                {setup.groups.length === 0 ? (
                  <tr>
                    <td colSpan={productionLine ? 6 : 4}>
                      Nothing to mount yet — pick machine types, threads and seam lengths.
                    </td>
                  </tr>
                ) : null}
                {setup.groups.map((group, index) =>
                  productionLine ? (
                    <tr key={group.operationId ?? `${group.operationSequences.join(',')}-${index}`}>
                      <td className={`${sheetStyles.mono} ${sheetStyles.strong}`}>
                        {zeroPad(group.operationSequences[0] ?? 0)}
                      </td>
                      <td>{group.operationId ? operationName.get(group.operationId) ?? '—' : '—'}</td>
                      <td className={sheetStyles.strong}>{group.machineTypeName.toUpperCase()}</td>
                      <td className={`${sheetStyles.right} ${sheetStyles.mono}`}>{formatNumber(group.machines)}</td>
                      <td className={sheetStyles.mono}>{group.items.map(mountText).join(' · ')}</td>
                      <td className={`${sheetStyles.right} ${sheetStyles.mono}`}>{formatNumber(group.cones)}</td>
                    </tr>
                  ) : (
                    <tr key={`${group.machineTypeId}-${group.operationSequences.join(',')}-${index}`}>
                      <td className={sheetStyles.strong}>
                        {group.machineTypeName.toUpperCase()}
                        {group.rethread ? ' · RE-THREAD' : ''}
                      </td>
                      <td className={sheetStyles.mono}>
                        {group.operationSequences.map((sequence) => zeroPad(sequence)).join(', ')}
                      </td>
                      <td className={sheetStyles.mono}>
                        {group.items.length > 0 ? group.items.map(mountText).join(' · ') : 'NOTHING NEW'}
                      </td>
                      <td className={`${sheetStyles.right} ${sheetStyles.mono}`}>{formatNumber(group.cones)}</td>
                    </tr>
                  )
                )}
                <tr className={sheetStyles.totalRow}>
                  <td colSpan={productionLine ? 4 : 2}>
                    {productionLine ? 'CONES TO ISSUE TO THE LINE' : 'CONES TO ISSUE TO THE SAMPLE ROOM'}
                  </td>
                  <td className={sheetStyles.mono}>
                    {setup.lines
                      .map(
                        (line) =>
                          `${line.cones} × ${line.ticket} ${line.brand.toUpperCase()}${line.colour ? ` ${line.colour}` : ''}`
                      )
                      .join(' · ')}
                  </td>
                  <td className={`${sheetStyles.right} ${sheetStyles.mono}`}>
                    {formatNumber(setup.totalCones)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        ) : null}

        <SheetFooter
          parts={[
            `${record.styleNumber} · OPERATION BREAKDOWN · ${modeUpper}`,
            `GENERATED ${formatDateUpper(today)}`,
            'PAGE 1 OF 1'
          ]}
        />
      </Sheet>
    </SheetDesk>
  );
}
