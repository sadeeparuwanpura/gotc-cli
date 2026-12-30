import type { BodyPartMetres } from '../api/types';

/**
 * CR-GOTC-06 — laying threads out by body part, for the thread summary and the purchase summary.
 * Layout only: every figure is the server's.
 */

interface PartedLine {
  metresWithWastage: number;
  bodyParts?: BodyPartMetres[];
}

export interface BodyPartRow<Line> {
  line: Line;
  /** `''` = no body part — prints as "—". */
  bodyPart: string;
  metres: number;
  /**
   * How many rows the thread's cones cell spans, on its first row; 0 on the rest. Cones are
   * bought per thread and colour, so they are shown once, beside every body part they sew.
   */
  conesSpan: number;
}

/** A line from an order made before CR-GOTC-06 has no split, and stays one row. */
export function bodyPartRows<Line extends PartedLine>(lines: readonly Line[]): BodyPartRow<Line>[] {
  return lines.flatMap((line) => {
    const parts =
      line.bodyParts && line.bodyParts.length > 0
        ? line.bodyParts
        : [{ bodyPart: '', metresWithWastage: line.metresWithWastage }];
    return parts.map((part, index) => ({
      line,
      bodyPart: part.bodyPart,
      metres: part.metresWithWastage,
      conesSpan: index === 0 ? parts.length : 0
    }));
  });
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
