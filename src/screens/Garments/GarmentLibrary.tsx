import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { deleteGarment, fetchGarments } from '../../api/endpoints';
import { queryKeys } from '../../api/queryKeys';
import type { GarmentListItem } from '../../api/types';
import { useDeleteGate, usePermission } from '../../auth/usePermission';
import { Button } from '../../components/Button';
import { ConfirmDelete } from '../../components/ConfirmDelete';
import { DataTable, EmptyRow, SkeletonRows, tableStyles } from '../../components/DataTable';
import { MachineTokenRow } from '../../components/MachineToken';
import { ErrorNotice, Notice } from '../../components/Notice';
import { Num } from '../../components/Num';
import { DEFAULT_PAGE_SIZE, Pagination } from '../../components/Pagination';
import { FootNote, Screen, ScreenHeader } from '../../components/Screen';
import { GarmentStatusPill } from '../../components/StatusPill';
import { describeCascade } from '../../lib/format';
import { useRouteNotice } from '../../lib/notice';
import styles from './GarmentLibrary.module.css';

const COLUMNS = 11;

export function GarmentLibrary(): JSX.Element {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const notice = useRouteNotice();
  const info = usePermission('info');
  const deleteGate = useDeleteGate();

  /** CR-GOTC-02 R1 — the style waiting on the delete confirmation, and the outcome. */
  const [confirming, setConfirming] = useState<GarmentListItem | null>(null);
  const [deleteNotice, setDeleteNotice] = useState<{ variant: 'success' | 'warning'; message: string } | null>(
    null
  );

  const remove = useMutation({
    mutationFn: (garment: GarmentListItem) => deleteGarment(garment.id),
    onSuccess: (_result, garment) => {
      setConfirming(null);
      setDeleteNotice({
        variant: 'success',
        message: `${garment.styleNumber} deleted with ${describeCascade(garment.operationCount, garment.orderCount)}.`
      });
      // The style's orders went with it, so the register and the stock both change.
      void queryClient.invalidateQueries({ queryKey: queryKeys.allGarments });
      void queryClient.invalidateQueries({ queryKey: queryKeys.allOrders });
      void queryClient.invalidateQueries({ queryKey: queryKeys.allThreadStock });
    },
    onError: (caught: unknown) => {
      setConfirming(null);
      setDeleteNotice({
        variant: 'warning',
        message: caught instanceof ApiError ? caught.message : 'The garment could not be deleted.'
      });
    }
  });

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState<number>(DEFAULT_PAGE_SIZE);
  const [search, setSearch] = useState('');

  const garments = useQuery({
    queryKey: queryKeys.garments(page, search, limit),
    queryFn: ({ signal }) => fetchGarments({ page, limit, q: search }, signal),
    // Paging and searching change the key; keep the rows rather than flashing skeletons.
    placeholderData: keepPreviousData
  });

  const rows = garments.data?.items ?? [];
  const total = garments.data?.total ?? 0;
  const showSkeleton = garments.isLoading && garments.data === undefined;

  /** Any filter change starts again at page one. */
  function refilter(next: string): void {
    setSearch(next);
    setPage(1);
  }

  return (
    <Screen>
      <ScreenHeader
        title="Garments"
        subline={
          showSkeleton ? (
            ' '
          ) : (
            <>
              <Num value={total} /> styles · <Num value={garments.data?.operationTotal ?? 0} />{' '}
              operations on record
            </>
          )
        }
        actions={
          <Button variant="ink" onClick={() => navigate('/garments/new')} {...info.lock}>
            + New garment
          </Button>
        }
      />

      {notice ? <Notice variant={notice.variant}>{notice.message}</Notice> : null}
      {deleteNotice ? <Notice variant={deleteNotice.variant}>{deleteNotice.message}</Notice> : null}
      {confirming ? (
        <ConfirmDelete
          title={`Delete ${confirming.styleNumber} — ${confirming.name}?`}
          confirmLabel="Delete style"
          pending={remove.isPending}
          onConfirm={() => remove.mutate(confirming)}
          onCancel={() => setConfirming(null)}
        >
          This also deletes its {describeCascade(confirming.operationCount, confirming.orderCount)}
          {confirming.orderCount > 0
            ? ', whatever their status — ordered cones leave the thread stock register with them'
            : ''}
          . This cannot be undone.
        </ConfirmDelete>
      ) : null}
      <ErrorNotice error={garments.error} />

      <div className={styles.filterBar}>
        <input
          className={styles.searchInput}
          placeholder="Search style, garment or buyer"
          aria-label="Search style, garment or buyer"
          value={search}
          onChange={(event) => refilter(event.target.value)}
        />
      </div>

      <DataTable hoverRows clickRows rowHeight="library" attached>
        <thead>
          <tr>
            <th>Style</th>
            <th>Garment</th>
            <th>Buyer</th>
            <th>Season</th>
            <th className={tableStyles.right}>Order qty</th>
            <th className={tableStyles.right}>Ops</th>
            <th>Machines</th>
            <th className={tableStyles.right}>Cones</th>
            <th className={tableStyles.right}>Orders</th>
            <th>Status</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {showSkeleton ? <SkeletonRows rows={4} columns={COLUMNS} /> : null}

          {!showSkeleton && rows.length === 0 ? (
            <EmptyRow columns={COLUMNS}>
              {search ? 'No styles match this search.' : 'No styles on record yet.'}
            </EmptyRow>
          ) : null}

          {rows.map((garment) => (
            <tr key={garment.id} onClick={() => navigate(`/garments/${garment.id}`)}>
              <td className={`${tableStyles.mono} ${tableStyles.strong}`}>{garment.styleNumber}</td>
              <td>
                <span className={tableStyles.strong}>{garment.name}</span>{' '}
                <span className={tableStyles.soft}>· {garment.garmentType}</span>
              </td>
              <td>{garment.buyer}</td>
              <td>{garment.season}</td>
              <td className={`${tableStyles.right} ${tableStyles.mono}`}>
                <Num value={garment.orderQuantity} />
              </td>
              <td className={`${tableStyles.right} ${tableStyles.mono}`}>
                <Num value={garment.operationCount} />
              </td>
              <td>
                <MachineTokenRow machines={garment.machineTypesUsed} />
              </td>
              <td className={`${tableStyles.right} ${tableStyles.mono} ${tableStyles.strong}`}>
                <Num value={garment.totalCones} />
              </td>
              <td className={`${tableStyles.right} ${tableStyles.mono}`}>
                {garment.orderCount === 0 ? '—' : <Num value={garment.orderCount} />}
              </td>
              <td>
                <GarmentStatusPill status={garment.status} />
              </td>
              <td className={tableStyles.right}>
                <button
                  type="button"
                  className={`${styles.rowDelete} ${deleteGate.can ? '' : styles.rowDeleteLocked}`}
                  disabled={!deleteGate.can}
                  aria-disabled={!deleteGate.can || undefined}
                  aria-label={`Delete ${garment.styleNumber}`}
                  {...(deleteGate.can ? {} : { title: deleteGate.hint })}
                  onClick={(event) => {
                    // The row opens the style; this button must not.
                    event.stopPropagation();
                    setDeleteNotice(null);
                    setConfirming(garment);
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
        noun="styles"
        onPage={setPage}
        onLimit={(next) => {
          setLimit(next);
          setPage(1);
        }}
      />

      <FootNote>
        Select a style to open its detail view. Only an admin can delete a style; its operations and
        cone orders go with it.
      </FootNote>
    </Screen>
  );
}
