/** Display formatting only. Every figure itself comes from the server. */

const EM_DASH = '—';

export function formatNumber(value: number | null | undefined, decimals = 0): string {
  if (value === null || value === undefined || Number.isNaN(value)) return EM_DASH;
  return value.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
}

/**
 * Spelled out rather than taken from Intl: `en-GB` renders September as "Sept" in current
 * ICU, and the spec's format is `DD MMM YYYY` — "02 Sep 2026".
 */
const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec'
] as const;

/** UTC in, `DD MMM YYYY` out — "02 Sep 2026". */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return EM_DASH;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return EM_DASH;
  const month = MONTHS[date.getUTCMonth()];
  if (!month) return EM_DASH;
  return `${String(date.getUTCDate()).padStart(2, '0')} ${month} ${date.getUTCFullYear()}`;
}

export function formatDateUpper(iso: string | null | undefined): string {
  return formatDate(iso).toUpperCase();
}

/** "R. Fernando" → "RF". */
export function initials(name: string): string {
  return name
    .replace(/[^A-Za-z. ]/g, '')
    .split(/[ .]+/)
    .filter(Boolean)
    .map((part) => part[0] ?? '')
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

/** "Admin or Garment technician" — used for the permission hints. */
export function joinWithOr(items: string[]): string {
  return items.join(' or ');
}

export function zeroPad(value: number, length = 2): string {
  return String(value).padStart(length, '0');
}

/**
 * CR-GOTC-06 — the one way a thread is named: brand, then ticket — "Astra 90". Where a table
 * has its own Ticket column, the two stay in their columns instead.
 */
export function threadName(thread: { brand: string; ticket: number }): string {
  return `${thread.brand} ${thread.ticket}`;
}

/** "1 thread", "3 threads" — counts in sentences. */
export function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

/** CR-GOTC-02 R1 — "12 operations and 2 cone orders": what a style's delete takes with it. */
export function describeCascade(operationCount: number, orderCount: number): string {
  return `${plural(operationCount, 'operation')} and ${plural(orderCount, 'cone order')}`;
}

/**
 * CR-GOTC-03 R2 — what an incomplete operation is still missing, from the server's counts:
 * "no machine type", or "1 position without a thread · 2 without a colour". `''` when the
 * server sent no breakdown (an older server).
 */
export function describeMissing(
  completeness:
    | { noMachineType: boolean; positionsWithoutThread: number; positionsWithoutColour: number }
    | undefined
): string {
  if (!completeness) return '';
  if (completeness.noMachineType) return 'no machine type';
  const parts: string[] = [];
  if (completeness.positionsWithoutThread > 0) {
    parts.push(`${plural(completeness.positionsWithoutThread, 'position')} without a thread`);
  }
  if (completeness.positionsWithoutColour > 0) {
    parts.push(
      parts.length === 0
        ? `${plural(completeness.positionsWithoutColour, 'position')} without a colour`
        : `${completeness.positionsWithoutColour} without a colour`
    );
  }
  return parts.join(' · ');
}

/**
 * The arithmetic line under a thread row, exactly as the spec writes it — plus the reason
 * when consumption is not what decided the number.
 *
 * A cone feeds one position at a time, so a thread sitting at four positions across the line
 * needs four cones mounted even if the job consumes half of one. When that floor wins, the
 * division on its own looks wrong ("0.36 → 4 cones"), so the line says which rule applied.
 *
 * `consumptionCones` — ceil(rawCones) with the 1e-9 guard — comes from the server; the client
 * must not call `Math.ceil` on a cone count itself. An older server that does not send it yet
 * means the floor is treated as not winning, rather than recomputing the figure here.
 */
export function coneWorking(
  metresWithWastage: number,
  coneYieldM: number,
  rawCones: number,
  cones: number,
  threadingCones = 0,
  consumptionCones?: number
): string {
  const division = `${formatNumber(metresWithWastage)} m ÷ ${formatNumber(
    coneYieldM
  )} m = ${formatNumber(rawCones, 2)}`;

  const threadingWins = consumptionCones !== undefined && threadingCones > consumptionCones;

  if (threadingWins) {
    return `${division} → ${formatNumber(threadingCones)} cones · ${formatNumber(
      threadingCones
    )} positions threaded at once`;
  }

  return `${division} → ${formatNumber(cones)} cones`;
}

export { EM_DASH };
