import { PLM_COLUMNS, type PlmColumnKey, type PlmRowInput } from '../../api/types';

/**
 * CR-GOTC-02 R3 — reads the factory's PLM operation-breakdown export into the import
 * contract's rows. Reading only, the same as the GOTC template path: cells become strings,
 * matched to columns by header text, and the server decides what every row means — which
 * rows are section headings, which sew nothing, which machine and thread each cell names.
 */

/** A single cell as a spreadsheet reader hands it back. */
export type SheetCell = string | number | boolean | Date | null;
export type SheetRow = SheetCell[];

/** Case, spacing and punctuation ignored: "Needle Thread - Size/Type" → "needlethreadsizetype". */
function headerKey(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * The PLM's own header text, plus the spellings a person adding GOTC's two extra columns by
 * hand is likely to use.
 */
const HEADER_TO_KEY: ReadonlyMap<string, PlmColumnKey> = new Map<string, PlmColumnKey>([
  ...PLM_COLUMNS.map((column) => [headerKey(column.header), column.key] as [string, PlmColumnKey]),
  ['sequence', 'sequence'],
  ['seq', 'sequence'],
  ['seamlength', 'seamLengthCm'],
  ['seamcm', 'seamLengthCm'],
  ['seamlengthincm', 'seamLengthCm'],
  ['colour', 'colourCode'],
  ['color', 'colourCode'],
  ['colorcode', 'colourCode'],
  ['criticaloperation', 'criticalOperation']
]);

/** How far down a sheet to look for the header — PLM exports often carry a title block. */
const HEADER_SEARCH_ROWS = 30;

export function cellToString(value: SheetCell | undefined): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return String(value);
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (value instanceof Date) return value.toISOString();
  return value;
}

function columnMap(row: SheetRow): Map<number, PlmColumnKey> {
  const map = new Map<number, PlmColumnKey>();
  const used = new Set<PlmColumnKey>();
  row.forEach((cell, index) => {
    if (typeof cell !== 'string') return;
    const key = HEADER_TO_KEY.get(headerKey(cell));
    if (key && !used.has(key)) {
      map.set(index, key);
      used.add(key);
    }
  });
  return map;
}

/**
 * Finds the PLM header row — the first one naming both an operation description and a
 * machine code — and maps every row under it. Returns null when the sheet is not a PLM
 * breakdown at all. Fully blank rows are dropped; everything else goes to the server.
 */
export function readPlmSheet(sheet: readonly SheetRow[]): PlmRowInput[] | null {
  const limit = Math.min(sheet.length, HEADER_SEARCH_ROWS);
  for (let headerIndex = 0; headerIndex < limit; headerIndex += 1) {
    const header = sheet[headerIndex];
    if (!header) continue;
    const columns = columnMap(header);
    const keys = new Set(columns.values());
    if (!keys.has('description') || !keys.has('machineCode')) continue;

    const rows: PlmRowInput[] = [];
    sheet.slice(headerIndex + 1).forEach((row, offset) => {
      const cells: PlmRowInput['cells'] = {};
      let blank = true;
      columns.forEach((key, index) => {
        const text = cellToString(row[index]).trim();
        if (text !== '') blank = false;
        cells[key] = text;
      });
      // Sheet rows are 1-based, and the header itself is one of them.
      if (!blank) rows.push({ row: headerIndex + offset + 2, cells });
    });
    return rows;
  }
  return null;
}

/** One sheet of whatever was uploaded, as rows of cells. */
export interface WorkbookSheet {
  sheet: string;
  data: SheetRow[];
}

/** A file GOTC recognised but cannot read — its message goes straight to the panel. */
export class UnreadableFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnreadableFileError';
  }
}

/** Cell text from markup: line breaks kept (`<br>`), runs of spaces collapsed. */
function markupCellText(cell: Element): string {
  const clone = cell.cloneNode(true) as Element;
  clone.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
  return (clone.textContent ?? '')
    .split('\n')
    .map((line) => line.replace(/[ \t ]+/g, ' ').trim())
    .join('\n')
    .trim();
}

/**
 * Many web PLMs "export to Excel" as an HTML table, or as the Excel 2003 XML spreadsheet,
 * saved with an .xls or .xlsx name. Excel opens both without complaint; a zip reader cannot.
 * Both are read here. Merged cells (`colspan`, `ss:Index`) keep the columns lined up.
 */
function readMarkupWorkbook(text: string, fileName: string): WorkbookSheet[] {
  const isSpreadsheetMl = /<Workbook[\s>]/i.test(text) && /urn:schemas-microsoft-com:office:spreadsheet/i.test(text);
  const doc = new DOMParser().parseFromString(text, isSpreadsheetMl ? 'application/xml' : 'text/html');

  if (isSpreadsheetMl) {
    return Array.from(doc.getElementsByTagNameNS('*', 'Worksheet')).map((worksheet, index) => {
      const data: SheetRow[] = [];
      for (const row of Array.from(worksheet.getElementsByTagNameNS('*', 'Row'))) {
        const cells: SheetRow = [];
        for (const cell of Array.from(row.getElementsByTagNameNS('*', 'Cell'))) {
          const at = Number(cell.getAttribute('ss:Index') ?? '');
          if (Number.isInteger(at) && at > cells.length + 1) cells.length = at - 1;
          const value = cell.getElementsByTagNameNS('*', 'Data')[0]?.textContent ?? '';
          cells.push(value);
          const across = Number(cell.getAttribute('ss:MergeAcross') ?? '0');
          for (let extra = 0; extra < across; extra += 1) cells.push('');
        }
        data.push(Array.from(cells, (value) => value ?? ''));
      }
      return { sheet: worksheet.getAttribute('ss:Name') ?? `Sheet ${index + 1}`, data };
    });
  }

  return Array.from(doc.querySelectorAll('table')).map((table, index) => ({
    sheet: index === 0 ? fileName : `${fileName} (${index + 1})`,
    data: Array.from(table.querySelectorAll('tr')).map((row) => {
      const cells: SheetRow = [];
      for (const cell of Array.from(row.querySelectorAll('th, td'))) {
        cells.push(markupCellText(cell));
        const span = Number(cell.getAttribute('colspan') ?? '1');
        for (let extra = 1; extra < span; extra += 1) cells.push('');
      }
      return cells;
    })
  }));
}

/**
 * Reads an upload by what it **is**, not what it is called — a PLM's "Excel export" is often
 * not an .xlsx inside. In order:
 *
 * - a zip (`PK`) is a real .xlsx: read in a web worker, and on the main thread if the worker
 *   cannot start (some hosts block it);
 * - an OLE file (`D0 CF 11 E0`) is a binary Excel 97–2003 .xls, which the browser cannot read:
 *   say how to re-save it rather than "could not be read";
 * - markup is an HTML table or an Excel 2003 XML spreadsheet;
 * - anything else is CSV / tab-separated text.
 */
export async function readWorkbook(file: File): Promise<WorkbookSheet[]> {
  const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());

  if (head[0] === 0x50 && head[1] === 0x4b) {
    try {
      const { default: readXlsxFile } = await import('read-excel-file/browser');
      return await readXlsxFile(file);
    } catch {
      try {
        const { default: readXlsxFile } = await import('read-excel-file/universal-single-thread');
        return await readXlsxFile(file);
      } catch (caught) {
        const reason = caught instanceof Error && caught.message ? ` (${caught.message})` : '';
        throw new UnreadableFileError(
          `That workbook could not be read${reason}. Open it in Excel, choose Save As → Excel Workbook (.xlsx) or CSV, and upload that file.`
        );
      }
    }
  }

  if (head[0] === 0xd0 && head[1] === 0xcf && head[2] === 0x11 && head[3] === 0xe0) {
    throw new UnreadableFileError(
      'This is an Excel 97–2003 (.xls) file, which the browser cannot read. Open it in Excel, choose Save As → Excel Workbook (.xlsx), and upload that file.'
    );
  }

  const text = (await file.text()).replace(/^﻿/, '');
  if (/^\s*</.test(text)) return readMarkupWorkbook(text, file.name);
  return [{ sheet: file.name, data: parseDelimited(text) }];
}

/**
 * A CSV or tab-separated export (or text copied straight out of Excel). Quoted cells may
 * hold the delimiter, doubled quotes and line breaks — the PLM writes multi-line comments.
 * The delimiter is whichever of tab, semicolon or comma the first line uses most.
 */
export function parseDelimited(text: string): SheetRow[] {
  const body = text.replace(/^﻿/, '');
  const firstLine = body.split(/\r?\n/, 1)[0] ?? '';
  const delimiter = ['\t', ';', ','].reduce((best, candidate) =>
    firstLine.split(candidate).length > firstLine.split(best).length ? candidate : best
  );

  const rows: SheetRow[] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;

  for (let index = 0; index < body.length; index += 1) {
    const char = body[index];
    if (quoted) {
      if (char === '"') {
        if (body[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += char;
      }
      continue;
    }

    if (char === '"' && cell === '') {
      quoted = true;
    } else if (char === delimiter) {
      row.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && body[index + 1] === '\n') index += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += char;
    }
  }

  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}
