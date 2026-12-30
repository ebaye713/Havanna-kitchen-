import { useCallback, useEffect, useState } from 'react';
import { AdminPortal } from './components/AdminPortal';
import { CartDrawer, type LivePaymentFlags } from './components/CartDrawer';
import { DriverInviteView } from './components/DriverInviteView';
import { DriverPortal } from './components/DriverPortal';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { HomeView, type PublicSiteSettings } from './components/HomeView';
import { Lightbox } from './components/Lightbox';
import { MealDetailModal } from './components/MealDetailModal';
import { MenuView } from './components/MenuView';
import {
  PWAInstallPrompt,
  usePWAInstallState,
} from './components/PWAInstallPrompt';
import { SplashScreen } from './components/SplashScreen';
import {
  AboutView,
  AccountView,
  ContactView,
  FaqView,
  GalleryView,
  ReservationsView,
  ReviewsView,
} from './components/SecondaryViews';
import {
  type SessionUser,
  StaffLoginView,
} from './components/StaffLoginView';
import { logOutFirebase } from './lib/firebase';
import { buildCartKey } from './lib/format';
import type {
  AppView,
  CartItem,
  CartModifierSelection,
  DeliveryZone,
  GalleryItem,
  MenuItem,
} from './types';

type PortalRoute = 'public' | 'staff-login' | 'driver-invite' | 'admin' | 'driver';

const CART_STORAGE_KEY = 'havannas_kitchen_cart_v1';
const FAV_STORAGE_KEY = 'havannas_kitchen_favs_v1';

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function getRouteFromPath(pathname: string): PortalRoute {
  if (pathname.startsWith('/driver-invite')) return 'driver-invite';
  if (pathname.startsWith('/staff-login')) return 'staff-login';
  if (pathname.startsWith('/admin')) return 'admin';
  if (pathname.startsWith('/driver')) return 'driver';
  return 'public';
}

export default function App() {
  const [route, setRoute] = useState<PortalRoute>(() =>
    getRouteFromPath(window.location.pathname)
  );
  const pwa = usePWAInstallState();
  const [installPromptManual, setInstallPromptManual] = useState(false);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);
  // Staff/driver auth tokens stay strictly in JS/React memory (never localStorage)
  const [sessionUser, setSessionUser] = useState<SessionUser | null>(null);
  const [staffToken, setStaffToken] = useState<string | null>(null);

  // Live backend settings & zones hydrated from Cloud SQL PostgreSQL
  const [liveSettings, setLiveSettings] = useState<PublicSiteSettings | null>(null);
  const [liveZones, setLiveZones] = useState<DeliveryZone[]>([]);
  const [paymentFlags, setPaymentFlags] = useState<LivePaymentFlags>({
    paystackEnabled: true,
    codEnabled: true,
    payOnPickupEnabled: true,
  });

  const [activeView, setActiveView] = useState<AppView>('home');
  const [menuFilter, setMenuFilter] = useState<string>('all');
  const [cartOpen, setCartOpen] = useState(false);
  const [selectedMeal, setSelectedMeal] = useState<MenuItem | null>(null);
  const [lightboxItem, setLightboxItem] = useState<GalleryItem | null>(null);
  const [cart, setCart] = useState<CartItem[]>(() =>
    readStorage<CartItem[]>(CART_STORAGE_KEY, [])
  );
  const [favourites, setFavourites] = useState<string[]>(() =>
    readStorage<string[]>(FAV_STORAGE_KEY, [])
  );
  const [toast, setToast] = useState<string | null>(null);

  const navigatePath = useCallback((path: string, nextRoute: PortalRoute) => {
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setRoute(nextRoute);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  useEffect(() => {
    const onPopState = () => setRoute(getRouteFromPath(window.location.pathname));
    const onQuota = () => setGmpQuotaExceeded(true);
    window.addEventListener('popstate', onPopState);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('gmp-quota-exceeded', onQuota);
    };
  }, []);

  // Enforce strict redirect: if a signed-in driver opens /admin, redirect straight to /driver
  useEffect(() => {
    if (route === 'admin' && sessionUser?.role === 'driver') {
      window.history.replaceState({}, '', '/driver');
      setRoute('driver');
    }
  }, [route, sessionUser]);

  const refreshPublicBootstrap = useCallback(async () => {
    try {
      const res = await fetch('/api/public/bootstrap');
      if (!res.ok) return;
      const data = await res.json();
      if (data.settings) {
        setLiveSettings({
          businessName: data.settings.businessName,
          addressLine: data.settings.addressLine,
          city: data.settings.city,
          state: data.settings.state,
          phone: data.settings.phone,
          email: data.settings.email,
          mapLat: data.settings.mapLat ?? null,
          mapLng: data.settings.mapLng ?? null,
        });
        setPaymentFlags({
          paystackEnabled: Boolean(data.settings.paystackEnabled),
          codEnabled: Boolean(data.settings.codEnabled),
          payOnPickupEnabled: Boolean(data.settings.payOnPickupEnabled),
        });
      }
      if (Array.isArray(data.deliveryZones) && data.deliveryZones.length > 0) {
        setLiveZones(
          data.deliveryZones.map(
            (z: {
              id: number;
              name: string;
              feeKobo: number;
              etaMinutes: number;
              isPlaceholder: boolean;
            }) => ({
              id: String(z.id),
              name: z.name,
              feeKobo: z.feeKobo,
              etaMin: z.etaMinutes,
              isPlaceholder: z.isPlaceholder,
            })
          )
        );
      }
    } catch {
      // Keep graceful Phase 1 sample defaults if backend is still starting
    }
  }, []);

  useEffect(() => {
    refreshPublicBootstrap();
  }, [refreshPublicBootstrap]);

  useEffect(() => {
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // ignore
    }
  }, [cart]);

  useEffect(() => {
    try {
      window.localStorage.setItem(FAV_STORAGE_KEY, JSON.stringify(favourites));
    } catch {
      // ignore
    }
  }, [favourites]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const showToast = useCallback((message: string) => setToast(message), []);

  const handleNavigate = useCallback((view: AppView, nextMenuFilter?: string) => {
    setActiveView(view);
    if (nextMenuFilter) setMenuFilter(nextMenuFilter);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleAddToCart = useCallback(
    (
      item: MenuItem,
      modifiers: CartModifierSelection[],
      quantity: number,
      instructions: string
    ) => {
      const key = buildCartKey(
        item.id,
        modifiers.map((m) => m.optionId),
        instructions
      );
      const modifiersTotalKobo = modifiers.reduce((sum, m) => sum + m.priceDeltaKobo, 0);

      setCart((prev) => {
        const existing = prev.find((line) => line.cartKey === key);
        if (existing) {
          return prev.map((line) =>
            line.cartKey === key ? { ...line, quantity: line.quantity + quantity } : line
          );
        }
        return [
          ...prev,
          {
            cartKey: key,
            menuItemId: item.id,
            name: item.name,
            imageUrl: item.imageUrl,
            unitPriceKobo: item.priceKobo,
            modifiers,
            modifiersTotalKobo,
            quantity,
            specialInstructions: instructions.trim(),
          },
        ];
      });
      showToast(`Added ${item.name} to your bag.`);
    },
    [showToast]
  );

  const handleQuickAdd = useCallback(
    (item: MenuItem) => {
      const hasRequiredChoice = item.modifierGroups.some(
        (g) => g.required && g.options.length > 1
      );
      if (hasRequiredChoice) {
        setSelectedMeal(item);
        return;
      }
      handleAddToCart(item, [], 1, '');
    },
    [handleAddToCart]
  );

  const handleToggleFavourite = useCallback(
    (id: string) => {
      setFavourites((prev) => {
        const exists = prev.includes(id);
        showToast(exists ? 'Removed from favourites.' : 'Saved to favourites.');
        return exists ? prev.filter((x) => x !== id) : [...prev, id];
      });
    },
    [showToast]
  );

  const handleStaffAuthSuccess = (user: SessionUser, token: string | null) => {
    setSessionUser(user);
    setStaffToken(token);
    if (user.role === 'driver') {
      navigatePath('/driver', 'driver');
    } else if (user.role === 'admin' || user.role === 'staff') {
      navigatePath('/admin', 'admin');
    } else {
      navigatePath('/', 'public');
    }
  };

  const handlePortalLogout = async () => {
    setSessionUser(null);
    setStaffToken(null);
    try {
      await logOutFirebase();
    } catch {
      // ignore
    }
    navigatePath('/staff-login', 'staff-login');
  };

  // Protected portal routing
  if (route === 'driver-invite') {
    return (
      <DriverInviteView
        onGoToLogin={() => navigatePath('/staff-login', 'staff-login')}
        onBackHome={() => navigatePath('/', 'public')}
      />
    );
  }

  if (route === 'staff-login') {
    return (
      <StaffLoginView
        onSuccess={handleStaffAuthSuccess}
        onBackHome={() => navigatePath('/', 'public')}
      />
    );
  }

  if (route === 'admin') {
    if (sessionUser?.role === 'driver') {
      return (
        <DriverPortal
          user={sessionUser}
          staffToken={staffToken}
          onLogout={handlePortalLogout}
        />
      );
    }
    if (!sessionUser || (sessionUser.role !== 'admin' && sessionUser.role !== 'staff')) {
      return (
        <StaffLoginView
          onSuccess={handleStaffAuthSuccess}
          onBackHome={() => navigatePath('/', 'public')}
        />
      );
    }
    return (
      <AdminPortal
        user={sessionUser}
        staffToken={staffToken}
        onLogout={handlePortalLogout}
        onBackHome={() => navigatePath('/', 'public')}
        onCatalogChanged={refreshPublicBootstrap}
      />
    );
  }

  if (route === 'driver') {
    if (!sessionUser || sessionUser.role !== 'driver') {
      return (
        <StaffLoginView
          onSuccess={handleStaffAuthSuccess}
          onBackHome={() => navigatePath('/', 'public')}
        />
      );
    }
    return (
      <DriverPortal
        user={sessionUser}
        staffToken={staffToken}
        onLogout={handlePortalLogout}
      />
    );
  }

  const cartCount = cart.reduce((sum, line) => sum + line.quantity, 0);

  return (
    <div className="flex min-h-screen flex-col bg-[#F8F3EC] text-[#171412]">
      {gmpQuotaExceeded && (
        <div className="sticky top-0 z-50 border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-center text-xs text-amber-900 shadow-sm md:text-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-amber-950 underline hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}
      <SplashScreen />
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-md focus:bg-[#171412] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-[#F8F3EC]"
      >
        Skip to content
      </a>

      <Header
        activeView={activeView}
        cartCount={cartCount}
        favouritesCount={favourites.length}
        onNavigate={handleNavigate}
        onOpenCart={() => setCartOpen(true)}
      />

      <main key={activeView} id="main-content" className="animate-page-in flex-1">
        {activeView === 'home' && (
          <HomeView
            favourites={favourites}
            liveSettings={liveSettings}
            onNavigate={handleNavigate}
            onSelectMeal={setSelectedMeal}
            onQuickAdd={handleQuickAdd}
            onToggleFavourite={handleToggleFavourite}
            onOpenLightbox={setLightboxItem}
          />
        )}

        {activeView === 'menu' && (
          <MenuView
            initialFilter={menuFilter}
            favourites={favourites}
            onFilterChange={setMenuFilter}
            onSelectMeal={setSelectedMeal}
            onQuickAdd={handleQuickAdd}
            onToggleFavourite={handleToggleFavourite}
          />
        )}

        {(activeView === 'reservations-book' || activeView === 'reservations-status') && (
          <ReservationsView
            mode={activeView === 'reservations-book' ? 'book' : 'status'}
            onSwitchMode={(m) =>
              handleNavigate(m === 'book' ? 'reservations-book' : 'reservations-status')
            }
          />
        )}

        {activeView === 'about' && <AboutView onNavigate={handleNavigate} />}
        {activeView === 'gallery' && <GalleryView onOpenLightbox={setLightboxItem} />}
        {activeView === 'reviews' && <ReviewsView />}
        {activeView === 'faq' && <FaqView />}
        {activeView === 'contact' && <ContactView liveSettings={liveSettings} />}

        {activeView.startsWith('account-') && (
          <AccountView
            tab={
              activeView.replace('account-', '') as
                | 'orders'
                | 'favourites'
                | 'rewards'
                | 'addresses'
                | 'auth'
            }
            favourites={favourites}
            onSelectTab={(t) => handleNavigate(`account-${t}` as AppView)}
            onSelectMeal={setSelectedMeal}
            onQuickAdd={handleQuickAdd}
            onToggleFavourite={handleToggleFavourite}
            onNavigate={handleNavigate}
          />
        )}
      </main>

      <Footer
        onNavigate={handleNavigate}
        onOpenStaffLogin={() => navigatePath('/staff-login', 'staff-login')}
        showInstallLink={!pwa.isInstalled}
        onOpenInstall={() => setInstallPromptManual(true)}
      />

      <MealDetailModal
        item={selectedMeal}
        isFavourite={selectedMeal ? favourites.includes(selectedMeal.id) : false}
        onClose={() => setSelectedMeal(null)}
        onToggleFavourite={handleToggleFavourite}
        onAddToCart={handleAddToCart}
      />

      <CartDrawer
        open={cartOpen}
        items={cart}
        liveZones={liveZones}
        paymentFlags={paymentFlags}
        onClose={() => setCartOpen(false)}
        onUpdateQty={(key, delta) =>
          setCart((prev) =>
            prev
              .map((line) => (line.cartKey === key ? { ...line, quantity: line.quantity + delta } : line))
              .filter((line) => line.quantity > 0)
          )
        }
        onRemoveItem={(key) => setCart((prev) => prev.filter((line) => line.cartKey !== key))}
        onClearCart={() => setCart([])}
      />

      <Lightbox item={lightboxItem} onClose={() => setLightboxItem(null)} />

      <PWAInstallPrompt
        suppressed={cartOpen || Boolean(selectedMeal) || Boolean(lightboxItem)}
        forceOpen={installPromptManual}
        onCloseForceOpen={() => setInstallPromptManual(false)}
        isInstallable={pwa.isInstallable}
        isInstalled={pwa.isInstalled}
        isIOS={pwa.isIOS}
        onInstall={pwa.triggerNativeInstall}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="animate-modal-in fixed bottom-5 left-1/2 z-[60] -translate-x-1/2 rounded-md border border-[#362F29] bg-[#171412] px-4 py-2.5 text-sm font-medium text-[#F8F3EC] shadow-xl"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
