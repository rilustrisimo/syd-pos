-- ─────────────────────────────────────────────────────────────────────────────
-- Migration 00122: one inbox for every inquiry + the store phone bridge
--
-- Most customers call, text or walk in rather than use the website. This
-- records those inquiries as leads too, and says where every lead came from.
--
-- online_orders: source (website, call, sms, messenger, walk_in, fb_group,
--   referral, qr, quote_link), source_detail (QR / campaign code), the UTM
--   fields from the website visit, follow-up date and notes.
--
-- The store's Android phone (MacroDroid) posts every call and text to the
-- POS (/api/phone/events → record_phone_event). New numbers become leads
-- (source call/sms), known customers are linked, suppliers / staff /
-- branches / ignored numbers are skipped. A text saying STOP opts that
-- number out of promo texts (sms_opt_outs; calls still become leads).
--
-- phone_bridge: one row — the hash of the phone's secret key and the
--   MacroDroid webhook URL the POS calls to send a text from the store SIM.
--   Admins set both in Settings. The webhook URL is readable by staff
--   only through the server route that sends texts.
-- ─────────────────────────────────────────────────────────────────────────────

-- ── Lead source and follow-up ──────────────────────────────────────────
ALTER TABLE online_orders
  ADD COLUMN IF NOT EXISTS source            text,
  ADD COLUMN IF NOT EXISTS source_detail     text,
  ADD COLUMN IF NOT EXISTS utm_source        text,
  ADD COLUMN IF NOT EXISTS utm_medium        text,
  ADD COLUMN IF NOT EXISTS utm_campaign      text,
  ADD COLUMN IF NOT EXISTS utm_content       text,
  ADD COLUMN IF NOT EXISTS fbclid            text,
  ADD COLUMN IF NOT EXISTS next_follow_up_at timestamptz,
  ADD COLUMN IF NOT EXISTS lead_notes        text;

ALTER TABLE online_orders DROP CONSTRAINT IF EXISTS online_orders_source_check;
ALTER TABLE online_orders ADD CONSTRAINT online_orders_source_check
  CHECK (source IS NULL OR source IN ('website','call','sms','messenger','walk_in','fb_group','referral','qr','quote_link'));

-- Everything before this migration came from the website.
UPDATE online_orders SET source = 'website' WHERE source IS NULL;

CREATE INDEX IF NOT EXISTS idx_online_orders_follow_up
  ON online_orders(next_follow_up_at) WHERE status = 'lead' AND deleted_at IS NULL;

-- ── Promo-text opt-out (STOP replies, and the win-back texts later) ─────
ALTER TABLE customers
  ADD COLUMN IF NOT EXISTS sms_opt_out     boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS sms_opt_out_at  timestamptz,
  ADD COLUMN IF NOT EXISTS sms_consent_at  timestamptz,
  ADD COLUMN IF NOT EXISTS last_texted_at  timestamptz;

-- ── Phone numbers in one form: 09XXXXXXXXX (same rule as syd-shop/lib/phone.ts)
CREATE OR REPLACE FUNCTION normalize_ph_phone(raw text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN d ~ '^63\d{10}$' THEN '0' || substr(d, 3)
    WHEN d ~ '^9\d{9}$'   THEN '0' || d
    ELSE d
  END
  FROM (SELECT regexp_replace(coalesce(raw, ''), '\D', '', 'g') AS d) x
$$;

CREATE INDEX IF NOT EXISTS idx_customers_phone_norm ON customers (normalize_ph_phone(phone));

-- ── Calls and texts from the store phone ───────────────────────────────
CREATE TABLE IF NOT EXISTS phone_events (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type            text NOT NULL CHECK (type IN ('call','missed_call','sms','sms_out')),
  number          text NOT NULL,
  body            text,
  customer_id     uuid REFERENCES customers(id) ON DELETE SET NULL,
  online_order_id uuid REFERENCES online_orders(id) ON DELETE SET NULL,
  sent_by         uuid,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_phone_events_number ON phone_events(number, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_phone_events_order ON phone_events(online_order_id);

CREATE TABLE IF NOT EXISTS phone_ignore (
  number     text PRIMARY KEY,
  label      text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Numbers that replied STOP: no promo texts (they can still call and order).
CREATE TABLE IF NOT EXISTS sms_opt_outs (
  number     text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS phone_bridge (
  id            int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  secret_hash   text,
  send_webhook  text,
  last_event_at timestamptz,
  updated_at    timestamptz NOT NULL DEFAULT now()
);
INSERT INTO phone_bridge (id) VALUES (1) ON CONFLICT DO NOTHING;

ALTER TABLE phone_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE phone_ignore ENABLE ROW LEVEL SECURITY;
ALTER TABLE phone_bridge ENABLE ROW LEVEL SECURITY;
ALTER TABLE sms_opt_outs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS staff_sms_opt_outs ON sms_opt_outs;
CREATE POLICY staff_sms_opt_outs ON sms_opt_outs TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS staff_phone_events ON phone_events;
CREATE POLICY staff_phone_events ON phone_events TO authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS staff_phone_ignore ON phone_ignore;
CREATE POLICY staff_phone_ignore ON phone_ignore TO authenticated USING (true) WITH CHECK (true);
-- The bridge row (secret hash, webhook URL): admins and managers only.
DROP POLICY IF EXISTS admin_phone_bridge ON phone_bridge;
CREATE POLICY admin_phone_bridge ON phone_bridge TO authenticated
  USING (get_current_user_role()::text IN ('admin','manager'))
  WITH CHECK (get_current_user_role()::text IN ('admin','manager'));

-- Old call/text logs aren't kept forever (180 days).
CREATE OR REPLACE FUNCTION prune_phone_events() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  DELETE FROM phone_events WHERE created_at < now() - interval '180 days'
$$;

-- ── Called by /api/phone/events (no login: the phone's secret key) ──────
CREATE OR REPLACE FUNCTION record_phone_event(p_secret text, p_type text, p_number text, p_body text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_hash     text;
  v_num      text := normalize_ph_phone(p_number);
  v_customer customers%ROWTYPE;
  v_lead     uuid;
  v_name     text;
  v_body     text := left(nullif(trim(coalesce(p_body, '')), ''), 1000);
  v_result   text;
BEGIN
  SELECT secret_hash INTO v_hash FROM phone_bridge WHERE id = 1;
  IF v_hash IS NULL OR p_secret IS NULL OR encode(sha256(convert_to(p_secret, 'UTF8')), 'hex') <> v_hash THEN
    RETURN jsonb_build_object('ok', false, 'error', 'bad_secret');
  END IF;
  IF p_type NOT IN ('call','missed_call','sms') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'bad_type');
  END IF;
  UPDATE phone_bridge SET last_event_at = now() WHERE id = 1;

  -- Short codes, hidden numbers, telco senders ("GLOBE", "8080"): not leads.
  IF v_num !~ '^09\d{9}$' THEN
    RETURN jsonb_build_object('ok', true, 'result', 'skipped_not_mobile');
  END IF;
  -- Numbers that are never leads: ignored list, suppliers, staff, branches.
  IF EXISTS (SELECT 1 FROM phone_ignore WHERE number = v_num)
     OR EXISTS (SELECT 1 FROM suppliers WHERE normalize_ph_phone(phone) = v_num)
     OR EXISTS (SELECT 1 FROM employees WHERE normalize_ph_phone(phone) = v_num)
     OR EXISTS (SELECT 1 FROM branches WHERE normalize_ph_phone(phone) = v_num) THEN
    RETURN jsonb_build_object('ok', true, 'result', 'skipped_known');
  END IF;

  SELECT * INTO v_customer FROM customers
   WHERE normalize_ph_phone(phone) = v_num AND coalesce(is_active, true)
   ORDER BY updated_at DESC NULLS LAST LIMIT 1;

  -- "STOP" opts the number out of promo texts; it's not an inquiry.
  IF p_type = 'sms' AND upper(coalesce(v_body, '')) ~ '^\s*(STOP|UNSUBSCRIBE|HINTO)\s*\.?\s*$' THEN
    IF v_customer.id IS NOT NULL THEN
      UPDATE customers SET sms_opt_out = true, sms_opt_out_at = now() WHERE id = v_customer.id;
    END IF;
    INSERT INTO sms_opt_outs (number) VALUES (v_num) ON CONFLICT (number) DO NOTHING;
    INSERT INTO phone_events (type, number, body, customer_id) VALUES (p_type, v_num, v_body, v_customer.id);
    RETURN jsonb_build_object('ok', true, 'result', 'opted_out');
  END IF;

  -- An open lead or order from this number in the last 7 days gets the event.
  SELECT id INTO v_lead FROM online_orders
   WHERE customer_phone = v_num AND deleted_at IS NULL
     AND status IN ('lead','pending','confirmed','preparing')
     AND created_at > now() - interval '7 days'
   ORDER BY created_at DESC LIMIT 1;

  IF v_lead IS NULL THEN
    v_name := coalesce(v_customer.name, CASE WHEN p_type = 'sms' THEN 'Text from ' ELSE 'Call from ' END || v_num);
    INSERT INTO online_orders (status, fulfillment, customer_name, customer_phone, payment_status,
                               subtotal, delivery_fee, total_amount, customer_id, source,
                               lead_captured_at, lead_notes)
    VALUES ('lead', 'pickup', v_name, v_num, 'unpaid', 0, 0, 0, v_customer.id,
            CASE WHEN p_type = 'sms' THEN 'sms' ELSE 'call' END, now(),
            CASE WHEN p_type = 'sms' THEN v_body WHEN p_type = 'missed_call' THEN 'Missed call — call back' END)
    RETURNING id INTO v_lead;
    v_result := 'new_lead';
  ELSE
    -- A missed call on an open lead means "call me back": bring it to the top of the follow-ups.
    IF p_type = 'missed_call' THEN
      UPDATE online_orders SET next_follow_up_at = now() WHERE id = v_lead AND status = 'lead';
    END IF;
    v_result := 'linked';
  END IF;

  INSERT INTO phone_events (type, number, body, customer_id, online_order_id)
  VALUES (p_type, v_num, v_body, v_customer.id, v_lead);

  RETURN jsonb_build_object('ok', true, 'result', v_result, 'lead_id', v_lead, 'customer', v_customer.name);
END $$;

REVOKE ALL ON FUNCTION record_phone_event(text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION record_phone_event(text, text, text, text) TO anon, authenticated;

-- ── Admin: set a new secret key for the phone (returns nothing; the POS shows the key once)
CREATE OR REPLACE FUNCTION set_phone_bridge_secret(p_secret text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF get_current_user_role()::text <> 'admin' THEN RAISE EXCEPTION 'Admins only'; END IF;
  IF length(coalesce(p_secret, '')) < 24 THEN RAISE EXCEPTION 'Key too short'; END IF;
  UPDATE phone_bridge SET secret_hash = encode(sha256(convert_to(p_secret, 'UTF8')), 'hex'), updated_at = now() WHERE id = 1;
END $$;
REVOKE ALL ON FUNCTION set_phone_bridge_secret(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION set_phone_bridge_secret(text) TO authenticated;

-- Realtime for the lead timeline (the online_orders publication already exists).
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE phone_events;
EXCEPTION WHEN duplicate_object THEN NULL; WHEN undefined_object THEN NULL; END $$;

-- ── Sending a text through the store phone (POS server route only) ─────
-- Any signed-in staff member may send; they never see the webhook URL.
CREATE OR REPLACE FUNCTION phone_send_webhook() RETURNS text
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN auth.uid() IS NULL THEN NULL ELSE send_webhook END FROM phone_bridge WHERE id = 1
$$;
REVOKE ALL ON FUNCTION phone_send_webhook() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION phone_send_webhook() TO authenticated;

-- Is the phone connected? (shown on the leads page and Settings; no secrets)
CREATE OR REPLACE FUNCTION phone_bridge_status() RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('has_key', secret_hash IS NOT NULL, 'can_send', send_webhook IS NOT NULL, 'last_event_at', last_event_at)
  FROM phone_bridge WHERE id = 1 AND auth.uid() IS NOT NULL
$$;
REVOKE ALL ON FUNCTION phone_bridge_status() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION phone_bridge_status() TO authenticated;

-- Customer with this number, however it was typed (for staff-entered leads).
CREATE OR REPLACE FUNCTION find_customer_by_phone(p_phone text)
RETURNS TABLE (id uuid, name text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT c.id, c.name::text FROM customers c
   WHERE normalize_ph_phone(c.phone) = normalize_ph_phone(p_phone) AND coalesce(c.is_active, true)
   ORDER BY c.updated_at DESC NULLS LAST LIMIT 1
$$;
GRANT EXECUTE ON FUNCTION find_customer_by_phone(text) TO authenticated;
