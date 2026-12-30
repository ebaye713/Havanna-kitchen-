import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { registerServiceWorker } from './lib/pwa.ts';
import './index.css';

// Detect Google Maps auth/quota events early so the top-level notice banner can display cleanly
(window as unknown as { gm_authFailure?: () => void }).gm_authFailure = () => {
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
};
const origConsoleError = console.error;
console.error = (...args: unknown[]) => {
  origConsoleError.apply(console, args);
  const msg = args.map((a) => String(a)).join(' ');
  if (msg.includes('OverQuotaMapError') || msg.includes('QuotaExceededError')) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
};

// Defer service worker registration until after first load so boot stays instant
if (typeof window !== 'undefined') {
  window.addEventListener(
    'load',
    () => {
      void registerServiceWorker();
    },
    { once: true }
  );
}

createRoot(document.getElementById('root')!).render(<App />);
