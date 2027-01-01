import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { HomeView, type PublicSiteSettings } from './components/HomeView';
import type { LivePaymentFlags } from './components/CartDrawer';
import { usePWAInstallState } from './components/PWAInstallPrompt';
import { SplashScreen } from './components/SplashScreen';
import type { SessionUser } from './components/StaffLoginView';
import { buildCartKey } from './lib/format';
import type {
  AppView,
  CartItem,
  CartModifierSelection,
  DeliveryZone,
  GalleryItem,
  MenuItem,
} from './types';

// Code-split secondary views, portals, modals, and heavy SDK wrappers for fast initial boot
const AdminPortal = lazy(() =>
  import('./components/AdminPortal').then((m) => ({ default: m.AdminPortal }))
);
const DriverPortal = lazy(() =>
  import('./components/DriverPortal').then((m) => ({ default: m.DriverPortal }))
);
const DriverInviteView = lazy(() =>
  import('./components/DriverInviteView').then((m) => ({ default: m.DriverInviteView }))
);
const StaffLoginView = lazy(() =>
  import('./components/StaffLoginView').then((m) => ({ default: m.StaffLoginView }))
);
const MenuView = lazy(() =>
  import('./components/MenuView').then((m) => ({ default: m.MenuView }))
);
const CartDrawer = lazy(() =>
  import('./components/CartDrawer').then((m) => ({ default: m.CartDrawer }))
);
const MealDetailModal = lazy(() =>
  import('./components/MealDetailModal').then((m) => ({ default: m.MealDetailModal }))
);
const Lightbox = lazy(() =>
  import('./components/Lightbox').then((m) => ({ default: m.Lightbox }))
);
const PWAInstallPrompt = lazy(() =>
  import('./components/PWAInstallPrompt').then((m) => ({ default: m.PWAInstallPrompt }))
);
const PaymentReturnModal = lazy(() =>
  import('./components/PaymentReturnModal').then((m) => ({ default: m.PaymentReturnModal }))
);
const AboutView = lazy(() =>
  import('./components/SecondaryViews').then((m) => ({ default: m.AboutView }))
);
const AccountView = lazy(() =>
  import('./components/SecondaryViews').then((m) => ({ default: m.AccountView }))
);
const ContactView = lazy(() =>
  import('./components/SecondaryViews').then((m) => ({ default: m.ContactView }))
);
const FaqView = lazy(() =>
  import('./components/SecondaryViews').then((m) => ({ default: m.FaqView }))
);
const GalleryView = lazy(() =>
  import('./components/SecondaryViews').then((m) => ({ default: m.GalleryView }))
);
const ReservationsView = lazy(() =>
  import('./components/SecondaryViews').then((m) => ({ default: m.ReservationsView }))
);
const ReviewsView = lazy(() =>
  import('./components/SecondaryViews').then((m) => ({ default: m.ReviewsView }))
);

function RouteLoader() {
  return (
    <div className="flex min-h-[45vh] items-center justify-center bg-[#F8F3EC] text-sm text-[#5C5147]">
      Loading…
    </div>
  );
}

function PortalLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#171412] text-sm text-[#D6C9B8]">
      Loading portal…
    </div>
  );
}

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
  const [paymentReturn, setPaymentReturn] = useState<{
    reference: string;
    orderHint: string | null;
  } | null>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const ref = params.get('reference') || params.get('trxref');
      if (params.get('payment') === 'verify' && ref) {
        return { reference: ref, orderHint: params.get('order') };
      }
    } catch {
      // ignore
    }
    return null;
  });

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

  const stripPaymentQueryParams = useCallback(() => {
    try {
      const url = new URL(window.location.href);
      if (
        !url.searchParams.has('payment') &&
        !url.searchParams.has('reference') &&
        !url.searchParams.has('trxref') &&
        !url.searchParams.has('order')
      ) {
        return;
      }
      url.searchParams.delete('payment');
      url.searchParams.delete('reference');
      url.searchParams.delete('trxref');
      url.searchParams.delete('order');
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    } catch {
      // ignore
    }
  }, []);

  const handlePaymentPaid = useCallback(() => {
    setCart((prev) => (prev.length === 0 ? prev : []));
  }, []);

  const handleClosePaymentReturn = useCallback(() => {
    stripPaymentQueryParams();
    setPaymentReturn(null);
  }, [stripPaymentQueryParams]);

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
            slug: item.slug,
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
      const { logOutFirebase } = await import('./lib/firebase');
      await logOutFirebase();
    } catch {
      // ignore
    }
    navigatePath('/staff-login', 'staff-login');
  };

  // Protected portal routing
  if (route === 'driver-invite') {
    return (
      <Suspense fallback={<PortalLoader />}>
        <DriverInviteView
          onGoToLogin={() => navigatePath('/staff-login', 'staff-login')}
          onBackHome={() => navigatePath('/', 'public')}
        />
      </Suspense>
    );
  }

  if (route === 'staff-login') {
    return (
      <Suspense fallback={<PortalLoader />}>
        <StaffLoginView
          onSuccess={handleStaffAuthSuccess}
          onBackHome={() => navigatePath('/', 'public')}
        />
      </Suspense>
    );
  }

  if (route === 'admin') {
    if (sessionUser?.role === 'driver') {
      return (
        <Suspense fallback={<PortalLoader />}>
          <DriverPortal
            user={sessionUser}
            staffToken={staffToken}
            onLogout={handlePortalLogout}
          />
        </Suspense>
      );
    }
    if (!sessionUser || (sessionUser.role !== 'admin' && sessionUser.role !== 'staff')) {
      return (
        <Suspense fallback={<PortalLoader />}>
          <StaffLoginView
            onSuccess={handleStaffAuthSuccess}
            onBackHome={() => navigatePath('/', 'public')}
          />
        </Suspense>
      );
    }
    return (
      <Suspense fallback={<PortalLoader />}>
        <AdminPortal
          user={sessionUser}
          staffToken={staffToken}
          onLogout={handlePortalLogout}
          onBackHome={() => navigatePath('/', 'public')}
          onCatalogChanged={refreshPublicBootstrap}
        />
      </Suspense>
    );
  }

  if (route === 'driver') {
    if (!sessionUser || sessionUser.role !== 'driver') {
      return (
        <Suspense fallback={<PortalLoader />}>
          <StaffLoginView
            onSuccess={handleStaffAuthSuccess}
            onBackHome={() => navigatePath('/', 'public')}
          />
        </Suspense>
      );
    }
    return (
      <Suspense fallback={<PortalLoader />}>
        <DriverPortal
          user={sessionUser}
          staffToken={staffToken}
          onLogout={handlePortalLogout}
        />
      </Suspense>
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
        <Suspense fallback={<RouteLoader />}>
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
        </Suspense>
      </main>

      <Footer
        onNavigate={handleNavigate}
        onOpenStaffLogin={() => navigatePath('/staff-login', 'staff-login')}
        showInstallLink={!pwa.isInstalled}
        onOpenInstall={() => setInstallPromptManual(true)}
      />

      <Suspense fallback={null}>
        {selectedMeal && (
          <MealDetailModal
            item={selectedMeal}
            isFavourite={favourites.includes(selectedMeal.id)}
            onClose={() => setSelectedMeal(null)}
            onToggleFavourite={handleToggleFavourite}
            onAddToCart={handleAddToCart}
          />
        )}

        {cartOpen && (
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
        )}

        {lightboxItem && (
          <Lightbox item={lightboxItem} onClose={() => setLightboxItem(null)} />
        )}

        {paymentReturn && (
          <PaymentReturnModal
            reference={paymentReturn.reference}
            orderHint={paymentReturn.orderHint}
            onPaid={handlePaymentPaid}
            onSettled={stripPaymentQueryParams}
            onClose={handleClosePaymentReturn}
          />
        )}

        {!pwa.isInstalled && (
          <PWAInstallPrompt
            suppressed={
              cartOpen ||
              Boolean(selectedMeal) ||
              Boolean(lightboxItem) ||
              Boolean(paymentReturn)
            }
            forceOpen={installPromptManual}
            onCloseForceOpen={() => setInstallPromptManual(false)}
            isInstallable={pwa.isInstallable}
            isInstalled={pwa.isInstalled}
            isIOS={pwa.isIOS}
            onInstall={pwa.triggerNativeInstall}
          />
        )}
      </Suspense>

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
