import { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { CATEGORIES, CURRENT_OFFER, MENU_ITEMS } from '../data/sampleData';
import type { MenuItem } from '../types';
import { MealCard } from './MealCard';

interface MenuViewProps {
  initialFilter: string;
  favourites: string[];
  onFilterChange: (filter: string) => void;
  onSelectMeal: (item: MenuItem) => void;
  onQuickAdd: (item: MenuItem) => void;
  onToggleFavourite: (id: string) => void;
}

export function MenuView({
  initialFilter,
  favourites,
  onFilterChange,
  onSelectMeal,
  onQuickAdd,
  onToggleFavourite,
}: MenuViewProps) {
  const [query, setQuery] = useState('');
  const [spiceFilter, setSpiceFilter] = useState<string>('All');

  const tabs = useMemo(
    () => [
      { slug: 'all', label: 'All Meals' },
      { slug: 'popular', label: 'Popular' },
      { slug: 'offers', label: 'Offers' },
      ...CATEGORIES.map((c) => ({ slug: c.slug, label: c.name })),
    ],
    []
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return MENU_ITEMS.filter((item) => {
      if (initialFilter === 'popular' && !item.isPopular) return false;
      if (initialFilter === 'offers' && item.categorySlug !== 'rice-dishes' && item.categorySlug !== 'grills-suya') {
        return false;
      }
      if (
        initialFilter !== 'all' &&
        initialFilter !== 'popular' &&
        initialFilter !== 'offers' &&
        item.categorySlug !== initialFilter
      ) {
        return false;
      }
      if (spiceFilter !== 'All' && item.spiceLevel !== spiceFilter) {
        return false;
      }
      if (q) {
        const hay = `${item.name} ${item.shortDescription} ${item.categoryName}`.toLowerCase();
        return hay.includes(q);
      }
      return true;
    });
  }, [initialFilter, query, spiceFilter]);

  return (
    <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
      <div className="max-w-2xl">
        <p className="text-xs font-medium tracking-wider text-[#9A5B13]">
          Sample Menu · Prices and dishes are placeholders editable in Admin
        </p>
        <h1 className="mt-1.5 font-display text-4xl font-semibold text-[#171412] sm:text-5xl">
          Our Menu
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[#5C5147] sm:text-base">
          Tap any dish to choose swallow, spice level, extras, and special instructions.
        </p>
      </div>

      {initialFilter === 'offers' && (
        <div className="mt-6 rounded-lg border border-[#C49A45]/60 bg-[#EFE7DA] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-[#9A5B13]">
                {CURRENT_OFFER.validLabel}
              </p>
              <h2 className="mt-0.5 font-display text-2xl font-semibold text-[#171412]">
                {CURRENT_OFFER.title}
              </h2>
              <p className="mt-1 text-sm text-[#5C5147]">
                {CURRENT_OFFER.summary}
              </p>
            </div>
            <div className="tabular-nums font-display text-2xl font-semibold text-[#171412]">
              {CURRENT_OFFER.code}
            </div>
          </div>
        </div>
      )}

      {/* Search & Spice Filter */}
      <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-md">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5C5147]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search jollof, afang, suya..."
            aria-label="Search menu items"
            className="min-h-[44px] w-full rounded-md border border-[#DDD2C2] bg-[#FBF8F3] pl-10 pr-9 text-sm text-[#171412] placeholder:text-[#5C5147]/65"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#5C5147] hover:text-[#171412]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="spice-select" className="text-xs font-medium text-[#5C5147]">
            Spice:
          </label>
          <select
            id="spice-select"
            value={spiceFilter}
            onChange={(e) => setSpiceFilter(e.target.value)}
            className="min-h-[40px] rounded-md border border-[#DDD2C2] bg-[#FBF8F3] px-3 text-xs font-medium text-[#171412]"
          >
            {['All', 'Mild', 'Medium', 'Hot', 'None'].map((s) => (
              <option key={s} value={s}>
                {s === 'All' ? 'All levels' : s}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Category Filter Tabs (swipeable on mobile) */}
      <div
        role="tablist"
        aria-label="Menu categories"
        className="no-scrollbar mt-5 flex gap-2 overflow-x-auto border-b border-[#DDD2C2] pb-3"
      >
        {tabs.map((tab) => {
          const active = initialFilter === tab.slug;
          return (
            <button
              key={tab.slug}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onFilterChange(tab.slug)}
              className={`min-h-[38px] shrink-0 whitespace-nowrap rounded-md px-3.5 text-sm font-medium transition-colors ${
                active
                  ? 'bg-[#171412] text-[#F8F3EC]'
                  : 'bg-[#EFE7DA]/70 text-[#5C5147] hover:bg-[#EFE7DA] hover:text-[#171412]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Grid */}
      {filtered.length === 0 ? (
        <div className="mt-12 rounded-lg border border-[#DDD2C2] bg-[#FBF8F3] px-6 py-12 text-center">
          <h2 className="font-display text-2xl font-semibold text-[#171412]">
            No matching dishes found
          </h2>
          <p className="mt-2 text-sm text-[#5C5147]">
            Try clearing your search or choosing another category.
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setSpiceFilter('All');
              onFilterChange('all');
            }}
            className="mt-5 min-h-[42px] rounded-md bg-[#171412] px-5 text-sm font-semibold text-[#F8F3EC] hover:bg-[#C2521F]"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3 lg:gap-8">
          {filtered.map((item) => (
            <MealCard
              key={item.id}
              item={item}
              isFavourite={favourites.includes(item.id)}
              onSelect={onSelectMeal}
              onQuickAdd={onQuickAdd}
              onToggleFavourite={onToggleFavourite}
            />
          ))}
        </div>
      )}
    </section>
  );
}
