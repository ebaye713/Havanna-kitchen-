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
  pushSubscriptions,
  reservations,
  siteSettings,
  users,
} from '../db/schema.ts';
import { sendDriverInviteEmail } from '../lib/email.ts';
import {
  getVapidPublicKey,
  notifyDriver,
  notifyOrderCustomer,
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

// Preserve raw body for Paystack HMAC-SHA512 webhook verification in Phase 3
app.use(
  express.json({
    limit: '1mb',
    verify: (req: Request & { rawBody?: Buffer }, _res, buf) => {
      if (req.originalUrl?.startsWith('/api/webhooks/paystack')) {
        req.rawBody = buf;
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
// Server-Side Order Creation Preview (Fee calculated strictly from DB zone!)
// Online payment verification/Paystack init connects in Phase 3
// ──────────────────────────────────────────────────────────────────────────
app.post('/api/orders/preview', async (req, res) => {
  try {
    const { fulfillment, deliveryZoneId, paymentMethod, lines } = req.body ?? {};
    if (fulfillment !== 'delivery' && fulfillment !== 'pickup') {
      res.status(400).json({ error: 'Choose delivery or pickup.' });
      return;
    }
    if (!Array.isArray(lines) || lines.length === 0) {
      res.status(400).json({ error: 'Cart is empty.' });
      return;
    }

    const [settings] = await db.select().from(siteSettings).limit(1);
    if (paymentMethod === 'paystack' && settings && !settings.paystackEnabled) {
      res.status(400).json({ error: 'Online Paystack payment is currently disabled.' });
      return;
    }
    if (paymentMethod === 'cod' && settings && !settings.codEnabled) {
      res.status(400).json({ error: 'Cash on delivery is currently disabled.' });
      return;
    }
    if (paymentMethod === 'pay_on_pickup' && settings && !settings.payOnPickupEnabled) {
      res.status(400).json({ error: 'Pay on pickup is currently disabled.' });
      return;
    }

    let deliveryFeeKobo = 0;
    let zoneName: string | null = null;
    if (fulfillment === 'delivery') {
      const zId = Number(deliveryZoneId);
      if (!Number.isInteger(zId) || zId <= 0) {
        res.status(400).json({ error: 'Select a valid delivery zone or choose pickup.' });
        return;
      }
      const [zone] = await db
        .select()
        .from(deliveryZones)
        .where(and(eq(deliveryZones.id, zId), eq(deliveryZones.isActive, true)))
        .limit(1);
      if (!zone) {
        res.status(400).json({
          error: 'Selected area is not covered for delivery. Please choose pickup.',
        });
        return;
      }
      deliveryFeeKobo = zone.feeKobo;
      zoneName = zone.name;
    }

    const requestedIds = lines
      .map((l: { menuItemId?: number }) => Number(l.menuItemId))
      .filter((n) => Number.isInteger(n) && n > 0);
    const dbItems =
      requestedIds.length > 0
        ? await db.select().from(menuItems).where(inArray(menuItems.id, requestedIds))
        : [];
    const itemMap = new Map(dbItems.map((i) => [i.id, i]));

    let subtotalKobo = 0;
    for (const line of lines as Array<{ menuItemId?: number; quantity?: number }>) {
      const dbItem = itemMap.get(Number(line.menuItemId));
      const qty = Math.max(1, Math.min(20, Math.floor(Number(line.quantity) || 1)));
      if (dbItem && dbItem.isAvailable) {
        subtotalKobo += dbItem.priceKobo * qty;
      }
    }

    const totalKobo = subtotalKobo + deliveryFeeKobo;
    res.json({
      subtotalKobo,
      deliveryFeeKobo,
      zoneName,
      totalKobo,
      currency: 'NGN',
    });
  } catch (err) {
    console.error('Order preview error:', err);
    res.status(500).json({ error: 'Failed to calculate totals.' });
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

      res.json({ orders: rows, drivers });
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
      if (typeof req.body?.status === 'string' && allowedStatuses.includes(req.body.status)) {
        patch.status = req.body.status;
        if (req.body.status === 'completed') {
          patch.completedAt = new Date();
        }
        // Automatically flag paid online orders for refund when rejected or cancelled
        if (
          (req.body.status === 'rejected' || req.body.status === 'cancelled') &&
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

      res.json({ order: updated });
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
