import { useEffect, useState } from 'react';
import { Download, Share, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const DISMISS_KEY = 'hk_install_dismissed_until';
const COOLDOWN_MS = 3 * 24 * 60 * 60 * 1000; // 3 days cooldown after dismissal

export function usePWAInstallState() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(standalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const triggerNativeInstall = async (): Promise<boolean> => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return { isInstallable: Boolean(deferredPrompt), isInstalled, isIOS, triggerNativeInstall };
}

interface PWAInstallPromptProps {
  /** Never show while user is inside checkout or modal */
  suppressed: boolean;
  /** Manually opened from footer "Install app" link */
  forceOpen: boolean;
  onCloseForceOpen: () => void;
  isInstallable: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  onInstall: () => Promise<boolean>;
}

export function PWAInstallPrompt({
  suppressed,
  forceOpen,
  onCloseForceOpen,
  isInstallable,
  isInstalled,
  isIOS,
  onInstall,
}: PWAInstallPromptProps) {
  const [autoVisible, setAutoVisible] = useState(false);

  useEffect(() => {
    if (isInstalled || suppressed || forceOpen) return;
    try {
      const until = Number(window.localStorage.getItem(DISMISS_KEY) || 0);
      if (Date.now() < until) return;
    } catch {
      // ignore storage errors
    }
    // Wait briefly so visitor has browsed before inviting installation
    const timer = window.setTimeout(() => {
      if (isInstallable || isIOS) {
        setAutoVisible(true);
      }
    }, 12000);
    return () => window.clearTimeout(timer);
  }, [isInstalled, suppressed, forceOpen, isInstallable, isIOS]);

  const dismiss = () => {
    setAutoVisible(false);
    onCloseForceOpen();
    try {
      window.localStorage.setItem(DISMISS_KEY, String(Date.now() + COOLDOWN_MS));
    } catch {
      // ignore
    }
  };

  const handleInstallClick = async () => {
    const accepted = await onInstall();
    if (accepted) {
      setAutoVisible(false);
      onCloseForceOpen();
    } else {
      dismiss();
    }
  };

  const open = !isInstalled && !suppressed && (forceOpen || autoVisible);
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-label="Install Havanna's KITCHEN app"
      className="animate-modal-in fixed bottom-4 left-4 right-4 z-50 mx-auto max-w-md rounded-xl border border-[#C49A45]/50 bg-[#171412] p-4 text-[#F8F3EC] shadow-2xl sm:left-auto sm:right-6"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <img
            src="/pwa-192x192.png"
            alt=""
            className="h-11 w-11 shrink-0 rounded-lg border border-[#362F29]"
          />
          <div>
            <h3 className="font-display text-xl font-semibold leading-tight">
              Install Havanna&apos;s KITCHEN
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-[#D6C9B8]/85">
              {isIOS
                ? 'Open full screen from your iPhone Home Screen:'
                : 'Add to your home screen for full-screen ordering and faster access.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss install prompt"
          className="flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-md text-[#D6C9B8] hover:bg-[#2A2521]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {isIOS ? (
        <ol className="mt-3 space-y-1.5 rounded-md border border-[#362F29] bg-[#211D1A] px-3.5 py-2.5 text-xs text-[#D6C9B8]">
          <li className="flex items-center gap-2">
            <span className="font-semibold text-[#D9B86C]">1.</span>
            <span>
              Tap the <Share className="mx-0.5 inline h-3.5 w-3.5 text-[#D9B86C]" aria-hidden="true" /> <strong>Share</strong> button in Safari.
            </span>
          </li>
          <li>
            <span className="font-semibold text-[#D9B86C]">2.</span> Scroll down and tap <strong>Add to Home Screen</strong>.
          </li>
          <li>
            <span className="font-semibold text-[#D9B86C]">3.</span> Tap <strong>Add</strong> to launch full screen.
          </li>
        </ol>
      ) : isInstallable ? (
        <div className="mt-3.5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={dismiss}
            className="min-h-[40px] rounded-md px-3 text-xs font-medium text-[#D6C9B8] hover:bg-[#2A2521]"
          >
            Not now
          </button>
          <button
            type="button"
            onClick={handleInstallClick}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-[#C2521F] px-4 text-xs font-semibold text-[#F8F3EC] hover:bg-[#A64317]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Install app
          </button>
        </div>
      ) : (
        <p className="mt-3 rounded-md border border-[#362F29] bg-[#211D1A] px-3 py-2 text-xs text-[#D6C9B8]">
          Open this site in Chrome, Edge, or Safari and choose <strong>Add to Home Screen</strong> or <strong>Install app</strong> from your browser menu.
        </p>
      )}
    </div>
  );
}
