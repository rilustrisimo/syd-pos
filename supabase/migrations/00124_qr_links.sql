-- ─────────────────────────────────────────────────────────────────────────────
-- Migration 00124: printed QR codes that say which print brings customers
--
-- Every print run (calling cards, flyers, tarpaulins, receipts, the truck,
-- a foreman's personal cards) gets its own short code. The QR points to
-- sydconstruct.com/r/<code>: the shop counts the scan, remembers the code
-- and opens the target page (default: "send a photo of your list"). Leads
-- and orders made after the scan carry source 'qr' + the code, and a
-- referrer's code also tags the order with that referrer (commissions).
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS qr_links (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code         text NOT NULL UNIQUE CHECK (code ~ '^[a-z0-9]{3,16}$'),
  label        text NOT NULL,
  channel      text NOT NULL CHECK (channel IN ('card','flyer','tarp','receipt','truck','sticker','referrer','other')),
  referrer_id  uuid REFERENCES referrers(id) ON DELETE SET NULL,
  target       text NOT NULL DEFAULT '/listahan' CHECK (target ~ '^/[A-Za-z0-9/_-]*$'),
  scans        integer NOT NULL DEFAULT 0,
  last_scan_at timestamptz,
  is_active    boolean NOT NULL DEFAULT true,
  created_by   uuid,
  created_at   timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE qr_links ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS staff_qr_links ON qr_links;
CREATE POLICY staff_qr_links ON qr_links TO authenticated USING (true) WITH CHECK (true);

-- Who referred an online order (from a referrer's QR code).
ALTER TABLE online_orders ADD COLUMN IF NOT EXISTS referrer_id uuid REFERENCES referrers(id) ON DELETE SET NULL;

-- A scan: count it and say where to send the visitor.
CREATE OR REPLACE FUNCTION record_qr_scan(p_code text) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE qr_links SET scans = scans + 1, last_scan_at = now()
   WHERE code = lower(p_code) AND is_active
  RETURNING jsonb_build_object('code', code, 'channel', channel, 'label', label, 'target', target)
$$;
REVOKE ALL ON FUNCTION record_qr_scan(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION record_qr_scan(text) TO anon, authenticated;

-- Leads/orders that came from a referrer's QR code get that referrer.
CREATE OR REPLACE FUNCTION online_order_qr_referrer() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.referrer_id IS NULL AND NEW.source = 'qr' AND NEW.source_detail IS NOT NULL THEN
    SELECT referrer_id INTO NEW.referrer_id FROM qr_links WHERE code = lower(NEW.source_detail);
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_online_order_qr_referrer ON online_orders;
CREATE TRIGGER trg_online_order_qr_referrer BEFORE INSERT OR UPDATE OF source, source_detail ON online_orders
  FOR EACH ROW EXECUTE FUNCTION online_order_qr_referrer();

-- Leads and orders per QR code (Print kit page).
CREATE OR REPLACE VIEW qr_link_results WITH (security_invoker = true) AS
SELECT q.id, q.code,
       count(o.id) FILTER (WHERE o.status = 'lead')                                 AS leads,
       count(o.id) FILTER (WHERE o.status NOT IN ('lead','cancelled'))              AS orders,
       coalesce(sum(o.total_amount) FILTER (WHERE o.status NOT IN ('lead','cancelled')), 0) AS order_value
  FROM qr_links q
  LEFT JOIN online_orders o ON o.source = 'qr' AND lower(o.source_detail) = q.code AND o.deleted_at IS NULL
 GROUP BY q.id, q.code;
GRANT SELECT ON qr_link_results TO authenticated;

-- The QR code printed on every receipt and packing slip.
INSERT INTO qr_links (code, label, channel, target)
VALUES ('resibo', 'Receipts & packing slips (printed footer)', 'receipt', '/listahan')
ON CONFLICT (code) DO NOTHING;
