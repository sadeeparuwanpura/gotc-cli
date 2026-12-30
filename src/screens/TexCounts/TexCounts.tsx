import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ApiError } from '../../api/client';
import {
  createTexCount,
  deleteTexCount,
  fetchTexCounts,
  updateTexCount,
  type TexCountInput
} from '../../api/endpoints';
import { queryKeys } from '../../api/queryKeys';
import { useDeleteGate, usePermission } from '../../auth/usePermission';
import { Button } from '../../components/Button';
import { ConfirmDelete } from '../../components/ConfirmDelete';
import { DataTable, EmptyRow, SkeletonRows, tableStyles } from '../../components/DataTable';
import { Field, FormPanel, fieldStyles } from '../../components/Field';
import { ErrorNotice, Notice } from '../../components/Notice';
import { Num } from '../../components/Num';
import { DEFAULT_PAGE_SIZE, Pagination } from '../../components/Pagination';
import { FootNote, Screen, ScreenHeader } from '../../components/Screen';
import type { TexCountDTO } from '../../api/types';
import listStyles from '../../components/ListFilter.module.css';
import styles from './TexCounts.module.css';

const COLUMNS = 4;

/** Tex is direct weight — grams per 1,000 m, so a higher Tex is a heavier thread. */
const TEX_MIN = 1;
const TEX_MAX = 1000;
const TEX_MESSAGE = `Tex must be a whole number between ${TEX_MIN} and ${TEX_MAX} — grams per 1,000 m of thread.`;

/** The Tex is held as text while typing so a half-typed value is not coerced to 0. */
interface Draft {
  texText: string;
  description: string;
}

const BLANK: Draft = { texText: '', description: '' };

function toDraft(texCount: TexCountDTO): Draft {
  return { texText: String(texCount.tex), description: texCount.description };
}

/**
 * CR-GOTC-03 R1 — the Tex counts tab. The factory's list of Tex sizes; each thread in the
 * thread library is set to one of them.
 */
export function TexCounts(): JSX.Element {
  const queryClient = useQueryClient();
  const master = usePermission('master');
  const deleteGate = useDeleteGate();

  const [confirming, setConfirming] = useState<TexCountDTO | null>(null);
  const [editing, setEditing] = useState<TexCountDTO | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState<number>(DEFAULT_PAGE_SIZE);
  const [search, setSearch] = useState('');

  const texCounts = useQuery({
    queryKey: queryKeys.texCounts(page, search, limit),
    queryFn: ({ signal }) => fetchTexCounts({ page, limit, q: search }, signal),
    placeholderData: keepPreviousData
  });

  /** A thread shows its Tex in the library and on every thread requirement that uses it. */
  function refresh(): void {
    void queryClient.invalidateQueries({ queryKey: queryKeys.allTexCounts });
    void queryClient.invalidateQueries({ queryKey: queryKeys.allThreads });
    void queryClient.invalidateQueries({ queryKey: queryKeys.allCalculations });
    // The thread summary prints each thread's Tex.
    void queryClient.invalidateQueries({ queryKey: queryKeys.allGarments });
  }

  function closeForm(): void {
    setDraft(null);
    setEditing(null);
    setError('');
  }

  const save = useMutation({
    mutationFn: (input: { id: string | null; body: TexCountInput }) =>
      input.id === null ? createTexCount(input.body) : updateTexCount(input.id, input.body),
    onSuccess: (texCount, variables) => {
      setNotice(
        variables.id === null ? `Tex ${texCount.tex} added to the list.` : `Tex ${texCount.tex} updated.`
      );
      closeForm();
      refresh();
    },
    onError: (caught: unknown) => {
      setError(caught instanceof ApiError ? caught.message : 'The Tex count could not be saved.');
    }
  });

  const remove = useMutation({
    mutationFn: (texCount: TexCountDTO) => deleteTexCount(texCount.id),
    onSuccess: (_result, texCount) => {
      setConfirming(null);
      setNotice(`Tex ${texCount.tex} removed from the list.`);
      refresh();
    },
    onError: (caught: unknown) => {
      // "Tex 27 is set on Epic 120. Change those threads first."
      setConfirming(null);
      setNotice(caught instanceof ApiError ? caught.message : 'The Tex count could not be removed.');
    }
  });

  function submit(): void {
    if (!draft) return;
    setError('');

    const tex = Number(draft.texText.trim());
    if (draft.texText.trim() === '' || !Number.isInteger(tex) || tex < TEX_MIN || tex > TEX_MAX) {
      setError(TEX_MESSAGE);
      return;
    }

    save.mutate({
      id: editing?.id ?? null,
      body: { tex, description: draft.description.trim() }
    });
  }

  const rows = texCounts.data?.items ?? [];
  const total = texCounts.data?.total ?? 0;
  const showSkeleton = texCounts.isLoading && texCounts.data === undefined;

  return (
    <Screen>
      <ScreenHeader
        title="Tex counts"
        subline="Tex is grams per 1,000 m of thread — a higher Tex is a heavier thread"
        actions={
          <Button
            variant="ink"
            onClick={() => {
              setEditing(null);
              setDraft(BLANK);
              setError('');
            }}
            {...master.lock}
          >
            + New Tex count
          </Button>
        }
      />

      {notice ? <Notice variant="warning">{notice}</Notice> : null}

      {draft ? (
        <FormPanel
          title={editing ? `Edit Tex count — Tex ${editing.tex}` : 'New Tex count'}
          error={error}
          actions={
            <>
              <Button variant="ink" onClick={submit} disabled={save.isPending}>
                {editing ? 'Save changes' : 'Create Tex count'}
              </Button>
              <Button onClick={closeForm}>Cancel</Button>
            </>
          }
        >
          <div className={styles.formGrid}>
            <Field label="Tex" htmlFor="tex-value" hint="Grams per 1,000 m">
              <input
                id="tex-value"
                className={`${fieldStyles.input} ${fieldStyles.mono} ${fieldStyles.right}`}
                inputMode="numeric"
                value={draft.texText}
                onChange={(event) => setDraft({ ...draft, texText: event.target.value })}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') submit();
                }}
              />
            </Field>
            <Field label="Description" htmlFor="tex-description" hint="Optional">
              <input
                id="tex-description"
                className={fieldStyles.input}
                maxLength={120}
                value={draft.description}
                onChange={(event) => setDraft({ ...draft, description: event.target.value })}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') submit();
                }}
              />
            </Field>
          </div>
        </FormPanel>
      ) : null}

      {confirming ? (
        <ConfirmDelete
          title={`Delete Tex ${confirming.tex} from the list?`}
          confirmLabel="Delete Tex count"
          pending={remove.isPending}
          onConfirm={() => remove.mutate(confirming)}
          onCancel={() => setConfirming(null)}
        >
          This cannot be undone. Cone orders that already list this size keep their own copy of it.
        </ConfirmDelete>
      ) : null}

      <ErrorNotice error={texCounts.error} />

      <div className={listStyles.filterBar}>
        <input
          className={listStyles.searchInput}
          placeholder="Search Tex or description"
          aria-label="Search Tex or description"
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
            <th className={tableStyles.right}>Tex</th>
            <th>Description</th>
            <th>Used on</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {showSkeleton ? <SkeletonRows rows={3} columns={COLUMNS} /> : null}

          {!showSkeleton && rows.length === 0 ? (
            <EmptyRow columns={COLUMNS}>
              {search ? 'No Tex counts match this search.' : 'No Tex counts in the list yet.'}
            </EmptyRow>
          ) : null}

          {rows.map((texCount) => {
            const inUse = texCount.usedOn.length > 0;
            const deleteHint = !deleteGate.can
              ? deleteGate.hint
              : inUse
                ? `Set on ${texCount.usedOn.length} thread(s)`
                : undefined;

            return (
              <tr key={texCount.id}>
                <td className={`${tableStyles.right} ${tableStyles.mono} ${tableStyles.strong}`}>
                  <Num value={texCount.tex} />
                </td>
                <td>{texCount.description || <span className={tableStyles.soft}>—</span>}</td>
                <td className={tableStyles.mono}>
                  {inUse ? texCount.usedOn.join(', ') : <span className={tableStyles.soft}>not used</span>}
                </td>
                <td>
                  <div className={styles.rowActions}>
                    <button
                      type="button"
                      className={styles.action}
                      disabled={!master.can}
                      aria-disabled={!master.can || undefined}
                      {...(master.can ? {} : { title: master.hint })}
                      onClick={() => {
                        setEditing(texCount);
                        setDraft(toDraft(texCount));
                        setError('');
                      }}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className={`${styles.action} ${inUse || !deleteGate.can ? styles.actionLocked : ''}`}
                      disabled={!deleteGate.can || inUse}
                      aria-disabled={!deleteGate.can || inUse || undefined}
                      {...(deleteHint ? { title: deleteHint } : {})}
                      onClick={() => setConfirming(texCount)}
                    >
                      Delete
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </DataTable>

      <Pagination
        page={page}
        limit={limit}
        total={total}
        noun="Tex counts"
        onPage={setPage}
        onLimit={(next) => {
          setLimit(next);
          setPage(1);
        }}
      />

      <FootNote>
        {master.can ? '' : `${master.hint}. `}Set a thread’s Tex count in the thread library. Only an
        admin can delete a Tex count, and not while a thread is set to it.
      </FootNote>
    </Screen>
  );
}
