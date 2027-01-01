import { useState } from 'react';
import {
  ChevronDown,
  Clock,
  Heart,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Star,
} from 'lucide-react';
import {
  FAQ_ITEMS,
  GALLERY_ITEMS,
  IMAGES,
  MENU_ITEMS,
  OPERATING_HOURS,
  RESERVATION_TIME_SLOTS,
  SAMPLE_REVIEWS,
  SITE_SETTINGS,
} from '../data/sampleData';
import { formatNaira, formatOrderStatus } from '../lib/format';
import type { AppView, GalleryItem, MenuItem } from '../types';
import { LocationMap } from './LocationMap';
import type { PublicSiteSettings } from './HomeView';
import { MealCard } from './MealCard';
import { MediaImage } from './MediaImage';
import { PushOptInCard } from './PushOptInCard';

/* ─── Reservations View (Book / Status) ─── */
export function ReservationsView({
  mode,
  onSwitchMode,
}: {
  mode: 'book' | 'status';
  onSwitchMode: (m: 'book' | 'status') => void;
}) {
  const [date, setDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().split('T')[0];
  });
  const [slot, setSlot] = useState(RESERVATION_TIME_SLOTS[3]);
  const [party, setParty] = useState(4);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [bookStatus, setBookStatus] = useState<string | null>(null);

  const [lookupCode, setLookupCode] = useState('');
  const [lookupPhone, setLookupPhone] = useState('');
  const [lookupMsg, setLookupMsg] = useState<string | null>(null);

  const handleBook = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !phone.trim()) {
      setBookStatus('Please enter your name and phone number.');
      return;
    }
    setBookStatus(
      `Preview saved for ${party} guest${party === 1 ? '' : 's'} on ${date} at ${slot}. Database-level capacity enforcement goes live in Phase 4.`
    );
  };

  const handleLookup = (e: React.FormEvent) => {
    e.preventDefault();
    if (!lookupCode.trim() || !lookupPhone.trim()) {
      setLookupMsg('Enter both your booking code and phone number.');
      return;
    }
    setLookupMsg(
      'Live reservation status lookup connects to the PostgreSQL reservations table in Phase 4.'
    );
  };

  return (
    <section className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
      <p className="text-xs font-medium tracking-wider text-[#9A5B13]">
        Phase 1 Flow Preview · Database capacity check connects in Phase 4
      </p>
      <h1 className="mt-1.5 font-display text-4xl font-semibold text-[#171412] sm:text-5xl">
        Table Reservations
      </h1>

      <div className="mt-6 inline-flex rounded-lg bg-[#EFE7DA] p-1">
        <button
          type="button"
          onClick={() => onSwitchMode('book')}
          className={`min-h-[40px] rounded-md px-5 text-sm font-semibold transition-colors ${
            mode === 'book'
              ? 'bg-[#171412] text-[#F8F3EC]'
              : 'text-[#5C5147] hover:text-[#171412]'
          }`}
        >
          Book a Table
        </button>
        <button
          type="button"
          onClick={() => onSwitchMode('status')}
          className={`min-h-[40px] rounded-md px-5 text-sm font-semibold transition-colors ${
            mode === 'status'
              ? 'bg-[#171412] text-[#F8F3EC]'
              : 'text-[#5C5147] hover:text-[#171412]'
          }`}
        >
          Check Status
        </button>
      </div>

      {mode === 'book' ? (
        <form
          onSubmit={handleBook}
          className="mt-8 space-y-6 rounded-lg border border-[#DDD2C2] bg-[#FBF8F3] p-6 sm:p-8"
        >
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="res-date" className="block text-sm font-medium">
                Preferred date
              </label>
              <input
                id="res-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-md border border-[#DDD2C2] bg-[#F8F3EC] px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="res-party" className="block text-sm font-medium">
                Party size
              </label>
              <select
                id="res-party"
                value={party}
                onChange={(e) => setParty(Number(e.target.value))}
                className="mt-1.5 min-h-[44px] w-full rounded-md border border-[#DDD2C2] bg-[#F8F3EC] px-3 text-sm"
              >
                {[1, 2, 3, 4, 5, 6, 8, 10, 12].map((n) => (
                  <option key={n} value={n}>
                    {n} {n === 1 ? 'Guest' : 'Guests'}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <span className="block text-sm font-medium">Select time slot</span>
            <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4">
              {RESERVATION_TIME_SLOTS.map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={slot === t}
                  onClick={() => setSlot(t)}
                  className={`tabular-nums min-h-[42px] rounded-md border text-xs font-semibold transition-colors ${
                    slot === t
                      ? 'border-[#C2521F] bg-[#EFE7DA] text-[#171412]'
                      : 'border-[#DDD2C2] bg-[#F8F3EC] text-[#5C5147] hover:border-[#C49A45]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="res-name" className="block text-sm font-medium">
                Full name *
              </label>
              <input
                id="res-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                className="mt-1.5 min-h-[44px] w-full rounded-md border border-[#DDD2C2] bg-[#F8F3EC] px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="res-phone" className="block text-sm font-medium">
                Phone number *
              </label>
              <input
                id="res-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+234 ..."
                className="mt-1.5 min-h-[44px] w-full rounded-md border border-[#DDD2C2] bg-[#F8F3EC] px-3 text-sm"
              />
            </div>
          </div>

          <div>
            <label htmlFor="res-note" className="block text-sm font-medium">
              Occasion or seating note (optional)
            </label>
            <textarea
              id="res-note"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Birthday dinner, quiet corner, high chair..."
              className="mt-1.5 w-full rounded-md border border-[#DDD2C2] bg-[#F8F3EC] px-3 py-2 text-sm"
            />
          </div>

          {bookStatus && (
            <div className="space-y-3">
              <p
                role="status"
                className="animate-status-pop rounded-md border border-[#C49A45]/60 bg-[#EFE7DA] px-4 py-3 text-sm text-[#171412]"
              >
                {bookStatus}
              </p>
              {bookStatus.startsWith('Preview saved') && (
                <PushOptInCard
                  contextLabel="Get reservation updates"
                  bookingCode="RES-PREVIEW"
                />
              )}
            </div>
          )}

          <button
            type="submit"
            className="min-h-[48px] w-full rounded-md bg-[#C2521F] px-6 text-sm font-semibold text-[#F8F3EC] transition-colors hover:bg-[#A64317] sm:w-auto"
          >
            Preview Table Request
          </button>
        </form>
      ) : (
        <form
          onSubmit={handleLookup}
          className="mt-8 space-y-5 rounded-lg border border-[#DDD2C2] bg-[#FBF8F3] p-6 sm:p-8"
        >
          <p className="text-sm text-[#5C5147]">
            For privacy, checking a booking requires both the confirmation code and the phone number used to reserve.
          </p>
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="bk-code" className="block text-sm font-medium">
                Booking code
              </label>
              <input
                id="bk-code"
                type="text"
                value={lookupCode}
                onChange={(e) => setLookupCode(e.target.value)}
                placeholder="e.g., HK-4821"
                className="mt-1.5 min-h-[44px] w-full rounded-md border border-[#DDD2C2] bg-[#F8F3EC] px-3 text-sm uppercase"
              />
            </div>
            <div>
              <label htmlFor="bk-phone" className="block text-sm font-medium">
                Phone number
              </label>
              <input
                id="bk-phone"
                type="tel"
                value={lookupPhone}
                onChange={(e) => setLookupPhone(e.target.value)}
                placeholder="+234 ..."
                className="mt-1.5 min-h-[44px] w-full rounded-md border border-[#DDD2C2] bg-[#F8F3EC] px-3 text-sm"
              />
            </div>
          </div>
          {lookupMsg && (
            <p
              role="status"
              className="rounded-md border border-[#C49A45]/60 bg-[#EFE7DA] px-4 py-3 text-sm text-[#171412]"
            >
              {lookupMsg}
            </p>
          )}
          <button
            type="submit"
            className="min-h-[46px] rounded-md bg-[#171412] px-6 text-sm font-semibold text-[#F8F3EC] transition-colors hover:bg-[#C2521F]"
          >
            Check Booking Status
          </button>
        </form>
      )}
    </section>
  );
}

/* ─── About View ─── */
export function AboutView({ onNavigate }: { onNavigate: (v: AppView, f?: string) => void }) {
  return (
    <section className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
      <p className="text-xs font-medium tracking-wider text-[#9A5B13]">
        Placeholder Story · Replace in Admin Settings
      </p>
      <h1 className="mt-1.5 font-display text-4xl font-semibold text-[#171412] sm:text-5xl">
        About Havanna&apos;s KITCHEN
      </h1>

      <div className="mt-8 grid items-center gap-8 md:grid-cols-2">
        <div className="aspect-[4/3] overflow-hidden rounded-lg bg-[#211D1A]">
          <MediaImage
            src={IMAGES.interior}
            alt="Sample interior photography"
            fallbackLabel="Dining Room"
            className="h-full w-full"
          />
        </div>
        <div className="space-y-4 text-sm leading-relaxed text-[#5C5147] sm:text-base">
          <p className="text-[#171412]">
            [Placeholder: Add the founding story of Havanna&apos;s KITCHEN in Ikom, Cross River State — your chefs, kitchen philosophy, and what makes your hospitality special.]
          </p>
          <p>
            No business dates, founder names, or awards have been invented here. Once Phase 2 connects the Admin Dashboard, you can update this entire story directly without editing code.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={() => onNavigate('menu', 'all')}
              className="min-h-[44px] rounded-md bg-[#C2521F] px-6 text-sm font-semibold text-[#F8F3EC] transition-colors hover:bg-[#A64317]"
            >
              Explore Sample Menu
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ─── Gallery View ─── */
export function GalleryView({ onOpenLightbox }: { onOpenLightbox: (item: GalleryItem) => void }) {
  return (
    <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
      <p className="text-xs font-medium tracking-wider text-[#9A5B13]">
        Sample Photography · Replace via Admin uploads in Phase 2
      </p>
      <h1 className="mt-1.5 font-display text-4xl font-semibold text-[#171412] sm:text-5xl">
        Gallery
      </h1>
      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {GALLERY_ITEMS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onOpenLightbox(item)}
            className="group overflow-hidden rounded-lg border border-[#DDD2C2] bg-[#FBF8F3] text-left"
          >
            <div className="aspect-[4/3] overflow-hidden bg-[#211D1A]">
              <MediaImage
                src={item.imageUrl}
                alt={item.title}
                fallbackLabel={item.fallbackTag}
                className="h-full w-full transition-transform duration-300 group-hover:scale-105"
              />
            </div>
            <div className="p-4">
              <div className="text-xs text-[#9A5B13]">
                {item.fallbackTag} · Sample
              </div>
              <h2 className="mt-1 font-display text-2xl font-semibold text-[#171412]">
                {item.title}
              </h2>
              <p className="mt-1 text-xs text-[#5C5147]">{item.caption}</p>
            </div>
          </button>
        ))}
      </div>
    </section>
  );
}

/* ─── Reviews View ─── */
export function ReviewsView() {
  return (
    <section className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
      <p className="text-xs font-medium tracking-wider text-[#9A5B13]">
        Sample Reviews Only · Replace with real guest feedback
      </p>
      <h1 className="mt-1.5 font-display text-4xl font-semibold text-[#171412] sm:text-5xl">
        Guest Reviews
      </h1>
      <div className="mt-8 grid gap-6 md:grid-cols-3">
        {SAMPLE_REVIEWS.map((rev) => (
          <figure
            key={rev.id}
            className="flex flex-col rounded-lg border border-[#DDD2C2] bg-[#FBF8F3] p-6"
          >
            <div
              className="flex gap-1 text-[#C49A45]"
              aria-label={`${rev.rating} out of 5 stars`}
            >
              {Array.from({ length: rev.rating }).map((_, i) => (
                <Star key={i} className="h-4 w-4 fill-current" aria-hidden="true" />
              ))}
            </div>
            <blockquote className="mt-4 flex-1 text-sm leading-relaxed text-[#171412]">
              &ldquo;{rev.comment}&rdquo;
            </blockquote>
            <figcaption className="mt-5 border-t border-[#EAE0D2] pt-3">
              <div className="text-sm font-semibold">{rev.authorName}</div>
              <div className="text-xs text-[#5C5147]">{rev.contextLabel}</div>
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}

/* ─── FAQ Accordion View ─── */
export function FaqView() {
  const [openId, setOpenId] = useState<string | null>(FAQ_ITEMS[0].id);
  return (
    <section className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
      <h1 className="font-display text-4xl font-semibold text-[#171412] sm:text-5xl">
        Frequently Asked Questions
      </h1>
      <p className="mt-2 text-sm text-[#5C5147]">
        Ordering, delivery, Paystack payments, and table reservation details.
      </p>

      <div className="mt-8 divide-y divide-[#DDD2C2] rounded-lg border border-[#DDD2C2] bg-[#FBF8F3]">
        {FAQ_ITEMS.map((faq) => {
          const isOpen = openId === faq.id;
          return (
            <div key={faq.id}>
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={`faq-panel-${faq.id}`}
                onClick={() => setOpenId(isOpen ? null : faq.id)}
                className="flex min-h-[56px] w-full items-center justify-between gap-4 px-5 py-4 text-left text-base font-semibold text-[#171412] transition-colors hover:bg-[#EFE7DA]/50"
              >
                <span>{faq.question}</span>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-[#C49A45] transition-transform duration-150 ${
                    isOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>
              {isOpen && (
                <div
                  id={`faq-panel-${faq.id}`}
                  className="px-5 pb-5 text-sm leading-relaxed text-[#5C5147]"
                >
                  {faq.answer}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

/* ─── Contact View ─── */
export function ContactView({ liveSettings }: { liveSettings?: PublicSiteSettings | null }) {
  const [hoursOpen, setHoursOpen] = useState(true);
  const [sent, setSent] = useState(false);

  const displayName = liveSettings?.businessName || SITE_SETTINGS.businessName;
  const displayAddress = liveSettings?.addressLine || SITE_SETTINGS.addressPlaceholder;
  const displayPhone = liveSettings?.phone || SITE_SETTINGS.phonePlaceholder;
  const displayEmail = liveSettings?.email || SITE_SETTINGS.emailPlaceholder;
  const displayCity = liveSettings?.city || SITE_SETTINGS.city;
  const displayState = liveSettings?.state || SITE_SETTINGS.state;

  return (
    <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
      <p className="text-xs font-medium tracking-wider text-[#9A5B13]">
        Placeholders Active · Edit live contact details &amp; map pin in Admin
      </p>
      <h1 className="mt-1.5 font-display text-4xl font-semibold text-[#171412] sm:text-5xl">
        Contact &amp; Location
      </h1>

      <div className="mt-8 grid gap-8 md:grid-cols-2">
        <div className="space-y-5">
          <div className="rounded-lg border border-[#DDD2C2] bg-[#FBF8F3] p-6 text-sm text-[#5C5147]">
            <ul className="space-y-4">
              <li className="flex items-start gap-3">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#C2521F]" aria-hidden="true" />
                <span>{displayAddress}</span>
              </li>
              <li className="flex items-start gap-3">
                <Phone className="mt-0.5 h-4 w-4 shrink-0 text-[#C2521F]" aria-hidden="true" />
                <span>{displayPhone}</span>
              </li>
              <li className="flex items-start gap-3">
                <Mail className="mt-0.5 h-4 w-4 shrink-0 text-[#C2521F]" aria-hidden="true" />
                <span>{displayEmail}</span>
              </li>
            </ul>
          </div>

          <LocationMap
            businessName={displayName}
            addressLine={displayAddress}
            city={displayCity}
            stateName={displayState}
            mapLat={liveSettings?.mapLat}
            mapLng={liveSettings?.mapLng}
            heightClass="h-[280px] sm:h-[320px]"
          />

          <div className="rounded-lg border border-[#DDD2C2] bg-[#FBF8F3] p-6">
            <button
              type="button"
              aria-expanded={hoursOpen}
              onClick={() => setHoursOpen((v) => !v)}
              className="flex w-full items-center justify-between text-left text-sm font-semibold text-[#171412]"
            >
              <span className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-[#C49A45]" aria-hidden="true" />
                Full Opening Hours (Placeholder)
              </span>
              <ChevronDown
                className={`h-4 w-4 transition-transform ${hoursOpen ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>
            {hoursOpen && (
              <ul className="mt-4 space-y-2 border-t border-[#EAE0D2] pt-3 text-sm">
                {OPERATING_HOURS.map((h) => (
                  <li key={h.dayOfWeek} className="flex justify-between text-[#5C5147]">
                    <span>{h.dayLabel}</span>
                    <span className="tabular-nums">
                      {h.isClosed ? 'Closed' : `${h.openTime} – ${h.closeTime}`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            setSent(true);
          }}
          className="space-y-4 rounded-lg border border-[#DDD2C2] bg-[#FBF8F3] p-6"
        >
          <h2 className="font-display text-2xl font-semibold text-[#171412]">
            Send a message
          </h2>
          <div>
            <label htmlFor="c-name" className="block text-sm font-medium">
              Name
            </label>
            <input
              id="c-name"
              required
              className="mt-1.5 min-h-[44px] w-full rounded-md border border-[#DDD2C2] bg-[#F8F3EC] px-3 text-sm"
            />
          </div>
          <div>
            <label htmlFor="c-email" className="block text-sm font-medium">
              Email or phone
            </label>
            <input
              id="c-email"
              required
              className="mt-1.5 min-h-[44px] w-full rounded-md border border-[#DDD2C2] bg-[#F8F3EC] px-3 text-sm"
            />
          </div>
          <div>
            <label htmlFor="c-msg" className="block text-sm font-medium">
              Message
            </label>
            <textarea
              id="c-msg"
              rows={4}
              required
              className="mt-1.5 w-full rounded-md border border-[#DDD2C2] bg-[#F8F3EC] px-3 py-2 text-sm"
            />
          </div>
          {sent && (
            <p role="status" className="rounded-md bg-[#EFE7DA] px-3 py-2 text-xs text-[#171412]">
              Message preview recorded. Live notifications connect in Phase 5.
            </p>
          )}
          <button
            type="submit"
            className="min-h-[46px] rounded-md bg-[#171412] px-6 text-sm font-semibold text-[#F8F3EC] hover:bg-[#C2521F]"
          >
            Send Inquiry
          </button>
        </form>
      </div>
    </section>
  );
}

/* ─── Account Hub View ─── */
export function AccountView({
  tab,
  favourites,
  onSelectTab,
  onSelectMeal,
  onQuickAdd,
  onToggleFavourite,
  onNavigate,
}: {
  tab: 'orders' | 'favourites' | 'rewards' | 'addresses' | 'auth';
  favourites: string[];
  onSelectTab: (t: 'orders' | 'favourites' | 'rewards' | 'addresses' | 'auth') => void;
  onSelectMeal: (item: MenuItem) => void;
  onQuickAdd: (item: MenuItem) => void;
  onToggleFavourite: (id: string) => void;
  onNavigate: (view: AppView, f?: string) => void;
}) {
  const favItems = MENU_ITEMS.filter((m) => favourites.includes(m.id));
  const tabs: Array<['orders' | 'favourites' | 'rewards' | 'addresses' | 'auth', string]> = [
    ['orders', 'Orders'],
    ['favourites', `Favourites (${favItems.length})`],
    ['rewards', 'Rewards'],
    ['addresses', 'Addresses'],
    ['auth', 'Sign In'],
  ];

  return (
    <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
      <h1 className="font-display text-4xl font-semibold text-[#171412] sm:text-5xl">
        Your Account
      </h1>
      <div className="no-scrollbar mt-6 flex gap-2 overflow-x-auto border-b border-[#DDD2C2] pb-3">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => onSelectTab(id)}
            className={`min-h-[40px] shrink-0 whitespace-nowrap rounded-md px-4 text-sm font-medium transition-colors ${
              tab === id
                ? 'bg-[#171412] text-[#F8F3EC]'
                : 'bg-[#EFE7DA]/70 text-[#5C5147] hover:text-[#171412]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mt-8">
        {tab === 'favourites' ? (
          favItems.length === 0 ? (
            <div className="rounded-lg border border-[#DDD2C2] bg-[#FBF8F3] p-10 text-center">
              <Heart className="mx-auto h-8 w-8 text-[#C49A45]" aria-hidden="true" />
              <h2 className="mt-3 font-display text-2xl font-semibold">
                No saved dishes yet
              </h2>
              <p className="mt-1 text-sm text-[#5C5147]">
                Tap the heart icon on any meal to save it locally in Phase 1 (synced to your account in Phase 5).
              </p>
              <button
                type="button"
                onClick={() => onNavigate('menu', 'all')}
                className="mt-5 min-h-[44px] rounded-md bg-[#C2521F] px-6 text-sm font-semibold text-[#F8F3EC]"
              >
                Browse Menu
              </button>
            </div>
          ) : (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {favItems.map((item) => (
                <MealCard
                  key={item.id}
                  item={item}
                  isFavourite
                  onSelect={onSelectMeal}
                  onQuickAdd={onQuickAdd}
                  onToggleFavourite={onToggleFavourite}
                />
              ))}
            </div>
          )
        ) : tab === 'orders' ? (
          <GuestOrderTracker onNavigate={onNavigate} />
        ) : (
          <div className="max-w-xl rounded-lg border border-[#DDD2C2] bg-[#FBF8F3] p-6 sm:p-8">
            <h2 className="font-display text-2xl font-semibold text-[#171412]">
              {tab === 'rewards' && 'Loyalty Points & Referrals'}
              {tab === 'addresses' && 'Saved Delivery Addresses'}
              {tab === 'auth' && 'Sign In & Customer Accounts'}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#5C5147]">
              {tab === 'auth'
                ? 'Customer accounts and saved profiles are supported via Google Sign-In. Staff and drivers sign in through the Staff Portal link in the footer.'
                : tab === 'rewards'
                  ? 'Server-calculated loyalty points, reward redemptions, and referral bonuses are coming in a future update.'
                  : 'Saved delivery addresses linked to Ikom delivery zones are coming in a future update.'}
            </p>
            <button
              type="button"
              onClick={() => onNavigate('menu', 'all')}
              className="mt-5 min-h-[44px] rounded-md bg-[#171412] px-5 text-sm font-semibold text-[#F8F3EC] hover:bg-[#C2521F]"
            >
              Return to Menu
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

interface TrackedOrder {
  orderCode: string;
  fulfillment: string;
  status: string;
  paymentMethod: string;
  paymentStatus: string;
  refundStatus: string;
  subtotalKobo: number;
  deliveryFeeKobo: number;
  discountKobo: number;
  taxKobo: number;
  totalKobo: number;
  canRetryPayment: boolean;
  items: Array<{ name: string; quantity: number; lineTotalKobo: number }>;
}

function GuestOrderTracker({ onNavigate }: { onNavigate: (v: AppView, f?: string) => void }) {
  const [orderCode, setOrderCode] = useState('');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [order, setOrder] = useState<TrackedOrder | null>(null);

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setOrder(null);
    if (!orderCode.trim() || !phone.trim()) {
      setError('Enter both your order code and phone number.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/orders/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderCode: orderCode.trim(), phone: phone.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'No matching order found.');
        return;
      }
      setOrder(data.order);
    } catch {
      setError('Network error while checking your order.');
    } finally {
      setLoading(false);
    }
  };

  const handleRetryPayment = async () => {
    if (!order) return;
    setRetrying(true);
    setError(null);
    try {
      const res = await fetch('/api/payments/paystack/retry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderCode: order.orderCode, phone: phone.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Unable to restart Paystack payment.');
        return;
      }
      if (data.payment?.authorizationUrl) {
        window.location.assign(data.payment.authorizationUrl);
        return;
      }
      if (data.alreadyPaid && data.order) {
        setOrder((prev) => (prev ? { ...prev, ...data.order } : prev));
      }
    } catch {
      setError('Network error while restarting payment.');
    } finally {
      setRetrying(false);
    }
  };

  return (
    <div className="max-w-xl space-y-6">
      <div className="rounded-lg border border-[#DDD2C2] bg-[#FBF8F3] p-6 sm:p-8">
        <h2 className="font-display text-2xl font-semibold text-[#171412]">
          Track Your Order
        </h2>
        <p className="mt-1 text-sm text-[#5C5147]">
          Enter your order code and the phone number used at checkout.
        </p>

        <form onSubmit={handleLookup} className="mt-5 space-y-4">
          <div>
            <label htmlFor="track-code" className="block text-sm font-medium text-[#171412]">
              Order code *
            </label>
            <input
              id="track-code"
              type="text"
              value={orderCode}
              onChange={(e) => setOrderCode(e.target.value.toUpperCase())}
              placeholder="HK-..."
              className="mt-1 min-h-[44px] w-full rounded-md border border-[#DDD2C2] bg-[#F8F3EC] px-3 text-sm uppercase"
            />
          </div>
          <div>
            <label htmlFor="track-phone" className="block text-sm font-medium text-[#171412]">
              Phone number *
            </label>
            <input
              id="track-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+234 ..."
              className="mt-1 min-h-[44px] w-full rounded-md border border-[#DDD2C2] bg-[#F8F3EC] px-3 text-sm"
            />
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-md border border-[#C2521F]/40 bg-[#C2521F]/10 px-3 py-2 text-xs font-medium text-[#8B2E08]"
            >
              {error}
            </p>
          )}

          <div className="flex flex-wrap gap-3">
            <button
              type="submit"
              disabled={loading}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md bg-[#C2521F] px-6 text-sm font-semibold text-[#F8F3EC] hover:bg-[#A64317] disabled:opacity-60"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              Check Status
            </button>
            <button
              type="button"
              onClick={() => onNavigate('menu', 'all')}
              className="min-h-[44px] rounded-md border border-[#DDD2C2] bg-[#F8F3EC] px-5 text-sm font-medium text-[#171412] hover:bg-[#EFE7DA]"
            >
              Browse Menu
            </button>
          </div>
        </form>
      </div>

      {order && (
        <div className="rounded-lg border border-[#DDD2C2] bg-[#FBF8F3] p-6">
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#EAE0D2] pb-3">
            <div>
              <p className="text-xs text-[#5C5147]">Order code</p>
              <p className="tabular-nums text-lg font-semibold text-[#171412]">
                {order.orderCode}
              </p>
            </div>
            <span className="rounded-md bg-[#EFE7DA] px-3 py-1 text-xs font-semibold text-[#171412]">
              {formatOrderStatus(order.status)}
            </span>
          </div>

          <dl className="mt-4 space-y-2 text-sm">
            <div className="flex justify-between">
              <dt className="text-[#5C5147]">Fulfillment</dt>
              <dd className="capitalize">{order.fulfillment}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#5C5147]">Payment method</dt>
              <dd className="uppercase">{order.paymentMethod.replace(/_/g, ' ')}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#5C5147]">Payment status</dt>
              <dd className="font-medium capitalize">{order.paymentStatus}</dd>
            </div>
            {order.refundStatus !== 'none' && (
              <div className="flex justify-between">
                <dt className="text-[#5C5147]">Refund</dt>
                <dd className="font-medium capitalize text-[#9A5B13]">
                  {order.refundStatus}
                </dd>
              </div>
            )}
          </dl>

          {order.items.length > 0 && (
            <ul className="mt-4 space-y-1.5 border-t border-[#EAE0D2] pt-3 text-sm">
              {order.items.map((item, idx) => (
                <li key={idx} className="flex justify-between gap-3">
                  <span>
                    <strong className="font-semibold">{item.quantity}×</strong> {item.name}
                  </span>
                  <span className="tabular-nums shrink-0 text-[#5C5147]">
                    {formatNaira(item.lineTotalKobo)}
                  </span>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-4 flex justify-between border-t border-[#EAE0D2] pt-3 text-base font-semibold">
            <span>Total</span>
            <span className="tabular-nums">{formatNaira(order.totalKobo)}</span>
          </div>

          {order.canRetryPayment && (
            <button
              type="button"
              disabled={retrying}
              onClick={handleRetryPayment}
              className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md bg-[#C2521F] text-sm font-semibold text-[#F8F3EC] hover:bg-[#A64317] disabled:opacity-60"
            >
              {retrying ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Opening Paystack…
                </>
              ) : (
                'Retry Paystack Payment'
              )}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

