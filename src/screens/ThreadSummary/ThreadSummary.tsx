import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { Fragment, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { downloadThreadSummary, fetchThreadSummary } from '../../api/endpoints';
import { queryKeys } from '../../api/queryKeys';
import type { ThreadSummaryItem } from '../../api/types';
import { Button } from '../../components/Button';
import { Chips, DataTable, EmptyRow, SkeletonRows, tableStyles } from '../../components/DataTable';
import { ErrorNotice, Notice } from '../../components/Notice';
import { Num } from '../../components/Num';
import { DEFAULT_PAGE_SIZE, Pagination } from '../../components/Pagination';
import { FootNote, Screen, ScreenHeader } from '../../components/Screen';
import { bodyPartRows } from '../../lib/bodyParts';
import { plural, threadName } from '../../lib/format';
import listStyles from '../../components/ListFilter.module.css';
import styles from './ThreadSummary.module.css';

const COLUMNS = 8;

/** What a style's list cannot show yet, so a short list is never taken for a finished one. */
function gapsOf(item: ThreadSummaryItem): string[] {
  const gaps: string[] = [];
  if (item.incompleteOperationCount > 0) {
    gaps.push(
      `${plural(item.incompleteOperationCount, 'operation')} still missing a machine type, a thread or a colour — this list may grow.`
    );
  }
  if (item.operationsWithoutSeamLength > 0) {
    gaps.push(`${plural(item.operationsWithoutSeamLength, 'operation')} with no seam length — counted as 0 metres.`);
  }
  if (item.operationsWithoutBodyPart > 0) {
    gaps.push(`${plural(item.operationsWithoutBodyPart, 'operation')} with no body part — shown as —.`);
  }
  return gaps;
}

/** The factory's own format: BODY PART | THREAD | TICKET | TEX | COMPOSITION | COLOUR | TOTAL METRES | CONES. */
function BodyPartTable({ item }: { item: ThreadSummaryItem }): JSX.Element {
  return (
    <table className={styles.parts}>
      <thead>
        <tr>
          <th>Body part</th>
          <th>Thread</th>
          <th>Ticket</th>
          <th>Tex</th>
          <th>Composition</th>
          <th>Colour</th>
          <th className={styles.right}>Total metres</th>
          <th className={styles.right}>Cones</th>
        </tr>
      </thead>
      <tbody>
        {bodyPartRows(item).map((row) => (
          <tr key={`${row.line.key}|${row.bodyPart}`}>
            <td data-label="Body part" className={tableStyles.strong}>
              {row.bodyPart || '—'}
            </td>
            <td data-label="Thread" className={tableStyles.strong}>
              {row.line.brand}
            </td>
            <td data-label="Ticket" className="mono">
              {row.line.ticket}
            </td>
            <td data-label="Tex" className="mono">
              {row.line.tex ?? '—'}
            </td>
            <td data-label="Composition">{row.line.composition}</td>
            <td data-label="Colour" className="mono">
              {row.line.colour || '—'}
            </td>
            <td data-label="Total metres" className={`${styles.right} mono`}>
              <Num value={row.metres} />
            </td>
            {row.conesUnder === null ? (
              <td data-label="Cones" className={`${styles.right} ${styles.cones} mono`}>
                <Num value={row.line.cones} />
              </td>
            ) : (
              <td data-label="Cones" className={`${styles.right} ${tableStyles.soft}`}>
                with {row.conesUnder}
              </td>
            )}
          </tr>
        ))}
        <tr className={styles.total}>
          <td colSpan={6}>Total</td>
          <td data-label="Total metres" className={`${styles.right} mono`}>
            <Num value={item.totalMetres} />
          </td>
          <td data-label="Cones" className={`${styles.right} mono`}>
            <Num value={item.totalCones} />
          </td>
        </tr>
      </tbody>
    </table>
  );
}

/**
 * CR-GOTC-06 — the garment thread summary: every style with each thread variation it uses, so a
 * change can be sized up without opening the style. A style opens onto its threads by body part,
 * and downloads that table as an Excel sheet. Everything here is a read, so no permission.
 */
export function ThreadSummary(): JSX.Element {
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState<number>(DEFAULT_PAGE_SIZE);
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const summary = useQuery({
    queryKey: queryKeys.threadSummary(page, search, limit),
    queryFn: ({ signal }) => fetchThreadSummary({ page, limit, q: search }, signal),
    placeholderData: keepPreviousData
  });

  const download = useMutation({
    mutationFn: (item: ThreadSummaryItem) => downloadThreadSummary(item.garmentId)
  });
  const downloadError = download.error
    ? download.error instanceof ApiError
      ? download.error.message
      : 'The Excel sheet could not be downloaded.'
    : '';

  const rows = summary.data?.items ?? [];
  const total = summary.data?.total ?? 0;
  const showSkeleton = summary.isLoading && summary.data === undefined;

  function toggle(id: string): void {
    const next = new Set(expanded);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setExpanded(next);
  }

  return (
    <Screen>
      <ScreenHeader title="Garment thread summary" subline="Every thread each style uses, by body part" />

      <ErrorNotice error={summary.error} />
      {downloadError ? <Notice variant="warning">{downloadError}</Notice> : null}

      <div className={listStyles.filterBar}>
        <input
          className={listStyles.searchInput}
          placeholder="Search style, garment or buyer"
          aria-label="Search style, garment or buyer"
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
            <th>Style</th>
            <th>Garment</th>
            <th className={tableStyles.right}>Order qty</th>
            <th>Thread variations</th>
            <th className={tableStyles.right}>Body parts</th>
            <th className={tableStyles.right}>Total metres</th>
            <th className={tableStyles.right}>Cones</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {showSkeleton ? <SkeletonRows rows={4} columns={COLUMNS} /> : null}

          {!showSkeleton && !summary.error && rows.length === 0 ? (
            <EmptyRow columns={COLUMNS}>
              {search ? 'No styles match this search.' : 'No styles on record yet.'}
            </EmptyRow>
          ) : null}

          {rows.map((item) => {
            const open = expanded.has(item.garmentId);
            const gaps = gapsOf(item);
            return (
              <Fragment key={item.garmentId}>
                <tr>
                  <td data-label="Style">
                    <button
                      type="button"
                      className={styles.styleLink}
                      onClick={() => navigate(`/garments/${item.garmentId}`)}
                    >
                      {item.styleNumber}
                    </button>
                  </td>
                  <td data-label="Garment">
                    <span className={tableStyles.strong}>{item.garmentName}</span>{' '}
                    <span className={tableStyles.soft}>· {item.buyer}</span>
                  </td>
                  <td data-label="Order qty" className={`${tableStyles.right} ${tableStyles.mono}`}>
                    <Num value={item.orderQuantity} />
                  </td>
                  <td data-label="Thread variations">
                    <div className={styles.variations}>
                      {item.lines.length > 0 ? (
                        <Chips
                          items={item.lines.map(
                            (line) => `${threadName(line)} · ${line.colour || 'no colour'}`
                          )}
                        />
                      ) : (
                        <span className={tableStyles.soft}>No threads yet</span>
                      )}
                      {item.incompleteOperationCount > 0 ? (
                        <span className={styles.gap}>
                          {plural(item.incompleteOperationCount, 'operation')} incomplete
                        </span>
                      ) : null}
                    </div>
                  </td>
                  <td data-label="Body parts" className={`${tableStyles.right} ${tableStyles.mono}`}>
                    {item.bodyPartCount === 0 ? '—' : <Num value={item.bodyPartCount} />}
                  </td>
                  <td data-label="Total metres" className={`${tableStyles.right} ${tableStyles.mono}`}>
                    <Num value={item.totalMetres} />
                  </td>
                  <td
                    data-label="Cones"
                    className={`${tableStyles.right} ${tableStyles.mono} ${tableStyles.strong}`}
                  >
                    <Num value={item.totalCones} />
                  </td>
                  <td>
                    <div className={styles.actions}>
                      <button
                        type="button"
                        className={styles.toggle}
                        aria-expanded={open}
                        aria-label={`Threads of ${item.styleNumber} by body part`}
                        disabled={item.lines.length === 0}
                        onClick={() => toggle(item.garmentId)}
                      >
                        {open ? '▲ close' : '▼ by body part'}
                      </button>
                      <Button
                        variant="outline"
                        aria-label={`Download the thread summary of ${item.styleNumber} as Excel`}
                        disabled={download.isPending && download.variables?.garmentId === item.garmentId}
                        onClick={() => download.mutate(item)}
                      >
                        Excel
                      </Button>
                    </div>
                  </td>
                </tr>

                {open && item.lines.length > 0 ? (
                  <tr className={styles.partsRow}>
                    <td colSpan={COLUMNS}>
                      <div className={styles.panel}>
                        {gaps.length > 0 ? (
                          <ul className={styles.gaps}>
                            {gaps.map((gap) => (
                              <li key={gap}>{gap}</li>
                            ))}
                          </ul>
                        ) : null}
                        <BodyPartTable item={item} />
                      </div>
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
        noun="styles"
        onPage={setPage}
        onLimit={(next) => {
          setLimit(next);
          setPage(1);
        }}
      />

      <FootNote>
        Metres are for the style's order quantity with its wastage, and cones are the garment screen's
        cones to order. Body parts are in the order of the style's operation breakdown. A thread used
        on several of them shows its cones once, on its first row, because one cone sews all of them.
        The body part comes from the PLM sheet's headings, or from the Body part column on
        the style's operations.
      </FootNote>
    </Screen>
  );
}
