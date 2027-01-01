import type { OperatingHour } from '../types';

/**
 * Formats integer kobo amounts into Nigerian Naira with crisp tabular numerals.
 */
export function formatNaira(kobo: number): string {
  const naira = kobo / 100;
  return `₦${naira.toLocaleString('en-NG', {
    minimumFractionDigits: naira % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function getTodayHours(hours: OperatingHour[]): OperatingHour {
  const day = new Date().getDay();
  return hours.find((h) => h.dayOfWeek === day) ?? hours[0];
}

export function buildCartKey(
  menuItemId: string,
  optionIds: string[],
  instructions: string
): string {
  const sorted = [...optionIds].sort().join(',');
  return `${menuItemId}__${sorted}__${instructions.trim().toLowerCase()}`;
}

const ORDER_STATUS_LABELS: Record<string, string> = {
  awaiting_payment: 'Awaiting payment',
  pending_kitchen: 'Received · awaiting kitchen',
  accepted: 'Accepted by kitchen',
  preparing: 'Preparing',
  ready: 'Ready',
  out_for_delivery: 'Out for delivery',
  completed: 'Completed',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
};

export function formatOrderStatus(status: string): string {
  return ORDER_STATUS_LABELS[status] ?? status.replace(/_/g, ' ');
}

