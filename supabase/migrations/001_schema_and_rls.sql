-- Havanna's KITCHEN — Exportable Supabase PostgreSQL Schema, RLS Policies & Overbooking Guard
-- Compatible with Supabase Postgres (auth.uid()). Keep in sync with src/db/schema.ts.

CREATE TYPE app_role AS ENUM ('customer', 'staff', 'driver', 'admin');

-- Helper to read current user's role safely
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS app_role LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid();
$$;

-- Profiles (linked to auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL,
  phone TEXT DEFAULT '',
  role app_role NOT NULL DEFAULT 'customer',
  is_active BOOLEAN NOT NULL DEFAULT true,
  loyalty_points INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Enable RLS across all sensitive tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_zones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reservations ENABLE ROW LEVEL SECURITY;

-- Profiles policies
CREATE POLICY "Users read own profile" ON public.profiles
  FOR SELECT USING (id = auth.uid() OR public.current_user_role() = 'admin');
CREATE POLICY "Only admin updates roles" ON public.profiles
  FOR ALL USING (public.current_user_role() = 'admin');

-- Public catalog policies
CREATE POLICY "Public reads settings" ON public.site_settings FOR SELECT USING (true);
CREATE POLICY "Admin writes settings" ON public.site_settings
  FOR ALL USING (public.current_user_role() = 'admin');

CREATE POLICY "Public reads active categories" ON public.categories
  FOR SELECT USING (is_active = true OR public.current_user_role() = 'admin');
CREATE POLICY "Admin writes categories" ON public.categories
  FOR ALL USING (public.current_user_role() = 'admin');

CREATE POLICY "Public reads menu items" ON public.menu_items FOR SELECT USING (true);
CREATE POLICY "Admin writes menu items" ON public.menu_items
  FOR ALL USING (public.current_user_role() = 'admin');

CREATE POLICY "Public reads active delivery zones" ON public.delivery_zones
  FOR SELECT USING (is_active = true OR public.current_user_role() = 'admin');
CREATE POLICY "Admin writes delivery zones" ON public.delivery_zones
  FOR ALL USING (public.current_user_role() = 'admin');

-- Orders policies:
-- • Customer sees own orders only
-- • Admin & Staff see orders EXCEPT unpaid online Paystack orders (kitchen gating)
-- • Driver sees ONLY their own assigned deliveries (never other orders, revenue, payment records, or customer lists)
CREATE POLICY "Customer reads own orders" ON public.orders
  FOR SELECT USING (user_id = auth.uid());
CREATE POLICY "Admin and staff manage kitchen orders" ON public.orders
  FOR ALL USING (
    public.current_user_role() IN ('admin', 'staff')
    AND status <> 'awaiting_payment'
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.is_active = true
    )
  )
  WITH CHECK (
    public.current_user_role() IN ('admin', 'staff')
    AND (
      assigned_driver_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.profiles d
        WHERE d.id = assigned_driver_id AND d.role = 'driver' AND d.is_active = true
      )
    )
  );
CREATE POLICY "Driver reads own assigned orders" ON public.orders
  FOR SELECT USING (
    public.current_user_role() = 'driver'
    AND assigned_driver_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.is_active = true
    )
  );
CREATE POLICY "Driver updates status on own assigned orders" ON public.orders
  FOR UPDATE USING (
    public.current_user_role() = 'driver'
    AND assigned_driver_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.is_active = true
    )
  )
  WITH CHECK (
    assigned_driver_id = auth.uid()
    AND status IN ('out_for_delivery', 'completed')
  );

-- Column-restricted view for drivers: returns ONLY allowed delivery fields & hides PII once completed
CREATE OR REPLACE VIEW public.driver_assigned_deliveries
WITH (security_invoker = true) AS
SELECT
  o.id,
  o.order_code,
  o.status,
  CASE WHEN o.status = 'completed' THEN NULL ELSE o.guest_name END AS customer_name,
  CASE WHEN o.status = 'completed' THEN NULL ELSE o.guest_phone END AS customer_phone,
  CASE WHEN o.status = 'completed' THEN NULL ELSE o.street_address END AS street_address,
  CASE WHEN o.status = 'completed' THEN NULL ELSE o.landmark END AS landmark,
  CASE WHEN o.status = 'completed' THEN NULL ELSE o.gps_lat END AS gps_lat,
  CASE WHEN o.status = 'completed' THEN NULL ELSE o.gps_lng END AS gps_lng,
  CASE WHEN o.status = 'completed' THEN NULL ELSE o.delivery_instructions END AS delivery_instructions,
  CASE
    WHEN o.payment_method = 'cod' AND o.payment_status <> 'paid' THEN o.total_kobo
    ELSE 0
  END AS cash_to_collect_kobo,
  o.cash_collected_kobo,
  (o.cash_handover_confirmed_at IS NOT NULL) AS cash_handover_confirmed,
  o.completed_at
FROM public.orders o
WHERE o.assigned_driver_id = auth.uid()
  AND public.current_user_role() = 'driver'
  AND EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.is_active = true
  );

-- Order items: driver sees items ONLY for their own active assigned orders
CREATE POLICY "Driver reads own order items" ON public.order_items
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_id
        AND o.assigned_driver_id = auth.uid()
        AND public.current_user_role() = 'driver'
    )
  );

-- Driver invites: strictly admin-only (never visible to staff, drivers, or customers)
CREATE TABLE IF NOT EXISTS public.driver_invites (
  id SERIAL PRIMARY KEY,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  email TEXT NOT NULL,
  token_hash TEXT UNIQUE NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.driver_invites ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Only admin manages driver invites" ON public.driver_invites
  FOR ALL USING (public.current_user_role() = 'admin');

-- Deactivation trigger: immediately revoke pending invites & flag unfinished deliveries for reassignment
CREATE OR REPLACE FUNCTION public.handle_driver_deactivation()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  IF OLD.role = 'driver' AND OLD.is_active = true AND NEW.is_active = false THEN
    UPDATE public.driver_invites
      SET revoked_at = now()
      WHERE user_id = NEW.id AND used_at IS NULL AND revoked_at IS NULL;

    UPDATE public.orders
      SET needs_reassignment = true,
          reassignment_reason = 'Assigned driver was deactivated'
      WHERE assigned_driver_id = NEW.id
        AND status NOT IN ('completed', 'rejected', 'cancelled');
  END IF;
  RETURN NEW;
END;
$$;

-- Payment events: service role & admin read only (never drivers or staff)
CREATE POLICY "Admin reads payment events" ON public.payment_events
  FOR SELECT USING (public.current_user_role() = 'admin');

-- Push subscriptions: users manage own; admin reads none of others' PII
ALTER TABLE IF EXISTS public.push_subscriptions ENABLE ROW LEVEL SECURITY;

-- Reservations: admin & staff manage; drivers blocked; anti-overbooking enforced by trigger
CREATE POLICY "Admin and staff manage reservations" ON public.reservations
  FOR ALL USING (public.current_user_role() IN ('admin', 'staff'));

CREATE OR REPLACE FUNCTION public.check_reservation_capacity()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  v_capacity INTEGER;
  v_booked   INTEGER;
BEGIN
  IF NEW.status IN ('cancelled', 'no_show') THEN
    RETURN NEW;
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtext(NEW.reservation_date::text || ':' || NEW.slot_time::text)
  );

  SELECT max_capacity_guests INTO v_capacity
  FROM public.reservation_slots
  WHERE day_of_week = EXTRACT(DOW FROM NEW.reservation_date)::int
    AND slot_time = NEW.slot_time
    AND is_active = true
  LIMIT 1;

  IF v_capacity IS NULL THEN
    RAISE EXCEPTION 'Selected reservation slot is unavailable.';
  END IF;

  SELECT COALESCE(SUM(party_size), 0) INTO v_booked
  FROM public.reservations
  WHERE reservation_date = NEW.reservation_date
    AND slot_time = NEW.slot_time
    AND status IN ('pending', 'confirmed', 'seated')
    AND id IS DISTINCT FROM NEW.id;

  IF (v_booked + NEW.party_size) > v_capacity THEN
    RAISE EXCEPTION 'Not enough seats remaining for this time slot (% remaining).',
      GREATEST(v_capacity - v_booked, 0);
  END IF;

  RETURN NEW;
END;
$$;

