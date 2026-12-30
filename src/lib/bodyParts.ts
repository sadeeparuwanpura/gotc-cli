import type { OrderLineDTO, ThreadSummaryItem, ThreadSummaryLineDTO } from '../api/types';

/**
 * CR-GOTC-06 — laying threads out by body part, for the thread summary and the purchase summary.
 * Layout only: every figure is the server's.
 */

export interface BodyPartRow {
  line: ThreadSummaryLineDTO;
  /** `''` = no body part — prints as "—". */
  bodyPart: string;
  metres: number;
  /**
   * Cones are bought per thread and colour, so a thread shows them once, on its first row. Null
   * on that row; on its later ones, the body part whose row has them.
   */
  conesUnder: string | null;
}

/**
 * CR-GOTC-07 R1 — one row per body part and thread, the body parts in the operation breakdown's
 * order: every SLEEVE thread, then every NECK thread. Within one, threads keep the server's order.
 */
export function bodyPartRows({ lines, bodyPartOrder = [] }: ThreadSummaryItem): BodyPartRow[] {
  // The lines' own parts follow, so a row is never dropped when an older server sends no order.
  const order = new Set([
    ...bodyPartOrder,
    ...lines.flatMap((line) => line.bodyParts.map((part) => part.bodyPart))
  ]);
  const conesShown = new Map<string, string>();
  const rows: BodyPartRow[] = [];
  for (const bodyPart of order) {
    for (const line of lines) {
      const part = line.bodyParts.find((candidate) => candidate.bodyPart === bodyPart);
      if (!part) continue;
      rows.push({
        line,
        bodyPart,
        metres: part.metresWithWastage,
        conesUnder: conesShown.get(line.key) ?? null
      });
      if (!conesShown.has(line.key)) conesShown.set(line.key, bodyPart);
    }
  }
  return rows;
}

/** CR-GOTC-07 R2 — an order line's body parts on one line: "SLEEVE, NECK, BODY". `''` = none known. */
export function bodyPartList(line: OrderLineDTO): string {
  const names = line.bodyPartNames ?? (line.bodyParts ?? []).map((part) => part.bodyPart).filter(Boolean);
  return names.join(', ');
}

/** What an operation with no body part sits under — the words the PLM export already uses. */
const NO_SECTION = 'OTHER OPERATIONS';

/**
 * The heading above an operation, or null when it continues the one before. Operations without
 * a body part get one only when they follow a headed group, so they never read as part of it.
 */
export function sectionHeading(
  operations: readonly { section?: string }[],
  index: number
): string | null {
  const sectionAt = (at: number): string => (operations[at]?.section ?? '').trim().toUpperCase();
  const section = sectionAt(index);
  const previous = index > 0 ? sectionAt(index - 1) : '';
  return section === previous ? null : section || NO_SECTION;
}
