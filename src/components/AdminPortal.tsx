import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellOff,
  Copy,
  LogOut,
  Mail,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../lib/firebase';
import { formatNaira } from '../lib/format';
import { subscribeTeamPush } from '../lib/pwa';
import type { SessionUser } from './StaffLoginView';

type AdminTab = 'orders' | 'reservations' | 'menu' | 'zones' | 'team' | 'settings';

interface AdminOrderRow {
  id: number;
  orderCode: string;
  guestName: string;
  guestPhone: string;
  fulfillment: string;
  streetAddress: string | null;
  landmark: string | null;
  totalKobo: number;
  paymentMethod: string;
  paymentStatus: string;
  refundStatus: string;
  refundNote: string | null;
  status: string;
  assignedDriverId: number | null;
  needsReassignment?: boolean;
  reassignmentReason?: string | null;
  cashCollectedKobo: number | null;
  cashHandoverConfirmedAt: string | null;
  createdAt: string;
  items?: Array<{
    name: string;
    quantity: number;
    lineTotalKobo: number;
    specialInstructions?: string | null;
  }>;
}

interface AdminDriver {
  id: number;
  fullName: string;
  phone: string | null;
  isActive: boolean;
  inviteStatus?: string;
}

interface AdminCategory {
  id: number;
  name: string;
  slug: string;
}

interface AdminMenuItem {
  id: number;
  categoryId: number;
  name: string;
  shortDescription: string;
  priceKobo: number;
  isAvailable: boolean;
  isSample: boolean;
  spiceLevel: string;
}

interface AdminZone {
  id: number;
  name: string;
  feeKobo: number;
  etaMinutes: number;
  isActive: boolean;
  isPlaceholder: boolean;
}

interface AdminTeamMember {
  id: number;
  email: string;
  fullName: string;
  phone: string | null;
  role: string;
  isActive: boolean;
  inviteStatus?: string;
  activeDeliveriesCount?: number;
}

interface PendingInviteBanner {
  driverName: string;
  email: string;
  inviteUrl: string;
  expiresAt: string;
  emailSent: boolean;
}

interface AdminSettings {
  businessName: string;
  addressLine: string;
  phone: string;
  whatsapp: string;
  email: string;
  mapLat: number | null;
  mapLng: number | null;
  aboutStory: string;
  paystackEnabled: boolean;
  codEnabled: boolean;
  payOnPickupEnabled: boolean;
}

interface AdminPortalProps {
  user: SessionUser;
  staffToken: string | null;
  onLogout: () => void;
  onBackHome: () => void;
  onCatalogChanged: () => void;
}

function playAlertChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
  } catch {
    // Browser may block autoplay before interaction
  }
}

export function AdminPortal({
  user,
  staffToken,
  onLogout,
  onBackHome,
  onCatalogChanged,
}: AdminPortalProps) {
  const isAdmin = user.role === 'admin';
  const [tab, setTab] = useState<AdminTab>('orders');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [orders, setOrders] = useState<AdminOrderRow[]>([]);
  const [drivers, setDrivers] = useState<AdminDriver[]>([]);
  const [categories, setCategories] = useState<AdminCategory[]>([]);
  const [menuItems, setMenuItems] = useState<AdminMenuItem[]>([]);
  const [zones, setZones] = useState<AdminZone[]>([]);
  const [team, setTeam] = useState<AdminTeamMember[]>([]);
  const [settings, setSettings] = useState<AdminSettings | null>(null);

  // Forms
  const [newItemName, setNewItemName] = useState('');
  const [newItemPrice, setNewItemPrice] = useState('');
  const [newItemCat, setNewItemCat] = useState('');
  const [newItemDesc, setNewItemDesc] = useState('');

  const [newZoneName, setNewZoneName] = useState('');
  const [newZoneFee, setNewZoneFee] = useState('');

  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberEmail, setNewMemberEmail] = useState('');
  const [newMemberPhone, setNewMemberPhone] = useState('');
  const [newMemberRole, setNewMemberRole] = useState<'staff' | 'driver'>('driver');
  const [newMemberPassword, setNewMemberPassword] = useState('');

  const [inviteBanner, setInviteBanner] = useState<PendingInviteBanner | null>(null);
  const [editingEmailId, setEditingEmailId] = useState<number | null>(null);
  const [editingEmailValue, setEditingEmailValue] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const prevOrderCountRef = useRef<number | null>(null);
  const ordersReqIdRef = useRef(0);
  const [savingOrderId, setSavingOrderId] = useState<number | null>(null);

  const loadOrders = useCallback(async () => {
    const reqId = ++ordersReqIdRef.current;
    const res = await apiFetch('/api/admin/orders', { cache: 'no-store' }, staffToken);
    if (!res.ok || reqId !== ordersReqIdRef.current) return;
    const data = await res.json();
    if (reqId !== ordersReqIdRef.current) return;
    const rows = (data.orders || []) as AdminOrderRow[];
    if (
      prevOrderCountRef.current !== null &&
      rows.length > prevOrderCountRef.current &&
      soundEnabled
    ) {
      playAlertChime();
      setNotice('New order received.');
    }
    prevOrderCountRef.current = rows.length;
    setOrders(rows);
    setDrivers(data.drivers || []);
  }, [staffToken, soundEnabled]);

  const loadCatalog = useCallback(async () => {
    const res = await fetch('/api/public/bootstrap');
    if (!res.ok) return;
    const data = await res.json();
    setCategories(data.categories || []);
    setMenuItems(data.menuItems || []);
    if (data.settings) setSettings(data.settings);
    if ((data.categories || []).length > 0 && !newItemCat) {
      setNewItemCat(String(data.categories[0].id));
    }
  }, [newItemCat]);

  const loadAdminOnly = useCallback(async () => {
    if (!isAdmin) return;
    const [zRes, tRes] = await Promise.all([
      apiFetch('/api/admin/zones', {}, staffToken),
      apiFetch('/api/admin/team', {}, staffToken),
    ]);
    if (zRes.ok) {
      const zData = await zRes.json();
      setZones(zData.zones || []);
    }
    if (tRes.ok) {
      const tData = await tRes.json();
      setTeam(tData.team || []);
    }
  }, [isAdmin, staffToken]);

  useEffect(() => {
    loadOrders();
    loadCatalog();
    loadAdminOnly();
    // Lightweight polling fallback alongside real-time refresh trigger
    const interval = window.setInterval(() => {
      loadOrders();
    }, 15000);
    return () => window.clearInterval(interval);
  }, [loadOrders, loadCatalog, loadAdminOnly]);

  const updateOrder = async (id: number, payload: Record<string, unknown>) => {
    setError(null);
    setNotice(null);
    setSavingOrderId(id);
    // Invalidate any earlier in-flight poll so it cannot overwrite the saved status
    ordersReqIdRef.current += 1;
    try {
      const res = await apiFetch(
        `/api/admin/orders/${id}`,
        { method: 'PATCH', cache: 'no-store', body: JSON.stringify(payload) },
        staffToken
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Could not update order.');
        await loadOrders();
        return;
      }
      if (data.order) {
        const saved = data.order as AdminOrderRow;
        ordersReqIdRef.current += 1;
        setOrders((prev) =>
          prev.map((row) =>
            row.id === saved.id
              ? { ...row, ...saved, items: saved.items ?? row.items }
              : row
          )
        );
        setNotice(
          `Order ${saved.orderCode} updated to ${saved.status.replace(/_/g, ' ')}.`
        );
      }
      await loadOrders();
    } catch {
      setError('Network error while updating order.');
    } finally {
      setSavingOrderId(null);
    }
  };

  const handleCreateMenuItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = await apiFetch(
      '/api/admin/menu-items',
      {
        method: 'POST',
        body: JSON.stringify({
          name: newItemName,
          categoryId: Number(newItemCat),
          priceNaira: Number(newItemPrice),
          shortDescription: newItemDesc,
          isSample: false,
        }),
      },
      staffToken
    );
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Failed to add dish.');
      return;
    }
    setNewItemName('');
    setNewItemPrice('');
    setNewItemDesc('');
    setNotice(`Added "${data.item.name}" to the menu.`);
    loadCatalog();
    onCatalogChanged();
  };

  const handleToggleItemAvailability = async (item: AdminMenuItem) => {
    const res = await apiFetch(
      `/api/admin/menu-items/${item.id}`,
      { method: 'PATCH', body: JSON.stringify({ isAvailable: !item.isAvailable }) },
      staffToken
    );
    if (res.ok) {
      loadCatalog();
      onCatalogChanged();
    }
  };

  const handleDeleteMenuItem = async (id: number) => {
    const res = await apiFetch(
      `/api/admin/menu-items/${id}`,
      { method: 'DELETE' },
      staffToken
    );
    if (res.ok) {
      loadCatalog();
      onCatalogChanged();
    }
  };

  const handleCreateZone = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = await apiFetch(
      '/api/admin/zones',
      {
        method: 'POST',
        body: JSON.stringify({
          name: newZoneName,
          feeNaira: Number(newZoneFee),
          etaMinutes: 40,
        }),
      },
      staffToken
    );
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Failed to add zone.');
      return;
    }
    setNewZoneName('');
    setNewZoneFee('');
    setNotice(`Added delivery zone "${data.zone.name}".`);
    loadAdminOnly();
    onCatalogChanged();
  };

  const handleToggleZone = async (zone: AdminZone) => {
    const res = await apiFetch(
      `/api/admin/zones/${zone.id}`,
      { method: 'PATCH', body: JSON.stringify({ isActive: !zone.isActive }) },
      staffToken
    );
    if (res.ok) {
      loadAdminOnly();
      onCatalogChanged();
    }
  };

  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInviteBanner(null);
    const payload: Record<string, unknown> = {
      fullName: newMemberName,
      email: newMemberEmail,
      phone: newMemberPhone,
      role: newMemberRole,
    };
    if (newMemberRole === 'staff') {
      payload.password = newMemberPassword;
    }

    const res = await apiFetch(
      '/api/admin/team',
      { method: 'POST', body: JSON.stringify(payload) },
      staffToken
    );
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Failed to create account.');
      return;
    }
    setNewMemberName('');
    setNewMemberEmail('');
    setNewMemberPhone('');
    setNewMemberPassword('');

    if (data.inviteUrl) {
      setInviteBanner({
        driverName: data.member.fullName,
        email: data.member.email,
        inviteUrl: data.inviteUrl,
        expiresAt: data.inviteExpiresAt,
        emailSent: Boolean(data.emailSent),
      });
      setNotice(
        data.emailSent
          ? `Driver invite emailed to ${data.member.email}.`
          : `Driver account created for ${data.member.fullName}. Share the secure invite link below.`
      );
    } else {
      setNotice(`Created ${data.member.role} account for ${data.member.fullName}.`);
    }
    loadAdminOnly();
    loadOrders();
  };

  const handleToggleTeamMember = async (member: AdminTeamMember) => {
    setError(null);
    const res = await apiFetch(
      `/api/admin/team/${member.id}`,
      { method: 'PATCH', body: JSON.stringify({ isActive: !member.isActive }) },
      staffToken
    );
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Failed to update account status.');
      return;
    }
    if (!data.member.isActive && data.flaggedDeliveriesCount > 0) {
      setNotice(
        `${member.fullName} deactivated immediately. ${data.flaggedDeliveriesCount} unfinished deliver${data.flaggedDeliveriesCount === 1 ? 'y' : 'ies'} flagged for reassignment in Orders.`
      );
    } else {
      setNotice(
        `${member.fullName} is now ${data.member.isActive ? 'active' : 'deactivated (access blocked immediately)'}.`
      );
    }
    loadAdminOnly();
    loadOrders();
  };

  const handleResendInvite = async (member: AdminTeamMember) => {
    setError(null);
    setInviteBanner(null);
    const res = await apiFetch(
      `/api/admin/team/${member.id}/resend-invite`,
      { method: 'POST' },
      staffToken
    );
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Could not resend invite link.');
      return;
    }
    setInviteBanner({
      driverName: member.fullName,
      email: member.email,
      inviteUrl: data.inviteUrl,
      expiresAt: data.inviteExpiresAt,
      emailSent: Boolean(data.emailSent),
    });
    setNotice(
      data.emailSent
        ? `Fresh invite emailed to ${member.email}.`
        : `Fresh 48-hour invite generated for ${member.fullName}.`
    );
  };

  const handleSaveDriverEmail = async (member: AdminTeamMember) => {
    setError(null);
    const res = await apiFetch(
      `/api/admin/team/${member.id}`,
      { method: 'PATCH', body: JSON.stringify({ email: editingEmailValue.trim() }) },
      staffToken
    );
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Could not update email.');
      return;
    }
    setEditingEmailId(null);
    setEditingEmailValue('');
    if (data.invite?.inviteUrl) {
      setInviteBanner({
        driverName: data.member.fullName,
        email: data.member.email,
        inviteUrl: data.invite.inviteUrl,
        expiresAt: data.invite.inviteExpiresAt,
        emailSent: Boolean(data.invite.emailSent),
      });
    }
    setNotice(`Email updated to ${data.member.email}. Old sessions revoked and new invite issued.`);
    loadAdminOnly();
    loadOrders();
  };

  const handleDeleteTeamMember = async (member: AdminTeamMember) => {
    setError(null);
    const res = await apiFetch(
      `/api/admin/team/${member.id}`,
      { method: 'DELETE' },
      staffToken
    );
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Could not remove account.');
      return;
    }
    setConfirmDeleteId(null);
    setNotice(
      data.flaggedDeliveriesCount > 0
        ? `Removed ${member.fullName}. ${data.flaggedDeliveriesCount} unfinished deliver${data.flaggedDeliveriesCount === 1 ? 'y' : 'ies'} flagged for reassignment.`
        : `Removed ${member.fullName}.`
    );
    loadAdminOnly();
    loadOrders();
  };

  const handleCopyInviteUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setNotice('Invite link copied to clipboard.');
    } catch {
      setError('Could not copy automatically — please select and copy the link.');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setError(null);
    const res = await apiFetch(
      '/api/admin/settings',
      { method: 'PATCH', body: JSON.stringify({ ...settings, isPlaceholder: false }) },
      staffToken
    );
    if (!res.ok) {
      setError('Failed to save settings.');
      return;
    }
    setNotice('Settings and payment method toggles saved.');
    onCatalogChanged();
  };

  const visibleTabs: Array<[AdminTab, string]> = isAdmin
    ? [
        ['orders', 'Orders'],
        ['reservations', 'Reservations'],
        ['menu', 'Menu'],
        ['zones', 'Delivery Zones'],
        ['team', 'Staff & Drivers'],
        ['settings', 'Settings & Payments'],
      ]
    : [
        ['orders', 'Orders'],
        ['reservations', 'Reservations'],
      ];

  return (
    <div className="min-h-screen bg-[#F8F3EC] text-[#171412]">
      <header className="sticky top-0 z-30 border-b border-[#362F29] bg-[#171412] text-[#F8F3EC]">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBackHome}
              className="font-display text-xl font-semibold tracking-wide"
            >
              Havanna&apos;s <span className="text-[#C49A45]">KITCHEN</span>
            </button>
            <span className="text-xs text-[#D6C9B8]/70">
              · {isAdmin ? 'Admin Console' : 'Staff Console'}
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={async () => {
                const next = !soundEnabled;
                setSoundEnabled(next);
                if (next) {
                  playAlertChime();
                  const r = await subscribeTeamPush(staffToken);
                  if (r.ok) setNotice('Push alerts enabled for new orders & reservations.');
                }
              }}
              aria-label={soundEnabled ? 'Mute new order sound' : 'Enable new order sound'}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[#362F29] px-3 text-xs text-[#D6C9B8] hover:text-[#F8F3EC]"
            >
              {soundEnabled ? (
                <Bell className="h-3.5 w-3.5 text-[#D9B86C]" aria-hidden="true" />
              ) : (
                <BellOff className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">{soundEnabled ? 'Alerts On' : 'Muted'}</span>
            </button>

            <button
              type="button"
              onClick={onLogout}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md px-3 text-xs font-medium text-[#D6C9B8] hover:bg-[#2A2521] hover:text-[#F8F3EC]"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="no-scrollbar flex gap-2 overflow-x-auto border-b border-[#DDD2C2] pb-3">
          {visibleTabs.map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTab(id);
                setNotice(null);
                setError(null);
              }}
              className={`min-h-[40px] shrink-0 whitespace-nowrap rounded-md px-4 text-sm font-medium transition-colors ${
                tab === id
                  ? 'bg-[#171412] text-[#F8F3EC]'
                  : 'bg-[#EFE7DA] text-[#5C5147] hover:text-[#171412]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {notice && (
          <div role="status" className="mt-5 rounded-md border border-[#C49A45]/50 bg-[#EFE7DA] px-4 py-3 text-sm text-[#171412]">
            {notice}
          </div>
        )}
        {error && (
          <div role="alert" className="mt-5 rounded-md border border-[#C2521F]/50 bg-[#C2521F]/10 px-4 py-3 text-sm text-[#8B2E08]">
            {error}
          </div>
        )}

        {/* ORDERS TAB */}
        {tab === 'orders' && (
          <div className="mt-6">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-3xl font-semibold">
                Kitchen &amp; Dispatch Orders
              </h2>
              <button
                type="button"
                onClick={loadOrders}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[#DDD2C2] bg-[#FBF8F3] px-3 text-xs font-medium hover:bg-[#EFE7DA]"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Refresh
              </button>
            </div>
            <p className="mt-1 text-xs text-[#5C5147]">
              Online Paystack orders remain hidden from the kitchen until verified paid via Paystack API or signed webhook.
            </p>

            {orders.length === 0 ? (
              <div className="mt-6 rounded-lg border border-[#DDD2C2] bg-[#FBF8F3] p-10 text-center text-sm text-[#5C5147]">
                No kitchen orders yet. Paid Paystack, Cash on Delivery, and Pay on Pickup orders appear here automatically.
              </div>
            ) : (
              <div className="mt-6 space-y-4">
                {orders.map((o) => (
                  <div
                    key={o.id}
                    className="rounded-lg border border-[#DDD2C2] bg-[#FBF8F3] p-5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#5C5147]">
                          <span className="tabular-nums font-semibold text-[#171412]">
                            {o.orderCode}
                          </span>
                          <span>·</span>
                          <span className="capitalize">{o.fulfillment}</span>
                          <span>·</span>
                          <span className="uppercase">{o.paymentMethod}</span>
                          <span>·</span>
                          <span className="font-medium">Payment: {o.paymentStatus}</span>
                          {o.refundStatus !== 'none' && (
                            <>
                              <span>·</span>
                              <span className="font-semibold text-[#9A5B13]">
                                Refund: {o.refundStatus}
                              </span>
                            </>
                          )}
                        </div>
                        <div className="mt-1 text-base font-semibold">
                          {o.guestName} · <span className="tabular-nums font-normal">{o.guestPhone}</span>
                        </div>
                        {o.fulfillment === 'delivery' && (
                          <div className="mt-1 text-xs text-[#5C5147]">
                            {o.streetAddress} {o.landmark ? `(Landmark: ${o.landmark})` : ''}
                          </div>
                        )}
                        {o.needsReassignment && (
                          <div className="mt-2 inline-flex items-center gap-1.5 rounded-md border border-[#C2521F]/60 bg-[#C2521F]/10 px-2.5 py-1 text-xs font-semibold text-[#8B2E08]">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>
                              Reassignment needed: {o.reassignmentReason || 'Previous driver unavailable'}
                            </span>
                          </div>
                        )}
                      </div>
                      <div className="tabular-nums text-lg font-semibold">
                        {formatNaira(o.totalKobo)}
                      </div>
                    </div>

                    {o.items && o.items.length > 0 && (
                      <ul className="mt-3 space-y-1 border-t border-[#EAE0D2] pt-3 text-xs text-[#5C5147]">
                        {o.items.map((item, idx) => (
                          <li key={idx} className="flex items-start justify-between gap-3">
                            <span>
                              <strong className="font-semibold text-[#171412]">
                                {item.quantity}×
                              </strong>{' '}
                              {item.name}
                              {item.specialInstructions ? (
                                <span className="ml-1 italic text-[#7B6E61]">
                                  ({item.specialInstructions})
                                </span>
                              ) : null}
                            </span>
                            <span className="tabular-nums shrink-0">
                              {formatNaira(item.lineTotalKobo)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}

                    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#EAE0D2] pt-3">
                      <select
                        aria-label="Update order status"
                        value={o.status}
                        disabled={savingOrderId === o.id || o.status === 'completed'}
                        onChange={(e) => updateOrder(o.id, { status: e.target.value })}
                        title={
                          o.status === 'completed'
                            ? 'Delivered orders cannot be moved back to an earlier status'
                            : 'Change order status'
                        }
                        className="min-h-[38px] rounded-md border border-[#DDD2C2] bg-[#F8F3EC] px-3 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {['pending_kitchen', 'accepted', 'preparing', 'ready', 'out_for_delivery', 'completed', 'rejected', 'cancelled'].map((s) => (
                          <option key={s} value={s}>
                            {s.replace(/_/g, ' ')}
                          </option>
                        ))}
                      </select>

                      {o.fulfillment === 'delivery' && (
                        <select
                          aria-label="Assign active driver"
                          value={o.assignedDriverId ?? ''}
                          onChange={(e) =>
                            updateOrder(o.id, {
                              assignedDriverId: e.target.value ? Number(e.target.value) : null,
                            })
                          }
                          className="min-h-[38px] rounded-md border border-[#DDD2C2] bg-[#F8F3EC] px-3 text-xs font-medium"
                        >
                          <option value="">Assign active driver...</option>
                          {drivers
                            .filter((d) => d.isActive && d.inviteStatus !== 'pending')
                            .map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.fullName}
                              </option>
                            ))}
                        </select>
                      )}

                      {o.paymentMethod === 'cod' &&
                        o.cashCollectedKobo !== null &&
                        !o.cashHandoverConfirmedAt && (
                          <button
                            type="button"
                            onClick={() => updateOrder(o.id, { confirmCashHandover: true })}
                            className="min-h-[38px] rounded-md bg-[#171412] px-3 text-xs font-semibold text-[#F8F3EC] hover:bg-[#C2521F]"
                          >
                            Confirm Cash Handover
                          </button>
                        )}

                      {o.refundStatus === 'needed' && (
                        <button
                          type="button"
                          onClick={() => updateOrder(o.id, { refundStatus: 'refunded' })}
                          className="min-h-[38px] rounded-md border border-[#9A5B13] px-3 text-xs font-semibold text-[#9A5B13] hover:bg-[#EFE7DA]"
                        >
                          Mark Refunded
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* RESERVATIONS TAB */}
        {tab === 'reservations' && (
          <div className="mt-6 rounded-lg border border-[#DDD2C2] bg-[#FBF8F3] p-8 text-sm text-[#5C5147]">
            <h2 className="font-display text-3xl font-semibold text-[#171412]">
              Table Reservations
            </h2>
            <p className="mt-2">
              Live reservation booking with database-level anti-overbooking capacity enforcement connects in <strong>Phase 4</strong>.
            </p>
          </div>
        )}

        {/* MENU TAB (ADMIN ONLY) */}
        {tab === 'menu' && isAdmin && (
          <div className="mt-6 grid gap-8 lg:grid-cols-12">
            <form
              onSubmit={handleCreateMenuItem}
              className="space-y-4 rounded-lg border border-[#DDD2C2] bg-[#FBF8F3] p-6 lg:col-span-4"
            >
              <h2 className="font-display text-2xl font-semibold">Add Menu Item</h2>
              <div>
                <label className="block text-xs font-medium">Dish name</label>
                <input
                  required
                  value={newItemName}
                  onChange={(e) => setNewItemName(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-md border border-[#DDD2C2] bg-[#F8F3EC] px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">Category</label>
                <select
                  value={newItemCat}
                  onChange={(e) => setNewItemCat(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-md border border-[#DDD2C2] bg-[#F8F3EC] px-3 text-sm"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium">Price (₦)</label>
                <input
                  required
                  type="number"
                  min={0}
                  value={newItemPrice}
                  onChange={(e) => setNewItemPrice(e.target.value)}
                  className="tabular-nums mt-1 min-h-[42px] w-full rounded-md border border-[#DDD2C2] bg-[#F8F3EC] px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">Short description</label>
                <textarea
                  rows={2}
                  value={newItemDesc}
                  onChange={(e) => setNewItemDesc(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#DDD2C2] bg-[#F8F3EC] px-3 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-md bg-[#C2521F] text-sm font-semibold text-[#F8F3EC] hover:bg-[#A64317]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Save Dish
              </button>
            </form>

            <div className="space-y-3 lg:col-span-8">
              <h2 className="font-display text-2xl font-semibold">
                Menu Items ({menuItems.length})
              </h2>
              {menuItems.map((it) => (
                <div
                  key={it.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#DDD2C2] bg-[#FBF8F3] p-4"
                >
                  <div>
                    <div className="text-sm font-semibold text-[#171412]">
                      {it.name}
                      {it.isSample && (
                        <span className="ml-2 text-xs font-normal text-[#9A5B13]">
                          · Sample
                        </span>
                      )}
                    </div>
                    <div className="tabular-nums text-xs text-[#5C5147]">
                      {formatNaira(it.priceKobo)} · {it.isAvailable ? 'Available' : 'Sold out'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleToggleItemAvailability(it)}
                      className="min-h-[36px] rounded-md border border-[#DDD2C2] px-3 text-xs font-medium hover:bg-[#EFE7DA]"
                    >
                      {it.isAvailable ? 'Mark Sold Out' : 'Mark Available'}
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${it.name}`}
                      onClick={() => handleDeleteMenuItem(it.id)}
                      className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md text-[#5C5147] hover:bg-[#EFE7DA] hover:text-[#C2521F]"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* DELIVERY ZONES TAB (ADMIN ONLY) */}
        {tab === 'zones' && isAdmin && (
          <div className="mt-6 grid gap-8 lg:grid-cols-12">
            <form
              onSubmit={handleCreateZone}
              className="space-y-4 rounded-lg border border-[#DDD2C2] bg-[#FBF8F3] p-6 lg:col-span-4"
            >
              <h2 className="font-display text-2xl font-semibold">Add Delivery Zone</h2>
              <div>
                <label className="block text-xs font-medium">Area / neighborhood</label>
                <input
                  required
                  value={newZoneName}
                  onChange={(e) => setNewZoneName(e.target.value)}
                  placeholder="e.g., Four Corners, Ikom"
                  className="mt-1 min-h-[42px] w-full rounded-md border border-[#DDD2C2] bg-[#F8F3EC] px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">Delivery fee (₦)</label>
                <input
                  required
                  type="number"
                  min={0}
                  value={newZoneFee}
                  onChange={(e) => setNewZoneFee(e.target.value)}
                  placeholder="1500"
                  className="tabular-nums mt-1 min-h-[42px] w-full rounded-md border border-[#DDD2C2] bg-[#F8F3EC] px-3 text-sm"
                />
              </div>
              <button
                type="submit"
                className="min-h-[44px] w-full rounded-md bg-[#C2521F] text-sm font-semibold text-[#F8F3EC] hover:bg-[#A64317]"
              >
                Add Zone
              </button>
            </form>

            <div className="space-y-3 lg:col-span-8">
              <h2 className="font-display text-2xl font-semibold">Configured Zones</h2>
              {zones.map((z) => (
                <div
                  key={z.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#DDD2C2] bg-[#FBF8F3] p-4"
                >
                  <div>
                    <div className="text-sm font-semibold">{z.name}</div>
                    <div className="tabular-nums text-xs text-[#5C5147]">
                      {formatNaira(z.feeKobo)} · ~{z.etaMinutes} min · {z.isActive ? 'Active' : 'Paused'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleZone(z)}
                    className="min-h-[36px] rounded-md border border-[#DDD2C2] px-3 text-xs font-medium hover:bg-[#EFE7DA]"
                  >
                    {z.isActive ? 'Disable' : 'Enable'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TEAM TAB (ADMIN ONLY) */}
        {tab === 'team' && isAdmin && (
          <div className="mt-6 space-y-6">
            {inviteBanner && (
              <div
                role="status"
                className="animate-status-pop rounded-lg border border-[#C49A45] bg-[#171412] p-5 text-[#F8F3EC]"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-[#D9B86C]">
                      {inviteBanner.emailSent
                        ? 'Secure Invite Email Sent'
                        : 'Share One-Time Driver Invite Link'}
                    </p>
                    <p className="mt-1 text-sm text-[#D6C9B8]">
                      Invite for <strong className="text-[#F8F3EC]">{inviteBanner.driverName}</strong> ({inviteBanner.email}). Expires{' '}
                      {new Date(inviteBanner.expiresAt).toLocaleString()}.
                    </p>
                    {!inviteBanner.emailSent && (
                      <p className="mt-1 text-xs text-[#D6C9B8]/70">
                        Automatic email sending requires <code className="text-[#D9B86C]">RESEND_API_KEY</code> and{' '}
                        <code className="text-[#D9B86C]">EMAIL_FROM</code> in server secrets. Copy and share this link securely for now.
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setInviteBanner(null)}
                    className="text-xs text-[#D6C9B8]/70 hover:text-[#F8F3EC]"
                  >
                    Dismiss
                  </button>
                </div>
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <input
                    readOnly
                    aria-label="Driver invite link"
                    value={inviteBanner.inviteUrl}
                    className="min-h-[42px] flex-1 rounded-md border border-[#362F29] bg-[#211D1A] px-3 text-xs text-[#F8F3EC]"
                  />
                  <button
                    type="button"
                    onClick={() => handleCopyInviteUrl(inviteBanner.inviteUrl)}
                    className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-md bg-[#C2521F] px-4 text-xs font-semibold text-[#F8F3EC] hover:bg-[#A64317]"
                  >
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    Copy Invite Link
                  </button>
                </div>
              </div>
            )}

            <div className="grid gap-8 lg:grid-cols-12">
              <form
                onSubmit={handleCreateTeam}
                className="space-y-4 rounded-lg border border-[#DDD2C2] bg-[#FBF8F3] p-6 lg:col-span-5"
              >
                <h2 className="font-display text-2xl font-semibold">
                  {newMemberRole === 'driver' ? 'Invite a Driver' : 'Create Staff Account'}
                </h2>
                <p className="text-xs leading-relaxed text-[#5C5147]">
                  {newMemberRole === 'driver'
                    ? 'Enter the driver’s name, email, and phone number. They receive a secure, expiring link to set their own password and can only view their assigned deliveries at /driver.'
                    : 'Only admins can create staff accounts. Staff manage kitchen orders and reservations only.'}
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium">Full name *</label>
                    <input
                      required
                      value={newMemberName}
                      onChange={(e) => setNewMemberName(e.target.value)}
                      placeholder="Full name"
                      className="mt-1 min-h-[42px] w-full rounded-md border border-[#DDD2C2] bg-[#F8F3EC] px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium">Role</label>
                    <select
                      value={newMemberRole}
                      onChange={(e) => setNewMemberRole(e.target.value as 'staff' | 'driver')}
                      className="mt-1 min-h-[42px] w-full rounded-md border border-[#DDD2C2] bg-[#F8F3EC] px-3 text-sm"
                    >
                      <option value="driver">Driver (invite link)</option>
                      <option value="staff">Staff (password)</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium">Email *</label>
                  <input
                    required
                    type="email"
                    value={newMemberEmail}
                    onChange={(e) => setNewMemberEmail(e.target.value)}
                    placeholder="driver@example.com"
                    className="mt-1 min-h-[42px] w-full rounded-md border border-[#DDD2C2] bg-[#F8F3EC] px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium">
                    Phone number {newMemberRole === 'driver' ? '*' : ''}
                  </label>
                  <input
                    required={newMemberRole === 'driver'}
                    type="tel"
                    value={newMemberPhone}
                    onChange={(e) => setNewMemberPhone(e.target.value)}
                    placeholder="+234 ..."
                    className="mt-1 min-h-[42px] w-full rounded-md border border-[#DDD2C2] bg-[#F8F3EC] px-3 text-sm"
                  />
                </div>
                {newMemberRole === 'staff' && (
                  <div>
                    <label className="block text-xs font-medium">Initial password (min 8 chars)</label>
                    <input
                      required
                      type="password"
                      minLength={8}
                      value={newMemberPassword}
                      onChange={(e) => setNewMemberPassword(e.target.value)}
                      className="mt-1 min-h-[42px] w-full rounded-md border border-[#DDD2C2] bg-[#F8F3EC] px-3 text-sm"
                    />
                  </div>
                )}
                <button
                  type="submit"
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md bg-[#C2521F] text-sm font-semibold text-[#F8F3EC] hover:bg-[#A64317]"
                >
                  {newMemberRole === 'driver' ? (
                    <>
                      <Mail className="h-4 w-4" aria-hidden="true" />
                      Send Driver Invite
                    </>
                  ) : (
                    'Create Staff Account'
                  )}
                </button>
              </form>

              <div className="space-y-3 lg:col-span-7">
                <h2 className="font-display text-2xl font-semibold">Team Directory</h2>
                {team.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-lg border border-[#DDD2C2] bg-[#FBF8F3] p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold">
                          {m.fullName} · <span className="capitalize text-[#9A5B13]">{m.role}</span>
                        </div>
                        <div className="mt-0.5 text-xs text-[#5C5147]">
                          {m.email}
                          {m.phone ? ` · ${m.phone}` : ''}
                          {' · '}
                          <span className={m.isActive ? 'text-[#171412]' : 'font-semibold text-[#8B2E08]'}>
                            {m.isActive ? 'Active' : 'Deactivated'}
                          </span>
                          {m.role === 'driver' && m.inviteStatus === 'pending' && (
                            <span className="font-medium text-[#9A5B13]"> · Invite pending</span>
                          )}
                          {m.role === 'driver' && (m.activeDeliveriesCount ?? 0) > 0 && (
                            <span className="tabular-nums font-medium text-[#171412]">
                              {' '}· {m.activeDeliveriesCount} active deliver{m.activeDeliveriesCount === 1 ? 'y' : 'ies'}
                            </span>
                          )}
                        </div>
                      </div>

                      {m.role !== 'admin' && (
                        <div className="flex flex-wrap items-center gap-2">
                          {m.role === 'driver' && m.isActive && (
                            <button
                              type="button"
                              onClick={() => handleResendInvite(m)}
                              className="min-h-[34px] rounded-md border border-[#DDD2C2] px-2.5 text-xs font-medium hover:bg-[#EFE7DA]"
                            >
                              Resend Invite
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              if (editingEmailId === m.id) {
                                setEditingEmailId(null);
                              } else {
                                setEditingEmailId(m.id);
                                setEditingEmailValue(m.email);
                              }
                            }}
                            className="min-h-[34px] rounded-md border border-[#DDD2C2] px-2.5 text-xs font-medium hover:bg-[#EFE7DA]"
                          >
                            Edit Email
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleTeamMember(m)}
                            className="min-h-[34px] rounded-md border border-[#DDD2C2] px-2.5 text-xs font-medium hover:bg-[#EFE7DA]"
                          >
                            {m.isActive ? 'Deactivate' : 'Reactivate'}
                          </button>
                          <button
                            type="button"
                            aria-label={`Remove ${m.fullName}`}
                            onClick={() => setConfirmDeleteId(confirmDeleteId === m.id ? null : m.id)}
                            className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded-md border border-[#DDD2C2] text-[#5C5147] hover:border-[#C2521F] hover:text-[#C2521F]"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </div>

                    {editingEmailId === m.id && (
                      <div className="mt-3 flex flex-col gap-2 border-t border-[#EAE0D2] pt-3 sm:flex-row">
                        <input
                          type="email"
                          aria-label={`New email for ${m.fullName}`}
                          value={editingEmailValue}
                          onChange={(e) => setEditingEmailValue(e.target.value)}
                          className="min-h-[38px] flex-1 rounded-md border border-[#DDD2C2] bg-[#F8F3EC] px-3 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveDriverEmail(m)}
                          className="min-h-[38px] rounded-md bg-[#171412] px-3 text-xs font-semibold text-[#F8F3EC] hover:bg-[#C2521F]"
                        >
                          Save Email &amp; Re-invite
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingEmailId(null)}
                          className="min-h-[38px] rounded-md border border-[#DDD2C2] px-3 text-xs"
                        >
                          Cancel
                        </button>
                      </div>
                    )}

                    {confirmDeleteId === m.id && (
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#C2521F]/50 bg-[#C2521F]/10 px-3 py-2 text-xs text-[#8B2E08]">
                        <span>
                          Remove {m.fullName}? Any unfinished deliveries will be flagged for reassignment.
                        </span>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => handleDeleteTeamMember(m)}
                            className="min-h-[32px] rounded-md bg-[#C2521F] px-3 font-semibold text-[#F8F3EC]"
                          >
                            Confirm Remove
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-[32px] rounded-md border border-[#DDD2C2] bg-[#FBF8F3] px-3 text-[#171412]"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* SETTINGS & PAYMENT SWITCHES TAB (ADMIN ONLY) */}
        {tab === 'settings' && isAdmin && settings && (
          <form
            onSubmit={handleSaveSettings}
            className="mt-6 max-w-2xl space-y-6 rounded-lg border border-[#DDD2C2] bg-[#FBF8F3] p-6"
          >
            <h2 className="font-display text-3xl font-semibold">
              Business Settings &amp; Payment Methods
            </h2>

            <div className="space-y-3 border-b border-[#DDD2C2] pb-5">
              <h3 className="text-sm font-semibold">Accepted Payment Methods</h3>
              {(
                [
                  ['paystackEnabled', 'Paystack (Card, Bank Transfer, USSD)'],
                  ['codEnabled', 'Cash on Delivery'],
                  ['payOnPickupEnabled', 'Pay on Pickup'],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex min-h-[44px] cursor-pointer items-center justify-between rounded-md border border-[#DDD2C2] bg-[#F8F3EC] px-4 text-sm"
                >
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    checked={settings[key]}
                    onChange={(e) =>
                      setSettings({ ...settings, [key]: e.target.checked })
                    }
                    className="h-4 w-4 accent-[#C2521F]"
                  />
                </label>
              ))}
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium">Street address in Ikom</label>
                <input
                  value={settings.addressLine}
                  onChange={(e) => setSettings({ ...settings, addressLine: e.target.value })}
                  className="mt-1 min-h-[42px] w-full rounded-md border border-[#DDD2C2] bg-[#F8F3EC] px-3 text-sm"
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium">Phone number</label>
                  <input
                    value={settings.phone}
                    onChange={(e) => setSettings({ ...settings, phone: e.target.value })}
                    className="mt-1 min-h-[42px] w-full rounded-md border border-[#DDD2C2] bg-[#F8F3EC] px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium">Email</label>
                  <input
                    value={settings.email}
                    onChange={(e) => setSettings({ ...settings, email: e.target.value })}
                    className="mt-1 min-h-[42px] w-full rounded-md border border-[#DDD2C2] bg-[#F8F3EC] px-3 text-sm"
                  />
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium">Exact map latitude (optional)</label>
                  <input
                    type="number"
                    step="any"
                    value={settings.mapLat ?? ''}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        mapLat: e.target.value === '' ? null : Number(e.target.value),
                      })
                    }
                    placeholder="e.g., from Google Maps pin"
                    className="tabular-nums mt-1 min-h-[42px] w-full rounded-md border border-[#DDD2C2] bg-[#F8F3EC] px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium">Exact map longitude (optional)</label>
                  <input
                    type="number"
                    step="any"
                    value={settings.mapLng ?? ''}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        mapLng: e.target.value === '' ? null : Number(e.target.value),
                      })
                    }
                    placeholder="e.g., from Google Maps pin"
                    className="tabular-nums mt-1 min-h-[42px] w-full rounded-md border border-[#DDD2C2] bg-[#F8F3EC] px-3 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium">About story</label>
                <textarea
                  rows={3}
                  value={settings.aboutStory}
                  onChange={(e) => setSettings({ ...settings, aboutStory: e.target.value })}
                  className="mt-1 w-full rounded-md border border-[#DDD2C2] bg-[#F8F3EC] px-3 py-2 text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              className="min-h-[46px] rounded-md bg-[#C2521F] px-6 text-sm font-semibold text-[#F8F3EC] hover:bg-[#A64317]"
            >
              Save Settings
            </button>
          </form>
        )}
      </main>
    </div>
  );
}
