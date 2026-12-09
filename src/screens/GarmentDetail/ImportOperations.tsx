import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../../api/client';
import { downloadOperationsTemplate, importOperations } from '../../api/endpoints';
import { queryKeys } from '../../api/queryKeys';
import type { PermissionGate } from '../../auth/usePermission';
import { Button } from '../../components/Button';
import { DataTable, tableStyles } from '../../components/DataTable';
import { FormPanel, fieldStyles } from '../../components/Field';
import { Notice } from '../../components/Notice';
import type {
  ImportMode,
  ImportPositionName,
  ImportProblem,
  ImportReport,
  ImportRowInput
} from '../../api/types';
import styles from './ImportOperations.module.css';

/** A single cell as `read-excel-file` hands it back — never read statically, see `handleFile`. */
type SheetCell = string | number | boolean | Date | null;
type SheetRow = SheetCell[];

const POSITION_COLUMNS: ReadonlyArray<{
  position: ImportPositionName;
  thread: string;
  threads?: string;
  colour: string;
}> = [
  { position: 'NEEDLE', thread: 'Needle thread', threads: 'Needle threads', colour: 'Needle colour' },
  {
    position: 'UPPER_LOOPER',
    thread: 'Upper looper thread',
    threads: 'Upper looper threads',
    colour: 'Upper looper colour'
  },
  {
    position: 'LOWER_LOOPER',
    thread: 'Lower looper thread',
    threads: 'Lower looper threads',
    colour: 'Lower looper colour'
  },
  { position: 'SPREADER', thread: 'Spreader thread', threads: 'Spreader threads', colour: 'Spreader colour' },
  { position: 'BOBBIN', thread: 'Bobbin thread', colour: 'Bobbin colour' }
];

function normalise(text: string): string {
  return text.trim().toLowerCase();
}

/** Every cell becomes a string — the server decides everything from there. */
function cellToString(value: SheetCell | undefined): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return String(value);
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (value instanceof Date) return value.toISOString();
  return value;
}

function headerIndex(headerRow: SheetRow): Map<string, number> {
  const index = new Map<string, number>();
  headerRow.forEach((cell, column) => {
    if (typeof cell !== 'string') return;
    const key = normalise(cell);
    if (key && !index.has(key)) index.set(key, column);
  });
  return index;
}

function cellAt(row: SheetRow, index: Map<string, number>, header: string): string {
  const column = index.get(normalise(header));
  if (column === undefined) return '';
  return cellToString(row[column]);
}

/**
 * Maps the `Operations` sheet onto the import contract's row shape. Columns are matched by
 * header text, not position, so a reordered column still reads correctly. The header is Excel
 * row 1, so the first data row is 2.
 */
export function parseOperationsSheet(sheet: SheetRow[]): ImportRowInput[] {
  const [headerRow, ...dataRows] = sheet;
  if (!headerRow) return [];
  const index = headerIndex(headerRow);

  const rows: ImportRowInput[] = [];

  dataRows.forEach((row, dataIndex) => {
    const sequence = cellAt(row, index, 'Seq');
    const name = cellAt(row, index, 'Operation');
    const machineType = cellAt(row, index, 'Machine type');
    const seamLengthCm = cellAt(row, index, 'Seam cm');
    const colourCode = cellAt(row, index, 'Colour code');
    const notes = cellAt(row, index, 'Notes');

    const positions: ImportRowInput['positions'] = {};
    let hasPosition = false;
    for (const column of POSITION_COLUMNS) {
      const thread = cellAt(row, index, column.thread);
      const threads = column.threads ? cellAt(row, index, column.threads) : '';
      const colour = cellAt(row, index, column.colour);
      if (thread !== '' || threads !== '' || colour !== '') hasPosition = true;
      positions[column.position] = column.threads ? { thread, threads, colour } : { thread, colour };
    }

    const blank =
      sequence === '' &&
      name === '' &&
      machineType === '' &&
      seamLengthCm === '' &&
      colourCode === '' &&
      notes === '' &&
      !hasPosition;
    if (blank) return;

    rows.push({ row: dataIndex + 2, sequence, name, machineType, seamLengthCm, colourCode, notes, positions });
  });

  return rows;
}

interface ImportOperationsProps {
  garmentId: string;
  /** The garment's current operation count — decides whether the mode radios appear. */
  operationCount: number;
  gate: PermissionGate;
  /** Opened from "Upload filled sheet" in the empty state — focuses the file control. */
  focusUpload: boolean;
  onClose: () => void;
  onNotice: (message: string) => void;
}

/**
 * The inline Excel import panel — not a modal, same `FormPanel` shell as the thread library's
 * and fabric library's forms. Every row is checked with `dryRun: true` before anything is
 * saved; a passed check can then be committed with `dryRun: false`.
 */
export function ImportOperations({
  garmentId,
  operationCount,
  gate,
  focusUpload,
  onClose,
  onNotice
}: ImportOperationsProps): JSX.Element {
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [fileName, setFileName] = useState('');
  const [reading, setReading] = useState(false);
  const [fileError, setFileError] = useState('');
  const [rows, setRows] = useState<ImportRowInput[] | null>(null);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [mode, setMode] = useState<ImportMode>('append');
  const [confirmReplace, setConfirmReplace] = useState(false);

  useEffect(() => {
    if (focusUpload) fileInputRef.current?.focus();
  }, [focusUpload]);

  /** Any mutation here changes operations, so the calculation is refetched too. */
  function invalidate(): void {
    void queryClient.invalidateQueries({ queryKey: queryKeys.operations(garmentId) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.garmentCalculation(garmentId) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.allGarments });
  }

  /** Re-checking a new file starts over — the previous report no longer describes this upload. */
  function resetCheck(): void {
    setFileError('');
    setRows(null);
    setReport(null);
    setConfirmReplace(false);
  }

  const check = useMutation({
    mutationFn: (input: { parsedRows: ImportRowInput[]; checkMode: ImportMode }) =>
      importOperations(garmentId, { mode: input.checkMode, dryRun: true, rows: input.parsedRows }),
    onSuccess: (result, input) => {
      setReport(result);
      setRows(input.parsedRows);
    },
    onError: (caught: unknown) => {
      setFileError(caught instanceof ApiError ? caught.message : 'The sheet could not be checked.');
    }
  });

  const commit = useMutation({
    mutationFn: () => importOperations(garmentId, { mode, dryRun: false, rows: rows ?? [] }),
    onSuccess: (result) => {
      invalidate();
      onNotice(
        `${result.imported} operations imported from Excel.` +
          (result.summary.incomplete > 0
            ? ` ${result.summary.incomplete} still need threads or colours.`
            : '')
      );
      onClose();
    },
    onError: (caught: unknown) => {
      // A 422 at commit time still carries the same shape a dry run would have shown —
      // render it through the one "failed check" banner rather than the raw server message.
      if (caught instanceof ApiError && caught.code === 'VALIDATION_FAILED' && caught.details) {
        const problems = Array.isArray(caught.details.problems)
          ? (caught.details.problems as ImportProblem[])
          : [];
        const summary = caught.details.summary as ImportReport['summary'] | undefined;
        setReport({
          ok: false,
          problems,
          summary: summary ?? { rows: rows?.length ?? 0, complete: 0, incomplete: 0 },
          imported: 0
        });
        return;
      }
      setFileError(caught instanceof ApiError ? caught.message : 'The operations could not be imported.');
    }
  });

  async function handleFile(file: File): Promise<void> {
    resetCheck();
    setFileName(file.name);
    setReading(true);
    try {
      // Loaded on demand so the main bundle never carries a spreadsheet parser.
      const { readSheet } = await import('read-excel-file/browser');
      const sheet = (await readSheet(file, 'Operations')) as SheetRow[];
      check.mutate({ parsedRows: parseOperationsSheet(sheet), checkMode: mode });
    } catch (caught) {
      // `readSheet` runs in a Web Worker by default, so the error crosses a postMessage
      // boundary and loses its prototype chain — `.name` survives that, `instanceof` does not.
      const noSheet = caught instanceof Error && caught.name === 'SheetNotFoundError';
      setFileError(
        noSheet
          ? 'The file has no Operations sheet. Download the template and fill that in.'
          : 'That file could not be read. Upload the .xlsx template from GOTC.'
      );
    } finally {
      setReading(false);
    }
  }

  function download(): void {
    downloadOperationsTemplate(garmentId).catch((caught: unknown) => {
      setFileError(
        caught instanceof ApiError ? caught.message : 'The template could not be downloaded.'
      );
    });
  }

  const busy = reading || check.isPending || commit.isPending;
  const importedCount = rows?.length ?? 0;
  const fromSequence = operationCount + 1;
  const toSequence = operationCount + importedCount;
  const canImport =
    report?.ok === true &&
    rows !== null &&
    !busy &&
    (operationCount === 0 || mode === 'append' || confirmReplace);

  return (
    <FormPanel
      title="Import operations from Excel"
      actions={
        <>
          <Button
            variant="ink"
            onClick={() => commit.mutate()}
            disabled={!canImport || !gate.can}
            {...(gate.can ? {} : { title: gate.hint })}
          >
            Import {importedCount} operations
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <ol className={styles.steps}>
        <li className={styles.step}>
          <span className={styles.stepLabel}>Download the template</span>
          <Button
            variant="outline"
            onClick={download}
            disabled={!gate.can}
            {...(gate.can ? {} : { title: gate.hint })}
          >
            Download template (.xlsx)
          </Button>
        </li>
        <li className={styles.step}>
          <span className={styles.stepLabel}>Fill it in Excel</span>
        </li>
        <li className={styles.step}>
          <span className={styles.stepLabel}>Upload the filled sheet</span>
          <Button
            variant="outline"
            onClick={() => fileInputRef.current?.click()}
            disabled={!gate.can || busy}
            {...(gate.can ? {} : { title: gate.hint })}
          >
            Choose file
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx"
            className="srOnly"
            aria-label="Upload filled sheet"
            disabled={!gate.can || busy}
            {...(gate.can ? {} : { title: gate.hint })}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void handleFile(file);
            }}
          />
          <span className={fieldStyles.hint}>.xlsx only, up to 300 operations.</span>
          {fileName ? <span className={`${styles.fileName} mono`}>{fileName}</span> : null}
        </li>
      </ol>

      {fileError ? <Notice variant="warning">{fileError}</Notice> : null}

      {report && report.problems.length > 0 ? (
        <>
          <Notice variant="warning">
            {report.summary.rows} rows checked · {report.problems.length} problems. Nothing has been
            saved. Fix the sheet and upload it again.
          </Notice>
          <DataTable hoverRows>
            <thead>
              <tr>
                <th>Row</th>
                <th>Column</th>
                <th>Problem</th>
              </tr>
            </thead>
            <tbody>
              {report.problems.map((problem, index) => (
                <tr key={`${problem.row}-${problem.column}-${index}`}>
                  <td className={tableStyles.mono}>{problem.row}</td>
                  <td>{problem.column}</td>
                  <td>{problem.message}</td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        </>
      ) : null}

      {report && report.ok ? (
        <Notice variant="success">
          All {report.summary.rows} rows passed. {report.summary.complete} operations are complete
          {report.summary.incomplete > 0
            ? `; ${report.summary.incomplete} still need threads or colours.`
            : '.'}
        </Notice>
      ) : null}

      {report?.ok && operationCount > 0 ? (
        <div className={styles.modeBlock}>
          <div className={styles.modeIntro}>This garment already has {operationCount} operations.</div>
          <label className={styles.radioRow}>
            <input
              type="radio"
              name="import-mode"
              checked={mode === 'append'}
              onChange={() => setMode('append')}
            />
            Add after them — imported rows become {fromSequence}–{toSequence}
          </label>
          <label className={styles.radioRow}>
            <input
              type="radio"
              name="import-mode"
              checked={mode === 'replace'}
              onChange={() => setMode('replace')}
            />
            Replace them — the {operationCount} operations are deleted and the sheet becomes the new
            breakdown
          </label>
          {mode === 'replace' ? (
            <label className={styles.confirmRow}>
              <input
                type="checkbox"
                checked={confirmReplace}
                onChange={(event) => setConfirmReplace(event.target.checked)}
              />
              I understand the {operationCount} operations will be deleted. Cone orders already
              created are not affected.
            </label>
          ) : null}
        </div>
      ) : null}
    </FormPanel>
  );
}
