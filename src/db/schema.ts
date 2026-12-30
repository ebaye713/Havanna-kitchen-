import {
  boolean,
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// Roles: 'customer' | 'staff' | 'driver' | 'admin'
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').unique(), // Firebase Auth UID for Google-authenticated users
  email: text('email').notNull().unique(),
  fullName: text('full_name').notNull(),
  phone: text('phone').default(''),
  role: text('role').notNull().default('customer'), // customer | staff | driver | admin
  passwordHash: text('password_hash'), // scrypt salt:hash for admin-created staff/driver accounts
  isActive: boolean('is_active').notNull().default(true),
  tokenVersion: integer('token_version').notNull().default(1), // Incremented on deactivation/email change/password reset for immediate revocation
  inviteStatus: text('invite_status').notNull().default('active'), // pending | active
  referralCode: text('referral_code').unique(),
  loyaltyPoints: integer('loyalty_points').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Editable business settings & admin-switchable payment methods
export const siteSettings = pgTable('site_settings', {
  id: serial('id').primaryKey(),
  businessName: text('business_name').notNull().default("Havanna's KITCHEN"),
  tagline: text('tagline').notNull().default('Warm Cross River hospitality, cooked fresh to order.'),
  addressLine: text('address_line').notNull().default('[Placeholder: Street address & landmark in Ikom — edit in Admin]'),
  city: text('city').notNull().default('Ikom'),
  state: text('state').notNull().default('Cross River State'),
  phone: text('phone').notNull().default('[Placeholder: +234 XXX XXX XXXX — edit in Admin]'),
  whatsapp: text('whatsapp').notNull().default('[Placeholder: WhatsApp order line — edit in Admin]'),
  email: text('email').notNull().default('[Placeholder: hello@havannaskitchen.example — edit in Admin]'),
  mapUrl: text('map_url').notNull().default(''),
  mapLat: doublePrecision('map_lat'),
  mapLng: doublePrecision('map_lng'),
  aboutStory: text('about_story').notNull().default("[Placeholder: Add the founding story of Havanna's KITCHEN in Ikom.]"),
  // Switchable payment methods (admin-controlled)
  paystackEnabled: boolean('paystack_enabled').notNull().default(true),
  codEnabled: boolean('cod_enabled').notNull().default(true),
  payOnPickupEnabled: boolean('pay_on_pickup_enabled').notNull().default(true),
  // Currency & loyalty config
  taxRateBps: integer('tax_rate_bps').notNull().default(0),
  pointsPer1000Naira: integer('points_per_1000_naira').notNull().default(10),
  isPlaceholder: boolean('is_placeholder').notNull().default(true),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const operatingHours = pgTable('operating_hours', {
  id: serial('id').primaryKey(),
  dayOfWeek: integer('day_of_week').notNull().unique(), // 0 = Sun ... 6 = Sat
  dayLabel: text('day_label').notNull(),
  openTime: text('open_time').notNull(),
  closeTime: text('close_time').notNull(),
  isClosed: boolean('is_closed').notNull().default(false),
  isPlaceholder: boolean('is_placeholder').notNull().default(true),
});

export const categories = pgTable('categories', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  shortNote: text('short_note').notNull().default(''),
  imageUrl: text('image_url'),
  sortOrder: integer('sort_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const menuItems = pgTable('menu_items', {
  id: serial('id').primaryKey(),
  categoryId: integer('category_id')
    .references(() => categories.id, { onDelete: 'restrict' })
    .notNull(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  shortDescription: text('short_description').notNull(),
  fullDescription: text('full_description').notNull(),
  priceKobo: integer('price_kobo').notNull(), // Integer kobo (₦5,800 = 580000)
  imageUrl: text('image_url'),
  isPopular: boolean('is_popular').notNull().default(false),
  isFeatured: boolean('is_featured').notNull().default(false),
  isAvailable: boolean('is_available').notNull().default(true),
  spiceLevel: text('spice_level').notNull().default('Mild'),
  prepTimeMin: integer('prep_time_min').notNull().default(20),
  dietaryNote: text('dietary_note'),
  isSample: boolean('is_sample').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const deliveryZones = pgTable('delivery_zones', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  feeKobo: integer('fee_kobo').notNull(),
  minOrderKobo: integer('min_order_kobo').notNull().default(0),
  etaMinutes: integer('eta_minutes').notNull().default(40),
  isActive: boolean('is_active').notNull().default(true),
  isPlaceholder: boolean('is_placeholder').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const promoCodes = pgTable('promo_codes', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  discountType: text('discount_type').notNull().default('percent'), // percent | fixed_kobo
  value: integer('value').notNull(),
  minSubtotalKobo: integer('min_subtotal_kobo').notNull().default(0),
  maxDiscountKobo: integer('max_discount_kobo'),
  usageLimit: integer('usage_limit'),
  usedCount: integer('used_count').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  isSample: boolean('is_sample').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Orders table ready for Phase 3 Paystack / COD / Pay on Pickup + Driver workflow + Refunds
export const orders = pgTable('orders', {
  id: serial('id').primaryKey(),
  orderCode: text('order_code').notNull().unique(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  guestName: text('guest_name').notNull(),
  guestPhone: text('guest_phone').notNull(),
  guestEmail: text('guest_email'),
  fulfillment: text('fulfillment').notNull(), // delivery | pickup
  deliveryZoneId: integer('delivery_zone_id').references(() => deliveryZones.id, {
    onDelete: 'set null',
  }),
  streetAddress: text('street_address'),
  landmark: text('landmark'),
  gpsLat: doublePrecision('gps_lat'),
  gpsLng: doublePrecision('gps_lng'),
  deliveryInstructions: text('delivery_instructions'),
  // Server-calculated amounts in integer kobo
  subtotalKobo: integer('subtotal_kobo').notNull(),
  deliveryFeeKobo: integer('delivery_fee_kobo').notNull().default(0),
  discountKobo: integer('discount_kobo').notNull().default(0),
  taxKobo: integer('tax_kobo').notNull().default(0),
  totalKobo: integer('total_kobo').notNull(),
  // Payment method: 'paystack' | 'cod' | 'pay_on_pickup'
  paymentMethod: text('payment_method').notNull(),
  paymentStatus: text('payment_status').notNull().default('pending'), // pending | paid | failed | refunded
  paystackReference: text('paystack_reference').unique(),
  // Refund tracking for rejected/cancelled paid orders
  refundStatus: text('refund_status').notNull().default('none'), // none | needed | processing | refunded
  refundNote: text('refund_note'),
  // Fulfillment status: awaiting_payment | pending_kitchen | accepted | preparing | ready | out_for_delivery | completed | rejected | cancelled
  status: text('status').notNull().default('pending_kitchen'),
  rejectionReason: text('rejection_reason'),
  // Driver assignment & cash handover tracking
  assignedDriverId: integer('assigned_driver_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  needsReassignment: boolean('needs_reassignment').notNull().default(false),
  reassignmentReason: text('reassignment_reason'),
  cashCollectedKobo: integer('cash_collected_kobo'),
  cashCollectedAt: timestamp('cash_collected_at'),
  cashHandoverConfirmedBy: integer('cash_handover_confirmed_by').references(() => users.id, {
    onDelete: 'set null',
  }),
  cashHandoverConfirmedAt: timestamp('cash_handover_confirmed_at'),
  completedAt: timestamp('completed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const orderItems = pgTable('order_items', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id')
    .references(() => orders.id, { onDelete: 'cascade' })
    .notNull(),
  menuItemId: integer('menu_item_id').references(() => menuItems.id, {
    onDelete: 'set null',
  }),
  itemNameSnapshot: text('item_name_snapshot').notNull(),
  unitPriceKobo: integer('unit_price_kobo').notNull(),
  modifiersJson: text('modifiers_json').notNull().default('[]'),
  modifiersTotalKobo: integer('modifiers_total_kobo').notNull().default(0),
  quantity: integer('quantity').notNull(),
  lineTotalKobo: integer('line_total_kobo').notNull(),
  specialInstructions: text('special_instructions').default(''),
});

// Idempotency ledger for Paystack webhooks & verify calls
export const paymentEvents = pgTable(
  'payment_events',
  {
    id: serial('id').primaryKey(),
    orderId: integer('order_id')
      .references(() => orders.id, { onDelete: 'cascade' })
      .notNull(),
    paystackReference: text('paystack_reference').notNull(),
    providerEventId: text('provider_event_id').notNull(),
    eventType: text('event_type').notNull(),
    amountKobo: integer('amount_kobo').notNull(),
    currency: text('currency').notNull().default('NGN'),
    status: text('status').notNull(),
    verifiedVia: text('verified_via').notNull(), // webhook | verify_api
    rawPayloadJson: text('raw_payload_json').notNull(),
    processedAt: timestamp('processed_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('payment_events_provider_event_uidx').on(table.providerEventId)]
);

export const reservationSlots = pgTable('reservation_slots', {
  id: serial('id').primaryKey(),
  dayOfWeek: integer('day_of_week').notNull(), // 0..6
  slotTime: text('slot_time').notNull(), // e.g., '6:30 PM'
  maxCapacityGuests: integer('max_capacity_guests').notNull().default(24),
  isActive: boolean('is_active').notNull().default(true),
});

export const reservations = pgTable('reservations', {
  id: serial('id').primaryKey(),
  bookingCode: text('booking_code').notNull().unique(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  guestName: text('guest_name').notNull(),
  guestPhone: text('guest_phone').notNull(),
  guestEmail: text('guest_email'),
  reservationDate: text('reservation_date').notNull(), // YYYY-MM-DD
  slotTime: text('slot_time').notNull(),
  partySize: integer('party_size').notNull(),
  seatingNote: text('seating_note'),
  status: text('status').notNull().default('pending'), // pending | confirmed | seated | completed | cancelled | no_show
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const newsletterSubscribers = pgTable('newsletter_subscribers', {
  id: serial('id').primaryKey(),
  email: text('email').notNull().unique(),
  consentedAt: timestamp('consented_at').defaultNow().notNull(),
});

// Web Push subscriptions for guests, customers, staff, drivers & admin
export const pushSubscriptions = pgTable('push_subscriptions', {
  id: serial('id').primaryKey(),
  endpoint: text('endpoint').notNull().unique(),
  p256dh: text('p256dh').notNull(),
  auth: text('auth').notNull(),
  // Scope: 'customer' | 'staff' | 'driver' | 'admin'
  roleScope: text('role_scope').notNull().default('customer'),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
  // Guest tracking association (order/booking updates without requiring login)
  orderCode: text('order_code'),
  bookingCode: text('booking_code'),
  // Promotions require separate explicit opt-in
  promotionsOptIn: boolean('promotions_opt_in').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Single-use expiring driver invite tokens (stored strictly as SHA-256 hashes)
export const driverInvites = pgTable('driver_invites', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  email: text('email').notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: timestamp('expires_at').notNull(),
  usedAt: timestamp('used_at'),
  revokedAt: timestamp('revoked_at'),
  createdBy: integer('created_by').references(() => users.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

