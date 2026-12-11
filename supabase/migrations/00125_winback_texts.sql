-- ─────────────────────────────────────────────────────────────────────────────
-- Migration 00125: texting past customers (win-back)
--
-- Marketing → Text customers picks a group of past customers (regulars,
-- contractors who are overdue for their usual order, lapsed, new buyers,
-- seasonal roofing buyers), writes a short personal Taglish text, and sends
-- it from the store phone, a few at a time. Everyone gets "Reply STOP";
-- STOP replies are honoured automatically (migration 00122).
--
-- contact_log: every text sent (or skipped/failed) — so nobody is texted
--   twice in two weeks, and results can be checked later.
-- winback_candidates(): one row per customer with a mobile number: how
--   often they buy, when they last bought, what they buy, and whether they
--   may be texted. Segments are picked from these in the app.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS contact_log (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid REFERENCES customers(id) ON DELETE SET NULL,
  phone       text NOT NULL,
  channel     text NOT NULL DEFAULT 'sms' CHECK (channel IN ('sms','call','messenger')),
  segment     text,
  message     text NOT NULL,
  status      text NOT NULL CHECK (status IN ('sent','failed','manual')),
  error       text,
  sent_by     uuid,
  sent_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_contact_log_phone ON contact_log(phone, sent_at DESC);
CREATE INDEX IF NOT EXISTS idx_contact_log_sent ON contact_log(sent_at DESC);

ALTER TABLE contact_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS staff_contact_log ON contact_log;
CREATE POLICY staff_contact_log ON contact_log TO authenticated USING (true) WITH CHECK (true);

CREATE OR REPLACE FUNCTION winback_candidates()
RETURNS TABLE (
  customer_id     uuid,
  name            text,
  phone           text,
  orders          integer,
  revenue         numeric,
  first_at        timestamptz,
  last_at         timestamptz,
  usual_gap_days  numeric,
  days_since      integer,
  outstanding     numeric,
  can_text        boolean,
  last_texted_at  timestamptz,
  categories      text[]
)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH c AS (
    SELECT cu.id, cu.name::text AS name, normalize_ph_phone(cu.phone) AS phone, cu.outstanding_balance, cu.sms_opt_out, cu.last_texted_at
      FROM customers cu
     WHERE coalesce(cu.is_active, true)
       AND NOT coalesce(cu.is_internal, false)
       AND cu.customer_type::text <> 'government'
       AND normalize_ph_phone(cu.phone) ~ '^09\d{9}$'
       AND cu.name !~* '^\s*walk[\s-]*in'
  ),
  sales AS (
    SELECT t.customer_id, t.transaction_date, t.total_amount
      FROM transactions t JOIN c ON c.id = t.customer_id
     WHERE NOT t.is_deleted AND t.transaction_type = 'sale'
  ),
  days AS (
    SELECT customer_id, d, d - lag(d) OVER (PARTITION BY customer_id ORDER BY d) AS gap
      FROM (SELECT DISTINCT customer_id, (transaction_date AT TIME ZONE 'Asia/Manila')::date AS d FROM sales) x
  ),
  gaps AS (
    SELECT customer_id, percentile_cont(0.5) WITHIN GROUP (ORDER BY gap) AS usual_gap
      FROM days WHERE gap IS NOT NULL GROUP BY customer_id
  ),
  agg AS (
    SELECT customer_id, count(*)::int AS orders, sum(total_amount) AS revenue,
           min(transaction_date) AS first_at, max(transaction_date) AS last_at
      FROM sales GROUP BY customer_id
  ),
  cats AS (
    SELECT customer_id, array_agg(cat ORDER BY rev DESC) FILTER (WHERE rn <= 5) AS categories
      FROM (
        SELECT t.customer_id, pc.name::text AS cat, sum(l.line_total) AS rev,
               row_number() OVER (PARTITION BY t.customer_id ORDER BY sum(l.line_total) DESC) AS rn
          FROM transactions t
          JOIN c ON c.id = t.customer_id
          JOIN transaction_lines l ON l.transaction_id = t.id
          JOIN products p ON p.id = l.product_id
          JOIN product_categories pc ON pc.id = p.category_id
         WHERE NOT t.is_deleted AND t.transaction_type = 'sale'
         GROUP BY t.customer_id, pc.name
      ) z
     GROUP BY customer_id
  ),
  last_text AS (
    SELECT phone, max(sent_at) AS at FROM contact_log WHERE status IN ('sent','manual') GROUP BY phone
  )
  SELECT c.id, c.name, c.phone, a.orders, a.revenue, a.first_at, a.last_at,
         round(g.usual_gap::numeric, 1),
         (current_date - (a.last_at AT TIME ZONE 'Asia/Manila')::date)::int,
         c.outstanding_balance,
         NOT c.sms_opt_out AND NOT EXISTS (SELECT 1 FROM sms_opt_outs o WHERE o.number = c.phone),
         greatest(c.last_texted_at, lt.at),
         coalesce(k.categories, '{}')
    FROM c
    JOIN agg a ON a.customer_id = c.id
    LEFT JOIN gaps g ON g.customer_id = c.id
    LEFT JOIN cats k ON k.customer_id = c.id
    LEFT JOIN last_text lt ON lt.phone = c.phone
$$;
GRANT EXECUTE ON FUNCTION winback_candidates() TO authenticated;
