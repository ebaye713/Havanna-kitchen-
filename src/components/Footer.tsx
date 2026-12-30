import { SITE_SETTINGS } from '../data/sampleData';
import type { AppView } from '../types';

interface FooterProps {
  onNavigate: (view: AppView, menuFilter?: string) => void;
  onOpenStaffLogin: () => void;
  showInstallLink?: boolean;
  onOpenInstall?: () => void;
}

export function Footer({
  onNavigate,
  onOpenStaffLogin,
  showInstallLink = true,
  onOpenInstall,
}: FooterProps) {
  return (
    <footer className="border-t border-[#362F29] bg-[#171412] text-[#D6C9B8]">
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-4">
          <div className="lg:col-span-2">
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="font-display text-3xl font-semibold tracking-wide text-[#F8F3EC]"
            >
              Havanna&apos;s <span className="text-[#C49A45]">KITCHEN</span>
            </button>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-[#D6C9B8]/80">
              {SITE_SETTINGS.tagline} Serving {SITE_SETTINGS.city},{' '}
              {SITE_SETTINGS.state}, {SITE_SETTINGS.country}.
            </p>
            <p className="mt-4 text-xs text-[#D6C9B8]/65">
              {SITE_SETTINGS.addressPlaceholder}
            </p>
            <p className="mt-1 text-xs text-[#D6C9B8]/65">
              {SITE_SETTINGS.phonePlaceholder}
            </p>
          </div>

          <div>
            <h3 className="font-sans text-xs font-semibold uppercase tracking-wider text-[#C49A45]">
              Explore
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('menu', 'all')}
                  className="transition-colors hover:text-[#F8F3EC]"
                >
                  Full Menu
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('menu', 'offers')}
                  className="transition-colors hover:text-[#F8F3EC]"
                >
                  Current Offers
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('reservations-book')}
                  className="transition-colors hover:text-[#F8F3EC]"
                >
                  Book a Table
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('reservations-status')}
                  className="transition-colors hover:text-[#F8F3EC]"
                >
                  Check Booking Status
                </button>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="font-sans text-xs font-semibold uppercase tracking-wider text-[#C49A45]">
              Information
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('about')}
                  className="transition-colors hover:text-[#F8F3EC]"
                >
                  About
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('gallery')}
                  className="transition-colors hover:text-[#F8F3EC]"
                >
                  Gallery
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('reviews')}
                  className="transition-colors hover:text-[#F8F3EC]"
                >
                  Reviews
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('faq')}
                  className="transition-colors hover:text-[#F8F3EC]"
                >
                  FAQ
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('contact')}
                  className="transition-colors hover:text-[#F8F3EC]"
                >
                  Contact
                </button>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-12 flex flex-col items-start justify-between gap-3 border-t border-[#362F29] pt-6 text-xs text-[#D6C9B8]/70 sm:flex-row sm:items-center">
          <p>
            &copy; {new Date().getFullYear()} {SITE_SETTINGS.businessName}. All
            sample dishes, prices, and reviews are placeholders.
          </p>
          <div className="flex flex-wrap items-center gap-4">
            {showInstallLink && onOpenInstall && (
              <>
                <button
                  type="button"
                  onClick={onOpenInstall}
                  className="text-[11px] text-[#D9B86C] transition-colors hover:text-[#F8F3EC]"
                >
                  Install app
                </button>
                <span aria-hidden="true" className="text-[#362F29]">
                  |
                </span>
              </>
            )}
            <a
              href="/staff-login"
              onClick={(e) => {
                e.preventDefault();
                onOpenStaffLogin();
              }}
              className="text-[11px] text-[#D6C9B8]/55 transition-colors hover:text-[#D9B86C]"
            >
              Staff &amp; Driver Login
            </a>
            <span aria-hidden="true" className="text-[#362F29]">
              |
            </span>
            <p>
              Developed by{' '}
              <span className="font-medium text-[#D9B86C]">
                {SITE_SETTINGS.developerBrand}
              </span>
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
}
