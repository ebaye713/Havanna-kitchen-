import { Component, useState, type ReactNode } from 'react';
import { ArrowRight, ChevronDown, Clock, MapPin, Star } from 'lucide-react';
import {
  CATEGORIES,
  CURRENT_OFFER,
  GALLERY_ITEMS,
  IMAGES,
  MENU_ITEMS,
  OPERATING_HOURS,
  SAMPLE_REVIEWS,
  SITE_SETTINGS,
} from '../data/sampleData';
import { getTodayHours } from '../lib/format';
import type { AppView, GalleryItem, MenuItem } from '../types';
import { LocationMap } from './LocationMap';
import { MealCard } from './MealCard';
import { MediaImage } from './MediaImage';
import { Reveal } from './Reveal';

class MapErrorBoundary extends Component<
  { fallbackUrl: string; city: string; children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-[340px] flex-col items-center justify-center rounded-lg border border-[#DDD2C2] bg-[#211D1A] px-6 text-center text-sm text-[#D6C9B8] sm:h-[400px]">
          <MapPin className="mb-3 h-7 w-7 text-[#C49A45]" aria-hidden="true" />
          <p>Unable to load the interactive {this.props.city} map right now.</p>
          <a
            href={this.props.fallbackUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 rounded-md border border-[#C49A45]/60 px-4 py-2 text-xs font-semibold text-[#D9B86C] hover:bg-[#2A2521]"
          >
            Open in Google Maps
          </a>
        </div>
      );
    }
    return this.props.children;
  }
}

export interface PublicSiteSettings {
  businessName: string;
  addressLine: string;
  city: string;
  state: string;
  phone: string;
  email: string;
  mapLat?: number | null;
  mapLng?: number | null;
}

interface HomeViewProps {
  favourites: string[];
  liveSettings?: PublicSiteSettings | null;
  onNavigate: (view: AppView, menuFilter?: string) => void;
  onSelectMeal: (item: MenuItem) => void;
  onQuickAdd: (item: MenuItem) => void;
  onToggleFavourite: (id: string) => void;
  onOpenLightbox: (item: GalleryItem) => void;
}

export function HomeView({
  favourites,
  liveSettings,
  onNavigate,
  onSelectMeal,
  onQuickAdd,
  onToggleFavourite,
  onOpenLightbox,
}: HomeViewProps) {
  const [hoursOpen, setHoursOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [newsletterState, setNewsletterState] = useState<'idle' | 'error' | 'done'>('idle');

  const displayName = liveSettings?.businessName || SITE_SETTINGS.businessName;
  const displayAddress = liveSettings?.addressLine || SITE_SETTINGS.addressPlaceholder;
  const displayCity = liveSettings?.city || SITE_SETTINGS.city;
  const displayState = liveSettings?.state || SITE_SETTINGS.state;

  const today = getTodayHours(OPERATING_HOURS);
  const featuredAndPopular = MENU_ITEMS.filter(
    (m) => m.isFeatured || m.isPopular
  ).slice(0, 6);

  const handleNewsletterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setNewsletterState('error');
      return;
    }
    setNewsletterState('done');
    setEmail('');
  };

  return (
    <div className="bg-[#F8F3EC] text-[#171412]">
      {/* 1. Hero Section */}
      <section className="relative overflow-hidden bg-[#171412] text-[#F8F3EC]">
        <div className="relative min-h-[76svh] w-full sm:min-h-[600px] lg:min-h-[650px]">
          <MediaImage
            src={IMAGES.hero}
            alt="Candlelit table spread of jollof rice, grilled chicken, and fried plantains at Havanna's KITCHEN"
            fallbackLabel="Havanna's KITCHEN"
            className="animate-hero-zoom absolute inset-0 h-full w-full"
            tone="dark"
            priority
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#171412] via-[#171412]/70 to-[#171412]/40"
          />

          <div className="relative z-10 mx-auto flex min-h-[76svh] max-w-7xl flex-col justify-end px-4 pb-14 pt-24 sm:min-h-[600px] sm:px-6 sm:pb-20 lg:min-h-[650px] lg:px-8">
            <div className="max-w-2xl">
              <div className="animate-hero-rise-1">
                <p className="text-xs font-medium tracking-wider text-[#D9B86C]">
                  {displayCity}, {displayState} · Placeholder hours: {today.openTime} – {today.closeTime}
                </p>
                <div className="animate-gold-rule mt-3 h-px w-20 bg-[#C49A45]" aria-hidden="true" />
              </div>
              <h1 className="animate-hero-rise-2 mt-4 font-display text-4xl font-semibold leading-[1.06] tracking-tight text-[#F8F3EC] sm:text-5xl lg:text-6xl">
                Warm plates, bold spice, and unhurried evenings in {displayCity}.
              </h1>
              <p className="animate-hero-rise-3 mt-4 max-w-xl text-base leading-relaxed text-[#D6C9B8] sm:text-lg">
                Authentic Cross River soups, firewood-style rice dishes, and flame-grilled favourites—prepared fresh for delivery, pickup, or a table waiting for you.
              </p>

              <div className="animate-hero-rise-4 mt-8 flex flex-wrap items-center gap-3 sm:gap-4">
                <button
                  type="button"
                  onClick={() => onNavigate('menu', 'all')}
                  className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-md bg-[#C2521F] px-7 text-sm font-semibold text-[#F8F3EC] transition-transform duration-150 hover:scale-[1.02] hover:bg-[#A64317]"
                >
                  Order Now
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('reservations-book')}
                  className="inline-flex min-h-[48px] items-center justify-center rounded-md border border-[#C49A45]/70 bg-[#171412]/50 px-7 text-sm font-semibold text-[#F8F3EC] backdrop-blur-xs transition-colors hover:bg-[#2A2521]"
                >
                  Reserve a Table
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Category Swipe Row */}
      <section
        aria-labelledby="categories-heading"
        className="border-b border-[#DDD2C2] bg-[#FBF8F3] py-10 sm:py-12"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2
                id="categories-heading"
                className="font-display text-3xl font-semibold text-[#171412]"
              >
                Explore by category
              </h2>
              <p className="mt-1 text-sm text-[#5C5147]">
                Swipe on mobile or select a category to browse sample dishes.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('menu', 'all')}
              className="hidden shrink-0 items-center gap-1 whitespace-nowrap text-sm font-semibold text-[#C2521F] hover:text-[#A64317] sm:inline-flex"
            >
              View full menu
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="no-scrollbar mt-6 flex snap-x snap-mandatory gap-4 overflow-x-auto pb-2">
            {CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => onNavigate('menu', cat.slug)}
                className="group w-40 shrink-0 snap-start overflow-hidden rounded-lg border border-[#DDD2C2] bg-[#F8F3EC] text-left transition-colors hover:border-[#C2521F] sm:w-48"
              >
                <div className="aspect-[4/3] w-full overflow-hidden bg-[#211D1A]">
                  <MediaImage
                    src={cat.imageUrl}
                    alt={cat.name}
                    fallbackLabel={cat.name}
                    className="h-full w-full transition-transform duration-300 group-hover:scale-105"
                  />
                </div>
                <div className="p-3">
                  <div className="text-sm font-semibold text-[#171412] group-hover:text-[#C2521F]">
                    {cat.name}
                  </div>
                  <div className="mt-0.5 text-xs text-[#5C5147]">
                    {cat.shortNote}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 3. Featured & Popular Meals */}
      <section
        aria-labelledby="featured-heading"
        className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20"
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium tracking-wider text-[#9A5B13]">
              Sample Menu Preview · Editable in Admin
            </p>
            <h2
              id="featured-heading"
              className="mt-1 font-display text-3xl font-semibold text-[#171412] sm:text-4xl"
            >
              Featured &amp; popular meals
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('menu', 'popular')}
            className="inline-flex min-h-[40px] items-center gap-1.5 text-sm font-semibold text-[#C2521F] hover:text-[#A64317]"
          >
            Browse all sample dishes
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3 lg:gap-8">
          {featuredAndPopular.map((item, idx) => (
            <Reveal key={item.id} delayMs={Math.min(idx * 65, 260)}>
              <MealCard
                item={item}
                isFavourite={favourites.includes(item.id)}
                onSelect={onSelectMeal}
                onQuickAdd={onQuickAdd}
                onToggleFavourite={onToggleFavourite}
              />
            </Reveal>
          ))}
        </div>
      </section>

      {/* 4. Current Offer */}
      <section className="bg-[#171412] py-14 text-[#F8F3EC] sm:py-16">
        <div className="mx-auto grid max-w-7xl items-center gap-8 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
          <div className="lg:col-span-7">
            <p className="text-xs font-medium tracking-wider text-[#D9B86C]">
              {CURRENT_OFFER.validLabel}
            </p>
            <h2 className="mt-2 font-display text-3xl font-semibold sm:text-4xl">
              {CURRENT_OFFER.title}
            </h2>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-[#D6C9B8] sm:text-base">
              {CURRENT_OFFER.summary}
            </p>
            <p className="mt-2 text-xs text-[#D6C9B8]/70">
              {CURRENT_OFFER.terms}
            </p>
          </div>
          <div className="flex flex-col items-start gap-4 border-t border-[#362F29] pt-6 lg:col-span-5 lg:items-end lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
            <div className="text-left lg:text-right">
              <div className="text-xs text-[#D6C9B8]/70">Sample promo code</div>
              <div className="tabular-nums mt-1 font-display text-3xl font-semibold tracking-wider text-[#D9B86C]">
                {CURRENT_OFFER.code}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('menu', 'offers')}
              className="inline-flex min-h-[46px] items-center gap-2 rounded-md bg-[#C2521F] px-6 text-sm font-semibold text-[#F8F3EC] transition-colors hover:bg-[#A64317]"
            >
              Order with Sample Offer
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      {/* 5. Why Us */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
        <div className="max-w-xl">
          <h2 className="font-display text-3xl font-semibold text-[#171412] sm:text-4xl">
            Why dine with Havanna&apos;s KITCHEN
          </h2>
          <p className="mt-2 text-sm text-[#5C5147] sm:text-base">
            Thoughtfully built around convenience, honest cooking, and reliable service in Ikom.
          </p>
        </div>

        <div className="mt-10 grid gap-8 md:grid-cols-3">
          {[
            {
              num: '01',
              title: 'Cooked fresh to order',
              desc: 'Every rice pot, soup, and grill plate is finished fresh—customised to your preferred swallow, spice level, and sides.',
            },
            {
              num: '02',
              title: 'Verified checkout & delivery',
              desc: 'Guest checkout makes ordering quick, with pickup or delivery across configured Ikom zones, Cash on Delivery, and server-verified Paystack payments.',
            },
            {
              num: '03',
              title: 'Stress-free table reservations',
              desc: 'Reserve tables for family dinners or evenings out with capacity-checked time slots to prevent double-booking.',
            },
          ].map((pillar) => (
            <div key={pillar.num} className="border-t border-[#171412]/20 pt-5">
              <span className="tabular-nums text-xs font-semibold text-[#9A5B13]">
                {pillar.num}
              </span>
              <h3 className="mt-2 font-display text-2xl font-semibold text-[#171412]">
                {pillar.title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#5C5147]">
                {pillar.desc}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 6. Reviews (Explicitly Sample) */}
      <section className="border-y border-[#DDD2C2] bg-[#EFE7DA]/65 py-16 lg:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-medium tracking-wider text-[#9A5B13]">
                Sample Reviews · Replace with real guest feedback in Admin
              </p>
              <h2 className="mt-1 font-display text-3xl font-semibold text-[#171412] sm:text-4xl">
                Guest impressions
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('reviews')}
              className="text-sm font-semibold text-[#C2521F] hover:text-[#A64317]"
            >
              Read all samples
            </button>
          </div>

          <div className="mt-8 grid gap-6 md:grid-cols-3">
            {SAMPLE_REVIEWS.map((rev) => (
              <figure
                key={rev.id}
                className="flex flex-col rounded-lg border border-[#DDD2C2] bg-[#FBF8F3] p-6"
              >
                <div
                  className="flex items-center gap-1 text-[#C49A45]"
                  aria-label={`${rev.rating} out of 5 stars`}
                >
                  {Array.from({ length: rev.rating }).map((_, idx) => (
                    <Star
                      key={idx}
                      className="h-4 w-4 fill-current"
                      aria-hidden="true"
                    />
                  ))}
                </div>
                <blockquote className="mt-4 flex-1 text-sm leading-relaxed text-[#171412]">
                  &ldquo;{rev.comment}&rdquo;
                </blockquote>
                <figcaption className="mt-5 border-t border-[#EAE0D2] pt-3">
                  <div className="text-sm font-semibold text-[#171412]">
                    {rev.authorName}
                  </div>
                  <div className="text-xs text-[#5C5147]">{rev.contextLabel}</div>
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>

      {/* 7. Gallery */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium tracking-wider text-[#9A5B13]">
              Sample Gallery
            </p>
            <h2 className="mt-1 font-display text-3xl font-semibold text-[#171412] sm:text-4xl">
              From our kitchen &amp; table
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('gallery')}
            className="text-sm font-semibold text-[#C2521F] hover:text-[#A64317]"
          >
            Open full gallery
          </button>
        </div>

        <div className="mt-8 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
          {GALLERY_ITEMS.map((photo) => (
            <button
              key={photo.id}
              type="button"
              onClick={() => onOpenLightbox(photo)}
              className="group relative aspect-[4/3] overflow-hidden rounded-lg bg-[#211D1A] text-left"
              aria-label={`View ${photo.title}`}
            >
              <MediaImage
                src={photo.imageUrl}
                alt={photo.title}
                fallbackLabel={photo.fallbackTag}
                className="h-full w-full transition-transform duration-300 group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent opacity-80 transition-opacity group-hover:opacity-100" />
              <div className="absolute inset-x-0 bottom-0 p-3 text-[#F8F3EC] sm:p-4">
                <div className="font-display text-lg font-semibold leading-tight sm:text-xl">
                  {photo.title}
                </div>
                <div className="text-[11px] text-[#D6C9B8]">
                  {photo.fallbackTag} · Sample
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* 8. Location Map & Today's Hours Accordion */}
      <section id="location" className="border-t border-[#DDD2C2] bg-[#FBF8F3] py-16 lg:py-20">
        <div className="mx-auto grid max-w-7xl items-start gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
          <Reveal className="lg:col-span-7">
            <p className="text-xs font-medium tracking-wider text-[#9A5B13]">
              Interactive Map · {displayCity}, {displayState}
            </p>
            <h2 className="mt-1 font-display text-3xl font-semibold text-[#171412] sm:text-4xl">
              Visit us in {displayCity}
            </h2>
            <p className="mt-3 flex items-start gap-2.5 text-sm leading-relaxed text-[#5C5147]">
              <MapPin
                className="mt-0.5 h-4 w-4 shrink-0 text-[#C2521F]"
                aria-hidden="true"
              />
              <span>
                {displayAddress} ({displayCity}, {displayState}, {SITE_SETTINGS.country})
              </span>
            </p>

            <div className="mt-5">
              <MapErrorBoundary
                city={displayCity}
                fallbackUrl={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                  typeof liveSettings?.mapLat === 'number' &&
                    typeof liveSettings?.mapLng === 'number'
                    ? `${liveSettings.mapLat},${liveSettings.mapLng}`
                    : `${displayCity}, ${displayState}, Nigeria`
                )}`}
              >
                <LocationMap
                  businessName={displayName}
                  addressLine={displayAddress}
                  city={displayCity}
                  stateName={displayState}
                  mapLat={liveSettings?.mapLat}
                  mapLng={liveSettings?.mapLng}
                  heightClass="h-[340px] sm:h-[400px]"
                />
              </MapErrorBoundary>
            </div>
          </Reveal>

          <Reveal delayMs={100} className="lg:col-span-5 lg:pt-8">
            <div className="rounded-lg border border-[#DDD2C2] bg-[#F8F3EC] p-6">
              <div className="flex items-center gap-2 text-xs font-medium text-[#9A5B13]">
                <Clock className="h-4 w-4" aria-hidden="true" />
                <span>Today&apos;s Hours (Placeholder)</span>
              </div>
              <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="font-display text-2xl font-semibold text-[#171412]">
                  {today.dayLabel}
                </h3>
                <span className="tabular-nums text-base font-semibold text-[#171412]">
                  {today.isClosed
                    ? 'Closed'
                    : `${today.openTime} – ${today.closeTime}`}
                </span>
              </div>

              <button
                type="button"
                aria-expanded={hoursOpen}
                aria-controls="weekly-hours-accordion"
                onClick={() => setHoursOpen((o) => !o)}
                className="mt-5 flex min-h-[44px] w-full items-center justify-between border-t border-[#DDD2C2] pt-3 text-left text-sm font-semibold text-[#171412] transition-colors hover:text-[#C2521F]"
              >
                <span>{hoursOpen ? 'Hide full weekly hours' : 'View full weekly hours'}</span>
                <ChevronDown
                  className={`h-4 w-4 transition-transform duration-150 ${
                    hoursOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

              {hoursOpen && (
                <ul
                  id="weekly-hours-accordion"
                  className="mt-3 space-y-2 border-t border-[#EAE0D2] pt-3 text-sm"
                >
                  {OPERATING_HOURS.map((h) => (
                    <li
                      key={h.dayOfWeek}
                      className={`flex justify-between ${
                        h.dayOfWeek === today.dayOfWeek
                          ? 'font-semibold text-[#171412]'
                          : 'text-[#5C5147]'
                      }`}
                    >
                      <span>{h.dayLabel}</span>
                      <span className="tabular-nums">
                        {h.isClosed ? 'Closed' : `${h.openTime} – ${h.closeTime}`}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* 9. Newsletter Signup */}
            <div className="mt-6 rounded-lg border border-[#DDD2C2] bg-[#F8F3EC] p-6">
              <h3 className="font-display text-2xl font-semibold text-[#171412]">
                Seasonal menu notes
              </h3>
              <p className="mt-1.5 text-sm text-[#5C5147]">
                Occasional updates when new dishes, weekend specials, or event tables open.
              </p>

              {newsletterState === 'done' ? (
                <p
                  role="status"
                  className="mt-4 rounded-md border border-[#C49A45]/50 bg-[#EFE7DA] px-4 py-3 text-sm font-medium text-[#171412]"
                >
                  Thanks for subscribing (Phase 1 preview — database persistence connects in Phase 2).
                </p>
              ) : (
                <form
                  onSubmit={handleNewsletterSubmit}
                  className="mt-4 flex flex-col gap-2.5 sm:flex-row"
                  noValidate
                >
                  <label htmlFor="newsletter-email" className="sr-only">
                    Email address
                  </label>
                  <input
                    id="newsletter-email"
                    type="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (newsletterState === 'error') setNewsletterState('idle');
                    }}
                    placeholder="you@example.com"
                    className="min-h-[44px] flex-1 rounded-md border border-[#DDD2C2] bg-[#FBF8F3] px-3.5 text-sm text-[#171412] placeholder:text-[#5C5147]/60"
                  />
                  <button
                    type="submit"
                    className="min-h-[44px] shrink-0 rounded-md bg-[#171412] px-5 text-sm font-semibold text-[#F8F3EC] transition-colors hover:bg-[#C2521F]"
                  >
                    Subscribe
                  </button>
                </form>
              )}
              {newsletterState === 'error' && (
                <p role="alert" className="mt-2 text-xs font-medium text-[#8B2E08]">
                  Please enter a valid email address.
                </p>
              )}
            </div>
          </Reveal>
        </div>
      </section>
    </div>
  );
}
