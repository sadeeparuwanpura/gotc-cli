import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ApiError } from '../../api/client';
import {
  createThread,
  deleteThread,
  fetchTexCounts,
  fetchThreads,
  updateThread,
  WHOLE_SET,
  type ThreadInput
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
import type { ThreadDTO } from '../../api/types';
import listStyles from '../../components/ListFilter.module.css';
import styles from './ThreadLibrary.module.css';

const COLUMNS = 8;

/** Ticket is inverse weight — a higher ticket is a finer thread. */
const TICKET_MIN = 8;
const TICKET_MAX = 400;
const TICKET_MESSAGE = `Ticket must be between ${TICKET_MIN} and ${TICKET_MAX}. Higher ticket means finer thread.`;

/** Numbers are held as text while typing so a half-typed value is not coerced to 0. */
interface Draft {
  brand: string;
  ticketText: string;
  composition: string;
  coneYieldText: string;
  unitPriceText: string;
  /** CR-GOTC-03 R1 — a Tex count id from the Tex counts tab; `''` = not set. */
  texCountId: string;
}

const BLANK: Draft = {
  brand: '',
  ticketText: '',
  composition: '',
  coneYieldText: '5000',
  unitPriceText: '',
  texCountId: ''
};

function toDraft(thread: ThreadDTO): Draft {
  return {
    brand: thread.brand,
    ticketText: String(thread.ticket),
    composition: thread.composition,
    coneYieldText: String(thread.coneYieldM),
    unitPriceText: thread.unitPrice === 0 ? '' : String(thread.unitPrice),
    texCountId: thread.texCountId ?? ''
  };
}

export function ThreadLibrary(): JSX.Element {
  const queryClient = useQueryClient();
  const master = usePermission('master');
  const deleteGate = useDeleteGate();

  /** CR-GOTC-02 R1 — the thread waiting on the delete confirmation. */
  const [confirming, setConfirming] = useState<ThreadDTO | null>(null);
  const [editing, setEditing] = useState<ThreadDTO | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState<number>(DEFAULT_PAGE_SIZE);
  const [search, setSearch] = useState('');

  const threads = useQuery({
    queryKey: queryKeys.threads(page, search, limit),
    queryFn: ({ signal }) => fetchThreads({ page, limit, q: search }, signal),
    placeholderData: keepPreviousData
  });
  // CR-GOTC-03 R1 — the Tex select offers the whole list, so it asks for the whole set.
  const texCounts = useQuery({
    queryKey: queryKeys.texCounts(1, '', 200),
    queryFn: ({ signal }) => fetchTexCounts(WHOLE_SET, signal)
  });

  /**
   * A thread's cone yield feeds every cone count that uses it, so editing one can change a
   * number on any garment — invalidate the calculations too. Its Tex count moves the "Used on"
   * column of the Tex counts tab.
   */
  function refresh(): void {
    void queryClient.invalidateQueries({ queryKey: queryKeys.allThreads });
    void queryClient.invalidateQueries({ queryKey: queryKeys.allGarments });
    void queryClient.invalidateQueries({ queryKey: queryKeys.allCalculations });
    void queryClient.invalidateQueries({ queryKey: queryKeys.allTexCounts });
  }

  function closeForm(): void {
    setDraft(null);
    setEditing(null);
    setError('');
  }

  const save = useMutation({
    mutationFn: (input: { id: string | null; body: ThreadInput }) =>
      input.id === null ? createThread(input.body) : updateThread(input.id, input.body),
    onSuccess: (thread, variables) => {
      setNotice(
        variables.id === null
          ? `${thread.ticket} ${thread.brand} added to the thread library.`
          : `${thread.ticket} ${thread.brand} updated.`
      );
      closeForm();
      refresh();
    },
    onError: (caught: unknown) => {
      setError(caught instanceof ApiError ? caught.message : 'The thread could not be saved.');
    }
  });

  const remove = useMutation({
    mutationFn: (thread: ThreadDTO) => deleteThread(thread.id),
    onSuccess: (_result, thread) => {
      setConfirming(null);
      setNotice(`${thread.ticket} ${thread.brand} removed from the library.`);
      refresh();
    },
    onError: (caught: unknown) => {
      // "…is assigned to 4 operations. Set it inactive instead of deleting it."
      setConfirming(null);
      setNotice(caught instanceof ApiError ? caught.message : 'The thread could not be removed.');
    }
  });

  function submit(): void {
    if (!draft) return;
    setError('');

    if (draft.brand.trim() === '') {
      setError('Brand is required.');
      return;
    }

    const ticket = Number(draft.ticketText.trim());
    if (
      !Number.isInteger(ticket) ||
      ticket < TICKET_MIN ||
      ticket > TICKET_MAX
    ) {
      setError(TICKET_MESSAGE);
      return;
    }

    if (draft.composition.trim() === '') {
      setError('Composition is required.');
      return;
    }

    const coneYieldM = Number(draft.coneYieldText.trim());
    if (!Number.isFinite(coneYieldM) || coneYieldM < 1) {
      setError('Cone yield must be a positive number of metres.');
      return;
    }

    const priceText = draft.unitPriceText.trim();
    const unitPrice = priceText === '' ? 0 : Number(priceText);
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      setError('Unit price must be zero or more.');
      return;
    }

    save.mutate({
      id: editing?.id ?? null,
      body: {
        brand: draft.brand.trim(),
        ticket,
        composition: draft.composition.trim(),
        coneYieldM,
        unitPrice,
        texCountId: draft.texCountId === '' ? null : draft.texCountId
      }
    });
  }

  const texOptions = texCounts.data?.items ?? [];

  const rows = threads.data?.items ?? [];
  const total = threads.data?.total ?? 0;
  const showSkeleton = threads.isLoading && threads.data === undefined;

  return (
    <Screen>
      <ScreenHeader
        title="Thread library"
        subline="Ticket number is inverse weight — a higher ticket is a finer thread"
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
            + New thread
          </Button>
        }
      />

      {notice ? <Notice variant="warning">{notice}</Notice> : null}

      {draft ? (
        <FormPanel
          title={editing ? `Edit thread — ${editing.ticket} ${editing.brand}` : 'New thread'}
          error={error}
          actions={
            <>
              <Button variant="ink" onClick={submit} disabled={save.isPending}>
                {editing ? 'Save changes' : 'Create thread'}
              </Button>
              <Button onClick={closeForm}>Cancel</Button>
            </>
          }
        >
          <div className={styles.formGrid}>
            <Field label="Brand" htmlFor="thread-brand">
              <input
                id="thread-brand"
                className={fieldStyles.input}
                value={draft.brand}
                onChange={(event) => setDraft({ ...draft, brand: event.target.value })}
              />
            </Field>
            <Field label="Ticket" htmlFor="thread-ticket" hint="Higher is finer">
              <input
                id="thread-ticket"
                className={`${fieldStyles.input} ${fieldStyles.mono} ${fieldStyles.right}`}
                inputMode="numeric"
                value={draft.ticketText}
                onChange={(event) => setDraft({ ...draft, ticketText: event.target.value })}
              />
            </Field>
            <Field
              label="Tex count"
              htmlFor="thread-tex"
              hint={texOptions.length === 0 ? 'Add sizes on the Tex counts tab' : 'Optional'}
            >
              <select
                id="thread-tex"
                className={`${fieldStyles.select} ${fieldStyles.mono}`}
                value={draft.texCountId}
                onChange={(event) => setDraft({ ...draft, texCountId: event.target.value })}
              >
                <option value="">— not set —</option>
                {texOptions.map((texCount) => (
                  <option key={texCount.id} value={texCount.id}>
                    Tex {texCount.tex}
                    {texCount.description ? ` · ${texCount.description}` : ''}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Composition" htmlFor="thread-composition">
              <input
                id="thread-composition"
                className={fieldStyles.input}
                value={draft.composition}
                onChange={(event) => setDraft({ ...draft, composition: event.target.value })}
              />
            </Field>
            <Field label="Cone yield m" htmlFor="thread-yield">
              <input
                id="thread-yield"
                className={`${fieldStyles.input} ${fieldStyles.mono} ${fieldStyles.right}`}
                inputMode="numeric"
                value={draft.coneYieldText}
                onChange={(event) => setDraft({ ...draft, coneYieldText: event.target.value })}
              />
            </Field>
            <Field label="Unit price" htmlFor="thread-price" hint="Optional">
              <input
                id="thread-price"
                className={`${fieldStyles.input} ${fieldStyles.mono} ${fieldStyles.right}`}
                inputMode="decimal"
                value={draft.unitPriceText}
                onChange={(event) => setDraft({ ...draft, unitPriceText: event.target.value })}
              />
            </Field>
          </div>
        </FormPanel>
      ) : null}

      {confirming ? (
        <ConfirmDelete
          title={`Delete ${confirming.ticket} ${confirming.brand} · ${confirming.composition} from the thread library?`}
          confirmLabel="Delete thread"
          pending={remove.isPending}
          onConfirm={() => remove.mutate(confirming)}
          onCancel={() => setConfirming(null)}
        >
          This cannot be undone. Cone orders that already list this thread keep their own copy of it.
        </ConfirmDelete>
      ) : null}

      <ErrorNotice error={threads.error} />

      <div className={listStyles.filterBar}>
        <input
          className={listStyles.searchInput}
          placeholder="Search brand or composition"
          aria-label="Search brand or composition"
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
            <th>Brand</th>
            <th className={tableStyles.right}>Ticket</th>
            <th className={tableStyles.right}>Tex</th>
            <th>Composition</th>
            <th className={tableStyles.right}>Cone yield m</th>
            <th className={tableStyles.right}>Unit price</th>
            <th>Usage</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {showSkeleton ? <SkeletonRows rows={3} columns={COLUMNS} /> : null}

          {!showSkeleton && rows.length === 0 ? (
            <EmptyRow columns={COLUMNS}>
              {search ? 'No threads match this search.' : 'No threads in the library yet.'}
            </EmptyRow>
          ) : null}

          {rows.map((thread) => {
            const inUse = thread.usage.styles > 0;
            const deleteHint = !deleteGate.can
              ? deleteGate.hint
              : inUse
                ? `In use on ${thread.usage.styles} style(s)`
                : undefined;

            return (
              <tr key={thread.id}>
                <td data-label="Brand" className={tableStyles.strong}>
                  {thread.brand}
                </td>
                <td
                  data-label="Ticket"
                  className={`${tableStyles.right} ${tableStyles.mono} ${tableStyles.strong}`}
                >
                  <Num value={thread.ticket} />
                </td>
                <td data-label="Tex" className={`${tableStyles.right} ${tableStyles.mono}`}>
                  {thread.tex === null || thread.tex === undefined ? (
                    <span className={tableStyles.soft}>—</span>
                  ) : (
                    <Num value={thread.tex} />
                  )}
                </td>
                <td data-label="Composition">{thread.composition}</td>
                <td data-label="Cone yield m" className={`${tableStyles.right} ${tableStyles.mono}`}>
                  <Num value={thread.coneYieldM} />
                </td>
                <td data-label="Unit price" className={`${tableStyles.right} ${tableStyles.mono}`}>
                  ${thread.unitPrice.toFixed(2)}
                </td>
                <td data-label="Usage" className={tableStyles.soft}>
                  {thread.usage.styles === 0 ? (
                    'not used'
                  ) : (
                    <>
                      <Num value={thread.usage.styles} /> styles
                    </>
                  )}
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
                        setEditing(thread);
                        setDraft(toDraft(thread));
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
                      onClick={() => setConfirming(thread)}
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
        noun="threads"
        onPage={setPage}
        onLimit={(next) => {
          setLimit(next);
          setPage(1);
        }}
      />

      <FootNote>
        {master.can ? '' : `${master.hint}. `}Only an admin can delete a thread, and not while it is
        assigned to an operation. Threads can also be created inline from any thread position on an operation.
      </FootNote>
    </Screen>
  );
}
