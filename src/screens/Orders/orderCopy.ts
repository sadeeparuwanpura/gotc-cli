import type { OrderStatus } from '../../api/types';

/**
 * CR-GOTC-02 R1 — what deleting an order at this status means, said before it happens. An
 * order whose cones were bought feeds the thread stock register, so deleting it changes that.
 */
export function orderDeleteWarning(status: OrderStatus): string {
  return status === 'Ordered' || status === 'Completed'
    ? 'Its cones were bought, so they also leave the thread stock register. This cannot be undone.'
    : 'This cannot be undone.';
}
