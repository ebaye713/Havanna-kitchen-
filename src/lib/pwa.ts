import { apiFetch } from './firebase';

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  // Never run the caching service worker during Vite dev server mode —
  // stale SW caches break dynamic module imports and dep hash reloads.
  if (import.meta.env.DEV) {
    try {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
      if ('caches' in window) {
        const keys = await window.caches.keys();
        await Promise.all(
          keys
            .filter((k) => k.startsWith('havannas-kitchen-'))
            .map((k) => window.caches.delete(k))
        );
      }
    } catch {
      // ignore cleanup failures
    }
    return null;
  }
  try {
    const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    void reg.update().catch(() => {});
    return reg;
  } catch {
    return null;
  }
}

export interface SubscribePushResult {
  ok: boolean;
  reason?: 'unsupported' | 'denied' | 'missing_vapid' | 'failed';
}

export async function subscribeCustomerPush(opts: {
  orderCode?: string;
  bookingCode?: string;
  promotionsOptIn: boolean;
}): Promise<SubscribePushResult> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return { ok: false, reason: 'unsupported' };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return { ok: false, reason: 'denied' };
  }

  try {
    const keyRes = await fetch('/api/push/public-key');
    const keyData = await keyRes.json();
    if (!keyData.publicKey) {
      return { ok: false, reason: 'missing_vapid' };
    }

    const reg = (await navigator.serviceWorker.ready) || (await registerServiceWorker());
    if (!reg) return { ok: false, reason: 'failed' };

    const subscription = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(keyData.publicKey),
    });

    const saveRes = await fetch('/api/push/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subscription: subscription.toJSON(),
        orderCode: opts.orderCode,
        bookingCode: opts.bookingCode,
        promotionsOptIn: opts.promotionsOptIn,
      }),
    });

    return saveRes.ok ? { ok: true } : { ok: false, reason: 'failed' };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

export async function subscribeTeamPush(staffToken?: string | null): Promise<SubscribePushResult> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return { ok: false, reason: 'unsupported' };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return { ok: false, reason: 'denied' };
  }

  try {
    const keyRes = await fetch('/api/push/public-key');
    const keyData = await keyRes.json();
    if (!keyData.publicKey) {
      return { ok: false, reason: 'missing_vapid' };
    }

    const reg = (await navigator.serviceWorker.ready) || (await registerServiceWorker());
    if (!reg) return { ok: false, reason: 'failed' };

    const subscription = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(keyData.publicKey),
    });

    const saveRes = await apiFetch(
      '/api/push/subscribe-team',
      {
        method: 'POST',
        body: JSON.stringify({ subscription: subscription.toJSON() }),
      },
      staffToken
    );

    return saveRes.ok ? { ok: true } : { ok: false, reason: 'failed' };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}
