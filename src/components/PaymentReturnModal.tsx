import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Clock, Loader2, RefreshCw, X } from 'lucide-react';
import { formatNaira, formatOrderStatus } from '../lib/format';
import { PushOptInCard } from './PushOptInCard';

interface VerifiedOrderSummary {
  orderCode: string;
  fulfillment: string;
  status: string;
  paymentMethod: string;
  paymentStatus: string;
  totalKobo: number;
  paystackReference: string | null;
  canRetryPayment: boolean;
}

interface PaymentReturnModalProps {
  reference: string;
  orderHint?: string | null;
  onPaid: () => void;
  onSettled?: () => void;
  onClose: () => void;
}

type VerifyState =
  | { kind: 'loading'; attempt: number }
  | { kind: 'paid'; order: VerifiedOrderSummary }
  | { kind: 'pending'; order: VerifiedOrderSummary; statusLabel: string }
  | { kind: 'failed'; order: VerifiedOrderSummary | null; message: string; statusLabel?: string }
  | { kind: 'error'; message: string };

const MAX_PENDING_RETRIES = 5;
const PENDING_RETRY_DELAY_MS = 2500;

export function PaymentReturnModal({
  reference,
  orderHint,
  onPaid,
  onSettled,
  onClose,
}: PaymentReturnModalProps) {
  const [state, setState] = useState<VerifyState>({ kind: 'loading', attempt: 1 });
  const [retrying, setRetrying] = useState(false);

  // Keep latest callbacks in refs so the verification effect strictly depends on [reference]
  const onPaidRef = useRef(onPaid);
  const onSettledRef = useRef(onSettled);
  const onCloseRef = useRef(onClose);
  onPaidRef.current = onPaid;
  onSettledRef.current = onSettled;
  onCloseRef.current = onClose;

  // Prevent duplicate verification loops or double cart clears for the same reference
  const verifiedRef = useRef<string | null>(null);
  const clearedCartRef = useRef(false);
  const settledRef = useRef(false);
  const cancelledRef = useRef(false);
  const timerRef = useRef<number | null>(null);

  const clearScheduledRetry = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const markSettled = useCallback(() => {
    if (!settledRef.current) {
      settledRef.current = true;
      onSettledRef.current?.();
    }
  }, []);

  const clearCartOnce = useCallback(() => {
    if (!clearedCartRef.current) {
      clearedCartRef.current = true;
      onPaidRef.current();
    }
  }, []);

  const verifyAttempt = useCallback(
    async (attempt: number, allowPendingRetry: boolean) => {
      clearScheduledRetry();
      setState({ kind: 'loading', attempt });

      try {
        const res = await fetch('/api/payments/paystack/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reference }),
        });
        if (cancelledRef.current) return;

        const data = await res.json().catch(() => ({}));
        if (cancelledRef.current) return;

        if (!res.ok) {
          markSettled();
          setState({
            kind: 'failed',
            order: data.order ?? null,
            message:
              data.error ||
              'We could not verify this payment right now. If you were charged, please contact the restaurant with your order code.',
          });
          return;
        }

        if (data.paid && data.order) {
          clearCartOnce();
          markSettled();
          setState({ kind: 'paid', order: data.order });
          return;
        }

        const rawStatus = String(data.status || 'pending').toLowerCase();
        if (['failed', 'abandoned', 'reversed'].includes(rawStatus) && data.order) {
          markSettled();
          setState({
            kind: 'failed',
            order: data.order,
            statusLabel: rawStatus,
            message:
              rawStatus === 'abandoned'
                ? 'Payment was cancelled before completion. No charge was confirmed.'
                : rawStatus === 'reversed'
                  ? 'This payment was reversed. Your order has not been sent to the kitchen.'
                  : 'Paystack reported that the payment failed. You can retry safely below.',
          });
          return;
        }

        if (data.order) {
          if (allowPendingRetry && attempt < MAX_PENDING_RETRIES) {
            timerRef.current = window.setTimeout(() => {
              if (!cancelledRef.current) {
                void verifyAttempt(attempt + 1, true);
              }
            }, PENDING_RETRY_DELAY_MS);
            return;
          }
          markSettled();
          setState({
            kind: 'pending',
            order: data.order,
            statusLabel: rawStatus,
          });
          return;
        }

        markSettled();
        setState({
          kind: 'error',
          message: 'Order details could not be loaded for this reference.',
        });
      } catch {
        if (cancelledRef.current) return;
        markSettled();
        setState({
          kind: 'error',
          message: 'Network error while verifying payment. Please tap Check again.',
        });
      }
    },
    [reference, clearScheduledRetry, clearCartOnce, markSettled]
  );

  // Verify strictly once per reference
  useEffect(() => {
    cancelledRef.current = false;
    if (verifiedRef.current === reference) {
      return () => {
        cancelledRef.current = true;
        clearScheduledRetry();
      };
    }
    verifiedRef.current = reference;
    clearedCartRef.current = false;
    settledRef.current = false;

    void verifyAttempt(1, true);

    return () => {
      cancelledRef.current = true;
      clearScheduledRetry();
    };
  }, [reference, verifyAttempt, clearScheduledRetry]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, []);

  const handleManualCheck = () => {
    void verifyAttempt(1, false);
  };

  const handleRetry = async () => {
    setRetrying(true);
    try {
      const res = await fetch('/api/payments/paystack/retry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reference }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setState({
          kind: 'failed',
          order: state.kind === 'failed' ? state.order : null,
          message: data.error || 'Could not restart payment right now.',
        });
        return;
      }
      if (data.alreadyPaid && data.order) {
        clearCartOnce();
        markSettled();
        setState({ kind: 'paid', order: data.order });
        return;
      }
      if (data.payment?.authorizationUrl) {
        window.location.assign(data.payment.authorizationUrl);
        return;
      }
      setState({
        kind: 'error',
        message: 'Payment link was not returned. Please try again from Track Order.',
      });
    } catch {
      setState({
        kind: 'error',
        message: 'Network error while restarting payment.',
      });
    } finally {
      setRetrying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
      <div
        className="animate-fade-in fixed inset-0 bg-black/70 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Paystack payment verification"
        className="animate-modal-in relative z-10 w-full max-w-md rounded-xl border border-[#DDD2C2] bg-[#F8F3EC] p-6 text-[#171412] shadow-2xl"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close payment status dialog"
          className="absolute right-4 top-4 flex min-h-[38px] min-w-[38px] items-center justify-center rounded-md text-[#5C5147] hover:bg-[#EFE7DA] hover:text-[#171412]"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>

        {state.kind === 'loading' && (
          <div className="py-8 text-center">
            <Loader2
              className="mx-auto h-10 w-10 animate-spin text-[#C2521F]"
              aria-hidden="true"
            />
            <h2 className="mt-4 font-display text-2xl font-semibold">
              Verifying payment…
            </h2>
            <p className="mt-2 text-sm text-[#5C5147]">
              Confirming your transaction directly with Paystack
              {orderHint ? ` for order ${orderHint}` : ''}. Please don&apos;t close this window.
            </p>
            {state.attempt > 1 && (
              <p className="mt-2 text-xs text-[#7B6E61]">
                Still waiting for Paystack confirmation (check {state.attempt} of{' '}
                {MAX_PENDING_RETRIES})…
              </p>
            )}
          </div>
        )}

        {state.kind === 'paid' && (
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-7 w-7 shrink-0 text-[#2E7D32]" aria-hidden="true" />
              <div>
                <h2 className="font-display text-3xl font-semibold leading-tight">
                  Payment Confirmed
                </h2>
                <p className="mt-1 text-sm text-[#5C5147]">
                  Your order has been verified and sent to the kitchen.
                </p>
              </div>
            </div>

            <dl className="space-y-2 rounded-lg border border-[#DDD2C2] bg-[#FBF8F3] p-4 text-sm">
              <div className="flex justify-between">
                <dt className="text-[#5C5147]">Order code</dt>
                <dd className="tabular-nums font-semibold">{state.order.orderCode}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#5C5147]">Status</dt>
                <dd className="font-medium">{formatOrderStatus(state.order.status)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#5C5147]">Amount paid</dt>
                <dd className="tabular-nums font-semibold">{formatNaira(state.order.totalKobo)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#5C5147]">Fulfillment</dt>
                <dd className="capitalize">{state.order.fulfillment}</dd>
              </div>
            </dl>

            <PushOptInCard
              contextLabel="Get live kitchen & delivery updates"
              orderCode={state.order.orderCode}
            />

            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] w-full rounded-md bg-[#171412] text-sm font-semibold text-[#F8F3EC] hover:bg-[#C2521F]"
            >
              Done
            </button>
          </div>
        )}

        {state.kind === 'pending' && (
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <Clock className="mt-0.5 h-7 w-7 shrink-0 text-[#9A5B13]" aria-hidden="true" />
              <div>
                <h2 className="font-display text-3xl font-semibold leading-tight">
                  Payment Pending
                </h2>
                <p className="mt-1 text-sm text-[#5C5147]">
                  Paystack has not confirmed payment yet ({state.statusLabel}). Orders only go to the kitchen once verified paid.
                </p>
              </div>
            </div>

            <dl className="space-y-2 rounded-lg border border-[#DDD2C2] bg-[#FBF8F3] p-4 text-sm">
              <div className="flex justify-between">
                <dt className="text-[#5C5147]">Order code</dt>
                <dd className="tabular-nums font-semibold">{state.order.orderCode}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#5C5147]">Total</dt>
                <dd className="tabular-nums font-semibold">{formatNaira(state.order.totalKobo)}</dd>
              </div>
            </dl>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleManualCheck}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-md bg-[#C2521F] text-sm font-semibold text-[#F8F3EC] hover:bg-[#A64317]"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                Check again
              </button>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] rounded-md border border-[#DDD2C2] bg-[#FBF8F3] px-4 text-sm font-medium text-[#171412]"
              >
                Close
              </button>
            </div>
          </div>
        )}

        {(state.kind === 'failed' || state.kind === 'error') && (
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 h-7 w-7 shrink-0 text-[#C2521F]" aria-hidden="true" />
              <div>
                <h2 className="font-display text-3xl font-semibold leading-tight">
                  {state.kind === 'failed' && state.statusLabel === 'abandoned'
                    ? 'Payment Cancelled'
                    : 'Payment Not Completed'}
                </h2>
                <p className="mt-1 text-sm text-[#5C5147]">{state.message}</p>
              </div>
            </div>

            {state.kind === 'failed' && state.order && (
              <dl className="space-y-2 rounded-lg border border-[#DDD2C2] bg-[#FBF8F3] p-4 text-sm">
                <div className="flex justify-between">
                  <dt className="text-[#5C5147]">Order code</dt>
                  <dd className="tabular-nums font-semibold">{state.order.orderCode}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#5C5147]">Total due</dt>
                  <dd className="tabular-nums font-semibold">{formatNaira(state.order.totalKobo)}</dd>
                </div>
              </dl>
            )}

            <div className="flex flex-col gap-2">
              {state.kind === 'failed' && state.order?.canRetryPayment && (
                <button
                  type="button"
                  disabled={retrying}
                  onClick={handleRetry}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md bg-[#C2521F] text-sm font-semibold text-[#F8F3EC] hover:bg-[#A64317] disabled:opacity-60"
                >
                  {retrying ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      Opening Paystack…
                    </>
                  ) : (
                    'Retry Paystack Payment'
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={handleManualCheck}
                className="min-h-[44px] w-full rounded-md border border-[#DDD2C2] bg-[#FBF8F3] text-sm font-medium text-[#171412] hover:bg-[#EFE7DA]"
              >
                Check again
              </button>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[42px] w-full text-xs font-medium text-[#5C5147] underline underline-offset-4 hover:text-[#171412]"
              >
                Return to Menu
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
