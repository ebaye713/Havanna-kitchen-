import { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  LogOut,
  MapPin,
  Phone,
  RefreshCw,
} from 'lucide-react';
import { apiFetch } from '../lib/firebase';
import { formatNaira } from '../lib/format';
import { subscribeTeamPush } from '../lib/pwa';
import type { SessionUser } from './StaffLoginView';

interface DriverDelivery {
  id: number;
  orderCode: string;
  status: string;
  customerName: string | null;
  customerPhone: string | null;
  streetAddress: string | null;
  landmark: string | null;
  mapLocation: { lat: number; lng: number } | null;
  deliveryInstructions: string | null;
  items: Array<{ name: string; quantity: number }>;
  cashToCollectKobo: number;
  cashCollectedKobo: number | null;
  cashHandoverConfirmed: boolean;
  completedAt: string | null;
}

interface DriverPortalProps {
  user: SessionUser;
  staffToken: string | null;
  onLogout: () => void;
}

export function DriverPortal({ user, staffToken, onLogout }: DriverPortalProps) {
  const [deliveries, setDeliveries] = useState<DriverDelivery[]>([]);
  const [cashCheck, setCashCheck] = useState<Record<number, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/driver/deliveries', {}, staffToken);
      if (res.ok) {
        const data = await res.json();
        setDeliveries(data.deliveries || []);
      }
    } finally {
      setLoading(false);
    }
  }, [staffToken]);

  useEffect(() => {
    load();
  }, [load]);

  const handleAction = async (
    id: number,
    action: 'picked_up' | 'delivered',
    cashCollected = false
  ) => {
    setMessage(null);
    const res = await apiFetch(
      `/api/driver/deliveries/${id}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ action, cashCollected }),
      },
      staffToken
    );
    if (res.ok) {
      setMessage(
        action === 'picked_up'
          ? 'Status updated to Out for delivery.'
          : 'Marked Delivered. Customer details are now hidden.'
      );
      load();
    }
  };

  const openMapsUrl = (d: DriverDelivery): string => {
    if (d.mapLocation) {
      return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${d.mapLocation.lat},${d.mapLocation.lng}`)}`;
    }
    const query = [d.streetAddress, d.landmark, 'Ikom, Cross River State']
      .filter(Boolean)
      .join(', ');
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
  };

  return (
    <div className="min-h-screen bg-[#171412] text-[#F8F3EC]">
      <header className="sticky top-0 z-30 border-b border-[#362F29] bg-[#171412]/95 px-4 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-xl items-center justify-between">
          <div>
            <div className="font-display text-lg font-semibold leading-none">
              Driver Dispatch
            </div>
            <div className="mt-0.5 text-[11px] text-[#D9B86C]">
              {user.fullName}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                const res = await subscribeTeamPush(staffToken);
                if (res.ok) {
                  setMessage('Assignment alerts enabled.');
                } else if (res.reason === 'denied') {
                  setMessage('Notifications blocked — refresh this page anytime to see assignments.');
                } else {
                  setMessage('In-app refresh stays active while server push keys are pending.');
                }
              }}
              aria-label="Enable delivery assignment alerts"
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-md border border-[#362F29] text-[#D9B86C]"
            >
              <Bell className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={load}
              aria-label="Refresh deliveries"
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-md border border-[#362F29] text-[#D6C9B8]"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onLogout}
              aria-label="Sign out"
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-md border border-[#362F29] text-[#D6C9B8]"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-xl space-y-4 px-4 py-6">
        {message && (
          <div role="status" className="animate-status-pop rounded-md border border-[#C49A45]/60 bg-[#211D1A] px-4 py-3 text-sm text-[#D9B86C]">
            {message}
          </div>
        )}

        {loading ? (
          <div className="rounded-lg border border-[#362F29] bg-[#211D1A] p-8 text-center text-sm text-[#D6C9B8]">
            Loading assigned deliveries...
          </div>
        ) : deliveries.length === 0 ? (
          <div className="rounded-lg border border-[#362F29] bg-[#211D1A] p-8 text-center">
            <h2 className="font-display text-2xl font-semibold">
              No assigned deliveries
            </h2>
            <p className="mt-1.5 text-sm text-[#D6C9B8]/75">
              Only deliveries assigned to you by staff appear here.
            </p>
          </div>
        ) : (
          deliveries.map((d) => {
            const done = d.status === 'completed';
            return (
              <article
                key={d.id}
                className="animate-page-in rounded-lg border border-[#362F29] bg-[#211D1A] p-5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="tabular-nums text-sm font-semibold text-[#D9B86C]">
                    {d.orderCode}
                  </span>
                  <span className="text-xs capitalize text-[#D6C9B8]">
                    {d.status.replace(/_/g, ' ')}
                  </span>
                </div>

                {done ? (
                  <div className="mt-3 flex items-start gap-2.5 rounded-md border border-[#362F29] bg-[#171412] p-3 text-xs text-[#D6C9B8]/80">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#C49A45]" aria-hidden="true" />
                    <div>
                      Completed — customer details hidden for privacy.
                      {d.cashCollectedKobo ? (
                        <div className="mt-1 text-[#D9B86C]">
                          Cash collected: {formatNaira(d.cashCollectedKobo)} ·{' '}
                          {d.cashHandoverConfirmed ? 'Handover confirmed' : 'Awaiting staff confirmation'}
                        </div>
                      ) : null}
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="mt-3 space-y-1 text-sm">
                      <div className="font-semibold text-[#F8F3EC]">
                        {d.customerName}
                      </div>
                      <div className="text-[#D6C9B8]">{d.streetAddress}</div>
                      {d.landmark && (
                        <div className="text-xs text-[#D9B86C]">
                          Landmark: {d.landmark}
                        </div>
                      )}
                      {d.deliveryInstructions && (
                        <div className="text-xs italic text-[#D6C9B8]/80">
                          Note: {d.deliveryInstructions}
                        </div>
                      )}
                    </div>

                    {d.items.length > 0 && (
                      <ul className="mt-3 border-t border-[#362F29] pt-3 text-xs text-[#D6C9B8]">
                        {d.items.map((it, idx) => (
                          <li key={idx} className="tabular-nums">
                            {it.quantity}× {it.name}
                          </li>
                        ))}
                      </ul>
                    )}

                    <div className="mt-3 border-t border-[#362F29] pt-3 text-sm font-semibold">
                      {d.cashToCollectKobo > 0 ? (
                        <span className="tabular-nums text-[#D9B86C]">
                          Cash to collect: {formatNaira(d.cashToCollectKobo)}
                        </span>
                      ) : (
                        <span className="text-[#D6C9B8]">Cash to collect: ₦0 (prepaid)</span>
                      )}
                    </div>

                    <div className="mt-4 grid grid-cols-2 gap-2">
                      {d.customerPhone && (
                        <a
                          href={`tel:${d.customerPhone}`}
                          className="flex min-h-[46px] items-center justify-center gap-2 rounded-md border border-[#362F29] bg-[#171412] text-sm font-semibold text-[#F8F3EC]"
                        >
                          <Phone className="h-4 w-4 text-[#D9B86C]" aria-hidden="true" />
                          Call
                        </a>
                      )}
                      <a
                        href={openMapsUrl(d)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex min-h-[46px] items-center justify-center gap-2 rounded-md border border-[#362F29] bg-[#171412] text-sm font-semibold text-[#F8F3EC]"
                      >
                        <MapPin className="h-4 w-4 text-[#D9B86C]" aria-hidden="true" />
                        Open in Maps
                      </a>
                    </div>

                    {d.status !== 'out_for_delivery' ? (
                      <button
                        type="button"
                        onClick={() => handleAction(d.id, 'picked_up')}
                        className="mt-3 flex min-h-[48px] w-full items-center justify-center rounded-md bg-[#C2521F] text-sm font-semibold text-[#F8F3EC]"
                      >
                        Picked up
                      </button>
                    ) : (
                      <div className="mt-3 space-y-2.5">
                        {d.cashToCollectKobo > 0 && (
                          <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-md border border-[#C49A45]/50 bg-[#171412] px-3 text-xs text-[#D9B86C]">
                            <input
                              type="checkbox"
                              checked={Boolean(cashCheck[d.id])}
                              onChange={(e) =>
                                setCashCheck((prev) => ({
                                  ...prev,
                                  [d.id]: e.target.checked,
                                }))
                              }
                              className="h-4 w-4 accent-[#C2521F]"
                            />
                            <span>
                              I collected {formatNaira(d.cashToCollectKobo)} cash from the customer
                            </span>
                          </label>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            handleAction(
                              d.id,
                              'delivered',
                              d.cashToCollectKobo > 0 ? Boolean(cashCheck[d.id]) : false
                            )
                          }
                          className="flex min-h-[48px] w-full items-center justify-center rounded-md bg-[#C2521F] text-sm font-semibold text-[#F8F3EC]"
                        >
                          Delivered
                        </button>
                      </div>
                    )}
                  </>
                )}
              </article>
            );
          })
        )}
      </main>
    </div>
  );
}
