import { THREAD_STOCK_GROUPINGS, type ThreadStockGrouping } from '../../api/types';

/**
 * CR-GOTC-05 — the thread stock's tabs. By thread is the register as it always was
 * (`GET /thread-stock`); the other three group the same order lines (`GET /thread-stock/groups`).
 * The screen and its printed data sheet both read the tab from `?view=`.
 */
export type StockView = 'thread' | ThreadStockGrouping;

export const STOCK_TABS: ReadonlyArray<{ view: StockView; label: string }> = [
  { view: 'thread', label: 'By thread' },
  { view: 'colour', label: 'By colour' },
  { view: 'style', label: 'By style' },
  { view: 'order', label: 'By order' }
];

/** Anything unknown, or none, is the By thread register. */
export function stockViewFrom(value: string | null): StockView {
  return (THREAD_STOCK_GROUPINGS as readonly string[]).includes(value ?? '')
    ? (value as ThreadStockGrouping)
    : 'thread';
}

/** The group column's heading. */
export const GROUP_HEADER: Readonly<Record<ThreadStockGrouping, string>> = {
  colour: 'Colour',
  style: 'Style',
  order: 'Order'
};

/** "colours", "styles", "orders" — the empty state and the pager. */
export const GROUP_NOUN: Readonly<Record<ThreadStockGrouping, string>> = {
  colour: 'colours',
  style: 'styles',
  order: 'orders'
};
