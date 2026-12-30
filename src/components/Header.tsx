import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Menu, ShoppingBag, X } from 'lucide-react';
import { CATEGORIES } from '../data/sampleData';
import type { AppView } from '../types';

type DropdownId = 'menu' | 'reservations' | 'more' | 'account' | null;

interface HeaderProps {
  activeView: AppView;
  cartCount: number;
  favouritesCount: number;
  onNavigate: (view: AppView, menuFilter?: string) => void;
  onOpenCart: () => void;
}

export function Header({
  activeView,
  cartCount,
  favouritesCount,
  onNavigate,
  onOpenCart,
}: HeaderProps) {
  const [openDropdown, setOpenDropdown] = useState<DropdownId>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileSection, setMobileSection] = useState<DropdownId>('menu');
  const navRef = useRef<HTMLDivElement>(null);
  const triggerRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  // Close dropdown on click outside
  useEffect(() => {
    const handlePointerDown = (e: PointerEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setOpenDropdown(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (openDropdown) {
          const prev = openDropdown;
          setOpenDropdown(null);
          triggerRefs.current[prev]?.focus();
        }
        if (mobileOpen) {
          setMobileOpen(false);
        }
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openDropdown, mobileOpen]);

  // Prevent body scroll when mobile drawer is open
  useEffect(() => {
    if (mobileOpen) {
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = '';
      };
    }
  }, [mobileOpen]);

  const toggleDropdown = (id: Exclude<DropdownId, null>) => {
    setOpenDropdown((prev) => (prev === id ? null : id));
  };

  const handleTriggerKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    id: Exclude<DropdownId, null>
  ) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpenDropdown(id);
      requestAnimationFrame(() => {
        const panel = document.getElementById(`dropdown-${id}`);
        const firstItem = panel?.querySelector<HTMLButtonElement>('button');
        firstItem?.focus();
      });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setOpenDropdown(id);
      requestAnimationFrame(() => {
        const panel = document.getElementById(`dropdown-${id}`);
        const items = panel?.querySelectorAll<HTMLButtonElement>('button');
        if (items && items.length > 0) {
          items[items.length - 1].focus();
        }
      });
    }
  };

  const handleMenuPanelKeyDown = (
    e: React.KeyboardEvent<HTMLDivElement>,
    id: Exclude<DropdownId, null>
  ) => {
    const items = Array.from(
      e.currentTarget.querySelectorAll<HTMLButtonElement>('button')
    );
    const currentIndex = items.indexOf(
      document.activeElement as HTMLButtonElement
    );
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = items[(currentIndex + 1) % items.length];
      next?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prev = items[(currentIndex - 1 + items.length) % items.length];
      prev?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      items[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      items[items.length - 1]?.focus();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setOpenDropdown(null);
      triggerRefs.current[id]?.focus();
    }
  };

  const selectAndClose = (view: AppView, menuFilter?: string) => {
    setOpenDropdown(null);
    setMobileOpen(false);
    onNavigate(view, menuFilter);
  };

  const isMenuActive = activeView === 'menu';
  const isResActive = activeView.startsWith('reservations');
  const isMoreActive = ['about', 'gallery', 'reviews', 'faq', 'contact'].includes(
    activeView
  );
  const isAccountActive = activeView.startsWith('account');

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-[#362F29] bg-[#171412]/95 text-[#F8F3EC] backdrop-blur-md">
        <div
          ref={navRef}
          className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:h-16 sm:px-6 lg:gap-8 lg:px-8"
        >
          {/* Zone 1: Brand wordmark (single line) */}
          <button
            type="button"
            onClick={() => selectAndClose('home')}
            className="font-display shrink-0 whitespace-nowrap text-xl font-semibold tracking-wide text-[#F8F3EC] transition-colors hover:text-[#D9B86C] sm:text-2xl"
          >
            Havanna&apos;s <span className="text-[#C49A45]">KITCHEN</span>
          </button>

          {/* Zone 2: Desktop dropdown navigation (tap & keyboard) */}
          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-6 lg:flex"
          >
            {/* Menu Dropdown */}
            <div className="relative">
              <button
                ref={(el) => {
                  triggerRefs.current.menu = el;
                }}
                type="button"
                aria-expanded={openDropdown === 'menu'}
                aria-controls="dropdown-menu"
                aria-haspopup="menu"
                onClick={() => toggleDropdown('menu')}
                onKeyDown={(e) => handleTriggerKeyDown(e, 'menu')}
                className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap py-2 text-sm font-medium transition-colors ${
                  isMenuActive || openDropdown === 'menu'
                    ? 'text-[#D9B86C]'
                    : 'text-[#F8F3EC]/85 hover:text-[#F8F3EC]'
                }`}
              >
                Menu
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform duration-150 ${
                    openDropdown === 'menu' ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>
              {openDropdown === 'menu' && (
                <div
                  id="dropdown-menu"
                  role="menu"
                  onKeyDown={(e) => handleMenuPanelKeyDown(e, 'menu')}
                  className="animate-modal-in absolute left-0 top-full mt-2 w-64 rounded-lg border border-[#362F29] bg-[#211D1A] p-2 shadow-2xl"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => selectAndClose('menu', 'all')}
                    className="flex w-full items-center justify-between rounded-md px-3 py-2.5 text-left text-sm font-medium text-[#F8F3EC] transition-colors hover:bg-[#2A2521] hover:text-[#D9B86C]"
                  >
                    Full Menu
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => selectAndClose('menu', 'popular')}
                    className="flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm text-[#D6C9B8] transition-colors hover:bg-[#2A2521] hover:text-[#F8F3EC]"
                  >
                    Popular Meals
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => selectAndClose('menu', 'offers')}
                    className="flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm text-[#D9B86C] transition-colors hover:bg-[#2A2521]"
                  >
                    Current Offers
                  </button>
                  <div className="my-2 border-t border-[#362F29]" />
                  <div className="px-3 pb-1 text-xs text-[#D6C9B8]/65">
                    Categories
                  </div>
                  {CATEGORIES.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      role="menuitem"
                      onClick={() => selectAndClose('menu', cat.slug)}
                      className="flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm text-[#D6C9B8] transition-colors hover:bg-[#2A2521] hover:text-[#F8F3EC]"
                    >
                      <span>{cat.name}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Reservations Dropdown */}
            <div className="relative">
              <button
                ref={(el) => {
                  triggerRefs.current.reservations = el;
                }}
                type="button"
                aria-expanded={openDropdown === 'reservations'}
                aria-controls="dropdown-reservations"
                aria-haspopup="menu"
                onClick={() => toggleDropdown('reservations')}
                onKeyDown={(e) => handleTriggerKeyDown(e, 'reservations')}
                className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap py-2 text-sm font-medium transition-colors ${
                  isResActive || openDropdown === 'reservations'
                    ? 'text-[#D9B86C]'
                    : 'text-[#F8F3EC]/85 hover:text-[#F8F3EC]'
                }`}
              >
                Reservations
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform duration-150 ${
                    openDropdown === 'reservations' ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>
              {openDropdown === 'reservations' && (
                <div
                  id="dropdown-reservations"
                  role="menu"
                  onKeyDown={(e) => handleMenuPanelKeyDown(e, 'reservations')}
                  className="animate-modal-in absolute left-0 top-full mt-2 w-56 rounded-lg border border-[#362F29] bg-[#211D1A] p-2 shadow-2xl"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => selectAndClose('reservations-book')}
                    className="flex w-full rounded-md px-3 py-2.5 text-left text-sm font-medium text-[#F8F3EC] transition-colors hover:bg-[#2A2521] hover:text-[#D9B86C]"
                  >
                    Book a Table
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => selectAndClose('reservations-status')}
                    className="flex w-full rounded-md px-3 py-2.5 text-left text-sm text-[#D6C9B8] transition-colors hover:bg-[#2A2521] hover:text-[#F8F3EC]"
                  >
                    Check Booking Status
                  </button>
                </div>
              )}
            </div>

            {/* More Dropdown */}
            <div className="relative">
              <button
                ref={(el) => {
                  triggerRefs.current.more = el;
                }}
                type="button"
                aria-expanded={openDropdown === 'more'}
                aria-controls="dropdown-more"
                aria-haspopup="menu"
                onClick={() => toggleDropdown('more')}
                onKeyDown={(e) => handleTriggerKeyDown(e, 'more')}
                className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap py-2 text-sm font-medium transition-colors ${
                  isMoreActive || openDropdown === 'more'
                    ? 'text-[#D9B86C]'
                    : 'text-[#F8F3EC]/85 hover:text-[#F8F3EC]'
                }`}
              >
                More
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform duration-150 ${
                    openDropdown === 'more' ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>
              {openDropdown === 'more' && (
                <div
                  id="dropdown-more"
                  role="menu"
                  onKeyDown={(e) => handleMenuPanelKeyDown(e, 'more')}
                  className="animate-modal-in absolute left-0 top-full mt-2 w-48 rounded-lg border border-[#362F29] bg-[#211D1A] p-2 shadow-2xl"
                >
                  {(
                    [
                      ['about', 'About'],
                      ['gallery', 'Gallery'],
                      ['reviews', 'Reviews'],
                      ['faq', 'FAQ'],
                      ['contact', 'Contact'],
                    ] as const
                  ).map(([view, label]) => (
                    <button
                      key={view}
                      type="button"
                      role="menuitem"
                      onClick={() => selectAndClose(view)}
                      className="flex w-full rounded-md px-3 py-2 text-left text-sm text-[#D6C9B8] transition-colors hover:bg-[#2A2521] hover:text-[#F8F3EC]"
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Account Dropdown */}
            <div className="relative">
              <button
                ref={(el) => {
                  triggerRefs.current.account = el;
                }}
                type="button"
                aria-expanded={openDropdown === 'account'}
                aria-controls="dropdown-account"
                aria-haspopup="menu"
                onClick={() => toggleDropdown('account')}
                onKeyDown={(e) => handleTriggerKeyDown(e, 'account')}
                className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap py-2 text-sm font-medium transition-colors ${
                  isAccountActive || openDropdown === 'account'
                    ? 'text-[#D9B86C]'
                    : 'text-[#F8F3EC]/85 hover:text-[#F8F3EC]'
                }`}
              >
                Account
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform duration-150 ${
                    openDropdown === 'account' ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>
              {openDropdown === 'account' && (
                <div
                  id="dropdown-account"
                  role="menu"
                  onKeyDown={(e) => handleMenuPanelKeyDown(e, 'account')}
                  className="animate-modal-in absolute right-0 top-full mt-2 w-52 rounded-lg border border-[#362F29] bg-[#211D1A] p-2 shadow-2xl"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => selectAndClose('account-orders')}
                    className="flex w-full rounded-md px-3 py-2 text-left text-sm text-[#D6C9B8] transition-colors hover:bg-[#2A2521] hover:text-[#F8F3EC]"
                  >
                    Orders
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => selectAndClose('account-favourites')}
                    className="flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm text-[#D6C9B8] transition-colors hover:bg-[#2A2521] hover:text-[#F8F3EC]"
                  >
                    <span>Favourites</span>
                    {favouritesCount > 0 && (
                      <span className="tabular-nums text-xs text-[#D9B86C]">
                        {favouritesCount}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => selectAndClose('account-rewards')}
                    className="flex w-full rounded-md px-3 py-2 text-left text-sm text-[#D6C9B8] transition-colors hover:bg-[#2A2521] hover:text-[#F8F3EC]"
                  >
                    Rewards
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => selectAndClose('account-addresses')}
                    className="flex w-full rounded-md px-3 py-2 text-left text-sm text-[#D6C9B8] transition-colors hover:bg-[#2A2521] hover:text-[#F8F3EC]"
                  >
                    Addresses
                  </button>
                  <div className="my-2 border-t border-[#362F29]" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => selectAndClose('account-auth')}
                    className="flex w-full rounded-md px-3 py-2 text-left text-sm font-medium text-[#F8F3EC] transition-colors hover:bg-[#2A2521] hover:text-[#D9B86C]"
                  >
                    Sign In / Create Account
                  </button>
                </div>
              )}
            </div>
          </nav>

          {/* Zone 3: Cart + Order Now (always visible) + mobile drawer trigger */}
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={onOpenCart}
              aria-label={`Open cart with ${cartCount} item${cartCount === 1 ? '' : 's'}`}
              className="inline-flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md px-2.5 text-sm font-medium text-[#F8F3EC] transition-colors hover:bg-[#2A2521]"
            >
              <ShoppingBag className="h-4 w-4 text-[#D9B86C]" aria-hidden="true" />
              <span className="hidden sm:inline">Cart</span>
              <span className="tabular-nums text-xs text-[#D9B86C]">
                ({cartCount})
              </span>
            </button>

            <button
              type="button"
              onClick={() => selectAndClose('menu', 'all')}
              className="inline-flex min-h-[38px] shrink-0 items-center whitespace-nowrap rounded-md bg-[#C2521F] px-3.5 py-2 text-xs font-semibold text-[#F8F3EC] transition-colors hover:bg-[#A64317] sm:min-h-[40px] sm:px-5 sm:text-sm"
            >
              Order Now
            </button>

            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={mobileOpen}
              className="inline-flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-md text-[#F8F3EC] transition-colors hover:bg-[#2A2521] lg:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Slide-Over Navigation Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="animate-fade-in fixed inset-0 bg-black/65 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Mobile navigation"
            className="animate-drawer-right fixed inset-y-0 right-0 flex w-full max-w-xs flex-col border-l border-[#362F29] bg-[#171412] text-[#F8F3EC] shadow-2xl"
          >
            <div className="flex h-14 items-center justify-between border-b border-[#362F29] px-5">
              <span className="font-display text-lg font-semibold tracking-wide">
                Havanna&apos;s <span className="text-[#C49A45]">KITCHEN</span>
              </span>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation menu"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md text-[#F8F3EC] hover:bg-[#2A2521]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-4">
              {/* Accordion helper groups */}
              {(
                [
                  {
                    id: 'menu' as const,
                    label: 'Menu',
                    links: [
                      { label: 'Full Menu', action: () => selectAndClose('menu', 'all') },
                      { label: 'Popular Meals', action: () => selectAndClose('menu', 'popular') },
                      { label: 'Current Offers', action: () => selectAndClose('menu', 'offers') },
                      ...CATEGORIES.map((c) => ({
                        label: c.name,
                        action: () => selectAndClose('menu', c.slug),
                      })),
                    ],
                  },
                  {
                    id: 'reservations' as const,
                    label: 'Reservations',
                    links: [
                      { label: 'Book a Table', action: () => selectAndClose('reservations-book') },
                      { label: 'Check Booking Status', action: () => selectAndClose('reservations-status') },
                    ],
                  },
                  {
                    id: 'more' as const,
                    label: 'More',
                    links: [
                      { label: 'About', action: () => selectAndClose('about') },
                      { label: 'Gallery', action: () => selectAndClose('gallery') },
                      { label: 'Reviews', action: () => selectAndClose('reviews') },
                      { label: 'FAQ', action: () => selectAndClose('faq') },
                      { label: 'Contact', action: () => selectAndClose('contact') },
                    ],
                  },
                  {
                    id: 'account' as const,
                    label: 'Account',
                    links: [
                      { label: 'Orders', action: () => selectAndClose('account-orders') },
                      {
                        label:
                          favouritesCount > 0
                            ? `Favourites (${favouritesCount})`
                            : 'Favourites',
                        action: () => selectAndClose('account-favourites'),
                      },
                      { label: 'Rewards', action: () => selectAndClose('account-rewards') },
                      { label: 'Addresses', action: () => selectAndClose('account-addresses') },
                      { label: 'Sign In / Create Account', action: () => selectAndClose('account-auth') },
                    ],
                  },
                ]
              ).map((section) => {
                const expanded = mobileSection === section.id;
                return (
                  <div key={section.id} className="border-b border-[#362F29]">
                    <button
                      type="button"
                      aria-expanded={expanded}
                      onClick={() =>
                        setMobileSection(expanded ? null : section.id)
                      }
                      className="flex min-h-[48px] w-full items-center justify-between px-2 text-left text-base font-medium text-[#F8F3EC]"
                    >
                      <span>{section.label}</span>
                      <ChevronDown
                        className={`h-4 w-4 text-[#C49A45] transition-transform duration-150 ${
                          expanded ? 'rotate-180' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                    {expanded && (
                      <div className="pb-3 pl-3">
                        {section.links.map((item) => (
                          <button
                            key={item.label}
                            type="button"
                            onClick={item.action}
                            className="flex min-h-[44px] w-full items-center px-2 text-left text-sm text-[#D6C9B8] transition-colors hover:text-[#D9B86C]"
                          >
                            {item.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="border-t border-[#362F29] p-4">
              <button
                type="button"
                onClick={() => selectAndClose('menu', 'all')}
                className="flex min-h-[48px] w-full items-center justify-center rounded-md bg-[#C2521F] text-sm font-semibold text-[#F8F3EC] transition-colors hover:bg-[#A64317]"
              >
                Order Now
              </button>
              <button
                type="button"
                onClick={() => selectAndClose('reservations-book')}
                className="mt-2.5 flex min-h-[44px] w-full items-center justify-center rounded-md border border-[#C49A45]/50 text-sm font-medium text-[#D9B86C] transition-colors hover:bg-[#2A2521]"
              >
                Reserve a Table
              </button>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
