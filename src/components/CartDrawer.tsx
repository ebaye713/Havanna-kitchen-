import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Loader2,
  LocateFixed,
  Lock,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import { DELIVERY_ZONES, MENU_ITEMS, SITE_SETTINGS } from '../data/sampleData';
import { formatNaira, formatOrderStatus } from '../lib/format';
import type { CartItem, DeliveryZone } from '../types';
import { MediaImage } from './MediaImage';
import { PushOptInCard } from './PushOptInCard';

export interface LivePaymentFlags {
  paystackEnabled: boolean;
  codEnabled: boolean;
  payOnPickupEnabled: boolean;
}

interface CartDrawerProps {
  open: boolean;
  items: CartItem[];
  liveZones?: DeliveryZone[];
  paymentFlags?: LivePaymentFlags;
  onClose: () => void;
  onUpdateQty: (cartKey: string, delta: number) => void;
  onRemoveItem: (cartKey: string) => void;
  onClearCart: () => void;
}

type CheckoutStep = 'cart' | 'fulfillment' | 'details' | 'promo' | 'review' | 'confirmed';
type PaymentMethod = 'paystack' | 'cod' | 'pay_on_pickup';

interface ServerPreview {
  subtotalKobo: number;
  deliveryFeeKobo: number;
  discountKobo: number;
  taxKobo: number;
  zoneName: string | null;
  appliedPromoCode: string | null;
  promoMessage: string | null;
  totalKobo: number;
  paystackConfigured: boolean;
}

interface ConfirmedOrder {
  orderCode: string;
  fulfillment: string;
  status: string;
  paymentMethod: string;
  paymentStatus: string;
  totalKobo: number;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function toOrderLines(items: CartItem[]) {
  return items.map((line) => ({
    menuItemId: line.menuItemId,
    slug:
      line.slug ??
      MENU_ITEMS.find((m) => m.id === line.menuItemId)?.slug ??
      undefined,
    quantity: line.quantity,
    modifiers: line.modifiers.map((m) => ({
      optionId: m.optionId,
    })),
    specialInstructions: line.specialInstructions,
  }));
}

export function CartDrawer({
  open,
  items,
  liveZones,
  paymentFlags = { paystackEnabled: true, codEnabled: true, payOnPickupEnabled: true },
  onClose,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
}: CartDrawerProps) {
  const zones = liveZones && liveZones.length > 0 ? liveZones : DELIVERY_ZONES;

  const [step, setStep] = useState<CheckoutStep>('cart');
  const [fulfillment, setFulfillment] = useState<'delivery' | 'pickup'>('delivery');
  const [zoneId, setZoneId] = useState<string>(zones[0]?.id ?? '');
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [streetAddress, setStreetAddress] = useState('');
  const [landmark, setLandmark] = useState('');
  const [deliveryInstructions, setDeliveryInstructions] = useState('');
  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('paystack');
  const [promoInput, setPromoInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<string | null>(null);
  const [promoMessage, setPromoMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [serverPreview, setServerPreview] = useState<ServerPreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [confirmedOrder, setConfirmedOrder] = useState<ConfirmedOrder | null>(null);

  useEffect(() => {
    if (!zones.some((z) => z.id === zoneId) && zones.length > 0) {
      setZoneId(zones[0].id);
    }
  }, [zones, zoneId]);

  useEffect(() => {
    if (!open) {
      setStep('cart');
      setErrorMsg(null);
      setPreviewError(null);
      setServerPreview(null);
      setConfirmedOrder(null);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);

  const fetchServerPreview = useCallback(
    async (promoOverride?: string | null, methodOverride?: PaymentMethod) => {
      if (items.length === 0) return null;
      const activeMethod = methodOverride ?? paymentMethod;
      setPreviewLoading(true);
      setPreviewError(null);
      try {
        const res = await fetch('/api/orders/preview', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fulfillment,
            deliveryZoneId: fulfillment === 'delivery' ? zoneId : null,
            paymentMethod: activeMethod,
            promoCode: (promoOverride !== undefined ? promoOverride : appliedPromo) ?? '',
            lines: toOrderLines(items),
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setServerPreview(null);
          setPreviewError(data.error || 'Could not calculate totals on the server.');
          return null;
        }
        const preview: ServerPreview = {
          subtotalKobo: data.subtotalKobo,
          deliveryFeeKobo: data.deliveryFeeKobo,
          discountKobo: data.discountKobo,
          taxKobo: data.taxKobo,
          zoneName: data.zoneName ?? null,
          appliedPromoCode: data.appliedPromoCode ?? null,
          promoMessage: data.promoMessage ?? null,
          totalKobo: data.totalKobo,
          paystackConfigured: Boolean(data.paystackConfigured),
        };
        setServerPreview(preview);
        if (promoOverride !== undefined) {
          setAppliedPromo(preview.appliedPromoCode);
          setPromoMessage(preview.promoMessage);
        } else if (preview.promoMessage) {
          setPromoMessage(preview.promoMessage);
        }
        return preview;
      } catch {
        setPreviewError('Network error while confirming prices with the server.');
        return null;
      } finally {
        setPreviewLoading(false);
      }
    },
    [items, fulfillment, zoneId, paymentMethod, appliedPromo]
  );

  // Refresh server-authoritative pricing whenever entering promo or review step
  useEffect(() => {
    if (open && (step === 'promo' || step === 'review') && items.length > 0) {
      fetchServerPreview();
    }
  }, [open, step, paymentMethod, fetchServerPreview, items.length]);

  if (!open) return null;

  const clientSubtotalKobo = items.reduce(
    (sum, line) => sum + (line.unitPriceKobo + line.modifiersTotalKobo) * line.quantity,
    0
  );
  const selectedZone = zones.find((z) => z.id === zoneId) ?? zones[0];
  const clientDeliveryFeeKobo =
    fulfillment === 'delivery' && selectedZone ? selectedZone.feeKobo : 0;

  const displaySubtotalKobo = serverPreview?.subtotalKobo ?? clientSubtotalKobo;
  const displayDeliveryFeeKobo = serverPreview?.deliveryFeeKobo ?? clientDeliveryFeeKobo;
  const displayDiscountKobo = serverPreview?.discountKobo ?? 0;
  const displayTaxKobo = serverPreview?.taxKobo ?? 0;
  const displayTotalKobo =
    serverPreview?.totalKobo ??
    Math.max(0, displaySubtotalKobo + displayDeliveryFeeKobo - displayDiscountKobo);

  const stepsOrder: CheckoutStep[] = ['cart', 'fulfillment', 'details', 'promo', 'review'];
  const stepLabels: Record<CheckoutStep, string> = {
    cart: 'Your Bag',
    fulfillment: 'Step 1 · Delivery or Pickup',
    details: 'Step 2 · Location & Details',
    promo: 'Step 3 · Payment & Promo',
    review: 'Step 4 · Review & Place Order',
    confirmed: 'Order Confirmed',
  };
  const stepIndex = stepsOrder.indexOf(step);

  const goBack = () => {
    setErrorMsg(null);
    if (stepIndex > 0) setStep(stepsOrder[stepIndex - 1]);
  };

  const handleCaptureLocation = () => {
    if (!navigator.geolocation) {
      setGpsStatus(
        'Location is not supported by this browser. Enter your street address and landmark instead.'
      );
      return;
    }
    setGpsStatus('Requesting location...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsCoords({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        });
        setGpsStatus(
          `Pin saved (${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}).`
        );
      },
      () => {
        setGpsCoords(null);
        setGpsStatus(
          'Location permission declined — you can continue normally with your street address and landmark.'
        );
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleApplyPromo = async () => {
    const code = promoInput.trim().toUpperCase();
    if (!code) {
      setAppliedPromo(null);
      setPromoMessage('Promo removed.');
      await fetchServerPreview('');
      return;
    }
    await fetchServerPreview(code);
  };

  const handleDetailsNext = () => {
    if (!guestName.trim() || !guestPhone.trim()) {
      setErrorMsg('Please enter your name and phone number.');
      return;
    }
    if (fulfillment === 'delivery') {
      if (!selectedZone) {
        setErrorMsg('Select a delivery zone or switch to Pickup.');
        return;
      }
      if (!streetAddress.trim() || !landmark.trim()) {
        setErrorMsg('Please enter both your street address and a nearby landmark.');
        return;
      }
    }
    setErrorMsg(null);
    if (fulfillment === 'delivery') {
      setPaymentMethod(
        paymentFlags.paystackEnabled ? 'paystack' : paymentFlags.codEnabled ? 'cod' : 'paystack'
      );
    } else {
      setPaymentMethod(
        paymentFlags.paystackEnabled
          ? 'paystack'
          : paymentFlags.payOnPickupEnabled
            ? 'pay_on_pickup'
            : 'paystack'
      );
    }
    setStep('promo');
  };

  const handlePromoNext = () => {
    if (paymentMethod === 'paystack' && !EMAIL_RE.test(guestEmail.trim())) {
      setErrorMsg('Enter a valid email address below for your Paystack receipt.');
      return;
    }
    if (paymentMethod === 'paystack' && serverPreview && !serverPreview.paystackConfigured) {
      setErrorMsg(
        'Online Paystack payment is not enabled on the server yet. Choose Cash on Delivery or Pay on Pickup.'
      );
      return;
    }
    setErrorMsg(null);
    setStep('review');
  };

  const handlePlaceOrder = async () => {
    setErrorMsg(null);
    if (paymentMethod === 'paystack' && !EMAIL_RE.test(guestEmail.trim())) {
      setErrorMsg('A valid email address is required for Paystack payment.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          guestName: guestName.trim(),
          guestPhone: guestPhone.trim(),
          guestEmail: guestEmail.trim().toLowerCase(),
          fulfillment,
          deliveryZoneId: fulfillment === 'delivery' ? zoneId : null,
          streetAddress: fulfillment === 'delivery' ? streetAddress.trim() : '',
          landmark: fulfillment === 'delivery' ? landmark.trim() : '',
          deliveryInstructions:
            fulfillment === 'delivery' ? deliveryInstructions.trim() : '',
          gpsLat: fulfillment === 'delivery' && gpsCoords ? gpsCoords.lat : null,
          gpsLng: fulfillment === 'delivery' && gpsCoords ? gpsCoords.lng : null,
          paymentMethod,
          promoCode: appliedPromo ?? '',
          lines: toOrderLines(items),
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setErrorMsg(data.error || 'Could not place your order right now. Please try again.');
        return;
      }

      if (paymentMethod === 'paystack') {
        const authUrl = data.payment?.authorizationUrl;
        if (!authUrl) {
          setErrorMsg('Paystack checkout link was not returned. Please try again.');
          return;
        }
        window.location.assign(authUrl);
        return;
      }

      if (data.order) {
        setConfirmedOrder(data.order);
        onClearCart();
        setStep('confirmed');
      }
    } catch {
      setErrorMsg('Network error while submitting your order. Please check your connection.');
    } finally {
      setSubmitting(false);
    }
  };

  const showEmpty = items.length === 0 && step !== 'confirmed';

  return (
    <div className="fixed inset-0 z-50">
      <div
        className="animate-fade-in fixed inset-0 bg-black/65 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Shopping cart and checkout"
        className="animate-drawer-right fixed inset-y-0 right-0 flex w-full max-w-md flex-col border-l border-[#DDD2C2] bg-[#F8F3EC] text-[#171412] shadow-2xl"
      >
        {/* Header */}
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-[#DDD2C2] bg-[#FBF8F3] px-5">
          <div className="flex items-center gap-2">
            {step !== 'cart' && step !== 'confirmed' && (
              <button
                type="button"
                onClick={goBack}
                aria-label="Go to previous step"
                className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-md text-[#171412] hover:bg-[#EFE7DA]"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
            <div>
              <h2 className="font-display text-2xl font-semibold leading-none">
                {stepLabels[step]}
              </h2>
              {step !== 'cart' && step !== 'confirmed' && (
                <div className="mt-1 flex items-center gap-1.5">
                  {stepsOrder.slice(1).map((s, idx) => (
                    <span
                      key={s}
                      className={`h-1 w-6 rounded-full ${
                        idx <= stepIndex - 1 ? 'bg-[#C2521F]' : 'bg-[#DDD2C2]'
                      }`}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close cart"
            className="flex min-h-[42px] min-w-[42px] items-center justify-center rounded-md text-[#171412] hover:bg-[#EFE7DA]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-5">
          {showEmpty ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <ShoppingBag className="h-10 w-10 text-[#C49A45]" aria-hidden="true" />
              <h3 className="mt-4 font-display text-2xl font-semibold">
                Your bag is empty
              </h3>
              <p className="mt-2 max-w-xs text-sm text-[#5C5147]">
                Explore the menu to add smoky jollof, Cross River soups, or flame-grilled suya.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="mt-6 min-h-[44px] rounded-md bg-[#171412] px-6 text-sm font-semibold text-[#F8F3EC] transition-colors hover:bg-[#C2521F]"
              >
                Browse Menu
              </button>
            </div>
          ) : step === 'confirmed' && confirmedOrder ? (
            <div className="space-y-5">
              <div className="flex items-start gap-3 rounded-lg border border-[#2E7D32]/30 bg-[#EDF6EE] p-4">
                <CheckCircle2
                  className="mt-0.5 h-6 w-6 shrink-0 text-[#2E7D32]"
                  aria-hidden="true"
                />
                <div className="text-sm text-[#1E3B20]">
                  <p className="font-semibold">Order received by Havanna&apos;s KITCHEN</p>
                  <p className="mt-1 text-xs leading-relaxed">
                    Save your order code to track status anytime from the Account → Orders tab.
                  </p>
                </div>
              </div>

              <dl className="space-y-2.5 rounded-lg border border-[#DDD2C2] bg-[#FBF8F3] p-4 text-sm">
                <div className="flex justify-between">
                  <dt className="text-[#5C5147]">Order code</dt>
                  <dd className="tabular-nums font-semibold">{confirmedOrder.orderCode}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#5C5147]">Status</dt>
                  <dd className="font-medium">{formatOrderStatus(confirmedOrder.status)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#5C5147]">Fulfillment</dt>
                  <dd className="capitalize">{confirmedOrder.fulfillment}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#5C5147]">Payment</dt>
                  <dd className="uppercase">{confirmedOrder.paymentMethod.replace(/_/g, ' ')}</dd>
                </div>
                <div className="flex justify-between border-t border-[#EAE0D2] pt-2 text-base font-semibold">
                  <dt>Amount due</dt>
                  <dd className="tabular-nums">{formatNaira(confirmedOrder.totalKobo)}</dd>
                </div>
              </dl>

              <PushOptInCard
                contextLabel="Get live kitchen & delivery updates"
                orderCode={confirmedOrder.orderCode}
              />

              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] w-full rounded-md bg-[#171412] text-sm font-semibold text-[#F8F3EC] hover:bg-[#C2521F]"
              >
                Done
              </button>
            </div>
          ) : step === 'cart' ? (
            <div className="space-y-4">
              {items.map((line) => (
                <div key={line.cartKey} className="flex gap-3 border-b border-[#DDD2C2] pb-4">
                  <div className="h-16 w-20 shrink-0 overflow-hidden rounded-md bg-[#211D1A]">
                    <MediaImage
                      src={line.imageUrl}
                      alt={line.name}
                      fallbackLabel={line.name.slice(0, 12)}
                      className="h-full w-full"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-semibold leading-snug text-[#171412]">
                        {line.name}
                      </h3>
                      <button
                        type="button"
                        onClick={() => onRemoveItem(line.cartKey)}
                        aria-label={`Remove ${line.name}`}
                        className="shrink-0 p-1 text-[#5C5147] hover:text-[#C2521F]"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                    {line.modifiers.length > 0 && (
                      <p className="mt-1 text-xs text-[#5C5147]">
                        {line.modifiers.map((m) => m.label).join(' · ')}
                      </p>
                    )}
                    <div className="mt-2.5 flex items-center justify-between">
                      <div className="inline-flex items-center rounded border border-[#DDD2C2] bg-[#FBF8F3]">
                        <button
                          type="button"
                          onClick={() => onUpdateQty(line.cartKey, -1)}
                          aria-label={`Decrease quantity of ${line.name}`}
                          className="flex min-h-[34px] min-w-[34px] items-center justify-center hover:bg-[#EFE7DA]"
                        >
                          <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <span className="tabular-nums min-w-[1.75rem] text-center text-xs font-semibold">
                          {line.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => onUpdateQty(line.cartKey, 1)}
                          aria-label={`Increase quantity of ${line.name}`}
                          className="flex min-h-[34px] min-w-[34px] items-center justify-center hover:bg-[#EFE7DA]"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                      <span className="tabular-nums text-sm font-semibold">
                        {formatNaira(
                          (line.unitPriceKobo + line.modifiersTotalKobo) * line.quantity
                        )}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
              <button
                type="button"
                onClick={onClearCart}
                className="text-xs font-medium text-[#5C5147] underline underline-offset-4 hover:text-[#C2521F]"
              >
                Clear bag
              </button>
            </div>
          ) : step === 'fulfillment' ? (
            <div className="space-y-5">
              <div className="grid grid-cols-2 gap-3">
                {(['delivery', 'pickup'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setFulfillment(mode)}
                    aria-pressed={fulfillment === mode}
                    className={`min-h-[48px] rounded-md border px-4 py-3 text-sm font-semibold capitalize transition-colors ${
                      fulfillment === mode
                        ? 'border-[#C2521F] bg-[#EFE7DA] text-[#171412]'
                        : 'border-[#DDD2C2] bg-[#FBF8F3] text-[#5C5147] hover:border-[#C49A45]'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>

              {fulfillment === 'delivery' ? (
                <div className="space-y-3">
                  <label htmlFor="zone-select" className="block text-sm font-semibold">
                    Delivery zone *
                  </label>
                  <select
                    id="zone-select"
                    value={zoneId}
                    onChange={(e) => setZoneId(e.target.value)}
                    className="min-h-[44px] w-full rounded-md border border-[#DDD2C2] bg-[#FBF8F3] px-3 text-sm"
                  >
                    {zones.map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.name} — {formatNaira(z.feeKobo)} (~{z.etaMin} min)
                      </option>
                    ))}
                  </select>
                  <p className="text-xs text-[#5C5147]">
                    Area not listed?{' '}
                    <button
                      type="button"
                      onClick={() => setFulfillment('pickup')}
                      className="font-semibold text-[#C2521F] underline underline-offset-2"
                    >
                      Switch to Pickup
                    </button>{' '}
                    instead. Fees are verified on the server.
                  </p>
                </div>
              ) : (
                <div className="rounded-md border border-[#DDD2C2] bg-[#FBF8F3] p-4 text-sm text-[#5C5147]">
                  <p className="font-semibold text-[#171412]">Pickup Location</p>
                  <p className="mt-1">{SITE_SETTINGS.addressPlaceholder}</p>
                </div>
              )}
            </div>
          ) : step === 'details' ? (
            <div className="space-y-4">
              <p className="text-xs text-[#5C5147]">
                Guest checkout is supported — no account required.
              </p>
              <div>
                <label htmlFor="chk-name" className="block text-sm font-medium">
                  Full name *
                </label>
                <input
                  id="chk-name"
                  type="text"
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-md border border-[#DDD2C2] bg-[#FBF8F3] px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="chk-phone" className="block text-sm font-medium">
                  Phone number *
                </label>
                <input
                  id="chk-phone"
                  type="tel"
                  value={guestPhone}
                  onChange={(e) => setGuestPhone(e.target.value)}
                  placeholder="+234 ..."
                  className="mt-1 min-h-[44px] w-full rounded-md border border-[#DDD2C2] bg-[#FBF8F3] px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="chk-email" className="block text-sm font-medium">
                  Email * <span className="font-normal text-[#5C5147]">(required for Paystack)</span>
                </label>
                <input
                  id="chk-email"
                  type="email"
                  value={guestEmail}
                  onChange={(e) => setGuestEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="mt-1 min-h-[44px] w-full rounded-md border border-[#DDD2C2] bg-[#FBF8F3] px-3 text-sm"
                />
              </div>

              {fulfillment === 'delivery' && (
                <>
                  <div>
                    <label htmlFor="chk-addr" className="block text-sm font-medium">
                      Street address *
                    </label>
                    <input
                      id="chk-addr"
                      type="text"
                      value={streetAddress}
                      onChange={(e) => setStreetAddress(e.target.value)}
                      placeholder="House number and street name"
                      className="mt-1 min-h-[44px] w-full rounded-md border border-[#DDD2C2] bg-[#FBF8F3] px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="chk-landmark" className="block text-sm font-medium">
                      Landmark *
                    </label>
                    <input
                      id="chk-landmark"
                      type="text"
                      value={landmark}
                      onChange={(e) => setLandmark(e.target.value)}
                      placeholder="e.g., Opposite filling station / junction"
                      className="mt-1 min-h-[44px] w-full rounded-md border border-[#DDD2C2] bg-[#FBF8F3] px-3 text-sm"
                    />
                  </div>
                  <div>
                    <button
                      type="button"
                      onClick={handleCaptureLocation}
                      className="inline-flex min-h-[42px] items-center gap-2 rounded-md border border-[#C49A45]/70 bg-[#EFE7DA] px-4 text-xs font-semibold text-[#171412] hover:bg-[#E6DCCA]"
                    >
                      <LocateFixed className="h-4 w-4 text-[#C2521F]" aria-hidden="true" />
                      Use my current location (optional)
                    </button>
                    {gpsStatus && (
                      <p className="mt-1.5 text-xs text-[#5C5147]">{gpsStatus}</p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="chk-note" className="block text-sm font-medium">
                      Delivery instructions (optional)
                    </label>
                    <textarea
                      id="chk-note"
                      rows={2}
                      value={deliveryInstructions}
                      onChange={(e) => setDeliveryInstructions(e.target.value)}
                      placeholder="Gate code, call on arrival..."
                      className="mt-1 w-full rounded-md border border-[#DDD2C2] bg-[#FBF8F3] px-3 py-2 text-sm"
                    />
                  </div>
                </>
              )}

              {errorMsg && (
                <p
                  role="alert"
                  className="rounded-md border border-[#C2521F]/40 bg-[#C2521F]/10 px-3 py-2 text-xs font-medium text-[#8B2E08]"
                >
                  {errorMsg}
                </p>
              )}
            </div>
          ) : step === 'promo' ? (
            <div className="space-y-5">
              <div>
                <span className="block text-sm font-semibold">Payment method</span>
                <p className="mt-0.5 text-xs text-[#5C5147]">
                  All totals are calculated and verified on the server before charging.
                </p>
                <div className="mt-2.5 space-y-2">
                  {paymentFlags.paystackEnabled && (
                    <label className="flex min-h-[46px] cursor-pointer items-center gap-3 rounded-md border border-[#DDD2C2] bg-[#FBF8F3] px-3.5 text-sm">
                      <input
                        type="radio"
                        name="pay-method"
                        checked={paymentMethod === 'paystack'}
                        onChange={() => {
                          setErrorMsg(null);
                          setPaymentMethod('paystack');
                        }}
                        className="h-4 w-4 accent-[#C2521F]"
                      />
                      <span>Paystack (Card, Bank Transfer, USSD)</span>
                    </label>
                  )}
                  {fulfillment === 'delivery' && paymentFlags.codEnabled && (
                    <label className="flex min-h-[46px] cursor-pointer items-center gap-3 rounded-md border border-[#DDD2C2] bg-[#FBF8F3] px-3.5 text-sm">
                      <input
                        type="radio"
                        name="pay-method"
                        checked={paymentMethod === 'cod'}
                        onChange={() => {
                          setErrorMsg(null);
                          setPaymentMethod('cod');
                        }}
                        className="h-4 w-4 accent-[#C2521F]"
                      />
                      <span>Cash on Delivery</span>
                    </label>
                  )}
                  {fulfillment === 'pickup' && paymentFlags.payOnPickupEnabled && (
                    <label className="flex min-h-[46px] cursor-pointer items-center gap-3 rounded-md border border-[#DDD2C2] bg-[#FBF8F3] px-3.5 text-sm">
                      <input
                        type="radio"
                        name="pay-method"
                        checked={paymentMethod === 'pay_on_pickup'}
                        onChange={() => {
                          setErrorMsg(null);
                          setPaymentMethod('pay_on_pickup');
                        }}
                        className="h-4 w-4 accent-[#C2521F]"
                      />
                      <span>Pay on Pickup</span>
                    </label>
                  )}
                </div>

                {paymentMethod === 'paystack' && (
                  <div className="mt-3">
                    <label htmlFor="chk-email-confirm" className="block text-xs font-medium text-[#5C5147]">
                      Email for Paystack receipt *
                    </label>
                    <input
                      id="chk-email-confirm"
                      type="email"
                      value={guestEmail}
                      onChange={(e) => setGuestEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="mt-1 min-h-[42px] w-full rounded-md border border-[#DDD2C2] bg-[#FBF8F3] px-3 text-sm"
                    />
                  </div>
                )}

                {paymentMethod === 'paystack' && serverPreview && !serverPreview.paystackConfigured && (
                  <div className="mt-3 flex items-start gap-2 rounded-md border border-[#C49A45]/60 bg-[#EFE7DA] p-3 text-xs text-[#5C5147]">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#9A5B13]" aria-hidden="true" />
                    <span>
                      Online Paystack payments are not configured on this server yet. Switch to{' '}
                      {fulfillment === 'delivery' ? 'Cash on Delivery' : 'Pay on Pickup'} to place your order now.
                    </span>
                  </div>
                )}
              </div>

              <div className="border-t border-[#DDD2C2] pt-4">
                <label htmlFor="promo-code" className="block text-sm font-semibold">
                  Promo code
                </label>
                <div className="mt-2 flex gap-2">
                  <input
                    id="promo-code"
                    type="text"
                    value={promoInput}
                    onChange={(e) => setPromoInput(e.target.value)}
                    placeholder="Enter promo code"
                    className="min-h-[44px] flex-1 rounded-md border border-[#DDD2C2] bg-[#FBF8F3] px-3 text-sm uppercase"
                  />
                  <button
                    type="button"
                    disabled={previewLoading}
                    onClick={handleApplyPromo}
                    className="min-h-[44px] shrink-0 rounded-md bg-[#171412] px-4 text-sm font-semibold text-[#F8F3EC] hover:bg-[#C2521F] disabled:opacity-60"
                  >
                    {previewLoading ? 'Checking…' : 'Apply'}
                  </button>
                </div>
                {promoMessage && (
                  <p className="mt-2 text-xs text-[#5C5147]">{promoMessage}</p>
                )}
              </div>

              {previewError && (
                <p
                  role="alert"
                  className="rounded-md border border-[#C2521F]/40 bg-[#C2521F]/10 px-3 py-2 text-xs font-medium text-[#8B2E08]"
                >
                  {previewError}
                </p>
              )}

              {errorMsg && (
                <p
                  role="alert"
                  className="rounded-md border border-[#C2521F]/40 bg-[#C2521F]/10 px-3 py-2 text-xs font-medium text-[#8B2E08]"
                >
                  {errorMsg}
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-md border border-[#DDD2C2] bg-[#FBF8F3] p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-[#5C5147]">
                  Items ({items.reduce((sum, l) => sum + l.quantity, 0)})
                </p>
                <ul className="mt-2.5 space-y-2 text-sm">
                  {items.map((line) => (
                    <li key={line.cartKey} className="flex justify-between gap-3">
                      <span className="min-w-0">
                        <strong className="font-semibold">{line.quantity}×</strong> {line.name}
                      </span>
                      <span className="tabular-nums shrink-0 text-[#5C5147]">
                        {formatNaira(
                          (line.unitPriceKobo + line.modifiersTotalKobo) * line.quantity
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <dl className="space-y-2 border-t border-[#DDD2C2] pt-3 text-sm">
                <div className="flex justify-between">
                  <dt className="text-[#5C5147]">Customer</dt>
                  <dd className="text-right font-medium">{guestName}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#5C5147]">Phone</dt>
                  <dd className="tabular-nums">{guestPhone}</dd>
                </div>
                {guestEmail && (
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#5C5147]">Email</dt>
                    <dd className="max-w-[65%] truncate text-xs">{guestEmail}</dd>
                  </div>
                )}
                <div className="flex justify-between">
                  <dt className="text-[#5C5147]">Fulfillment</dt>
                  <dd className="font-medium capitalize">{fulfillment}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#5C5147]">Payment</dt>
                  <dd className="font-medium uppercase">{paymentMethod.replace(/_/g, ' ')}</dd>
                </div>
                {fulfillment === 'delivery' && (
                  <>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#5C5147]">Zone</dt>
                      <dd className="max-w-[60%] text-right text-xs">
                        {serverPreview?.zoneName ?? selectedZone?.name}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#5C5147]">Address</dt>
                      <dd className="max-w-[60%] text-right text-xs">{streetAddress}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#5C5147]">Landmark</dt>
                      <dd className="max-w-[60%] text-right text-xs">{landmark}</dd>
                    </div>
                    {gpsCoords && (
                      <div className="flex justify-between gap-2">
                        <dt className="text-[#5C5147]">GPS Pin</dt>
                        <dd className="tabular-nums text-xs">
                          {gpsCoords.lat}, {gpsCoords.lng}
                        </dd>
                      </div>
                    )}
                  </>
                )}
              </dl>

              {paymentMethod === 'paystack' && (
                <div className="flex items-start gap-2 rounded-md border border-[#C49A45]/50 bg-[#EFE7DA] p-3 text-xs text-[#5C5147]">
                  <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#9A5B13]" aria-hidden="true" />
                  <span>
                    You&apos;ll be redirected to Paystack&apos;s secure checkout. Your order is sent to the kitchen immediately after server verification.
                  </span>
                </div>
              )}

              {(previewError || errorMsg) && (
                <p
                  role="alert"
                  className="rounded-md border border-[#C2521F]/40 bg-[#C2521F]/10 px-3 py-2 text-xs font-medium text-[#8B2E08]"
                >
                  {errorMsg || previewError}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        {!showEmpty && step !== 'confirmed' && (
          <div className="shrink-0 border-t border-[#DDD2C2] bg-[#FBF8F3] px-5 py-4">
            <div className="space-y-1.5 text-sm">
              <div className="flex justify-between text-[#5C5147]">
                <span>Subtotal</span>
                <span className="tabular-nums">{formatNaira(displaySubtotalKobo)}</span>
              </div>
              {step !== 'cart' && (
                <div className="flex justify-between text-[#5C5147]">
                  <span>Delivery fee</span>
                  <span className="tabular-nums">
                    {fulfillment === 'delivery' ? formatNaira(displayDeliveryFeeKobo) : '₦0'}
                  </span>
                </div>
              )}
              {displayDiscountKobo > 0 && (
                <div className="flex justify-between text-[#9A5B13]">
                  <span>Promo ({serverPreview?.appliedPromoCode ?? appliedPromo})</span>
                  <span className="tabular-nums">-{formatNaira(displayDiscountKobo)}</span>
                </div>
              )}
              {displayTaxKobo > 0 && (
                <div className="flex justify-between text-[#5C5147]">
                  <span>Tax</span>
                  <span className="tabular-nums">{formatNaira(displayTaxKobo)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-[#EAE0D2] pt-2 text-base font-semibold">
                <span>
                  {serverPreview ? 'Verified total' : 'Estimated total'}
                  {previewLoading && (
                    <span className="ml-2 text-xs font-normal text-[#5C5147]">Updating…</span>
                  )}
                </span>
                <span className="tabular-nums">
                  {formatNaira(step === 'cart' ? displaySubtotalKobo : displayTotalKobo)}
                </span>
              </div>
            </div>

            {step === 'cart' && (
              <button
                type="button"
                onClick={() => setStep('fulfillment')}
                className="mt-4 min-h-[46px] w-full rounded-md bg-[#C2521F] text-sm font-semibold text-[#F8F3EC] hover:bg-[#A64317]"
              >
                Continue to Checkout
              </button>
            )}
            {step === 'fulfillment' && (
              <button
                type="button"
                onClick={() => setStep('details')}
                className="mt-4 min-h-[46px] w-full rounded-md bg-[#C2521F] text-sm font-semibold text-[#F8F3EC] hover:bg-[#A64317]"
              >
                Continue to Location &amp; Details
              </button>
            )}
            {step === 'details' && (
              <button
                type="button"
                onClick={handleDetailsNext}
                className="mt-4 min-h-[46px] w-full rounded-md bg-[#C2521F] text-sm font-semibold text-[#F8F3EC] hover:bg-[#A64317]"
              >
                Continue to Payment &amp; Promo
              </button>
            )}
            {step === 'promo' && (
              <button
                type="button"
                onClick={handlePromoNext}
                className="mt-4 min-h-[46px] w-full rounded-md bg-[#C2521F] text-sm font-semibold text-[#F8F3EC] hover:bg-[#A64317]"
              >
                Review &amp; Place Order
              </button>
            )}
            {step === 'review' && (
              <button
                type="button"
                disabled={submitting || previewLoading || Boolean(previewError)}
                onClick={handlePlaceOrder}
                className="mt-4 inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-md bg-[#C2521F] text-sm font-semibold text-[#F8F3EC] hover:bg-[#A64317] disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    {paymentMethod === 'paystack'
                      ? 'Redirecting to Paystack…'
                      : 'Placing Order…'}
                  </>
                ) : paymentMethod === 'paystack' ? (
                  `Pay ${formatNaira(displayTotalKobo)} with Paystack`
                ) : paymentMethod === 'cod' ? (
                  'Place Order (Cash on Delivery)'
                ) : (
                  'Place Order (Pay on Pickup)'
                )}
              </button>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
