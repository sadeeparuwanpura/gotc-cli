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
