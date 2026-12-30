import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../../api/client';
import {
  downloadOperationsTemplate,
  importOperations,
  importPlmOperations
} from '../../api/endpoints';
import { queryKeys } from '../../api/queryKeys';
import type { PermissionGate } from '../../auth/usePermission';
import { Button } from '../../components/Button';
import { DataTable, tableStyles } from '../../components/DataTable';
import { Field, FormPanel, fieldStyles } from '../../components/Field';
import { Notice } from '../../components/Notice';
import type {
  ImportMode,
  ImportPositionName,
  ImportProblem,
  ImportReport,
  ImportRowInput,
  PlmImportReport,
  PlmRowInput
} from '../../api/types';
import { plural } from '../../lib/format';
import {
  UnreadableFileError,
  cellToString,
  readPlmSheet,
  readWorkbook,
  type SheetRow
} from './plmSheet';
import styles from './ImportOperations.module.css';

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
    // Absent on a template saved before CR-GOTC-06, which then reads as ''.
    const section = cellAt(row, index, 'Body part');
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
      section === '' &&
      name === '' &&
      machineType === '' &&
      seamLengthCm === '' &&
      colourCode === '' &&
      notes === '' &&
      !hasPosition;
    if (blank) return;

    rows.push({
      row: dataIndex + 2,
      sequence,
      section,
      name,
      machineType,
      seamLengthCm,
      colourCode,
      notes,
      positions
    });
  });

  return rows;
}

/** The GOTC template's `Operations` sheet — told apart from a PLM sheet by its own headers. */
function isTemplateSheet(sheet: readonly SheetRow[]): boolean {
  const index = headerIndex(sheet[0] ?? []);
  return index.has('seq') && index.has('machine type');
}

/**
 * CR-GOTC-02 R3 — one upload control, two layouts. The GOTC template is recognised by its
 * `Operations` sheet; anything else is searched, sheet by sheet, for a PLM breakdown header.
 */
type ParsedSheet =
  | { format: 'template'; rows: ImportRowInput[] }
  | { format: 'plm'; rows: PlmRowInput[] };

async function readImportFile(file: File): Promise<ParsedSheet | null> {
  // By content, not by name: a PLM's "Excel export" is often HTML or XML inside (plmSheet.ts).
  const sheets = await readWorkbook(file);

  const template = sheets.find((entry) => entry.sheet === 'Operations' && isTemplateSheet(entry.data));
  if (template) return { format: 'template', rows: parseOperationsSheet(template.data) };

  for (const entry of sheets) {
    const rows = readPlmSheet(entry.data);
    if (rows) return { format: 'plm', rows };
  }
  return null;
}

/** "3, 4, 5 and 9 more" — rows named in a sentence without running on. */
function rowList(rows: readonly number[]): string {
  const shown = rows.slice(0, 8).join(', ');
  return rows.length > 8 ? `${shown} and ${rows.length - 8} more` : shown;
}

type CheckedReport =
  | { format: 'template'; report: ImportReport }
  | { format: 'plm'; report: PlmImportReport };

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
 * The inline import panel — not a modal, same `FormPanel` shell as the thread library's and
 * fabric library's forms. It takes the GOTC template or the factory's PLM operation-breakdown
 * export (CR-GOTC-02 R3), told apart automatically. Every row is checked with `dryRun: true`
 * before anything is saved; a passed check can then be committed with `dryRun: false`.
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
  const [parsed, setParsed] = useState<ParsedSheet | null>(null);
  const [checked, setChecked] = useState<CheckedReport | null>(null);
  const [mode, setMode] = useState<ImportMode>('append');
  const [confirmReplace, setConfirmReplace] = useState(false);
  /** CR-GOTC-02 R3 — the PLM carries no colour, so one code is given for the whole sheet. */
  const [colourCode, setColourCode] = useState('');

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
    setParsed(null);
    setChecked(null);
    setConfirmReplace(false);
  }

  const check = useMutation({
    mutationFn: async (input: {
      sheet: ParsedSheet;
      checkMode: ImportMode;
      colour: string;
    }): Promise<CheckedReport> =>
      input.sheet.format === 'plm'
        ? {
            format: 'plm',
            report: await importPlmOperations(garmentId, {
              mode: input.checkMode,
              dryRun: true,
              colourCode: input.colour,
              rows: input.sheet.rows
            })
          }
        : {
            format: 'template',
            report: await importOperations(garmentId, {
              mode: input.checkMode,
              dryRun: true,
              rows: input.sheet.rows
            })
          },
    onSuccess: (result, input) => {
      setChecked(result);
      setParsed(input.sheet);
    },
    onError: (caught: unknown) => {
      setFileError(caught instanceof ApiError ? caught.message : 'The sheet could not be checked.');
    }
  });

  const commit = useMutation({
    mutationFn: async (): Promise<CheckedReport> => {
      if (!parsed) throw new Error('Nothing to import.');
      return parsed.format === 'plm'
        ? {
            format: 'plm',
            report: await importPlmOperations(garmentId, {
              mode,
              dryRun: false,
              colourCode,
              rows: parsed.rows
            })
          }
        : {
            format: 'template',
            report: await importOperations(garmentId, { mode, dryRun: false, rows: parsed.rows })
          };
    },
    onSuccess: (result) => {
      invalidate();
      if (result.format === 'plm') {
        const { summary } = result.report;
        onNotice(
          `${result.report.imported} operations imported from the PLM sheet.` +
            (summary.incomplete > 0 ? ` ${summary.incomplete} still need threads or colours.` : '') +
            (summary.withoutSeamLength > 0
              ? ` ${plural(summary.withoutSeamLength, 'operation')} still need a seam length.`
              : '')
        );
      } else {
        onNotice(
          `${result.report.imported} operations imported from Excel.` +
            (result.report.summary.incomplete > 0
              ? ` ${result.report.summary.incomplete} still need threads or colours.`
              : '')
        );
      }
      onClose();
    },
    onError: (caught: unknown) => {
      // A 422 at commit time still carries the same shape a dry run would have shown —
      // render it through the one "failed check" banner rather than the raw server message.
      if (caught instanceof ApiError && caught.code === 'VALIDATION_FAILED' && caught.details) {
        const problems = Array.isArray(caught.details.problems)
          ? (caught.details.problems as ImportProblem[])
          : [];
        if (parsed?.format === 'plm' && caught.details.summary) {
          setChecked({ format: 'plm', report: { ...(caught.details as unknown as PlmImportReport), problems, ok: false } });
          return;
        }
        const summary = caught.details.summary as ImportReport['summary'] | undefined;
        setChecked({
          format: 'template',
          report: {
            ok: false,
            problems,
            summary: summary ?? { rows: parsed?.rows.length ?? 0, complete: 0, incomplete: 0 },
            imported: 0
          }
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
      const sheet = await readImportFile(file);
      if (!sheet) {
        setFileError(
          'That file is neither the GOTC template nor a PLM operation breakdown. Download the template, or upload the PLM export with its header row (Operation Description, Machine Code …).'
        );
        return;
      }
      check.mutate({ sheet, checkMode: mode, colour: colourCode });
    } catch (caught) {
      setFileError(
        caught instanceof UnreadableFileError
          ? caught.message
          : 'That file could not be read. Upload the .xlsx template from GOTC, or the PLM export as .xlsx or CSV.'
      );
    } finally {
      setReading(false);
    }
  }

  /** A new colour changes which operations are complete, so a PLM sheet is checked again. */
  function recheckColour(): void {
    if (parsed?.format === 'plm' && !check.isPending) {
      check.mutate({ sheet: parsed, checkMode: mode, colour: colourCode });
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
  const report = checked?.report ?? null;
  const plmReport = checked?.format === 'plm' ? checked.report : null;
  const importedCount = plmReport ? plmReport.summary.rows : (parsed?.rows.length ?? 0);
  const fromSequence = operationCount + 1;
  const toSequence = operationCount + importedCount;
  const canImport =
    report?.ok === true &&
    parsed !== null &&
    importedCount > 0 &&
    !busy &&
    (operationCount === 0 || mode === 'append' || confirmReplace);

  return (
    <FormPanel
      title="Import operations — GOTC template or PLM sheet"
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
          <span className={fieldStyles.hint}>— or export the operation breakdown from PLM.</span>
        </li>
        <li className={styles.step}>
          <span className={styles.stepLabel}>Fill it in Excel</span>
          <span className={fieldStyles.hint}>A PLM export needs no changes.</span>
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
            accept=".xlsx,.xls,.csv,.tsv,.txt,.xml,.htm,.html"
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
          <span className={fieldStyles.hint}>
            The GOTC template, or the PLM breakdown as exported (.xlsx, Excel-export .xls, .csv),
            up to 300 operations.
          </span>
          {fileName ? (
            <span className={`${styles.fileName} mono`}>
              {fileName}
              {parsed ? (parsed.format === 'plm' ? ' · PLM operation breakdown' : ' · GOTC template') : ''}
            </span>
          ) : null}
        </li>
      </ol>

      <div className={styles.plmColour}>
        <Field
          label="Colour code for every operation (PLM sheets)"
          htmlFor="plm-colour"
          hint="The PLM carries no thread colour. Enter the shade the style is sewn in, e.g. WHITE or C9573 — a Colour Code column on the sheet overrides it row by row."
        >
          <input
            id="plm-colour"
            className={`${fieldStyles.input} ${styles.colourInput}`}
            value={colourCode}
            disabled={!gate.can || busy}
            onChange={(event) => setColourCode(event.target.value.toUpperCase())}
            onBlur={recheckColour}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur();
            }}
          />
        </Field>
      </div>

      {fileError ? <Notice variant="warning">{fileError}</Notice> : null}

      {report && report.problems.length > 0 ? (
        <>
          <Notice variant="warning">
            {plmReport ? plmReport.summary.rows : report.summary.rows} rows checked ·{' '}
            {report.problems.length} problems. Nothing has been saved. Fix the sheet and upload it
            again.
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

      {report && report.ok && !plmReport ? (
        <Notice variant="success">
          All {report.summary.rows} rows passed. {report.summary.complete} operations are complete
          {report.summary.incomplete > 0
            ? `; ${report.summary.incomplete} still need threads or colours.`
            : '.'}
        </Notice>
      ) : null}

      {plmReport && plmReport.ok ? (
        <Notice variant="success">
          The PLM sheet passed. {plural(plmReport.summary.rows, 'operation')}
          {plmReport.summary.sections > 0
            ? ` in ${plural(plmReport.summary.sections, 'section')}`
            : ''}{' '}
          will import in sheet order; {plmReport.summary.complete} are complete
          {plmReport.summary.incomplete > 0
            ? `, ${plmReport.summary.incomplete} still need threads or colours.`
            : '.'}
        </Notice>
      ) : null}

      {plmReport && plmReport.summary.withoutSeamLength > 0 ? (
        <Notice variant="warning">
          {plural(plmReport.summary.withoutSeamLength, 'operation')} will import with no seam
          length — the PLM sheet carries none. Enter each one on the operations table before ordering
          cones: an operation with no seam length orders no thread.
        </Notice>
      ) : null}

      {plmReport && plmReport.unmatchedThreads.length > 0 ? (
        <Notice variant="warning">
          These thread names are not in the thread library, so those positions import unassigned.
          Add the thread to the library (its brand and ticket must appear in the PLM name), or pick
          it on the operation after import:
          <ul className={styles.plmList}>
            {plmReport.unmatchedThreads.map((entry) => (
              <li key={entry.text}>
                <span className="mono">“{entry.text}”</span> — rows {rowList(entry.rows)}
              </li>
            ))}
          </ul>
        </Notice>
      ) : null}

      {plmReport && plmReport.warnings.length > 0 ? (
        <DataTable hoverRows>
          <thead>
            <tr>
              <th>Row</th>
              <th>Column</th>
              <th>Not used</th>
            </tr>
          </thead>
          <tbody>
            {plmReport.warnings.map((warning, index) => (
              <tr key={`${warning.row}-${warning.column}-${index}`}>
                <td className={tableStyles.mono}>{warning.row}</td>
                <td>{warning.column}</td>
                <td>{warning.message}</td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      ) : null}

      {plmReport && plmReport.skipped.length > 0 ? (
        <div className={styles.skipped}>
          <div className={styles.modeIntro}>
            {plural(plmReport.skipped.length, 'row')} sew nothing and are left out — they use no
            thread:
          </div>
          <ul className={styles.plmList}>
            {plmReport.skipped.map((entry) => (
              <li key={entry.row}>
                Row <span className="mono">{entry.row}</span>
                {entry.section ? ` · ${entry.section}` : ''} · {entry.name || 'no description'}{' '}
                <span className="mono">({entry.machineCode || 'no machine code'})</span>
              </li>
            ))}
          </ul>
        </div>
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
