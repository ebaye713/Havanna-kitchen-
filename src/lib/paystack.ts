import crypto from 'node:crypto';

export function getPaystackSecretKey(): string | null {
  const key = process.env['PAYSTACK_SECRET_KEY']?.trim();
  return key || null;
}

export function generateOrderCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(6);
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return `HK-${out}`;
}

export function generatePaystackReference(orderCode: string): string {
  const cleanCode = orderCode.replace(/[^A-Z0-9]/gi, '').toUpperCase();
  const suffix = crypto.randomBytes(5).toString('hex').toUpperCase();
  return `HK_${cleanCode}_${suffix}`;
}

export function normalizePhoneDigits(phone: string): string {
  return phone.replace(/\D/g, '');
}

/**
 * Verifies Paystack HMAC-SHA512 webhook signature against the EXACT raw body bytes.
 */
export function verifyPaystackSignature(
  rawBody: Buffer | undefined,
  signatureHeader: string | undefined,
  secretKey: string
): boolean {
  if (!rawBody || !signatureHeader || !secretKey) return false;
  const expected = crypto
    .createHmac('sha512', secretKey)
    .update(rawBody)
    .digest('hex');
  const expectedBuf = Buffer.from(expected, 'utf8');
  const receivedBuf = Buffer.from(signatureHeader.trim().toLowerCase(), 'utf8');
  if (expectedBuf.length !== receivedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}

export interface PaystackInitResult {
  authorizationUrl: string;
  accessCode: string;
  reference: string;
}

export async function initializePaystackTransaction(params: {
  secretKey: string;
  email: string;
  amountKobo: number;
  reference: string;
  callbackUrl: string;
  metadata?: Record<string, unknown>;
}): Promise<{ ok: true; data: PaystackInitResult } | { ok: false; error: string }> {
  try {
    const res = await fetch('https://api.paystack.co/transaction/initialize', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.secretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: params.email,
        amount: Math.round(params.amountKobo),
        currency: 'NGN',
        reference: params.reference,
        callback_url: params.callbackUrl,
        metadata: params.metadata ?? {},
      }),
    });

    const json = (await res.json().catch(() => null)) as {
      status?: boolean;
      message?: string;
      data?: { authorization_url?: string; access_code?: string; reference?: string };
    } | null;

    if (!res.ok || !json?.status || !json.data?.authorization_url) {
      return {
        ok: false,
        error: json?.message || 'Unable to start Paystack payment right now.',
      };
    }

    return {
      ok: true,
      data: {
        authorizationUrl: json.data.authorization_url,
        accessCode: json.data.access_code || '',
        reference: json.data.reference || params.reference,
      },
    };
  } catch (err) {
    console.error('Paystack initialize error:', err);
    return {
      ok: false,
      error: 'Unable to reach Paystack. Please try again or pick another payment method.',
    };
  }
}

export interface PaystackVerifyData {
  id?: number;
  status: string;
  reference: string;
  amount: number;
  currency: string;
  gateway_response?: string;
  paid_at?: string;
  channel?: string;
}

export async function verifyPaystackTransaction(params: {
  secretKey: string;
  reference: string;
}): Promise<
  | { ok: true; data: PaystackVerifyData; rawJson: string }
  | { ok: false; error: string }
> {
  try {
    const res = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(params.reference)}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${params.secretKey}`,
        },
      }
    );

    const rawJson = await res.text();
    const parsed = JSON.parse(rawJson) as {
      status?: boolean;
      message?: string;
      data?: PaystackVerifyData;
    };

    if (!res.ok || !parsed?.status || !parsed.data) {
      return {
        ok: false,
        error: parsed?.message || 'Could not verify payment with Paystack.',
      };
    }

    return { ok: true, data: parsed.data, rawJson };
  } catch (err) {
    console.error('Paystack verify error:', err);
    return { ok: false, error: 'Unable to verify payment right now.' };
  }
}

/**
 * Server-authoritative allowlist for sample modifier add-on deltas (in kobo).
 * Prevents clients from tampering with modifier prices during checkout.
 */
export const SERVER_MODIFIER_DELTAS_KOBO: Record<string, { label: string; priceDeltaKobo: number }> = {
  'opt-std': { label: 'Regular Plate', priceDeltaKobo: 0 },
  'opt-lrg': { label: 'Large Plate', priceDeltaKobo: 200000 },
  'opt-dodo': { label: 'Extra Fried Plantain', priceDeltaKobo: 120000 },
  'opt-coleslaw': { label: 'Creamy Coleslaw', priceDeltaKobo: 90000 },
  'opt-sauce': { label: 'Side Pepper Sauce', priceDeltaKobo: 60000 },
  'opt-pyam': { label: 'Pounded Yam', priceDeltaKobo: 0 },
  'opt-garri': { label: 'Yellow Garri (Eba)', priceDeltaKobo: 0 },
  'opt-fufu': { label: 'Smooth Fufu', priceDeltaKobo: 0 },
  'opt-semo': { label: 'Semovita', priceDeltaKobo: 0 },
  'opt-beef': { label: 'Extra Braised Beef', priceDeltaKobo: 180000 },
  'opt-fish': { label: 'Smoked Catfish Piece', priceDeltaKobo: 220000 },
  'opt-mild': { label: 'Light Yaji (Mild)', priceDeltaKobo: 0 },
  'opt-med': { label: 'House Standard (Medium)', priceDeltaKobo: 0 },
  'opt-hot': { label: 'Extra Pepper (Hot)', priceDeltaKobo: 0 },
  'opt-yamfries': { label: 'Crispy Yam Chips', priceDeltaKobo: 150000 },
  'opt-plantain-suya': { label: 'Roasted Plantain', priceDeltaKobo: 120000 },
  'opt-boiled-yam': { label: 'Boiled Yam Cubes', priceDeltaKobo: 100000 },
  'opt-agidi': { label: 'Wrapped Agidi', priceDeltaKobo: 80000 },
  'opt-e-pyam': { label: 'Pounded Yam', priceDeltaKobo: 0 },
  'opt-e-eba': { label: 'Garri (Eba)', priceDeltaKobo: 0 },
  'opt-e-fufu': { label: 'Fufu', priceDeltaKobo: 0 },
  'opt-fr-dodo': { label: 'Extra Fried Plantain', priceDeltaKobo: 120000 },
  'opt-fr-salad': { label: 'Garden Coleslaw', priceDeltaKobo: 90000 },
  'opt-sc-2': { label: 'For Two', priceDeltaKobo: 0 },
  'opt-sc-4': { label: 'Sharing Box (4–5 guests)', priceDeltaKobo: 550000 },
  'opt-500ml': { label: '500ml Bottle', priceDeltaKobo: 0 },
  'opt-1l': { label: '1 Litre Carafe', priceDeltaKobo: 130000 },
};
