-- 00117: Stock types + customer requests
--   • products.stock_type: 'regular' (always on the shelf, default),
--     'special_order' (bought only when a customer asks) or 'not_reordering'
--     (dropped on purpose: bad quality, replaced, supplier stopped, too slow),
--     with a reason and an optional replacement product. Insights leaves
--     special orders and dropped products out of stockouts, lost sales, the
--     order plan and alerts; dropped products with stock go to a clearance
--     list, and their sales history feeds the replacement's forecast.
--   • product_requests: "customer asked, not available" logged from Sale
--     Entry — an out-of-stock product, or something we don't carry. Turns
--     the lost-sales estimate into real missed requests.

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS stock_type text NOT NULL DEFAULT 'regular'
    CHECK (stock_type IN ('regular', 'special_order', 'not_reordering')),
  ADD COLUMN IF NOT EXISTS stock_type_reason text,
  ADD COLUMN IF NOT EXISTS replacement_product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS stock_type_set_at timestamptz;
COMMENT ON COLUMN public.products.stock_type IS 'regular | special_order | not_reordering (Insights stock planning).';

-- Set a product's stock type (admin/manager). Touches only these columns.
CREATE OR REPLACE FUNCTION public.set_product_stock_type(
  p_product uuid, p_type text, p_reason text DEFAULT NULL, p_replacement uuid DEFAULT NULL
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role IN ('admin', 'manager') AND is_active IS NOT FALSE) THEN
    RAISE EXCEPTION 'Only admins and managers can change stock types' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_type NOT IN ('regular', 'special_order', 'not_reordering') THEN
    RAISE EXCEPTION 'Unknown stock type %', p_type;
  END IF;
  IF p_replacement = p_product THEN
    RAISE EXCEPTION 'A product cannot replace itself';
  END IF;
  UPDATE products SET
    stock_type = p_type,
    stock_type_reason = CASE WHEN p_type = 'regular' THEN NULL ELSE NULLIF(trim(p_reason), '') END,
    replacement_product_id = CASE WHEN p_type = 'not_reordering' THEN p_replacement ELSE NULL END,
    stock_type_set_at = now()
  WHERE id = p_product;
END;
$$;
REVOKE ALL ON FUNCTION public.set_product_stock_type(uuid, text, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_product_stock_type(uuid, text, text, uuid) TO authenticated;

-- Customer requests we could not fill.
CREATE TABLE IF NOT EXISTS public.product_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id uuid REFERENCES public.branches(id),
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  requested_name text,
  quantity numeric CHECK (quantity IS NULL OR quantity > 0),
  reason text NOT NULL CHECK (reason IN ('out_of_stock', 'not_carried')),
  customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL,
  note text,
  created_by uuid REFERENCES public.users(id) DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (product_id IS NOT NULL OR NULLIF(trim(requested_name), '') IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS product_requests_created ON public.product_requests (created_at DESC);
CREATE INDEX IF NOT EXISTS product_requests_product ON public.product_requests (product_id, created_at DESC);
ALTER TABLE public.product_requests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS product_requests_insert ON public.product_requests;
CREATE POLICY product_requests_insert ON public.product_requests FOR INSERT TO authenticated
  WITH CHECK (created_by = auth.uid() AND EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND is_active IS NOT FALSE));
DROP POLICY IF EXISTS product_requests_read ON public.product_requests;
CREATE POLICY product_requests_read ON public.product_requests FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role IN ('admin', 'manager')));
DROP POLICY IF EXISTS product_requests_delete ON public.product_requests;
CREATE POLICY product_requests_delete ON public.product_requests FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role = 'admin'));

-- Insights: stock types, last purchase date and customer requests, in one call.
CREATE OR REPLACE FUNCTION public.insights_product_meta(p_to date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE r jsonb;
BEGIN
  PERFORM insights_assert_admin();
  SELECT jsonb_build_object(
    'meta', (SELECT COALESCE(jsonb_agg(x), '[]') FROM (
        SELECT p.id AS product_id, p.stock_type, p.stock_type_reason AS reason,
          p.replacement_product_id AS replacement_id, (p.stock_type_set_at AT TIME ZONE 'Asia/Manila')::date AS set_at, lp.last_po
        FROM products p
        LEFT JOIN (
          SELECT pol.product_id, MAX(COALESCE(po.actual_delivery_date, po.po_date)) AS last_po
          FROM purchase_order_lines pol JOIN purchase_orders po ON po.id = pol.po_id
          WHERE po.is_deleted = false AND pol.quantity_received > 0
          GROUP BY 1
        ) lp ON lp.product_id = p.id
        WHERE p.stock_type <> 'regular' OR p.stock_type_set_at IS NOT NULL OR lp.last_po IS NOT NULL) x),
    'requests', (SELECT COALESCE(jsonb_agg(x), '[]') FROM (
        SELECT rq.product_id, COALESCE(p.name, initcap(lower(trim(rq.requested_name))))::text AS name,
          rq.reason, COUNT(*) AS times, COALESCE(SUM(rq.quantity), 0) AS qty,
          MAX((rq.created_at AT TIME ZONE 'Asia/Manila')::date) AS last_day
        FROM product_requests rq LEFT JOIN products p ON p.id = rq.product_id
        WHERE rq.created_at >= ((p_to - 89)::timestamp AT TIME ZONE 'Asia/Manila')
        GROUP BY 1, 2, 3) x)
  ) INTO r;
  RETURN r;
END;
$$;
REVOKE ALL ON FUNCTION public.insights_product_meta(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.insights_product_meta(date) TO authenticated;
