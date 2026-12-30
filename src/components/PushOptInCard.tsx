import { useState } from 'react';
import { Bell, CheckCircle2 } from 'lucide-react';
import { subscribeCustomerPush } from '../lib/pwa';

interface PushOptInCardProps {
  contextLabel: string;
  orderCode?: string;
  bookingCode?: string;
}

/**
 * Shown strictly AFTER a useful customer action (e.g. order/reservation preview),
 * never on first page load. Separate explicit checkbox for promotional alerts.
 */
export function PushOptInCard({
  contextLabel,
  orderCode,
  bookingCode,
}: PushOptInCardProps) {
  const [promoOptIn, setPromoOptIn] = useState(false);
  const [status, setStatus] = useState<'idle' | 'saving' | 'ok' | 'info'>('idle');
  const [message, setMessage] = useState<string | null>(null);

  const handleEnable = async () => {
    setStatus('saving');
    const result = await subscribeCustomerPush({
      orderCode,
      bookingCode,
      promotionsOptIn: promoOptIn,
    });
    if (result.ok) {
      setStatus('ok');
      setMessage('Alerts enabled. You can still check status inside the app anytime.');
    } else if (result.reason === 'denied') {
      setStatus('info');
      setMessage('Notifications are blocked in your browser — in-app status updates still work.');
    } else if (result.reason === 'missing_vapid') {
      setStatus('info');
      setMessage('Push keys are not configured on the server yet. In-app status updates stay active.');
    } else if (result.reason === 'unsupported') {
      setStatus('info');
      setMessage('This browser does not support push alerts — in-app status updates still work.');
    } else {
      setStatus('info');
      setMessage('Could not enable alerts right now. In-app status updates remain available.');
    }
  };

  return (
    <div className="animate-status-pop rounded-md border border-[#C49A45]/45 bg-[#FBF8F3] p-4 text-xs text-[#5C5147]">
      <div className="flex items-start gap-2.5">
        {status === 'ok' ? (
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#9A5B13]" aria-hidden="true" />
        ) : (
          <Bell className="mt-0.5 h-4 w-4 shrink-0 text-[#C2521F]" aria-hidden="true" />
        )}
        <div className="flex-1">
          <p className="text-sm font-semibold text-[#171412]">{contextLabel}</p>
          <p className="mt-0.5 leading-relaxed">
            Receive order, payment, or reservation status alerts without personal details on your lock screen.
          </p>

          {status === 'idle' && (
            <>
              <label className="mt-2.5 flex min-h-[34px] cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={promoOptIn}
                  onChange={(e) => setPromoOptIn(e.target.checked)}
                  className="h-3.5 w-3.5 accent-[#C2521F]"
                />
                <span>Also notify me about offers &amp; promotions (optional)</span>
              </label>
              <button
                type="button"
                onClick={handleEnable}
                className="mt-2.5 min-h-[38px] rounded-md bg-[#171412] px-4 text-xs font-semibold text-[#F8F3EC] transition-colors hover:bg-[#C2521F]"
              >
                Enable updates
              </button>
            </>
          )}

          {status === 'saving' && <p className="mt-2">Enabling alerts...</p>}
          {message && (
            <p role="status" className="mt-2 font-medium text-[#171412]">
              {message}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
