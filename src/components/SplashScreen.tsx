import { useEffect, useState } from 'react';

/**
 * Brief branded splash screen displayed cleanly when launching in installed standalone mode.
 */
export function SplashScreen() {
  const [phase, setPhase] = useState<'show' | 'fade' | 'gone'>(() => {
    if (typeof window === 'undefined') return 'gone';
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    return isStandalone ? 'show' : 'gone';
  });

  useEffect(() => {
    if (phase !== 'show') return;
    const t1 = window.setTimeout(() => setPhase('fade'), 260);
    const t2 = window.setTimeout(() => setPhase('gone'), 500);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [phase]);

  if (phase === 'gone') return null;

  return (
    <div
      aria-hidden="true"
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#171412] text-[#F8F3EC] ${
        phase === 'fade' ? 'animate-splash-out pointer-events-none' : ''
      }`}
    >
      <img
        src="/pwa-192x192.png"
        alt=""
        className="h-20 w-20 rounded-2xl border border-[#362F29]"
      />
      <div className="mt-4 font-display text-3xl font-semibold tracking-wide">
        Havanna&apos;s <span className="text-[#C49A45]">KITCHEN</span>
      </div>
      <div className="mt-1 text-xs tracking-wider text-[#D6C9B8]/70">
        Ikom, Cross River State
      </div>
    </div>
  );
}
