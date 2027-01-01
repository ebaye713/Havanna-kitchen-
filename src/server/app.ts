import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import { and, asc, desc, eq, inArray, isNull, ne, notInArray, sql } from 'drizzle-orm';
import crypto from 'crypto';
import { db } from '../db/index.ts';
import {
  categories,
  deliveryZones,
  driverInvites,
  menuItems,
  newsletterSubscribers,
  operatingHours,
  orderItems,
  orders,
  paymentEvents,
  promoCodes,
  pushSubscriptions,
  reservations,
  siteSettings,
  users,
} from '../db/schema.ts';
import { sendDriverInviteEmail } from '../lib/email.ts';
import {
  SERVER_MODIFIER_DELTAS_KOBO,
  generateOrderCode,
  generatePaystackReference,
  getPaystackSecretKey,
  initializePaystackTransaction,
  normalizePhoneDigits,
  verifyPaystackSignature,
  verifyPaystackTransaction,
} from '../lib/paystack.ts';
import {
  getVapidPublicKey,
  notifyDriver,
  notifyOrderCustomer,
  notifyStaffAndAdmin,
} from '../lib/push.ts';
import {
  type AuthRequest,
  requireAuth,
  requireRoles,
} from '../middleware/auth.ts';
import {
  checkLoginRateLimit,
  clearFailedLogins,
  generateInviteToken,
  hashInviteToken,
  hashPassword,
  recordFailedLogin,
  signStaffToken,
  slugify,
  verifyPassword,
} from '../lib/security.ts';

export const IS_VERCEL = Boolean(process.env['VERCEL']);

export const app = express();
app.set('trust proxy', 1);
app.set('etag', false);

// Never cache authenticated admin/driver responses on browsers, proxies, or Vercel CDN
app.use(['/api/admin', '/api/driver'], (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
});

// Preserve exact raw body bytes for Paystack HMAC-SHA512 webhook signature verification
// (Works on both local Express and Vercel serverless with api.bodyParser = false)
app.use(
  express.json({
    limit: '1mb',
    verify: (req: Request & { rawBody?: Buffer }, _res, buf) => {
      if (
        req.originalUrl?.startsWith('/api/webhooks/paystack') ||
        req.path?.startsWith('/api/webhooks/paystack')
      ) {
        req.rawBody = Buffer.from(buf);
      }
    },
  })
);

// Real-time Server-Sent Events subscribers for /admin new order alerts
// (Long-lived in-memory SSE works on persistent Node servers like AI Studio/Cloud Run;
// on Vercel serverless functions, /admin falls back to automatic HTTP polling.)
const orderStreamClients = new Set<Response>();
function broadcastOrderEvent(event: string, payload: unknown): void {
  if (IS_VERCEL || orderStreamClients.size === 0) return;
  const data = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of orderStreamClients) {
    try {
      client.write(data);
    } catch {
      orderStreamClients.delete(client);
    }
  }
}

// Keep SSE connections alive behind proxies (only on persistent server runtimes)
if (!IS_VERCEL) {
  const sseTimer = setInterval(() => {
    for (const client of orderStreamClients) {
      try {
        client.write(': ping\n\n');
      } catch {
        orderStreamClients.delete(client);
      }
    }
  }, 25000);
  sseTimer.unref?.();
}

// ──────────────────────────────────────────────────────────────────────────
// Idempotent initial seed helper (safe to call once or repeatedly)
// ──────────────────────────────────────────────────────────────────────────
async function ensureSeedData(): Promise<void> {
  const existingSettings = await db.select({ id: siteSettings.id }).from(siteSettings).limit(1);
  if (existingSettings.length === 0) {
    await db.insert(siteSettings).values({
      businessName: "Havanna's KITCHEN",
      tagline: 'Warm Cross River hospitality, cooked fresh to order.',
      addressLine: '[Placeholder: Street address & landmark in Ikom — edit in Admin]',
      city: 'Ikom',
      state: 'Cross River State',
      phone: '[Placeholder: +234 XXX XXX XXXX — edit in Admin]',
      whatsapp: '[Placeholder: WhatsApp order line — edit in Admin]',
      email: '[Placeholder: hello@havannaskitchen.example — edit in Admin]',
      paystackEnabled: true,
      codEnabled: true,
      payOnPickupEnabled: true,
      isPlaceholder: true,
    });
  }

  const existingHours = await db.select({ id: operatingHours.id }).from(operatingHours).limit(1);
  if (existingHours.length === 0) {
    await db.insert(operatingHours).values([
      { dayOfWeek: 0, dayLabel: 'Sunday', openTime: '12:00 PM', closeTime: '9:00 PM', isClosed: false, isPlaceholder: true },
      { dayOfWeek: 1, dayLabel: 'Monday', openTime: '10:00 AM', closeTime: '9:00 PM', isClosed: false, isPlaceholder: true },
      { dayOfWeek: 2, dayLabel: 'Tuesday', openTime: '10:00 AM', closeTime: '9:00 PM', isClosed: false, isPlaceholder: true },
      { dayOfWeek: 3, dayLabel: 'Wednesday', openTime: '10:00 AM', closeTime: '9:00 PM', isClosed: false, isPlaceholder: true },
      { dayOfWeek: 4, dayLabel: 'Thursday', openTime: '10:00 AM', closeTime: '9:30 PM', isClosed: false, isPlaceholder: true },
      { dayOfWeek: 5, dayLabel: 'Friday', openTime: '10:00 AM', closeTime: '10:00 PM', isClosed: false, isPlaceholder: true },
      { dayOfWeek: 6, dayLabel: 'Saturday', openTime: '10:00 AM', closeTime: '10:00 PM', isClosed: false, isPlaceholder: true },
    ]);
  }

  const existingZones = await db.select({ id: deliveryZones.id }).from(deliveryZones).limit(1);
  if (existingZones.length === 0) {
    await db.insert(deliveryZones).values([
      { name: '[Placeholder Zone A — Central Ikom]', feeKobo: 150000, minOrderKobo: 300000, etaMinutes: 35, isActive: true, isPlaceholder: true },
      { name: '[Placeholder Zone B — Four Corners Axis]', feeKobo: 200000, minOrderKobo: 400000, etaMinutes: 45, isActive: true, isPlaceholder: true },
      { name: '[Placeholder Zone C — Outer Ikom]', feeKobo: 250000, minOrderKobo: 500000, etaMinutes: 55, isActive: true, isPlaceholder: true },
    ]);
  }

  const existingCats = await db.select().from(categories).limit(1);
  if (existingCats.length === 0) {
    const insertedCats = await db
      .insert(categories)
      .values([
        { slug: 'soups-swallows', name: 'Soups & Swallows', shortNote: 'Cross River classics', imageUrl: '/src/assets/images/dish_afang_swallow_1798662795307.jpg', sortOrder: 1 },
        { slug: 'rice-dishes', name: 'Rice Dishes', shortNote: 'Smoky & aromatic', imageUrl: '/src/assets/images/dish_jollof_chicken_1798662795376.jpg', sortOrder: 2 },
        { slug: 'grills-suya', name: 'Grills & Suya', shortNote: 'Flame-kissed cuts', imageUrl: '/src/assets/images/dish_grilled_suya_1798662796546.jpg', sortOrder: 3 },
        { slug: 'pepper-soups', name: 'Pepper Soups', shortNote: 'Slow-simmered broths', imageUrl: '/src/assets/images/dish_pepper_soup_1798662796660.jpg', sortOrder: 4 },
        { slug: 'small-chops', name: 'Small Chops', shortNote: 'Shareable starters', sortOrder: 5 },
        { slug: 'drinks', name: 'Drinks', shortNote: 'Chilled house blends', sortOrder: 6 },
      ])
      .returning();

    const bySlug = new Map(insertedCats.map((c) => [c.slug, c.id]));
    await db.insert(menuItems).values([
      {
        categoryId: bySlug.get('rice-dishes')!,
        slug: 'smoky-jollof-grilled-chicken',
        name: 'Smoky Jollof & Char-Grilled Chicken',
        shortDescription: 'Firewood-style jollof rice, herb-marinated chicken quarter, and sweet fried plantain.',
        fullDescription: 'Long-grain rice slow-cooked in roasted tomato, bell pepper, and scotch bonnet reduction. Paired with a flame-seared chicken quarter and golden dodo slices.',
        priceKobo: 580000,
        imageUrl: '/src/assets/images/dish_jollof_chicken_1798662795376.jpg',
        isPopular: true,
        isFeatured: true,
        isAvailable: true,
        spiceLevel: 'Medium',
        prepTimeMin: 20,
        isSample: true,
        sortOrder: 1,
      },
      {
        categoryId: bySlug.get('soups-swallows')!,
        slug: 'cross-river-afang-soup',
        name: 'Cross River Afang Soup & Swallow',
        shortDescription: 'Rich leafy afang & waterleaf soup with slow-braised beef, stockfish, and swallow.',
        fullDescription: 'Freshly shredded afang leaves, waterleaf, palm oil, seasoned beef, and stockfish served piping hot with your preferred swallow.',
        priceKobo: 650000,
        imageUrl: '/src/assets/images/dish_afang_swallow_1798662795307.jpg',
        isPopular: true,
        isFeatured: true,
        isAvailable: true,
        spiceLevel: 'Mild',
        prepTimeMin: 25,
        isSample: true,
        sortOrder: 2,
      },
      {
        categoryId: bySlug.get('grills-suya')!,
        slug: 'spiced-beef-suya-platter',
        name: 'Spiced Beef Suya Platter',
        shortDescription: 'Tender beef strips rubbed in roasted peanut yaji, grilled over open flame with red onions.',
        fullDescription: 'Prime beef marinated overnight in our house yaji spice blend, char-grilled to order, served with crisp red onion rings and tomato wedges.',
        priceKobo: 480000,
        imageUrl: '/src/assets/images/dish_grilled_suya_1798662796546.jpg',
        isPopular: true,
        isFeatured: true,
        isAvailable: true,
        spiceLevel: 'Hot',
        prepTimeMin: 18,
        isSample: true,
        sortOrder: 3,
      },
      {
        categoryId: bySlug.get('pepper-soups')!,
        slug: 'goat-meat-pepper-soup',
        name: 'Aromatic Goat Meat Pepper Soup',
        shortDescription: 'Slow-simmered golden broth with bone-in goat meat, scent leaf, and native spices.',
        fullDescription: 'Simmered with calabash nutmeg, uziza, fresh scent leaves, and tender goat meat cuts.',
        priceKobo: 520000,
        imageUrl: '/src/assets/images/dish_pepper_soup_1798662796660.jpg',
        isPopular: true,
        isFeatured: false,
        isAvailable: true,
        spiceLevel: 'Hot',
        prepTimeMin: 22,
        isSample: true,
        sortOrder: 4,
      },
      {
        categoryId: bySlug.get('drinks')!,
        slug: 'chilled-spiced-zobo',
        name: 'Chilled Spiced Hibiscus (Zobo)',
        shortDescription: 'Slow-brewed hibiscus infusion brightened with pineapple peel, ginger, and clove.',
        fullDescription: 'Naturally brewed in-house daily and served ice cold with zero artificial colors.',
        priceKobo: 150000,
        isPopular: true,
        isFeatured: false,
        isAvailable: true,
        spiceLevel: 'None',
        prepTimeMin: 5,
        dietaryNote: 'Non-alcoholic',
        isSample: true,
        sortOrder: 5,
      },
    ]);
  }
}

// Run idempotent seeding at most once per warm server/lambda instance
let seedDone = false;
let seedPromise: Promise<void> | null = null;

async function ensureSeedDataOnce(): Promise<void> {
  if (seedDone) return;
  if (!seedPromise) {
    seedPromise = ensureSeedData()
      .then(() => {
        seedDone = true;
      })
      .catch((err) => {
        seedPromise = null;
        throw err;
      });
  }
  await seedPromise;
}

// ──────────────────────────────────────────────────────────────────────────
// Public Read Routes
// ──────────────────────────────────────────────────────────────────────────
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, runtime: IS_VERCEL ? 'vercel-serverless' : 'node' });
});

app.get('/api/public/bootstrap', async (_req, res) => {
  try {
    await ensureSeedDataOnce();
    const [[settings], hours, zones, cats, items] = await Promise.all([
      db.select().from(siteSettings).limit(1),
      db.select().from(operatingHours).orderBy(asc(operatingHours.dayOfWeek)),
      db
        .select()
        .from(deliveryZones)
        .where(eq(deliveryZones.isActive, true))
        .orderBy(asc(deliveryZones.feeKobo)),
      db
        .select()
        .from(categories)
        .where(eq(categories.isActive, true))
        .orderBy(asc(categories.sortOrder)),
      db.select().from(menuItems).orderBy(asc(menuItems.sortOrder), asc(menuItems.id)),
    ]);

    res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=120');
    res.json({
      settings: settings ?? null,
      operatingHours: hours,
      deliveryZones: zones,
      categories: cats,
      menuItems: items,
    });
  } catch (err) {
    console.error('Public bootstrap failed:', err);
    res.status(500).json({ error: 'Unable to load restaurant data.' });
  }
});

app.post('/api/newsletter', async (req, res) => {
  try {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }
    await db
      .insert(newsletterSubscribers)
      .values({ email })
      .onConflictDoNothing({ target: newsletterSubscribers.email });
    res.status(201).json({ ok: true });
  } catch (err) {
    console.error('Newsletter signup failed:', err);
    res.status(500).json({ error: 'Unable to save subscription.' });
  }
});

// ──────────────────────────────────────────────────────────────────────────
// Web Push Notification Subscriptions (VAPID, privacy-safe lock screen copy)
// ──────────────────────────────────────────────────────────────────────────
app.get('/api/push/public-key', (_req, res) => {
  res.json({ publicKey: getVapidPublicKey() });
});

app.post('/api/push/subscribe', async (req, res) => {
  try {
    const sub = req.body?.subscription;
    const endpoint = typeof sub?.endpoint === 'string' ? sub.endpoint.trim() : '';
    const p256dh = typeof sub?.keys?.p256dh === 'string' ? sub.keys.p256dh.trim() : '';
    const auth = typeof sub?.keys?.auth === 'string' ? sub.keys.auth.trim() : '';

    if (!endpoint.startsWith('https://') || !p256dh || !auth) {
      res.status(400).json({ error: 'Valid HTTPS push subscription is required.' });
      return;
    }

    const orderCode =
      typeof req.body?.orderCode === 'string'
        ? req.body.orderCode.trim().toUpperCase().slice(0, 32)
        : null;
    const bookingCode =
      typeof req.body?.bookingCode === 'string'
        ? req.body.bookingCode.trim().toUpperCase().slice(0, 32)
        : null;
    const promotionsOptIn = req.body?.promotionsOptIn === true;

    await db
      .insert(pushSubscriptions)
      .values({
        endpoint,
        p256dh,
        auth,
        roleScope: 'customer',
        orderCode: orderCode || null,
        bookingCode: bookingCode || null,
        promotionsOptIn,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: pushSubscriptions.endpoint,
        set: {
          p256dh,
          auth,
          orderCode: orderCode || null,
          bookingCode: bookingCode || null,
          promotionsOptIn,
          updatedAt: new Date(),
        },
      });

    res.status(201).json({ ok: true });
  } catch (err) {
    console.error('Push subscribe failed:', err);
    res.status(500).json({ error: 'Unable to save notification subscription.' });
  }
});

// Authenticated endpoint so only verified staff/driver/admin can receive team push alerts
app.post(
  '/api/push/subscribe-team',
  requireAuth,
  requireRoles('admin', 'staff', 'driver'),
  async (req: AuthRequest, res) => {
    try {
      const sub = req.body?.subscription;
      const endpoint = typeof sub?.endpoint === 'string' ? sub.endpoint.trim() : '';
      const p256dh = typeof sub?.keys?.p256dh === 'string' ? sub.keys.p256dh.trim() : '';
      const auth = typeof sub?.keys?.auth === 'string' ? sub.keys.auth.trim() : '';

      if (!endpoint.startsWith('https://') || !p256dh || !auth) {
        res.status(400).json({ error: 'Valid HTTPS push subscription is required.' });
        return;
      }

      await db
        .insert(pushSubscriptions)
        .values({
          endpoint,
          p256dh,
          auth,
          roleScope: req.authUser!.role,
          userId: req.authUser!.id,
          promotionsOptIn: false,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: pushSubscriptions.endpoint,
          set: {
            p256dh,
            auth,
            roleScope: req.authUser!.role,
            userId: req.authUser!.id,
            updatedAt: new Date(),
          },
        });

      res.status(201).json({ ok: true });
    } catch (err) {
      console.error('Team push subscribe failed:', err);
      res.status(500).json({ error: 'Unable to save team notification subscription.' });
    }
  }
);

app.post('/api/push/unsubscribe', async (req, res) => {
  try {
    const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint.trim() : '';
    if (endpoint) {
      await db.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint));
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('Push unsubscribe failed:', err);
    res.status(500).json({ error: 'Unable to remove subscription.' });
  }
});

// ──────────────────────────────────────────────────────────────────────────
// Auth & Staff/Driver Login (Rate-Limited, Server-Verified)
// ──────────────────────────────────────────────────────────────────────────
app.post('/api/staff/login', async (req, res) => {
  const email = String(req.body?.email ?? '').trim().toLowerCase();
  const password = String(req.body?.password ?? '');
  const ip = req.ip || 'unknown';
  const rateKey = `${ip}:${email}`;

  const limit = checkLoginRateLimit(rateKey);
  if (!limit.allowed) {
    res.status(429).json({
      error: `Too many failed attempts. Try again in ${limit.retryAfterSec}s.`,
    });
    return;
  }

  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  try {
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (
      !user ||
      !user.isActive ||
      !['admin', 'staff', 'driver'].includes(user.role) ||
      !verifyPassword(password, user.passwordHash)
    ) {
      recordFailedLogin(rateKey);
      res.status(401).json({ error: 'Invalid credentials or inactive account.' });
      return;
    }

    clearFailedLogins(rateKey);
    const token = signStaffToken({
      userId: user.id,
      email: user.email,
      role: user.role as 'admin' | 'staff' | 'driver',
      tv: user.tokenVersion,
    });

    res.json({
      token,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        phone: user.phone,
        role: user.role,
      },
    });
  } catch (err) {
    console.error('Staff login error:', err);
    res.status(500).json({ error: 'Sign-in service unavailable.' });
  }
});

// Driver Invite Verification & Password Setup (public single-use expiring token)
const INVITE_TTL_HOURS = 48;

function resolveAppOrigin(req: Request): string {
  const configured = process.env['APP_URL']?.trim();
  if (configured && configured.startsWith('http')) {
    return configured.replace(/\/+$/, '');
  }
  const host = req.get('x-forwarded-host') || req.get('host') || 'localhost:3000';
  const proto = req.get('x-forwarded-proto') || req.protocol || 'http';
  return `${proto}://${host}`;
}

app.get('/api/driver-invite/verify', async (req, res) => {
  const rawToken = String(req.query.token ?? '').trim();
  if (!rawToken || rawToken.length < 20) {
    res.status(400).json({ error: 'Invalid invite link.' });
    return;
  }
  try {
    const tokenHash = hashInviteToken(rawToken);
    const [invite] = await db
      .select({
        id: driverInvites.id,
        email: driverInvites.email,
        expiresAt: driverInvites.expiresAt,
        usedAt: driverInvites.usedAt,
        revokedAt: driverInvites.revokedAt,
        userId: driverInvites.userId,
      })
      .from(driverInvites)
      .where(eq(driverInvites.tokenHash, tokenHash))
      .limit(1);

    if (!invite || invite.usedAt || invite.revokedAt || new Date() > invite.expiresAt) {
      res.status(404).json({ error: 'This invite link has expired or is no longer valid.' });
      return;
    }

    const [driver] = await db
      .select({
        fullName: users.fullName,
        email: users.email,
        isActive: users.isActive,
        role: users.role,
      })
      .from(users)
      .where(eq(users.id, invite.userId))
      .limit(1);

    if (!driver || !driver.isActive || driver.role !== 'driver' || driver.email !== invite.email) {
      res.status(404).json({ error: 'This driver account is no longer active.' });
      return;
    }

    res.json({
      valid: true,
      fullName: driver.fullName,
      email: driver.email,
      expiresAt: invite.expiresAt,
    });
  } catch (err) {
    console.error('Verify driver invite failed:', err);
    res.status(500).json({ error: 'Unable to verify invite link.' });
  }
});

app.post('/api/driver-invite/accept', async (req, res) => {
  const ip = req.ip || 'unknown';
  const limit = checkLoginRateLimit(`invite:${ip}`);
  if (!limit.allowed) {
    res.status(429).json({
      error: `Too many attempts. Try again in ${limit.retryAfterSec}s.`,
    });
    return;
  }

  const rawToken = String(req.body?.token ?? '').trim();
  const password = String(req.body?.password ?? '');
  if (!rawToken || rawToken.length < 20) {
    recordFailedLogin(`invite:${ip}`);
    res.status(400).json({ error: 'Invalid invite link.' });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    return;
  }

  try {
    const tokenHash = hashInviteToken(rawToken);
    const [invite] = await db
      .select()
      .from(driverInvites)
      .where(eq(driverInvites.tokenHash, tokenHash))
      .limit(1);

    if (!invite || invite.usedAt || invite.revokedAt || new Date() > invite.expiresAt) {
      recordFailedLogin(`invite:${ip}`);
      res.status(400).json({ error: 'This invite link has expired or already been used.' });
      return;
    }

    const [driver] = await db
      .select()
      .from(users)
      .where(eq(users.id, invite.userId))
      .limit(1);

    if (!driver || !driver.isActive || driver.role !== 'driver' || driver.email !== invite.email) {
      res.status(400).json({ error: 'This driver invitation is no longer active.' });
      return;
    }

    const passwordHash = hashPassword(password);
    await db.transaction(async (tx) => {
      const [consumed] = await tx
        .update(driverInvites)
        .set({ usedAt: new Date() })
        .where(
          and(
            eq(driverInvites.id, invite.id),
            isNull(driverInvites.usedAt),
            isNull(driverInvites.revokedAt)
          )
        )
        .returning({ id: driverInvites.id });

      if (!consumed) {
        throw new Error('INVITE_ALREADY_USED');
      }

      // Revoke any other pending invites for this driver
      await tx
        .update(driverInvites)
        .set({ revokedAt: new Date() })
        .where(
          and(
            eq(driverInvites.userId, driver.id),
            isNull(driverInvites.usedAt),
            isNull(driverInvites.revokedAt)
          )
        );

      await tx
        .update(users)
        .set({
          passwordHash,
          inviteStatus: 'active',
          tokenVersion: sql`${users.tokenVersion} + 1`,
          updatedAt: new Date(),
        })
        .where(eq(users.id, driver.id));
    });

    clearFailedLogins(`invite:${ip}`);
    res.json({ ok: true, email: driver.email });
  } catch (err) {
    if (err instanceof Error && err.message === 'INVITE_ALREADY_USED') {
      res.status(400).json({ error: 'This invite link has already been used.' });
      return;
    }
    console.error('Accept driver invite failed:', err);
    res.status(500).json({ error: 'Unable to complete password setup.' });
  }
});

app.get('/api/auth/me', requireAuth, (req: AuthRequest, res) => {
  res.json({ user: req.authUser });
});

// ──────────────────────────────────────────────────────────────────────────
// Phase 3: Server-Side Pricing, Order Creation, Paystack Init/Verify/Webhook & Tracking
// ──────────────────────────────────────────────────────────────────────────
interface OrderLineInput {
  menuItemId?: number | string;
  slug?: string;
  quantity?: number;
  modifiers?: Array<{ optionId?: string; groupId?: string; groupName?: string; label?: string }>;
  specialInstructions?: string;
}

interface ComputedOrderLine {
  menuItemId: number;
  itemNameSnapshot: string;
  unitPriceKobo: number;
  modifiersJson: string;
  modifiersTotalKobo: number;
  quantity: number;
  lineTotalKobo: number;
  specialInstructions: string;
}

async function computeServerOrderPricing(input: {
  fulfillment: unknown;
  deliveryZoneId: unknown;
  paymentMethod: unknown;
  promoCode?: unknown;
  lines: unknown;
}): Promise<
  | {
      ok: true;
      fulfillment: 'delivery' | 'pickup';
      paymentMethod: 'paystack' | 'cod' | 'pay_on_pickup';
      deliveryZoneId: number | null;
      zoneName: string | null;
      subtotalKobo: number;
      deliveryFeeKobo: number;
      discountKobo: number;
      taxKobo: number;
      totalKobo: number;
      appliedPromo: { id: number; code: string } | null;
      promoMessage: string | null;
      computedLines: ComputedOrderLine[];
      paystackConfigured: boolean;
    }
  | { ok: false; status: number; error: string }
> {
  const { fulfillment, deliveryZoneId, paymentMethod, promoCode, lines } = input;
  if (fulfillment !== 'delivery' && fulfillment !== 'pickup') {
    return { ok: false, status: 400, error: 'Choose delivery or pickup.' };
  }
  if (
    paymentMethod !== 'paystack' &&
    paymentMethod !== 'cod' &&
    paymentMethod !== 'pay_on_pickup'
  ) {
    return { ok: false, status: 400, error: 'Choose a valid payment method.' };
  }
  if (fulfillment === 'delivery' && paymentMethod === 'pay_on_pickup') {
    return { ok: false, status: 400, error: 'Pay on pickup is only available for pickup orders.' };
  }
  if (fulfillment === 'pickup' && paymentMethod === 'cod') {
    return { ok: false, status: 400, error: 'Cash on delivery is only available for delivery orders.' };
  }
  if (!Array.isArray(lines) || lines.length === 0) {
    return { ok: false, status: 400, error: 'Your bag is empty.' };
  }
  if (lines.length > 40) {
    return { ok: false, status: 400, error: 'Too many line items in a single order.' };
  }

  await ensureSeedDataOnce();
  const [settings] = await db.select().from(siteSettings).limit(1);
  if (paymentMethod === 'paystack' && settings && !settings.paystackEnabled) {
    return { ok: false, status: 400, error: 'Online Paystack payment is currently disabled.' };
  }
  if (paymentMethod === 'cod' && settings && !settings.codEnabled) {
    return { ok: false, status: 400, error: 'Cash on delivery is currently disabled.' };
  }
  if (paymentMethod === 'pay_on_pickup' && settings && !settings.payOnPickupEnabled) {
    return { ok: false, status: 400, error: 'Pay on pickup is currently disabled.' };
  }

  let deliveryFeeKobo = 0;
  let zoneName: string | null = null;
  let resolvedZoneId: number | null = null;
  if (fulfillment === 'delivery') {
    const zId = Number(deliveryZoneId);
    if (!Number.isInteger(zId) || zId <= 0) {
      return { ok: false, status: 400, error: 'Select a valid delivery zone or choose pickup.' };
    }
    const [zone] = await db
      .select()
      .from(deliveryZones)
      .where(and(eq(deliveryZones.id, zId), eq(deliveryZones.isActive, true)))
      .limit(1);
    if (!zone) {
      return {
        ok: false,
        status: 400,
        error: 'Selected area is not covered for delivery. Please choose pickup.',
      };
    }
    deliveryFeeKobo = zone.feeKobo;
    zoneName = zone.name;
    resolvedZoneId = zone.id;
  }

  const rawLines = lines as OrderLineInput[];
  const requestedIds = rawLines
    .map((l) => Number(l.menuItemId))
    .filter((n) => Number.isInteger(n) && n > 0);
  const requestedSlugs = rawLines
    .map((l) => (typeof l.slug === 'string' ? l.slug.trim() : ''))
    .filter(Boolean);

  const [byIdRows, bySlugRows] = await Promise.all([
    requestedIds.length > 0
      ? db.select().from(menuItems).where(inArray(menuItems.id, requestedIds))
      : Promise.resolve([]),
    requestedSlugs.length > 0
      ? db.select().from(menuItems).where(inArray(menuItems.slug, requestedSlugs))
      : Promise.resolve([]),
  ]);

  const itemById = new Map(byIdRows.map((i) => [i.id, i]));
  const itemBySlug = new Map(bySlugRows.map((i) => [i.slug, i]));

  const computedLines: ComputedOrderLine[] = [];
  let subtotalKobo = 0;

  for (const line of rawLines) {
    const numId = Number(line.menuItemId);
    const dbItem =
      (Number.isInteger(numId) && numId > 0 ? itemById.get(numId) : undefined) ||
      (typeof line.slug === 'string' ? itemBySlug.get(line.slug.trim()) : undefined);

    if (!dbItem || !dbItem.isAvailable) {
      return {
        ok: false,
        status: 400,
        error: 'One or more items in your bag are currently unavailable. Please review your bag.',
      };
    }

    const qty = Math.floor(Number(line.quantity));
    if (!Number.isFinite(qty) || qty < 1 || qty > 20) {
      return { ok: false, status: 400, error: 'Each item quantity must be between 1 and 20.' };
    }

    // Recompute modifier prices strictly from server allowlist — never trust client deltas
    const safeModifiers: Array<{ optionId: string; label: string; priceDeltaKobo: number }> = [];
    let modifiersTotalKobo = 0;
    if (Array.isArray(line.modifiers)) {
      for (const m of line.modifiers.slice(0, 12)) {
        const optId = typeof m?.optionId === 'string' ? m.optionId.trim() : '';
        const allowed = SERVER_MODIFIER_DELTAS_KOBO[optId];
        if (allowed) {
          safeModifiers.push({
            optionId: optId,
            label: allowed.label,
            priceDeltaKobo: allowed.priceDeltaKobo,
          });
          modifiersTotalKobo += allowed.priceDeltaKobo;
        }
      }
    }

    const lineTotalKobo = (dbItem.priceKobo + modifiersTotalKobo) * qty;
    subtotalKobo += lineTotalKobo;
    computedLines.push({
      menuItemId: dbItem.id,
      itemNameSnapshot: dbItem.name,
      unitPriceKobo: dbItem.priceKobo,
      modifiersJson: JSON.stringify(safeModifiers),
      modifiersTotalKobo,
      quantity: qty,
      lineTotalKobo,
      specialInstructions: String(line.specialInstructions ?? '').trim().slice(0, 300),
    });
  }

  // Server-side promo code validation against promo_codes table
  let discountKobo = 0;
  let appliedPromo: { id: number; code: string } | null = null;
  let promoMessage: string | null = null;
  const cleanCode = typeof promoCode === 'string' ? promoCode.trim().toUpperCase() : '';
  if (cleanCode) {
    const [promo] = await db
      .select()
      .from(promoCodes)
      .where(and(eq(promoCodes.code, cleanCode), eq(promoCodes.isActive, true)))
      .limit(1);

    if (!promo) {
      promoMessage = 'Promo code not found or inactive.';
    } else if (promo.usageLimit !== null && promo.usedCount >= promo.usageLimit) {
      promoMessage = 'This promo code has reached its usage limit.';
    } else if (subtotalKobo < promo.minSubtotalKobo) {
      promoMessage = `Requires a minimum subtotal of ₦${(promo.minSubtotalKobo / 100).toLocaleString('en-NG')}.`;
    } else {
      const rawDiscount =
        promo.discountType === 'percent'
          ? Math.round((subtotalKobo * Math.max(0, Math.min(100, promo.value))) / 100)
          : Math.max(0, promo.value);
      discountKobo =
        promo.maxDiscountKobo !== null
          ? Math.min(rawDiscount, promo.maxDiscountKobo)
          : rawDiscount;
      discountKobo = Math.min(discountKobo, subtotalKobo);
      appliedPromo = { id: promo.id, code: promo.code };
      promoMessage = `Promo ${promo.code} applied on server.`;
    }
  }

  const taxRateBps = settings?.taxRateBps ?? 0;
  const taxableBase = Math.max(0, subtotalKobo - discountKobo);
  const taxKobo = taxRateBps > 0 ? Math.round((taxableBase * taxRateBps) / 10000) : 0;
  const totalKobo = Math.max(0, subtotalKobo + deliveryFeeKobo - discountKobo + taxKobo);

  return {
    ok: true,
    fulfillment,
    paymentMethod,
    deliveryZoneId: resolvedZoneId,
    zoneName,
    subtotalKobo,
    deliveryFeeKobo,
    discountKobo,
    taxKobo,
    totalKobo,
    appliedPromo,
    promoMessage,
    computedLines,
    paystackConfigured: Boolean(getPaystackSecretKey()),
  };
}

async function sendBackgroundPushSafely(tasks: Promise<void>[]): Promise<void> {
  if (tasks.length === 0) return;
  if (IS_VERCEL) {
    await Promise.race([
      Promise.allSettled(tasks),
      new Promise((resolve) => setTimeout(resolve, 2500)),
    ]);
  } else {
    void Promise.allSettled(tasks);
  }
}

async function finalizeVerifiedPaystackPayment(params: {
  order: typeof orders.$inferSelect;
  txData: {
    id?: number;
    status: string;
    reference: string;
    amount: number;
    currency: string;
  };
  verifiedVia: 'webhook' | 'verify_api';
  providerEventId: string;
  eventType: string;
  rawPayloadJson: string;
}): Promise<{ ok: true; alreadyPaid: boolean; order: typeof orders.$inferSelect } | { ok: false; error: string }> {
  const { order, txData, verifiedVia, providerEventId, eventType, rawPayloadJson } = params;

  if (txData.status !== 'success') {
    return { ok: false, error: `Transaction status is ${txData.status}.` };
  }
  if (String(txData.currency || '').toUpperCase() !== 'NGN') {
    return { ok: false, error: 'Payment currency mismatch.' };
  }
  if (Math.round(Number(txData.amount)) !== order.totalKobo) {
    return { ok: false, error: 'Payment amount mismatch.' };
  }
  if (txData.reference !== order.paystackReference) {
    return { ok: false, error: 'Payment reference mismatch.' };
  }

  let becamePaidNow = false;
  let updatedOrder = order;

  await db.transaction(async (tx) => {
    await tx
      .insert(paymentEvents)
      .values({
        orderId: order.id,
        paystackReference: txData.reference,
        providerEventId,
        eventType,
        amountKobo: Math.round(Number(txData.amount)),
        currency: 'NGN',
        status: 'success',
        verifiedVia,
        rawPayloadJson: rawPayloadJson.slice(0, 8000),
      })
      .onConflictDoNothing({ target: paymentEvents.providerEventId });

    const [fresh] = await tx
      .select()
      .from(orders)
      .where(eq(orders.id, order.id))
      .limit(1);

    if (!fresh) return;
    if (fresh.paymentStatus === 'paid') {
      updatedOrder = fresh;
      return;
    }

    const nextStatus =
      fresh.status === 'awaiting_payment' ? 'pending_kitchen' : fresh.status;
    const [saved] = await tx
      .update(orders)
      .set({
        paymentStatus: 'paid',
        status: nextStatus,
        updatedAt: new Date(),
      })
      .where(and(eq(orders.id, order.id), ne(orders.paymentStatus, 'paid')))
      .returning();

    if (saved) {
      updatedOrder = saved;
      becamePaidNow = true;
    } else {
      const [already] = await tx
        .select()
        .from(orders)
        .where(eq(orders.id, order.id))
        .limit(1);
      if (already) updatedOrder = already;
    }
  });

  if (becamePaidNow) {
    broadcastOrderEvent('new_order', {
      id: updatedOrder.id,
      orderCode: updatedOrder.orderCode,
      status: updatedOrder.status,
    });
    await sendBackgroundPushSafely([
      notifyStaffAndAdmin({
        title: 'New paid order received',
        body: `Order ${updatedOrder.orderCode} is verified paid and ready for the kitchen.`,
        url: '/admin',
        tag: `staff-order-${updatedOrder.orderCode}`,
      }),
      notifyOrderCustomer(updatedOrder.orderCode, 'payment confirmed — sent to kitchen'),
    ]);
  }

  return { ok: true, alreadyPaid: !becamePaidNow, order: updatedOrder };
}

function serializePublicOrder(o: typeof orders.$inferSelect) {
  return {
    id: o.id,
    orderCode: o.orderCode,
    fulfillment: o.fulfillment,
    status: o.status,
    paymentMethod: o.paymentMethod,
    paymentStatus: o.paymentStatus,
    refundStatus: o.refundStatus,
    subtotalKobo: o.subtotalKobo,
    deliveryFeeKobo: o.deliveryFeeKobo,
    discountKobo: o.discountKobo,
    taxKobo: o.taxKobo,
    totalKobo: o.totalKobo,
    paystackReference: o.paystackReference,
    canRetryPayment:
      o.paymentMethod === 'paystack' &&
      o.paymentStatus !== 'paid' &&
      o.paymentStatus !== 'refunded' &&
      o.status !== 'cancelled' &&
      o.status !== 'rejected',
    createdAt: o.createdAt,
    updatedAt: o.updatedAt,
  };
}

app.post('/api/orders/preview', async (req, res) => {
  try {
    const result = await computeServerOrderPricing({
      fulfillment: req.body?.fulfillment,
      deliveryZoneId: req.body?.deliveryZoneId,
      paymentMethod: req.body?.paymentMethod,
      promoCode: req.body?.promoCode,
      lines: req.body?.lines,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({
      subtotalKobo: result.subtotalKobo,
      deliveryFeeKobo: result.deliveryFeeKobo,
      discountKobo: result.discountKobo,
      taxKobo: result.taxKobo,
      zoneName: result.zoneName,
      appliedPromoCode: result.appliedPromo?.code ?? null,
      promoMessage: result.promoMessage,
      totalKobo: result.totalKobo,
      paystackConfigured: result.paystackConfigured,
      currency: 'NGN',
    });
  } catch (err) {
    console.error('Order preview error:', err);
    res.status(500).json({ error: 'Failed to calculate totals.' });
  }
});

app.post('/api/orders', async (req, res) => {
  try {
    const guestName = String(req.body?.guestName ?? '').trim().slice(0, 120);
    const guestPhone = String(req.body?.guestPhone ?? '').trim().slice(0, 40);
    const guestEmail = String(req.body?.guestEmail ?? '').trim().toLowerCase().slice(0, 160);
    const streetAddress = String(req.body?.streetAddress ?? '').trim().slice(0, 240);
    const landmark = String(req.body?.landmark ?? '').trim().slice(0, 200);
    const deliveryInstructions = String(req.body?.deliveryInstructions ?? '').trim().slice(0, 350);

    if (!guestName || !guestPhone || normalizePhoneDigits(guestPhone).length < 7) {
      res.status(400).json({ error: 'Please provide your full name and a valid phone number.' });
      return;
    }

    const priced = await computeServerOrderPricing({
      fulfillment: req.body?.fulfillment,
      deliveryZoneId: req.body?.deliveryZoneId,
      paymentMethod: req.body?.paymentMethod,
      promoCode: req.body?.promoCode,
      lines: req.body?.lines,
    });
    if (!priced.ok) {
      res.status(priced.status).json({ error: priced.error });
      return;
    }

    if (priced.fulfillment === 'delivery' && (!streetAddress || !landmark)) {
      res.status(400).json({ error: 'Please enter both your street address and a nearby landmark.' });
      return;
    }

    if (priced.paymentMethod === 'paystack') {
      if (!guestEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guestEmail)) {
        res.status(400).json({
          error: 'A valid email address is required for Paystack payment receipts.',
        });
        return;
      }
      if (priced.totalKobo <= 0) {
        res.status(400).json({ error: 'Order total must be greater than zero for online payment.' });
        return;
      }
      if (!priced.paystackConfigured) {
        res.status(503).json({
          error:
            'Paystack online payment is not configured on this server yet. Please choose Cash on Delivery or Pay on Pickup.',
        });
        return;
      }
    }

    let gpsLat: number | null = null;
    let gpsLng: number | null = null;
    if (req.body?.gpsLat !== undefined && req.body?.gpsLat !== null && req.body?.gpsLat !== '') {
      const lat = Number(req.body.gpsLat);
      if (Number.isFinite(lat) && lat >= -90 && lat <= 90) gpsLat = lat;
    }
    if (req.body?.gpsLng !== undefined && req.body?.gpsLng !== null && req.body?.gpsLng !== '') {
      const lng = Number(req.body.gpsLng);
      if (Number.isFinite(lng) && lng >= -180 && lng <= 180) gpsLng = lng;
    }

    const orderCode = generateOrderCode();
    const isOnline = priced.paymentMethod === 'paystack';
    const paystackReference = isOnline ? generatePaystackReference(orderCode) : null;

    const createdOrder = await db.transaction(async (tx) => {
      if (priced.appliedPromo) {
        await tx
          .update(promoCodes)
          .set({ usedCount: sql`${promoCodes.usedCount} + 1` })
          .where(
            and(
              eq(promoCodes.id, priced.appliedPromo.id),
              sql`(${promoCodes.usageLimit} IS NULL OR ${promoCodes.usedCount} < ${promoCodes.usageLimit})`
            )
          );
      }

      const [order] = await tx
        .insert(orders)
        .values({
          orderCode,
          guestName,
          guestPhone,
          guestEmail: guestEmail || null,
          fulfillment: priced.fulfillment,
          deliveryZoneId: priced.deliveryZoneId,
          streetAddress: priced.fulfillment === 'delivery' ? streetAddress : null,
          landmark: priced.fulfillment === 'delivery' ? landmark : null,
          gpsLat: priced.fulfillment === 'delivery' ? gpsLat : null,
          gpsLng: priced.fulfillment === 'delivery' ? gpsLng : null,
          deliveryInstructions:
            priced.fulfillment === 'delivery' && deliveryInstructions
              ? deliveryInstructions
              : null,
          subtotalKobo: priced.subtotalKobo,
          deliveryFeeKobo: priced.deliveryFeeKobo,
          discountKobo: priced.discountKobo,
          taxKobo: priced.taxKobo,
          totalKobo: priced.totalKobo,
          paymentMethod: priced.paymentMethod,
          paymentStatus: 'pending',
          paystackReference,
          refundStatus: 'none',
          // Online payment orders stay hidden from the kitchen until verified paid
          status: isOnline ? 'awaiting_payment' : 'pending_kitchen',
        })
        .returning();

      await tx.insert(orderItems).values(
        priced.computedLines.map((line) => ({
          orderId: order.id,
          menuItemId: line.menuItemId,
          itemNameSnapshot: line.itemNameSnapshot,
          unitPriceKobo: line.unitPriceKobo,
          modifiersJson: line.modifiersJson,
          modifiersTotalKobo: line.modifiersTotalKobo,
          quantity: line.quantity,
          lineTotalKobo: line.lineTotalKobo,
          specialInstructions: line.specialInstructions,
        }))
      );

      return order;
    });

    if (isOnline && paystackReference) {
      const secretKey = getPaystackSecretKey()!;
      const callbackUrl = `${resolveAppOrigin(req)}/?payment=verify&reference=${encodeURIComponent(
        paystackReference
      )}&order=${encodeURIComponent(createdOrder.orderCode)}`;

      const init = await initializePaystackTransaction({
        secretKey,
        email: guestEmail,
        amountKobo: createdOrder.totalKobo,
        reference: paystackReference,
        callbackUrl,
        metadata: {
          orderId: createdOrder.id,
          orderCode: createdOrder.orderCode,
          fulfillment: createdOrder.fulfillment,
        },
      });

      if (!init.ok) {
        await db
          .update(orders)
          .set({ paymentStatus: 'failed', status: 'cancelled', updatedAt: new Date() })
          .where(eq(orders.id, createdOrder.id));
        res.status(502).json({ error: init.error });
        return;
      }

      res.status(201).json({
        order: serializePublicOrder(createdOrder),
        payment: init.data,
      });
      return;
    }

    // COD / Pay on Pickup goes straight to kitchen immediately
    broadcastOrderEvent('new_order', {
      id: createdOrder.id,
      orderCode: createdOrder.orderCode,
      status: createdOrder.status,
    });
    await sendBackgroundPushSafely([
      notifyStaffAndAdmin({
        title: 'New order received',
        body: `Order ${createdOrder.orderCode} (${priced.paymentMethod.replace(/_/g, ' ')}) is awaiting kitchen review.`,
        url: '/admin',
        tag: `staff-order-${createdOrder.orderCode}`,
      }),
    ]);

    res.status(201).json({ order: serializePublicOrder(createdOrder) });
  } catch (err) {
    console.error('Create order failed:', err);
    res.status(500).json({ error: 'Unable to submit order right now.' });
  }
});

async function handleVerifyPaystack(referenceInput: string, res: Response): Promise<void> {
  const reference = referenceInput.trim();
  if (!reference || reference.length < 6) {
    res.status(400).json({ error: 'Valid payment reference is required.' });
    return;
  }

  const secretKey = getPaystackSecretKey();
  if (!secretKey) {
    res.status(503).json({ error: 'Paystack verification is not configured on this server.' });
    return;
  }

  const [order] = await db
    .select()
    .from(orders)
    .where(eq(orders.paystackReference, reference))
    .limit(1);

  if (!order) {
    res.status(404).json({ error: 'Order for this payment reference was not found.' });
    return;
  }

  if (order.paymentStatus === 'paid') {
    res.json({ ok: true, paid: true, status: 'success', order: serializePublicOrder(order) });
    return;
  }

  const verify = await verifyPaystackTransaction({ secretKey, reference });
  if (!verify.ok) {
    res.status(502).json({ error: verify.error, order: serializePublicOrder(order) });
    return;
  }

  const txData = verify.data;
  if (txData.status === 'success') {
    const providerEventId = txData.id
      ? `ps_verify_${txData.id}`
      : `ps_verify_ref_${txData.reference}`;
    const finalized = await finalizeVerifiedPaystackPayment({
      order,
      txData,
      verifiedVia: 'verify_api',
      providerEventId,
      eventType: 'charge.success',
      rawPayloadJson: verify.rawJson,
    });
    if (!finalized.ok) {
      res.status(400).json({
        ok: false,
        paid: false,
        error: finalized.error,
        order: serializePublicOrder(order),
      });
      return;
    }
    res.json({
      ok: true,
      paid: true,
      status: 'success',
      order: serializePublicOrder(finalized.order),
    });
    return;
  }

  // Record failed/abandoned attempts without touching already-paid orders
  if (['failed', 'abandoned', 'reversed'].includes(txData.status)) {
    const failEventId = txData.id
      ? `ps_verify_fail_${txData.id}`
      : `ps_verify_fail_ref_${txData.reference}`;
    await db.transaction(async (tx) => {
      await tx
        .insert(paymentEvents)
        .values({
          orderId: order.id,
          paystackReference: reference,
          providerEventId: failEventId,
          eventType: `charge.${txData.status}`,
          amountKobo: Math.round(Number(txData.amount) || 0),
          currency: String(txData.currency || 'NGN').toUpperCase(),
          status: txData.status,
          verifiedVia: 'verify_api',
          rawPayloadJson: verify.rawJson.slice(0, 8000),
        })
        .onConflictDoNothing({ target: paymentEvents.providerEventId });

      await tx
        .update(orders)
        .set({ paymentStatus: 'failed', updatedAt: new Date() })
        .where(and(eq(orders.id, order.id), ne(orders.paymentStatus, 'paid')));
    });

    const [fresh] = await db.select().from(orders).where(eq(orders.id, order.id)).limit(1);
    res.json({
      ok: true,
      paid: false,
      status: txData.status,
      order: serializePublicOrder(fresh ?? order),
    });
    return;
  }

  res.json({
    ok: true,
    paid: false,
    status: txData.status,
    order: serializePublicOrder(order),
  });
}

app.get('/api/payments/paystack/verify', async (req, res) => {
  try {
    await handleVerifyPaystack(String(req.query.reference ?? ''), res);
  } catch (err) {
    console.error('Paystack GET verify error:', err);
    res.status(500).json({ error: 'Unable to verify payment.' });
  }
});

app.post('/api/payments/paystack/verify', async (req, res) => {
  try {
    await handleVerifyPaystack(String(req.body?.reference ?? ''), res);
  } catch (err) {
    console.error('Paystack POST verify error:', err);
    res.status(500).json({ error: 'Unable to verify payment.' });
  }
});

app.post('/api/payments/paystack/retry', async (req, res) => {
  try {
    const reference = String(req.body?.reference ?? '').trim();
    const orderCode = String(req.body?.orderCode ?? '').trim().toUpperCase();
    const phone = String(req.body?.phone ?? '').trim();

    const secretKey = getPaystackSecretKey();
    if (!secretKey) {
      res.status(503).json({ error: 'Paystack payment is not configured on this server.' });
      return;
    }

    let order: typeof orders.$inferSelect | undefined;
    if (reference) {
      [order] = await db
        .select()
        .from(orders)
        .where(eq(orders.paystackReference, reference))
        .limit(1);
    } else if (orderCode && phone) {
      const [found] = await db
        .select()
        .from(orders)
        .where(eq(orders.orderCode, orderCode))
        .limit(1);
      if (
        found &&
        normalizePhoneDigits(found.guestPhone).slice(-7) ===
          normalizePhoneDigits(phone).slice(-7)
      ) {
        order = found;
      }
    }

    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (order.paymentMethod !== 'paystack') {
      res.status(400).json({ error: 'This order does not use online Paystack payment.' });
      return;
    }
    if (order.paymentStatus === 'paid') {
      res.json({ alreadyPaid: true, order: serializePublicOrder(order) });
      return;
    }
    if (order.status === 'cancelled' || order.status === 'rejected') {
      res.status(400).json({ error: 'This order can no longer be paid.' });
      return;
    }
    if (!order.guestEmail) {
      res.status(400).json({ error: 'Order has no email address for Paystack retry.' });
      return;
    }

    const newReference = generatePaystackReference(order.orderCode);
    const callbackUrl = `${resolveAppOrigin(req)}/?payment=verify&reference=${encodeURIComponent(
      newReference
    )}&order=${encodeURIComponent(order.orderCode)}`;

    const init = await initializePaystackTransaction({
      secretKey,
      email: order.guestEmail,
      amountKobo: order.totalKobo,
      reference: newReference,
      callbackUrl,
      metadata: {
        orderId: order.id,
        orderCode: order.orderCode,
        retry: true,
      },
    });
    if (!init.ok) {
      res.status(502).json({ error: init.error });
      return;
    }

    const [updated] = await db
      .update(orders)
      .set({
        paystackReference: newReference,
        paymentStatus: 'pending',
        status: 'awaiting_payment',
        updatedAt: new Date(),
      })
      .where(and(eq(orders.id, order.id), ne(orders.paymentStatus, 'paid')))
      .returning();

    res.json({
      order: serializePublicOrder(updated ?? order),
      payment: init.data,
    });
  } catch (err) {
    console.error('Paystack retry failed:', err);
    res.status(500).json({ error: 'Unable to restart Paystack payment.' });
  }
});

// Signed Paystack Webhook — verifies HMAC-SHA512 strictly against raw body bytes
app.post('/api/webhooks/paystack', async (req: Request & { rawBody?: Buffer }, res) => {
  const secretKey = getPaystackSecretKey();
  if (!secretKey) {
    res.status(503).json({ error: 'Webhook secret not configured.' });
    return;
  }

  const rawBody = req.rawBody;
  if (!rawBody || rawBody.length === 0) {
    res.status(400).json({ error: 'Raw body unavailable for signature verification.' });
    return;
  }

  const signature = req.get('x-paystack-signature');
  if (!verifyPaystackSignature(rawBody, signature, secretKey)) {
    res.status(401).json({ error: 'Invalid Paystack webhook signature.' });
    return;
  }

  try {
    const rawJson = rawBody.toString('utf8');
    const event = JSON.parse(rawJson) as {
      event?: string;
      data?: {
        id?: number;
        reference?: string;
        amount?: number;
        currency?: string;
        status?: string;
      };
    };

    const eventType = String(event.event ?? '');
    const data = event.data;
    const reference = String(data?.reference ?? '').trim();

    if (!reference) {
      res.status(200).json({ received: true });
      return;
    }

    const [order] = await db
      .select()
      .from(orders)
      .where(eq(orders.paystackReference, reference))
      .limit(1);

    if (!order) {
      // Acknowledge cleanly so Paystack does not retry forever for unrelated references
      res.status(200).json({ received: true });
      return;
    }

    const providerEventId = data?.id
      ? `ps_wh_${eventType}_${data.id}`
      : `ps_wh_${eventType}_${reference}`;

    if (eventType === 'charge.success' && data) {
      const finalized = await finalizeVerifiedPaystackPayment({
        order,
        txData: {
          id: data.id,
          status: data.status || 'success',
          reference,
          amount: Number(data.amount),
          currency: String(data.currency || 'NGN'),
        },
        verifiedVia: 'webhook',
        providerEventId,
        eventType,
        rawPayloadJson: rawJson,
      });
      if (!finalized.ok) {
        console.error('Webhook amount/currency check failed:', finalized.error, order.orderCode);
      }
    } else if (eventType === 'charge.failed' && data) {
      await db.transaction(async (tx) => {
        await tx
          .insert(paymentEvents)
          .values({
            orderId: order.id,
            paystackReference: reference,
            providerEventId,
            eventType,
            amountKobo: Math.round(Number(data.amount) || 0),
            currency: String(data.currency || 'NGN').toUpperCase(),
            status: 'failed',
            verifiedVia: 'webhook',
            rawPayloadJson: rawJson.slice(0, 8000),
          })
          .onConflictDoNothing({ target: paymentEvents.providerEventId });

        await tx
          .update(orders)
          .set({ paymentStatus: 'failed', updatedAt: new Date() })
          .where(and(eq(orders.id, order.id), ne(orders.paymentStatus, 'paid')));
      });
    }

    res.status(200).json({ received: true });
  } catch (err) {
    console.error('Paystack webhook handling failed:', err);
    res.status(500).json({ error: 'Webhook processing error.' });
  }
});

// Guest order tracking by Order Code + Phone (rate-limited, non-sensitive output)
app.post('/api/orders/track', async (req, res) => {
  const ip = req.ip || 'unknown';
  const orderCode = String(req.body?.orderCode ?? '').trim().toUpperCase();
  const phone = String(req.body?.phone ?? '').trim();
  const rateKey = `track:${ip}:${orderCode}`;
  const limit = checkLoginRateLimit(rateKey);
  if (!limit.allowed) {
    res.status(429).json({
      error: `Too many lookup attempts. Please wait ${limit.retryAfterSec}s.`,
    });
    return;
  }

  const phoneDigits = normalizePhoneDigits(phone);
  if (!orderCode || phoneDigits.length < 7) {
    res.status(400).json({ error: 'Enter your order code and phone number.' });
    return;
  }

  try {
    const [order] = await db
      .select()
      .from(orders)
      .where(eq(orders.orderCode, orderCode))
      .limit(1);

    if (
      !order ||
      normalizePhoneDigits(order.guestPhone).slice(-7) !== phoneDigits.slice(-7)
    ) {
      recordFailedLogin(rateKey);
      res.status(404).json({ error: 'No matching order found for that code and phone number.' });
      return;
    }

    clearFailedLogins(rateKey);
    const items = await db
      .select({
        name: orderItems.itemNameSnapshot,
        quantity: orderItems.quantity,
        lineTotalKobo: orderItems.lineTotalKobo,
      })
      .from(orderItems)
      .where(eq(orderItems.orderId, order.id));

    res.json({
      order: {
        ...serializePublicOrder(order),
        items,
      },
    });
  } catch (err) {
    console.error('Track order failed:', err);
    res.status(500).json({ error: 'Unable to track order right now.' });
  }
});

// ──────────────────────────────────────────────────────────────────────────
// Real-time SSE Order Stream (Admin & Staff only)
// ──────────────────────────────────────────────────────────────────────────
app.get(
  '/api/admin/orders/stream',
  requireAuth,
  requireRoles('admin', 'staff'),
  (_req, res) => {
    if (IS_VERCEL) {
      res.status(501).json({
        error:
          'Persistent Server-Sent Events are not supported on Vercel serverless functions. The admin portal uses automatic polling instead.',
      });
      return;
    }
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write('event: connected\ndata: {"ok":true}\n\n');
    orderStreamClients.add(res);
    res.on('close', () => {
      orderStreamClients.delete(res);
    });
  }
);

// ──────────────────────────────────────────────────────────────────────────
// Admin + Staff: Orders & Reservations
// Kitchen rule: online-payment (paystack) orders hidden until payment_status = 'paid'
// ──────────────────────────────────────────────────────────────────────────
app.get(
  '/api/admin/orders',
  requireAuth,
  requireRoles('admin', 'staff'),
  async (_req, res) => {
    try {
      const rows = await db
        .select()
        .from(orders)
        .where(ne(orders.status, 'awaiting_payment'))
        .orderBy(desc(orders.createdAt));

      const orderIds = rows.map((r) => r.id);
      const itemRows =
        orderIds.length > 0
          ? await db
              .select({
                orderId: orderItems.orderId,
                name: orderItems.itemNameSnapshot,
                quantity: orderItems.quantity,
                lineTotalKobo: orderItems.lineTotalKobo,
                specialInstructions: orderItems.specialInstructions,
              })
              .from(orderItems)
              .where(inArray(orderItems.orderId, orderIds))
          : [];
      const itemsByOrder = new Map<
        number,
        Array<{ name: string; quantity: number; lineTotalKobo: number; specialInstructions: string | null }>
      >();
      for (const it of itemRows) {
        const list = itemsByOrder.get(it.orderId) ?? [];
        list.push({
          name: it.name,
          quantity: it.quantity,
          lineTotalKobo: it.lineTotalKobo,
          specialInstructions: it.specialInstructions,
        });
        itemsByOrder.set(it.orderId, list);
      }

      const drivers = await db
        .select({
          id: users.id,
          fullName: users.fullName,
          phone: users.phone,
          isActive: users.isActive,
          inviteStatus: users.inviteStatus,
        })
        .from(users)
        .where(eq(users.role, 'driver'));

      res.json({
        orders: rows.map((r) => ({
          ...r,
          items: itemsByOrder.get(r.id) ?? [],
        })),
        drivers,
      });
    } catch (err) {
      console.error('Fetch admin orders failed:', err);
      res.status(500).json({ error: 'Failed to load orders.' });
    }
  }
);

app.patch(
  '/api/admin/orders/:id',
  requireAuth,
  requireRoles('admin', 'staff'),
  async (req: AuthRequest, res) => {
    const orderId = Number(req.params.id);
    if (!Number.isInteger(orderId) || orderId <= 0) {
      res.status(400).json({ error: 'Invalid order ID.' });
      return;
    }

    try {
      const [existing] = await db
        .select()
        .from(orders)
        .where(eq(orders.id, orderId))
        .limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }

      const patch: Partial<typeof orders.$inferInsert> = {
        updatedAt: new Date(),
      };

      const allowedStatuses = [
        'pending_kitchen',
        'accepted',
        'preparing',
        'ready',
        'out_for_delivery',
        'completed',
        'rejected',
        'cancelled',
      ];
      if (req.body?.status !== undefined) {
        if (
          typeof req.body.status !== 'string' ||
          !allowedStatuses.includes(req.body.status)
        ) {
          res.status(400).json({ error: 'Invalid order status.' });
          return;
        }
        const nextStatus = req.body.status;
        if (existing.status === 'completed' && nextStatus !== 'completed') {
          res.status(409).json({
            error: 'Delivered/completed orders cannot be moved back to an earlier status.',
          });
          return;
        }
        patch.status = nextStatus;
        if (nextStatus === 'completed' && !existing.completedAt) {
          patch.completedAt = new Date();
        }
        // Automatically flag paid online orders for refund when rejected or cancelled
        if (
          (nextStatus === 'rejected' || nextStatus === 'cancelled') &&
          existing.paymentStatus === 'paid' &&
          existing.refundStatus === 'none'
        ) {
          patch.refundStatus = 'needed';
        }
      }

      if (typeof req.body?.rejectionReason === 'string') {
        patch.rejectionReason = req.body.rejectionReason.trim().slice(0, 300);
      }

      if (req.body?.assignedDriverId !== undefined) {
        const dId = req.body.assignedDriverId === null ? null : Number(req.body.assignedDriverId);
        if (dId !== null) {
          const [drv] = await db
            .select({
              id: users.id,
              role: users.role,
              isActive: users.isActive,
              inviteStatus: users.inviteStatus,
            })
            .from(users)
            .where(and(eq(users.id, dId), eq(users.role, 'driver')))
            .limit(1);
          if (!drv) {
            res.status(400).json({ error: 'Driver account not found.' });
            return;
          }
          if (!drv.isActive) {
            res.status(400).json({ error: 'Cannot assign an inactive driver. Choose an active driver.' });
            return;
          }
          if (drv.inviteStatus !== 'active') {
            res.status(400).json({
              error: 'This driver has not accepted their invite link yet. Choose an active driver.',
            });
            return;
          }
          patch.needsReassignment = false;
          patch.reassignmentReason = null;
        }
        patch.assignedDriverId = dId;
      }

      if (req.body?.confirmCashHandover === true) {
        patch.cashHandoverConfirmedBy = req.authUser!.id;
        patch.cashHandoverConfirmedAt = new Date();
        patch.paymentStatus = 'paid';
      }

      const allowedRefund = ['none', 'needed', 'processing', 'refunded'];
      if (
        typeof req.body?.refundStatus === 'string' &&
        allowedRefund.includes(req.body.refundStatus)
      ) {
        patch.refundStatus = req.body.refundStatus;
        if (req.body.refundStatus === 'refunded') {
          patch.paymentStatus = 'refunded';
        }
      }
      if (typeof req.body?.refundNote === 'string') {
        patch.refundNote = req.body.refundNote.trim().slice(0, 400);
      }

      const [updated] = await db
        .update(orders)
        .set(patch)
        .where(eq(orders.id, orderId))
        .returning();

      broadcastOrderEvent('order_updated', { id: updated.id, status: updated.status });

      // Privacy-safe Web Push alerts (zero customer PII on lock screen).
      // On Vercel serverless, wait briefly for sends so the lambda doesn't freeze early.
      const pushTasks: Promise<void>[] = [];
      if (
        updated.assignedDriverId &&
        updated.assignedDriverId !== existing.assignedDriverId
      ) {
        pushTasks.push(
          notifyDriver(updated.assignedDriverId, {
            title: 'New delivery assigned',
            body: `Order ${updated.orderCode} is ready for pickup. Open Driver Dispatch.`,
            url: '/driver',
            tag: `driver-order-${updated.orderCode}`,
          })
        );
      }
      if (updated.status !== existing.status) {
        pushTasks.push(
          notifyOrderCustomer(
            updated.orderCode,
            updated.status.replace(/_/g, ' ')
          )
        );
      }
      if (pushTasks.length > 0) {
        if (IS_VERCEL) {
          await Promise.race([
            Promise.allSettled(pushTasks),
            new Promise((resolve) => setTimeout(resolve, 2500)),
          ]);
        } else {
          void Promise.allSettled(pushTasks);
        }
      }

      const savedItems = await db
        .select({
          name: orderItems.itemNameSnapshot,
          quantity: orderItems.quantity,
          lineTotalKobo: orderItems.lineTotalKobo,
          specialInstructions: orderItems.specialInstructions,
        })
        .from(orderItems)
        .where(eq(orderItems.orderId, updated.id));

      res.json({ order: { ...updated, items: savedItems } });
    } catch (err) {
      console.error('Order update failed:', err);
      res.status(500).json({ error: 'Failed to update order.' });
    }
  }
);

app.get(
  '/api/admin/reservations',
  requireAuth,
  requireRoles('admin', 'staff'),
  async (_req, res) => {
    try {
      const rows = await db
        .select()
        .from(reservations)
        .orderBy(desc(reservations.createdAt));
      res.json({ reservations: rows });
    } catch (err) {
      console.error('Fetch reservations failed:', err);
      res.status(500).json({ error: 'Failed to load reservations.' });
    }
  }
);

// ──────────────────────────────────────────────────────────────────────────
// Admin ONLY: Menu, Categories, Delivery Zones, Settings, Team Accounts
// ──────────────────────────────────────────────────────────────────────────
app.post(
  '/api/admin/categories',
  requireAuth,
  requireRoles('admin'),
  async (req, res) => {
    try {
      const name = String(req.body?.name ?? '').trim();
      if (!name) {
        res.status(400).json({ error: 'Category name is required.' });
        return;
      }
      const slug = slugify(name) || `cat-${Date.now()}`;
      const [created] = await db
        .insert(categories)
        .values({
          name,
          slug,
          shortNote: String(req.body?.shortNote ?? '').trim(),
          sortOrder: Number(req.body?.sortOrder ?? 10),
          isActive: true,
        })
        .returning();
      res.status(201).json({ category: created });
    } catch (err) {
      console.error('Create category failed:', err);
      res.status(500).json({ error: 'Failed to create category (name may already exist).' });
    }
  }
);

app.post(
  '/api/admin/menu-items',
  requireAuth,
  requireRoles('admin'),
  async (req, res) => {
    try {
      const name = String(req.body?.name ?? '').trim();
      const categoryId = Number(req.body?.categoryId);
      const priceNaira = Number(req.body?.priceNaira);
      if (!name || !Number.isInteger(categoryId) || !Number.isFinite(priceNaira) || priceNaira < 0) {
        res.status(400).json({ error: 'Valid name, category, and non-negative price are required.' });
        return;
      }
      const priceKobo = Math.round(priceNaira * 100);
      const slug = `${slugify(name)}-${crypto.randomBytes(2).toString('hex')}`;
      const [created] = await db
        .insert(menuItems)
        .values({
          categoryId,
          slug,
          name,
          shortDescription: String(req.body?.shortDescription ?? '').trim() || 'Prepared fresh to order.',
          fullDescription: String(req.body?.fullDescription ?? req.body?.shortDescription ?? '').trim() || 'Prepared fresh to order.',
          priceKobo,
          imageUrl: req.body?.imageUrl ? String(req.body.imageUrl).trim() : null,
          spiceLevel: String(req.body?.spiceLevel ?? 'Mild'),
          prepTimeMin: Math.max(5, Math.floor(Number(req.body?.prepTimeMin) || 20)),
          isPopular: Boolean(req.body?.isPopular),
          isFeatured: Boolean(req.body?.isFeatured),
          isAvailable: req.body?.isAvailable !== false,
          isSample: Boolean(req.body?.isSample),
        })
        .returning();
      res.status(201).json({ item: created });
    } catch (err) {
      console.error('Create menu item failed:', err);
      res.status(500).json({ error: 'Failed to create menu item.' });
    }
  }
);

app.patch(
  '/api/admin/menu-items/:id',
  requireAuth,
  requireRoles('admin'),
  async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid menu item ID.' });
      return;
    }
    try {
      const patch: Partial<typeof menuItems.$inferInsert> = { updatedAt: new Date() };
      if (typeof req.body?.name === 'string' && req.body.name.trim()) {
        patch.name = req.body.name.trim();
      }
      if (typeof req.body?.shortDescription === 'string') {
        patch.shortDescription = req.body.shortDescription.trim();
      }
      if (req.body?.priceNaira !== undefined) {
        const p = Number(req.body.priceNaira);
        if (!Number.isFinite(p) || p < 0) {
          res.status(400).json({ error: 'Price must be zero or positive.' });
          return;
        }
        patch.priceKobo = Math.round(p * 100);
      }
      if (typeof req.body?.isAvailable === 'boolean') patch.isAvailable = req.body.isAvailable;
      if (typeof req.body?.isPopular === 'boolean') patch.isPopular = req.body.isPopular;
      if (typeof req.body?.isFeatured === 'boolean') patch.isFeatured = req.body.isFeatured;
      if (typeof req.body?.isSample === 'boolean') patch.isSample = req.body.isSample;
      if (typeof req.body?.spiceLevel === 'string') patch.spiceLevel = req.body.spiceLevel;

      const [updated] = await db
        .update(menuItems)
        .set(patch)
        .where(eq(menuItems.id, id))
        .returning();
      if (!updated) {
        res.status(404).json({ error: 'Menu item not found.' });
        return;
      }
      res.json({ item: updated });
    } catch (err) {
      console.error('Update menu item failed:', err);
      res.status(500).json({ error: 'Failed to update menu item.' });
    }
  }
);

app.delete(
  '/api/admin/menu-items/:id',
  requireAuth,
  requireRoles('admin'),
  async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid menu item ID.' });
      return;
    }
    try {
      await db.delete(menuItems).where(eq(menuItems.id, id));
      res.json({ ok: true });
    } catch (err) {
      console.error('Delete menu item failed:', err);
      res.status(500).json({ error: 'Failed to delete menu item.' });
    }
  }
);

app.get(
  '/api/admin/zones',
  requireAuth,
  requireRoles('admin'),
  async (_req, res) => {
    try {
      const rows = await db.select().from(deliveryZones).orderBy(asc(deliveryZones.id));
      res.json({ zones: rows });
    } catch (err) {
      console.error('Fetch zones failed:', err);
      res.status(500).json({ error: 'Failed to load delivery zones.' });
    }
  }
);

app.post(
  '/api/admin/zones',
  requireAuth,
  requireRoles('admin'),
  async (req, res) => {
    try {
      const name = String(req.body?.name ?? '').trim();
      const feeNaira = Number(req.body?.feeNaira);
      const etaMinutes = Math.max(10, Math.floor(Number(req.body?.etaMinutes) || 40));
      if (!name || !Number.isFinite(feeNaira) || feeNaira < 0) {
        res.status(400).json({ error: 'Valid zone name and fee are required.' });
        return;
      }
      const [created] = await db
        .insert(deliveryZones)
        .values({
          name,
          feeKobo: Math.round(feeNaira * 100),
          etaMinutes,
          isActive: true,
          isPlaceholder: false,
        })
        .returning();
      res.status(201).json({ zone: created });
    } catch (err) {
      console.error('Create zone failed:', err);
      res.status(500).json({ error: 'Failed to create delivery zone.' });
    }
  }
);

app.patch(
  '/api/admin/zones/:id',
  requireAuth,
  requireRoles('admin'),
  async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid zone ID.' });
      return;
    }
    try {
      const patch: Partial<typeof deliveryZones.$inferInsert> = {};
      if (typeof req.body?.name === 'string' && req.body.name.trim()) patch.name = req.body.name.trim();
      if (req.body?.feeNaira !== undefined) {
        const fee = Number(req.body.feeNaira);
        if (!Number.isFinite(fee) || fee < 0) {
          res.status(400).json({ error: 'Fee must be non-negative.' });
          return;
        }
        patch.feeKobo = Math.round(fee * 100);
      }
      if (typeof req.body?.isActive === 'boolean') patch.isActive = req.body.isActive;
      patch.isPlaceholder = false;
      const [updated] = await db
        .update(deliveryZones)
        .set(patch)
        .where(eq(deliveryZones.id, id))
        .returning();
      res.json({ zone: updated });
    } catch (err) {
      console.error('Update zone failed:', err);
      res.status(500).json({ error: 'Failed to update delivery zone.' });
    }
  }
);

app.patch(
  '/api/admin/settings',
  requireAuth,
  requireRoles('admin'),
  async (req, res) => {
    try {
      const [current] = await db.select().from(siteSettings).limit(1);
      if (!current) {
        await ensureSeedData();
      }
      const [row] = await db.select().from(siteSettings).limit(1);
      const patch: Partial<typeof siteSettings.$inferInsert> = { updatedAt: new Date() };
      const strFields = [
        'businessName',
        'tagline',
        'addressLine',
        'city',
        'state',
        'phone',
        'whatsapp',
        'email',
        'mapUrl',
        'aboutStory',
      ] as const;
      for (const f of strFields) {
        if (typeof req.body?.[f] === 'string') {
          patch[f] = req.body[f].trim();
        }
      }
      if (typeof req.body?.paystackEnabled === 'boolean') {
        patch.paystackEnabled = req.body.paystackEnabled;
      }
      if (typeof req.body?.codEnabled === 'boolean') {
        patch.codEnabled = req.body.codEnabled;
      }
      if (typeof req.body?.payOnPickupEnabled === 'boolean') {
        patch.payOnPickupEnabled = req.body.payOnPickupEnabled;
      }
      if (req.body?.mapLat === null || req.body?.mapLat === '') {
        patch.mapLat = null;
      } else if (req.body?.mapLat !== undefined) {
        const lat = Number(req.body.mapLat);
        if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
          res.status(400).json({ error: 'Latitude must be between -90 and 90.' });
          return;
        }
        patch.mapLat = lat;
      }
      if (req.body?.mapLng === null || req.body?.mapLng === '') {
        patch.mapLng = null;
      } else if (req.body?.mapLng !== undefined) {
        const lng = Number(req.body.mapLng);
        if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
          res.status(400).json({ error: 'Longitude must be between -180 and 180.' });
          return;
        }
        patch.mapLng = lng;
      }
      if (typeof req.body?.isPlaceholder === 'boolean') {
        patch.isPlaceholder = req.body.isPlaceholder;
      }
      const [updated] = await db
        .update(siteSettings)
        .set(patch)
        .where(eq(siteSettings.id, row.id))
        .returning();
      res.json({ settings: updated });
    } catch (err) {
      console.error('Update settings failed:', err);
      res.status(500).json({ error: 'Failed to update settings.' });
    }
  }
);

// Team accounts (Admin ONLY creates & manages staff and driver accounts)
app.get(
  '/api/admin/team',
  requireAuth,
  requireRoles('admin'),
  async (_req, res) => {
    try {
      const rows = await db
        .select({
          id: users.id,
          email: users.email,
          fullName: users.fullName,
          phone: users.phone,
          role: users.role,
          isActive: users.isActive,
          inviteStatus: users.inviteStatus,
          createdAt: users.createdAt,
        })
        .from(users)
        .where(inArray(users.role, ['admin', 'staff', 'driver']))
        .orderBy(asc(users.role), asc(users.fullName));

      const activeCounts = await db
        .select({
          driverId: orders.assignedDriverId,
          count: sql<number>`count(*)::int`,
        })
        .from(orders)
        .where(
          notInArray(orders.status, ['completed', 'rejected', 'cancelled'])
        )
        .groupBy(orders.assignedDriverId);

      const countByDriver = new Map<number, number>();
      for (const c of activeCounts) {
        if (c.driverId !== null) countByDriver.set(c.driverId, c.count);
      }

      const team = rows.map((m) => ({
        ...m,
        activeDeliveriesCount: countByDriver.get(m.id) ?? 0,
      }));

      res.json({ team });
    } catch (err) {
      console.error('Fetch team failed:', err);
      res.status(500).json({ error: 'Failed to load team accounts.' });
    }
  }
);

app.post(
  '/api/admin/team',
  requireAuth,
  requireRoles('admin'),
  async (req: AuthRequest, res) => {
    try {
      const email = String(req.body?.email ?? '').trim().toLowerCase();
      const fullName = String(req.body?.fullName ?? '').trim();
      const phone = String(req.body?.phone ?? '').trim();
      const role = String(req.body?.role ?? '').trim();
      const password = String(req.body?.password ?? '');

      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ error: 'Valid email is required.' });
        return;
      }
      if (!fullName) {
        res.status(400).json({ error: 'Full name is required.' });
        return;
      }
      if (role !== 'staff' && role !== 'driver') {
        res.status(400).json({ error: 'Role must be staff or driver.' });
        return;
      }

      // Drivers use secure expiring invite links so they set their own password
      if (role === 'driver') {
        if (!phone) {
          res.status(400).json({ error: 'Phone number is required for driver accounts.' });
          return;
        }
        const { rawToken, tokenHash } = generateInviteToken();
        const expiresAt = new Date(Date.now() + INVITE_TTL_HOURS * 60 * 60 * 1000);

        const created = await db.transaction(async (tx) => {
          const [member] = await tx
            .insert(users)
            .values({
              email,
              fullName,
              phone,
              role: 'driver',
              passwordHash: null,
              isActive: true,
              inviteStatus: 'pending',
            })
            .returning({
              id: users.id,
              email: users.email,
              fullName: users.fullName,
              phone: users.phone,
              role: users.role,
              isActive: users.isActive,
              inviteStatus: users.inviteStatus,
              createdAt: users.createdAt,
            });

          await tx.insert(driverInvites).values({
            userId: member.id,
            email: member.email,
            tokenHash,
            expiresAt,
            createdBy: req.authUser!.id,
          });

          return member;
        });

        const inviteUrl = `${resolveAppOrigin(req)}/driver-invite?token=${encodeURIComponent(rawToken)}`;
        const emailResult = await sendDriverInviteEmail({
          to: created.email,
          driverName: created.fullName,
          inviteUrl,
          expiresHours: INVITE_TTL_HOURS,
        });

        res.status(201).json({
          member: created,
          inviteUrl,
          inviteExpiresAt: expiresAt,
          emailSent: emailResult.sent,
          emailReason: emailResult.reason ?? null,
        });
        return;
      }

      // Staff account created with admin-chosen password
      if (password.length < 8) {
        res.status(400).json({ error: 'Password must be at least 8 characters.' });
        return;
      }

      const passwordHash = hashPassword(password);
      const [created] = await db
        .insert(users)
        .values({
          email,
          fullName,
          phone,
          role: 'staff',
          passwordHash,
          isActive: true,
          inviteStatus: 'active',
        })
        .returning({
          id: users.id,
          email: users.email,
          fullName: users.fullName,
          phone: users.phone,
          role: users.role,
          isActive: users.isActive,
          inviteStatus: users.inviteStatus,
          createdAt: users.createdAt,
        });

      res.status(201).json({ member: created });
    } catch (err) {
      console.error('Create team member failed:', err);
      res.status(500).json({ error: 'Failed to create account (email may already exist).' });
    }
  }
);

app.post(
  '/api/admin/team/:id/resend-invite',
  requireAuth,
  requireRoles('admin'),
  async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid account ID.' });
      return;
    }
    try {
      const [driver] = await db
        .select()
        .from(users)
        .where(and(eq(users.id, id), eq(users.role, 'driver')))
        .limit(1);
      if (!driver) {
        res.status(404).json({ error: 'Driver account not found.' });
        return;
      }
      if (!driver.isActive) {
        res.status(400).json({ error: 'Reactivate this driver before resending an invite.' });
        return;
      }

      const { rawToken, tokenHash } = generateInviteToken();
      const expiresAt = new Date(Date.now() + INVITE_TTL_HOURS * 60 * 60 * 1000);

      await db.transaction(async (tx) => {
        await tx
          .update(driverInvites)
          .set({ revokedAt: new Date() })
          .where(
            and(
              eq(driverInvites.userId, driver.id),
              isNull(driverInvites.usedAt),
              isNull(driverInvites.revokedAt)
            )
          );
        await tx.insert(driverInvites).values({
          userId: driver.id,
          email: driver.email,
          tokenHash,
          expiresAt,
          createdBy: req.authUser!.id,
        });
      });

      const inviteUrl = `${resolveAppOrigin(req)}/driver-invite?token=${encodeURIComponent(rawToken)}`;
      const emailResult = await sendDriverInviteEmail({
        to: driver.email,
        driverName: driver.fullName,
        inviteUrl,
        expiresHours: INVITE_TTL_HOURS,
      });

      res.json({
        inviteUrl,
        inviteExpiresAt: expiresAt,
        emailSent: emailResult.sent,
        emailReason: emailResult.reason ?? null,
      });
    } catch (err) {
      console.error('Resend driver invite failed:', err);
      res.status(500).json({ error: 'Failed to resend invite link.' });
    }
  }
);

app.patch(
  '/api/admin/team/:id',
  requireAuth,
  requireRoles('admin'),
  async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid account ID.' });
      return;
    }
    try {
      const [existing] = await db
        .select()
        .from(users)
        .where(and(eq(users.id, id), ne(users.role, 'admin')))
        .limit(1);

      if (!existing) {
        res.status(404).json({ error: 'Staff/driver account not found.' });
        return;
      }

      const patch: Partial<typeof users.$inferInsert> = { updatedAt: new Date() };
      let shouldBumpTokenVersion = false;
      let emailChanged = false;
      let deactivating = false;
      let newInviteResult: {
        inviteUrl: string;
        inviteExpiresAt: Date;
        emailSent: boolean;
        emailReason: string | null;
      } | null = null;

      if (typeof req.body?.fullName === 'string' && req.body.fullName.trim()) {
        patch.fullName = req.body.fullName.trim();
      }
      if (typeof req.body?.phone === 'string') {
        patch.phone = req.body.phone.trim();
      }
      if (typeof req.body?.email === 'string') {
        const nextEmail = req.body.email.trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
          res.status(400).json({ error: 'Valid email address is required.' });
          return;
        }
        if (nextEmail !== existing.email) {
          patch.email = nextEmail;
          shouldBumpTokenVersion = true;
          emailChanged = true;
          if (existing.role === 'driver') {
            patch.inviteStatus = 'pending';
            patch.passwordHash = null;
          }
        }
      }
      if (typeof req.body?.isActive === 'boolean') {
        patch.isActive = req.body.isActive;
        if (!req.body.isActive && existing.isActive) {
          deactivating = true;
          shouldBumpTokenVersion = true;
        }
      }
      if (
        existing.role === 'staff' &&
        typeof req.body?.password === 'string' &&
        req.body.password.length >= 8
      ) {
        patch.passwordHash = hashPassword(req.body.password);
        shouldBumpTokenVersion = true;
      }

      if (shouldBumpTokenVersion) {
        patch.tokenVersion = existing.tokenVersion + 1;
      }

      let flaggedDeliveriesCount = 0;

      const updated = await db.transaction(async (tx) => {
        const [row] = await tx
          .update(users)
          .set(patch)
          .where(and(eq(users.id, id), ne(users.role, 'admin')))
          .returning({
            id: users.id,
            email: users.email,
            fullName: users.fullName,
            phone: users.phone,
            role: users.role,
            isActive: users.isActive,
            inviteStatus: users.inviteStatus,
          });

        if (deactivating || emailChanged) {
          // Revoke all pending invite tokens for this account
          await tx
            .update(driverInvites)
            .set({ revokedAt: new Date() })
            .where(
              and(
                eq(driverInvites.userId, id),
                isNull(driverInvites.usedAt),
                isNull(driverInvites.revokedAt)
              )
            );
        }

        if (deactivating) {
          // Remove push subscriptions so deactivated account stops getting alerts
          await tx.delete(pushSubscriptions).where(eq(pushSubscriptions.userId, id));

          // Flag unfinished deliveries for reassignment immediately
          if (existing.role === 'driver') {
            const flagged = await tx
              .update(orders)
              .set({
                needsReassignment: true,
                reassignmentReason: 'Assigned driver was deactivated',
                updatedAt: new Date(),
              })
              .where(
                and(
                  eq(orders.assignedDriverId, id),
                  notInArray(orders.status, ['completed', 'rejected', 'cancelled'])
                )
              )
              .returning({ id: orders.id });
            flaggedDeliveriesCount = flagged.length;
          }
        }

        return row;
      });

      // Automatically generate a fresh invite link if admin changed a driver's email
      if (emailChanged && existing.role === 'driver' && updated.isActive) {
        const { rawToken, tokenHash } = generateInviteToken();
        const expiresAt = new Date(Date.now() + INVITE_TTL_HOURS * 60 * 60 * 1000);
        await db.insert(driverInvites).values({
          userId: updated.id,
          email: updated.email,
          tokenHash,
          expiresAt,
          createdBy: req.authUser!.id,
        });
        const inviteUrl = `${resolveAppOrigin(req)}/driver-invite?token=${encodeURIComponent(rawToken)}`;
        const emailResult = await sendDriverInviteEmail({
          to: updated.email,
          driverName: updated.fullName,
          inviteUrl,
          expiresHours: INVITE_TTL_HOURS,
        });
        newInviteResult = {
          inviteUrl,
          inviteExpiresAt: expiresAt,
          emailSent: emailResult.sent,
          emailReason: emailResult.reason ?? null,
        };
      }

      if (flaggedDeliveriesCount > 0) {
        broadcastOrderEvent('reassignment_needed', { driverId: id, count: flaggedDeliveriesCount });
      }

      res.json({
        member: updated,
        flaggedDeliveriesCount,
        ...(newInviteResult ? { invite: newInviteResult } : {}),
      });
    } catch (err) {
      console.error('Update team member failed:', err);
      res.status(500).json({ error: 'Failed to update account (email may already be in use).' });
    }
  }
);

app.delete(
  '/api/admin/team/:id',
  requireAuth,
  requireRoles('admin'),
  async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid account ID.' });
      return;
    }
    try {
      const [existing] = await db
        .select()
        .from(users)
        .where(and(eq(users.id, id), ne(users.role, 'admin')))
        .limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Staff/driver account not found.' });
        return;
      }

      let flaggedDeliveriesCount = 0;
      await db.transaction(async (tx) => {
        if (existing.role === 'driver') {
          const flagged = await tx
            .update(orders)
            .set({
              assignedDriverId: null,
              needsReassignment: true,
              reassignmentReason: 'Assigned driver was removed',
              updatedAt: new Date(),
            })
            .where(
              and(
                eq(orders.assignedDriverId, id),
                notInArray(orders.status, ['completed', 'rejected', 'cancelled'])
              )
            )
            .returning({ id: orders.id });
          flaggedDeliveriesCount = flagged.length;
        }
        await tx.delete(pushSubscriptions).where(eq(pushSubscriptions.userId, id));
        await tx.delete(driverInvites).where(eq(driverInvites.userId, id));
        await tx.delete(users).where(and(eq(users.id, id), ne(users.role, 'admin')));
      });

      if (flaggedDeliveriesCount > 0) {
        broadcastOrderEvent('reassignment_needed', { driverId: id, count: flaggedDeliveriesCount });
      }
      res.json({ ok: true, flaggedDeliveriesCount });
    } catch (err) {
      console.error('Delete team member failed:', err);
      res.status(500).json({ error: 'Failed to remove account.' });
    }
  }
);

// ──────────────────────────────────────────────────────────────────────────
// Driver Portal API: ONLY assigned deliveries & ONLY allowed fields!
// Never returns revenue, fees, discounts, payment records, emails, or other orders.
// Hides customer details & map location once delivery is completed!
// ──────────────────────────────────────────────────────────────────────────
app.get(
  '/api/driver/deliveries',
  requireAuth,
  requireRoles('driver'),
  async (req: AuthRequest, res) => {
    try {
      const driverId = req.authUser!.id;
      const rows = await db
        .select({
          id: orders.id,
          orderCode: orders.orderCode,
          status: orders.status,
          guestName: orders.guestName,
          guestPhone: orders.guestPhone,
          streetAddress: orders.streetAddress,
          landmark: orders.landmark,
          gpsLat: orders.gpsLat,
          gpsLng: orders.gpsLng,
          deliveryInstructions: orders.deliveryInstructions,
          paymentMethod: orders.paymentMethod,
          paymentStatus: orders.paymentStatus,
          totalKobo: orders.totalKobo,
          cashCollectedKobo: orders.cashCollectedKobo,
          cashHandoverConfirmedAt: orders.cashHandoverConfirmedAt,
          completedAt: orders.completedAt,
        })
        .from(orders)
        .where(eq(orders.assignedDriverId, driverId))
        .orderBy(desc(orders.createdAt));

      const orderIds = rows.map((r) => r.id);
      const itemsRows =
        orderIds.length > 0
          ? await db
              .select({
                orderId: orderItems.orderId,
                name: orderItems.itemNameSnapshot,
                quantity: orderItems.quantity,
              })
              .from(orderItems)
              .where(inArray(orderItems.orderId, orderIds))
          : [];
      const itemsByOrder = new Map<number, Array<{ name: string; quantity: number }>>();
      for (const it of itemsRows) {
        const list = itemsByOrder.get(it.orderId) ?? [];
        list.push({ name: it.name, quantity: it.quantity });
        itemsByOrder.set(it.orderId, list);
      }

      const sanitized = rows.map((o) => {
        const isDone = o.status === 'completed';
        const hasCoords = o.gpsLat !== null && o.gpsLng !== null;
        return {
          id: o.id,
          orderCode: o.orderCode,
          status: o.status,
          customerName: isDone ? null : o.guestName,
          customerPhone: isDone ? null : o.guestPhone,
          streetAddress: isDone ? null : o.streetAddress,
          landmark: isDone ? null : o.landmark,
          mapLocation: isDone || !hasCoords ? null : { lat: o.gpsLat!, lng: o.gpsLng! },
          deliveryInstructions: isDone ? null : o.deliveryInstructions,
          items: itemsByOrder.get(o.id) ?? [],
          cashToCollectKobo:
            o.paymentMethod === 'cod' && o.paymentStatus !== 'paid' ? o.totalKobo : 0,
          cashCollectedKobo: o.cashCollectedKobo,
          cashHandoverConfirmed: Boolean(o.cashHandoverConfirmedAt),
          completedAt: o.completedAt,
        };
      });

      res.json({ deliveries: sanitized });
    } catch (err) {
      console.error('Driver deliveries fetch failed:', err);
      res.status(500).json({ error: 'Failed to load assigned deliveries.' });
    }
  }
);

app.patch(
  '/api/driver/deliveries/:id',
  requireAuth,
  requireRoles('driver'),
  async (req: AuthRequest, res) => {
    const orderId = Number(req.params.id);
    if (!Number.isInteger(orderId) || orderId <= 0) {
      res.status(400).json({ error: 'Invalid order ID.' });
      return;
    }
    try {
      const [existing] = await db
        .select()
        .from(orders)
        .where(
          and(eq(orders.id, orderId), eq(orders.assignedDriverId, req.authUser!.id))
        )
        .limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Assigned delivery not found.' });
        return;
      }

      const action = String(req.body?.action ?? '');
      const patch: Partial<typeof orders.$inferInsert> = { updatedAt: new Date() };

      if (existing.status === 'completed') {
        res.status(409).json({
          error: 'Delivered orders cannot be moved back to an earlier status.',
        });
        return;
      }
      if (existing.status === 'rejected' || existing.status === 'cancelled') {
        res.status(409).json({
          error: 'This order is closed and can no longer be updated.',
        });
        return;
      }

      if (action === 'picked_up') {
        patch.status = 'out_for_delivery';
      } else if (action === 'delivered') {
        patch.status = 'completed';
        patch.completedAt = new Date();
        if (req.body?.cashCollected === true && existing.paymentMethod === 'cod') {
          patch.cashCollectedKobo = existing.totalKobo;
          patch.cashCollectedAt = new Date();
        }
      } else {
        res.status(400).json({ error: 'Unsupported delivery action.' });
        return;
      }

      const [updated] = await db
        .update(orders)
        .set(patch)
        .where(eq(orders.id, orderId))
        .returning();

      broadcastOrderEvent('order_updated', { id: updated.id, status: updated.status });
      res.json({ ok: true, status: updated.status });
    } catch (err) {
      console.error('Driver delivery update failed:', err);
      res.status(500).json({ error: 'Failed to update delivery status.' });
    }
  }
);

// Return JSON 404 for unknown /api/* routes instead of HTML fallback
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Express JSON error handler for unexpected server errors
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error('Unhandled API error:', err);
  if (!res.headersSent) {
    res.status(500).json({ error: 'Internal server error.' });
  }
});
