-- ─────────────────────────────────────────────────────────────────────────────
-- Migration 00123: quotes sent as links
--
-- Staff make a canvas (quotation) for a customer who called or texted, then
-- "Send to customer": a text from the store phone with a link to
-- sydconstruct.com/q/<token>. The customer sees the quote on their phone
-- and can tap "I-order ito" → a pending online order (source quote_link)
-- that rings the POS like any shop order. Customers learn the site by
-- receiving it, without having to find it.
--
-- canvases: share_token (secret, unguessable), when it was sent, first
--   viewed, and the order it became.
-- get_shared_quote / order_shared_quote: the only ways the public shop can
--   read or act on a canvas (canvases stay staff-only under RLS).
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE canvases
  ADD COLUMN IF NOT EXISTS share_token     uuid UNIQUE,
  ADD COLUMN IF NOT EXISTS share_sent_at   timestamptz,
  ADD COLUMN IF NOT EXISTS share_viewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS share_order_id  uuid REFERENCES online_orders(id) ON DELETE SET NULL;

-- The quote as the customer sees it (first name only; no costs or margins).
-- p_mark_viewed: false when staff preview their own link.
CREATE OR REPLACE FUNCTION get_shared_quote(p_token uuid, p_mark_viewed boolean DEFAULT true)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  c   canvases%ROWTYPE;
  v_name text;
  v_order jsonb;
BEGIN
  SELECT * INTO c FROM canvases WHERE share_token = p_token AND NOT is_deleted;
  IF NOT FOUND THEN RETURN NULL; END IF;

  IF p_mark_viewed AND c.share_viewed_at IS NULL THEN
    UPDATE canvases SET share_viewed_at = now() WHERE id = c.id;
  END IF;

  SELECT split_part(trim(coalesce(cu.name, c.contact_person, '')), ' ', 1) INTO v_name
    FROM (SELECT 1) x LEFT JOIN customers cu ON cu.id = c.customer_id;

  IF c.share_order_id IS NOT NULL THEN
    SELECT jsonb_build_object('id', o.id, 'order_number', o.order_number, 'status', o.status)
      INTO v_order FROM online_orders o
     WHERE o.id = c.share_order_id AND o.deleted_at IS NULL AND o.status <> 'cancelled';
  END IF;

  RETURN jsonb_build_object(
    'number', c.canvas_number,
    'title', c.title,
    'date', c.canvas_date,
    'customer_first_name', nullif(v_name, ''),
    'has_phone', EXISTS (SELECT 1 FROM customers cu WHERE cu.id = c.customer_id AND normalize_ph_phone(cu.phone) ~ '^09\d{9}$'),
    'notes', c.notes,
    'subtotal', c.subtotal,
    'discount', c.discount_amount,
    'delivery_fee', c.delivery_fee,
    'other_fees', c.other_fees,
    'other_fees_notes', c.other_fees_notes,
    'total', c.total_amount,
    'order', v_order,
    'lines', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'name', coalesce(nullif(l.line_description, ''), p.name, 'Item'),
        'unit', coalesce(nullif(l.unit_label, ''), u.name, 'pc'),
        'quantity', l.quantity,
        'unit_price', l.unit_price,
        'discount', l.discount_amount,
        'total', l.line_total
      ) ORDER BY l.line_number)
      FROM canvas_lines l
      LEFT JOIN products p ON p.id = l.product_id
      LEFT JOIN units_of_measure u ON u.id = l.uom_id
      WHERE l.canvas_id = c.id), '[]'::jsonb),
    'store', (SELECT jsonb_build_object('name', s.store_name, 'phone', s.store_phone) FROM shop_settings s LIMIT 1)
  );
END $$;

REVOKE ALL ON FUNCTION get_shared_quote(uuid, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION get_shared_quote(uuid, boolean) TO anon, authenticated;

-- "I-order ito": the quote becomes a pending online order (once; tapping
-- again returns the same order). Staff confirm the details by phone.
CREATE OR REPLACE FUNCTION order_shared_quote(
  p_token uuid,
  p_fulfillment text,
  p_phone text DEFAULT NULL,
  p_address text DEFAULT NULL,
  p_notes text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  c        canvases%ROWTYPE;
  cu       customers%ROWTYPE;
  v_phone  text;
  v_order  online_orders%ROWTYPE;
BEGIN
  SELECT * INTO c FROM canvases WHERE share_token = p_token AND NOT is_deleted FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'not_found'); END IF;
  IF p_fulfillment NOT IN ('delivery', 'pickup') THEN RETURN jsonb_build_object('error', 'bad_fulfillment'); END IF;

  -- Already ordered (and still open): same order.
  IF c.share_order_id IS NOT NULL THEN
    SELECT * INTO v_order FROM online_orders WHERE id = c.share_order_id AND deleted_at IS NULL AND status <> 'cancelled';
    IF FOUND THEN RETURN jsonb_build_object('id', v_order.id, 'order_number', v_order.order_number, 'existing', true); END IF;
  END IF;

  SELECT * INTO cu FROM customers WHERE id = c.customer_id;
  v_phone := normalize_ph_phone(coalesce(nullif(p_phone, ''), cu.phone));
  IF v_phone !~ '^09\d{9}$' THEN RETURN jsonb_build_object('error', 'need_phone'); END IF;

  INSERT INTO online_orders (status, fulfillment, customer_name, customer_phone, address, payment_status,
                             subtotal, discount_amount, delivery_fee, total_amount, notes, customer_id,
                             source, source_detail)
  VALUES ('pending', p_fulfillment, coalesce(nullif(trim(cu.name), ''), c.contact_person, 'Quote ' || c.canvas_number), v_phone,
          CASE WHEN p_fulfillment = 'delivery' THEN left(nullif(trim(p_address), ''), 300) END, 'unpaid',
          c.subtotal, c.discount_amount, c.delivery_fee, c.total_amount,
          concat_ws(E'\n', 'From quote ' || c.canvas_number, left(nullif(trim(p_notes), ''), 500),
                    CASE WHEN c.other_fees > 0 THEN 'Other fees: ' || c.other_fees || coalesce(' (' || c.other_fees_notes || ')', '') END),
          c.customer_id, 'quote_link', c.canvas_number)
  RETURNING * INTO v_order;

  INSERT INTO online_order_lines (order_id, product_id, product_code, product_name, unit_label, unit_price, quantity, line_total, discount_amount)
  SELECT v_order.id, l.product_id, coalesce(p.code, 'QUOTE'),
         coalesce(nullif(l.line_description, ''), p.name, 'Item'),
         coalesce(nullif(l.unit_label, ''), u.name, 'pc'),
         round(l.unit_price, 2), l.quantity, l.line_total, l.discount_amount
    FROM canvas_lines l
    LEFT JOIN products p ON p.id = l.product_id
    LEFT JOIN units_of_measure u ON u.id = l.uom_id
   WHERE l.canvas_id = c.id
   ORDER BY l.line_number;

  UPDATE canvases SET share_order_id = v_order.id WHERE id = c.id;
  RETURN jsonb_build_object('id', v_order.id, 'order_number', v_order.order_number, 'existing', false);
END $$;

REVOKE ALL ON FUNCTION order_shared_quote(uuid, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION order_shared_quote(uuid, text, text, text, text) TO anon, authenticated;
