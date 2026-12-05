-- Migration 00119: customer totals for the selected Insights date range
--
-- insights_data already returns each customer's lifetime totals (used for
-- segments and buying cadence). This adds range_orders / range_revenue /
-- range_profit for the date range picked on the Insights page, so the Top
-- customers list ranks by the chosen period. Everything else is the same
-- as 00115.


-- ── Page data (unit cost, supplier delivery times, customer episodes) ──────
CREATE OR REPLACE FUNCTION public.insights_data(
  p_hist_from date, p_to date, p_range_from date, p_range_to date, p_branch uuid DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r jsonb;
  v_last_week date := date_trunc('week', p_to)::date - 7;           -- last full week
  v_first_week date;
  v_cap date := GREATEST(p_range_from, p_range_to - 89);
  v_nweeks int;
BEGIN
  PERFORM insights_assert_admin();
  SELECT GREATEST(COALESCE(min(week), v_last_week), v_last_week - 7 * 103, date_trunc('week', p_hist_from)::date)
    INTO v_first_week FROM insights_r_product_week;
  v_nweeks := (v_last_week - v_first_week) / 7 + 1;

  SELECT jsonb_build_object(
    'refreshed_at', (SELECT refreshed_at FROM insights_rollup_state WHERE id = 1),

    'daily', (SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'ph_date', day, 'branch_id', branch_id, 'revenue', revenue, 'cogs', cogs, 'discounts', discounts,
        'sales_count', sales_count, 'return_amount', return_amount, 'delivery_count', delivery_count,
        'delivery_fees', delivery_fees, 'gov_revenue', gov_revenue, 'credit_sales', credit_sales,
        'customers', customers, 'new_customers', new_customers, 'units_lines', units_lines) ORDER BY day), '[]')
      FROM insights_r_daily WHERE day BETWEEN p_hist_from AND p_to AND (p_branch IS NULL OR branch_id = p_branch)),

    'hourly', (SELECT COALESCE(jsonb_agg(x), '[]') FROM (
        SELECT EXTRACT(dow FROM day)::int AS dow, hour, SUM(revenue) AS revenue, SUM(cnt) AS sales_count
        FROM insights_r_hour WHERE day BETWEEN p_range_from AND p_range_to AND (p_branch IS NULL OR branch_id = p_branch)
        GROUP BY 1, 2) x),

    'product_range', (SELECT COALESCE(jsonb_agg(x), '[]') FROM (
        SELECT product_id, SUM(qty_base) AS qty_base, SUM(revenue) AS revenue, SUM(cogs) AS cogs,
          SUM(discounts) AS discounts, SUM(orders) AS orders,
          SUM(below_cost_lines) AS below_cost_lines, SUM(below_cost_loss) AS below_cost_loss
        FROM insights_r_product_week
        WHERE week BETWEEN date_trunc('week', p_range_from)::date AND p_range_to AND (p_branch IS NULL OR branch_id = p_branch)
        GROUP BY 1) x),

    'weeks', (SELECT COALESCE(jsonb_agg(w::date ORDER BY w), '[]') FROM generate_series(v_first_week, v_last_week, interval '7 day') w),

    -- Sparse: per product, the week numbers (1 = first week) that had sales / stock-outs.
    'series', (
      WITH pw AS (SELECT ((week - v_first_week) / 7 + 1)::int AS i, product_id,
                    round(SUM(qty_base), 3) AS q, round(SUM(revenue), 2) AS rv, round(SUM(cogs), 2) AS cg
                  FROM insights_r_product_week
                  WHERE week BETWEEN v_first_week AND v_last_week AND (p_branch IS NULL OR branch_id = p_branch)
                  GROUP BY 1, 2),
      sw AS (SELECT ((week - v_first_week) / 7 + 1)::int AS i, product_id, MAX(out_days) AS o
             FROM insights_r_stock_week
             WHERE out_days > 0 AND week BETWEEN v_first_week AND v_last_week AND (p_branch IS NULL OR branch_id = p_branch)
             GROUP BY 1, 2),
      ps AS (SELECT product_id, array_agg(i ORDER BY i) AS wi, array_agg(q ORDER BY i) AS q,
               -- revenue/cost only for the last 16 weeks (margin trend, price vs volume)
               COALESCE(array_agg(i ORDER BY i) FILTER (WHERE i > v_nweeks - 16), '{}') AS ri,
               COALESCE(array_agg(rv ORDER BY i) FILTER (WHERE i > v_nweeks - 16), '{}') AS rv,
               COALESCE(array_agg(cg ORDER BY i) FILTER (WHERE i > v_nweeks - 16), '{}') AS cg
             FROM pw GROUP BY 1),
      ss AS (SELECT product_id, array_agg(i ORDER BY i) AS oi, array_agg(o ORDER BY i) AS o FROM sw
             WHERE product_id IN (SELECT product_id FROM ps) GROUP BY 1)
      SELECT COALESCE(jsonb_agg(jsonb_build_object('product_id', ps.product_id, 'wi', ps.wi, 'q', ps.q, 'ri', ps.ri, 'rv', ps.rv, 'cg', ps.cg,
               'oi', COALESCE(ss.oi, '{}'), 'o', COALESCE(ss.o, '{}'))), '[]')
      FROM ps LEFT JOIN ss ON ss.product_id = ps.product_id),

    'category_months', (SELECT COALESCE(jsonb_agg(x), '[]') FROM (
        SELECT COALESCE(pc.name, 'Uncategorized')::text AS category, date_trunc('month', pw.week + 3)::date AS month,
          SUM(pw.revenue) AS revenue
        FROM insights_r_product_week pw
        JOIN products p ON p.id = pw.product_id
        LEFT JOIN product_categories pc ON pc.id = p.category_id
        WHERE pw.week BETWEEN date_trunc('week', p_hist_from)::date AND p_to AND (p_branch IS NULL OR pw.branch_id = p_branch)
        GROUP BY 1, 2) x),

    'customers', (SELECT COALESCE(jsonb_agg(x), '[]') FROM (
        WITH days AS (SELECT customer_id, day FROM insights_r_customer_day WHERE orders > 0),
        gaps AS (   -- median gap between buying days, and between "episodes" (buying bursts > 7 days apart)
          SELECT customer_id, percentile_cont(0.5) WITHIN GROUP (ORDER BY gap)::numeric AS med,
            percentile_cont(0.5) WITHIN GROUP (ORDER BY gap) FILTER (WHERE gap > 7)::numeric AS ep_med,
            COUNT(*) FILTER (WHERE gap > 7) AS ep_gaps
          FROM (SELECT customer_id, day - LAG(day) OVER (PARTITION BY customer_id ORDER BY day) AS gap FROM days) g
          WHERE gap IS NOT NULL GROUP BY 1
        ),
        agg AS (
          SELECT customer_id,
            MIN(day) FILTER (WHERE orders > 0) AS first_date, MAX(day) FILTER (WHERE orders > 0) AS last_date,
            SUM(orders) AS orders, COUNT(*) FILTER (WHERE orders > 0) AS buy_days,
            SUM(revenue) AS revenue, SUM(profit) AS profit,
            COALESCE(SUM(revenue) FILTER (WHERE day > p_to - 90), 0) AS rev_90,
            COALESCE(SUM(revenue) FILTER (WHERE day <= p_to - 90 AND day > p_to - 180), 0) AS rev_prev_90,
            COALESCE(SUM(orders) FILTER (WHERE day BETWEEN p_range_from AND p_range_to), 0) AS range_orders,
            COALESCE(SUM(revenue) FILTER (WHERE day BETWEEN p_range_from AND p_range_to), 0) AS range_revenue,
            COALESCE(SUM(profit) FILTER (WHERE day BETWEEN p_range_from AND p_range_to), 0) AS range_profit
          FROM insights_r_customer_day GROUP BY 1
        ),
        ar AS (   -- live: only unpaid sales are read (indexed by payment_status)
          SELECT t.customer_id, SUM(GREATEST(t.total_amount - t.amount_paid, 0)) AS open_ar,
            MIN((t.transaction_date AT TIME ZONE 'Asia/Manila')::date) FILTER (WHERE t.total_amount - t.amount_paid > 0.009) AS oldest_unpaid
          FROM transactions t
          WHERE t.payment_status <> 'paid' AND t.is_deleted = false AND t.transaction_type = 'sale'
          GROUP BY 1
        )
        SELECT c.id AS customer_id, c.name::text AS name, c.customer_type::text AS customer_type, c.phone::text AS phone,
          c.credit_limit, (c.name ILIKE 'walk%in%' OR c.name ILIKE 'cash customer%') AS is_walkin,
          (COALESCE(c.is_internal, false) OR c.name ILIKE '%internal use%') AS is_internal,
          g.ep_med AS episode_gap_days, COALESCE(g.ep_gaps, 0) + 1 AS episodes,
          a.first_date, a.last_date, a.orders, a.buy_days, a.revenue, a.profit, a.rev_90, a.rev_prev_90,
          a.range_orders, a.range_revenue, a.range_profit,
          g.med AS median_gap_days, COALESCE(ar.open_ar, 0) AS open_ar, ar.oldest_unpaid
        FROM agg a JOIN customers c ON c.id = a.customer_id
        LEFT JOIN gaps g ON g.customer_id = a.customer_id
        LEFT JOIN ar ON ar.customer_id = a.customer_id
        WHERE a.first_date IS NOT NULL) x),

    -- Cohorts: only customers whose first purchase is in the last 12 months, with the months they bought in.
    'customer_months', (SELECT COALESCE(jsonb_agg(jsonb_build_object('customer_id', customer_id, 'months', months)), '[]') FROM (
        SELECT cd.customer_id, array_agg(DISTINCT to_char(cd.day, 'YYYY-MM')) AS months
        FROM insights_r_customer_day cd
        WHERE cd.orders > 0 AND cd.day >= (date_trunc('month', p_to) - interval '11 months')::date
          AND NOT EXISTS (SELECT 1 FROM insights_r_customer_day o
                          WHERE o.customer_id = cd.customer_id AND o.orders > 0
                            AND o.day < (date_trunc('month', p_to) - interval '11 months')::date)
        GROUP BY 1) x),

    'inventory', (SELECT COALESCE(jsonb_agg(x), '[]') FROM (
        WITH inv AS (
          SELECT bi.product_id, SUM(bi.quantity_on_hand) AS q FROM branch_inventory bi
          WHERE bi.variant_id IS NULL AND (p_branch IS NULL OR bi.branch_id = p_branch) GROUP BY 1
        ),
        lots AS (
          SELECT l.product_id, SUM(l.qty_remaining * l.unit_cost) AS v, SUM(l.qty_remaining) AS q,
            MAX((l.received_at AT TIME ZONE 'Asia/Manila')::date) FILTER (WHERE l.source = 'po') AS last_rcv
          FROM inventory_lots l WHERE l.qty_remaining > 0 AND (p_branch IS NULL OR l.branch_id = p_branch) GROUP BY 1
        ),
        inv_sh AS (
          SELECT l.product_id, SUM(s.qty_remaining) AS q
          FROM investment_lot_shares s JOIN inventory_lots l ON l.id = s.lot_id
          WHERE s.qty_remaining > 0 AND (p_branch IS NULL OR l.branch_id = p_branch) GROUP BY 1
        ),
        ls AS (
          SELECT product_id, MAX(last_day) AS d FROM insights_r_product_week
          WHERE p_branch IS NULL OR branch_id = p_branch GROUP BY 1
        ),
        last_lot AS (   -- latest PO lot cost (per base unit) — used when nothing is left in stock
          SELECT DISTINCT ON (l.product_id) l.product_id, l.unit_cost
          FROM inventory_lots l WHERE l.source = 'po' AND (p_branch IS NULL OR l.branch_id = p_branch)
          ORDER BY l.product_id, l.received_at DESC
        ),
        sales_cost AS (  -- cost per base unit from recent sales (same unit as the quantities)
          SELECT product_id, SUM(cogs) / NULLIF(SUM(qty_base), 0) AS c FROM insights_r_product_week
          WHERE week >= p_to - 182 AND qty_base > 0 AND (p_branch IS NULL OR branch_id = p_branch)
          GROUP BY 1 HAVING SUM(qty_base) > 0
        ),
        last_po AS (   -- the supplier this product was last bought from
          SELECT DISTINCT ON (pol.product_id) pol.product_id, po.supplier_id
          FROM purchase_order_lines pol JOIN purchase_orders po ON po.id = pol.po_id
          WHERE po.is_deleted = false AND pol.quantity_received > 0
          ORDER BY pol.product_id, COALESCE(po.actual_delivery_date, po.po_date) DESC
        ),
        measured AS (
          SELECT pol.product_id, AVG(po.actual_delivery_date - po.po_date)::numeric AS days, COUNT(*) AS n
          FROM purchase_order_lines pol JOIN purchase_orders po ON po.id = pol.po_id
          WHERE po.is_deleted = false AND po.actual_delivery_date IS NOT NULL
            AND po.actual_delivery_date >= po.po_date AND pol.quantity_received > 0
            AND po.po_date >= p_to - 730
          GROUP BY 1
        ),
        lt AS (   -- supplier's set delivery time first; measured only if POs show real gaps (≥0.5 day)
          SELECT p2.id AS product_id,
            COALESCE(s.lead_time_days::numeric, CASE WHEN m.days >= 0.5 THEN m.days END) AS days,
            CASE WHEN s.lead_time_days IS NOT NULL THEN 'supplier' WHEN m.days >= 0.5 THEN 'measured' END AS src,
            COALESCE(m.n, 0) AS n
          FROM products p2
          LEFT JOIN last_po lp ON lp.product_id = p2.id
          LEFT JOIN suppliers s ON s.id = lp.supplier_id
          LEFT JOIN measured m ON m.product_id = p2.id
        )
        SELECT p.id AS product_id, p.code::text AS code, p.name::text AS name, COALESCE(pc.name, 'Uncategorized')::text AS category,
          COALESCE(u.name, u.code, '')::text AS base_uom, p.is_active,
          COALESCE(inv.q, 0) AS qty_on_hand,
          COALESCE(lots.v, GREATEST(COALESCE(inv.q, 0), 0)
            * COALESCE(ll.unit_cost, sc.c, p.base_unit_cost, 0)) AS stock_value,
          COALESCE(inv_sh.q, 0) AS investor_qty,
          COALESCE(NULLIF(lots.v, 0) / NULLIF(lots.q, 0), ll.unit_cost, sc.c, p.base_unit_cost) AS unit_cost,
          p.current_selling_price AS selling_price, COALESCE(NULLIF(p.conversion_factor, 0), 1) AS sell_conv,
          p.reorder_point::numeric AS reorder_point, ls.d AS last_sale, lots.last_rcv AS last_received,
          lt.days AS lead_days, COALESCE(lt.n, 0) AS lead_samples, lt.src AS lead_source
        FROM products p
        LEFT JOIN product_categories pc ON pc.id = p.category_id
        LEFT JOIN units_of_measure u ON u.id = p.base_uom_id
        LEFT JOIN inv ON inv.product_id = p.id
        LEFT JOIN lots ON lots.product_id = p.id
        LEFT JOIN inv_sh ON inv_sh.product_id = p.id
        LEFT JOIN ls ON ls.product_id = p.id
        LEFT JOIN lt ON lt.product_id = p.id
        LEFT JOIN last_lot ll ON ll.product_id = p.id
        LEFT JOIN sales_cost sc ON sc.product_id = p.id
        WHERE p.is_active OR COALESCE(inv.q, 0) <> 0) x),

    'lead_times', (SELECT COALESCE(jsonb_agg(x), '[]') FROM (
        SELECT po.id AS po_id, po.po_number::text AS po_number, COALESCE(s.name, '—')::text AS supplier,
          po.po_date, po.expected_delivery_date AS expected, po.actual_delivery_date AS actual,
          (po.actual_delivery_date - po.po_date) AS lead_days,
          CASE WHEN po.expected_delivery_date IS NULL THEN NULL ELSE po.actual_delivery_date - po.expected_delivery_date END AS late_days,
          po.total_amount AS total, s.lead_time_days AS supplier_lead_days
        FROM purchase_orders po LEFT JOIN suppliers s ON s.id = po.supplier_id
        WHERE po.is_deleted = false AND po.status IN ('received', 'partially_received')
          AND po.actual_delivery_date IS NOT NULL AND po.po_date BETWEEN GREATEST(p_hist_from, p_to - 365) AND p_to
          AND (p_branch IS NULL OR po.branch_id = p_branch)) x),

    'adjustments', (SELECT COALESCE(jsonb_agg(x), '[]') FROM (
        SELECT date_trunc('month', week + 3)::date AS month, product_id,
          SUM(qty_lost) AS qty_lost, SUM(qty_found) AS qty_found, SUM(value_lost) AS value_lost,
          SUM(value_lost * lost_loss / NULLIF(qty_lost, 0)) AS value_loss,
          SUM(value_lost * lost_count / NULLIF(qty_lost, 0)) AS value_count,
          SUM(value_lost * lost_fix / NULLIF(qty_lost, 0)) AS value_fix
        FROM insights_r_stock_week
        WHERE (qty_lost > 0 OR qty_found > 0) AND week BETWEEN date_trunc('week', p_hist_from)::date AND p_to
          AND (p_branch IS NULL OR branch_id = p_branch)
        GROUP BY 1, 2) x),

    'payment_mix', (SELECT COALESCE(jsonb_agg(x), '[]') FROM (
        SELECT p.payment_method::text AS method, SUM(p.amount) AS amount, COUNT(*) AS cnt
        FROM transaction_payments p JOIN transactions t ON t.id = p.transaction_id
        WHERE p.payment_date >= (p_range_from::timestamp AT TIME ZONE 'Asia/Manila')
          AND p.payment_date < ((p_range_to + 1)::timestamp AT TIME ZONE 'Asia/Manila')
          AND t.is_deleted = false AND t.transaction_type = 'sale'
          AND (p_branch IS NULL OR t.branch_id = p_branch)
        GROUP BY 1) x),

    'deliveries', (SELECT COALESCE(jsonb_agg(x), '[]') FROM (
        SELECT COALESCE(NULLIF(split_part(t.delivery_geocoded_address, ',', 1), ''), NULLIF(t.delivery_address, ''), 'Unknown')::text AS place,
          t.delivery_distance_km::numeric AS distance_km, t.total_amount AS revenue, COALESCE(t.delivery_fee, 0) AS delivery_fee
        FROM transactions t
        WHERE t.transaction_date >= (p_range_from::timestamp AT TIME ZONE 'Asia/Manila')
          AND t.transaction_date < ((p_range_to + 1)::timestamp AT TIME ZONE 'Asia/Manila')
          AND t.is_deleted = false AND t.transaction_type = 'sale' AND t.delivery_type = 'delivery'
          AND (p_branch IS NULL OR t.branch_id = p_branch)) x),

    'pairs', (SELECT COALESCE(jsonb_agg(x), '[]') FROM (
        WITH l AS (
          SELECT DISTINCT tl.transaction_id, tl.product_id
          FROM transactions t JOIN transaction_lines tl ON tl.transaction_id = t.id
          WHERE t.transaction_date >= (v_cap::timestamp AT TIME ZONE 'Asia/Manila')
            AND t.transaction_date < ((p_range_to + 1)::timestamp AT TIME ZONE 'Asia/Manila')
            AND t.is_deleted = false AND t.transaction_type = 'sale'
            AND (p_branch IS NULL OR t.branch_id = p_branch)
        )
        SELECT a.product_id AS product_a, b.product_id AS product_b, COUNT(*) AS together
        FROM l a JOIN l b ON a.transaction_id = b.transaction_id AND a.product_id < b.product_id
        GROUP BY 1, 2 HAVING COUNT(*) >= 3 ORDER BY 3 DESC LIMIT 60) x),

    'quotations', (SELECT COALESCE(jsonb_agg(x), '[]') FROM (
        SELECT date_trunc('month', c.canvas_date AT TIME ZONE 'Asia/Manila')::date AS month,
          COUNT(*) AS quotes, SUM(c.total_amount) AS quoted_amount,
          COUNT(*) FILTER (WHERE x.amt IS NOT NULL) AS converted, COALESCE(SUM(x.amt), 0) AS converted_amount
        FROM canvases c
        LEFT JOIN LATERAL (
          SELECT SUM(t.total_amount) AS amt FROM transactions t
          WHERE t.canvas_id = c.id AND t.is_deleted = false AND t.transaction_type = 'sale'
        ) x ON true
        WHERE c.is_deleted = false
          AND c.canvas_date >= (p_hist_from::timestamp AT TIME ZONE 'Asia/Manila')
          AND (p_branch IS NULL OR c.branch_id = p_branch)
        GROUP BY 1) x),

    -- Expenses and purchases are small tables: daily rows over the history.
    'expenses', (SELECT COALESCE(jsonb_agg(x), '[]') FROM (
        SELECT (e.expense_date AT TIME ZONE 'Asia/Manila')::date AS ph_date,
          COALESCE(ec.name, 'Uncategorized')::text AS category_name, SUM(e.amount) AS total_amount
        FROM expenses e LEFT JOIN expense_categories ec ON ec.id = e.category_id
        WHERE e.is_deleted = false
          AND e.expense_date >= (p_hist_from::timestamp AT TIME ZONE 'Asia/Manila')
          AND e.expense_date < ((p_to + 1)::timestamp AT TIME ZONE 'Asia/Manila')
          AND (p_branch IS NULL OR e.branch_id = p_branch)
        GROUP BY 1, 2) x),

    'purchases', (SELECT COALESCE(jsonb_agg(x), '[]') FROM (
        SELECT d AS ph_date, SUM(amt) AS total_purchases FROM (
          SELECT COALESCE(po.actual_delivery_date, po.po_date) AS d,
            COALESCE((SELECT SUM(pol.quantity_received * pol.unit_cost) FROM purchase_order_lines pol WHERE pol.po_id = po.id), 0)
              + CASE WHEN po.status = 'received' THEN COALESCE(po.delivery_charge, 0) ELSE 0 END AS amt
          FROM purchase_orders po
          WHERE po.is_deleted = false AND po.status IN ('received', 'partially_received')
            AND COALESCE(po.actual_delivery_date, po.po_date) BETWEEN p_hist_from AND p_to
            AND (p_branch IS NULL OR po.branch_id = p_branch)
        ) y GROUP BY 1) x),

    'ap_open', (SELECT jsonb_build_object(
        'open_ap', COALESCE(SUM(lp.total_amount - lp.paid_amount), 0),
        'due_30', COALESCE(SUM(lp.total_amount - lp.paid_amount) FILTER (WHERE lp.due_date <= p_to + 30), 0))
      FROM liability_payables lp
      WHERE lp.is_deleted = false AND lp.total_amount > lp.paid_amount AND (p_branch IS NULL OR lp.branch_id = p_branch))
  ) INTO r;
  RETURN r;
END;
$$;
