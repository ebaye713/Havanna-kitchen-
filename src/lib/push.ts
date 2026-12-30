import * as webpush from 'web-push';
import { and, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { pushSubscriptions } from '../db/schema.ts';

let configured = false;

function ensureVapid(): boolean {
  if (configured) return true;
  const pub = process.env['VAPID_PUBLIC_KEY']?.trim();
  const priv = process.env['VAPID_PRIVATE_KEY']?.trim();
  const subject = process.env['VAPID_SUBJECT']?.trim() || 'mailto:hello@havannaskitchen.example';
  if (!pub || !priv) return false;
  webpush.setVapidDetails(subject, pub, priv);
  configured = true;
  return true;
}

export function getVapidPublicKey(): string | null {
  return process.env['VAPID_PUBLIC_KEY']?.trim() || null;
}

export interface PushPayload {
  title: string;
  /** Lock-screen-safe copy — NEVER include customer name, phone, address, or landmark */
  body: string;
  url: string;
  tag?: string;
}

async function deliverToRows(
  rows: Array<{ id: number; endpoint: string; p256dh: string; auth: string }>,
  payload: PushPayload
): Promise<void> {
  if (!ensureVapid() || rows.length === 0) return;

  const expiredIds: number[] = [];
  const message = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url,
    tag: payload.tag || 'hk-update',
  });

  await Promise.all(
    rows.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          message
        );
      } catch (err: unknown) {
        const statusCode = (err as { statusCode?: number })?.statusCode;
        // Remove expired or unsubscribed endpoints automatically
        if (statusCode === 404 || statusCode === 410) {
          expiredIds.push(sub.id);
        } else {
          console.error('Push send error:', statusCode || err);
        }
      }
    })
  );

  if (expiredIds.length > 0) {
    try {
      await db.delete(pushSubscriptions).where(inArray(pushSubscriptions.id, expiredIds));
    } catch (err) {
      console.error('Failed pruning expired push subscriptions:', err);
    }
  }
}

export async function notifyStaffAndAdmin(payload: PushPayload): Promise<void> {
  const rows = await db
    .select({
      id: pushSubscriptions.id,
      endpoint: pushSubscriptions.endpoint,
      p256dh: pushSubscriptions.p256dh,
      auth: pushSubscriptions.auth,
    })
    .from(pushSubscriptions)
    .where(inArray(pushSubscriptions.roleScope, ['staff', 'admin']));
  await deliverToRows(rows, payload);
}

export async function notifyDriver(driverUserId: number, payload: PushPayload): Promise<void> {
  const rows = await db
    .select({
      id: pushSubscriptions.id,
      endpoint: pushSubscriptions.endpoint,
      p256dh: pushSubscriptions.p256dh,
      auth: pushSubscriptions.auth,
    })
    .from(pushSubscriptions)
    .where(
      and(
        eq(pushSubscriptions.roleScope, 'driver'),
        eq(pushSubscriptions.userId, driverUserId)
      )
    );
  await deliverToRows(rows, payload);
}

export async function notifyOrderCustomer(orderCode: string, statusLabel: string): Promise<void> {
  const rows = await db
    .select({
      id: pushSubscriptions.id,
      endpoint: pushSubscriptions.endpoint,
      p256dh: pushSubscriptions.p256dh,
      auth: pushSubscriptions.auth,
    })
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.orderCode, orderCode));

  await deliverToRows(rows, {
    title: "Havanna's KITCHEN",
    body: `Order ${orderCode}: ${statusLabel}. Open app to view details.`,
    url: '/',
    tag: `order-${orderCode}`,
  });
}
