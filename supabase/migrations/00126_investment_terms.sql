-- ─────────────────────────────────────────────────────────────────────────────
-- Migration 00126: change an investment's profit % and reinvest setting
--
-- Until now the % and "reinvest profit" were fixed once an investment was
-- created, because every figure is computed live from them: editing them
-- would have re-priced every past sale and moved past profit between
-- "owed to investor" and "available".
--
-- Now an investment has dated terms (investment_terms). A change takes
-- effect from a date; each sale uses the terms in force on its SALE DATE.
-- Sales before the change keep the old % and the old reinvest/payout
-- treatment, so past statements don't change.
--
--   profit under payout terms   → owed to the investor (until paid out)
--   profit under reinvest terms → added to the amount available to tag
--   a payout comes out of "owed" or "available": new payouts record which
--   (investment_ledger.payout_from); older ones follow the terms in force
--   on their date — exactly how they were counted before.
--
-- Safety: the whole migration runs in one transaction. It snapshots every
-- investment's figures first and compares them after the new functions
-- are in place; if ANY figure differs by a centavo, it aborts and nothing
-- changes. (No terms have changed yet, so the numbers must be identical.)
--
-- investments.profit_share_pct / reinvest_profit stay as the CURRENT terms
-- (shown in lists), kept in sync by change_investment_terms().
-- ─────────────────────────────────────────────────────────────────────────────

BEGIN;

-- Figures as computed by the current (00108) functions, to compare at the end.
CREATE TEMP TABLE _figures_before ON COMMIT DROP AS
  SELECT * FROM lots_private.investment_figures(NULL);

-- Where a payout came from (NULL on older rows = by the terms on its date).
ALTER TABLE investment_ledger ADD COLUMN IF NOT EXISTS payout_from text
  CHECK (payout_from IS NULL OR payout_from IN ('owed', 'available'));

CREATE TABLE IF NOT EXISTS investment_terms (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  investment_id    uuid NOT NULL REFERENCES investments(id) ON DELETE CASCADE,
  -- '-infinity' = from the start (the terms the investment was created with).
  effective_from   timestamptz NOT NULL,
  profit_share_pct numeric(5, 2) NOT NULL CHECK (profit_share_pct >= 0 AND profit_share_pct <= 100),
  reinvest_profit  boolean NOT NULL,
  notes            text,
  created_by       uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (investment_id, effective_from)
);
ALTER TABLE investment_terms ENABLE ROW LEVEL SECURITY;
-- Read by admins only (writes go through change_investment_terms).
DROP POLICY IF EXISTS admin_read_investment_terms ON investment_terms;
CREATE POLICY admin_read_investment_terms ON investment_terms FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM users u WHERE u.id = auth.uid() AND u.role = 'admin'));

-- Every existing investment: its current terms, from the start.
INSERT INTO investment_terms (investment_id, effective_from, profit_share_pct, reinvest_profit, notes)
SELECT id, '-infinity', profit_share_pct, reinvest_profit, 'Original terms'
  FROM investments
ON CONFLICT (investment_id, effective_from) DO NOTHING;

-- New investments get their starting terms automatically.
CREATE OR REPLACE FUNCTION lots_private.investment_initial_terms() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO investment_terms (investment_id, effective_from, profit_share_pct, reinvest_profit, notes, created_by)
  VALUES (NEW.id, '-infinity', NEW.profit_share_pct, NEW.reinvest_profit, 'Original terms', NEW.created_by)
  ON CONFLICT (investment_id, effective_from) DO NOTHING;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_investment_initial_terms ON investments;
CREATE TRIGGER trg_investment_initial_terms AFTER INSERT ON investments
  FOR EACH ROW EXECUTE FUNCTION lots_private.investment_initial_terms();

-- Each sale row with the terms in force on its sale date.
CREATE OR REPLACE FUNCTION lots_private.investment_sale_rows_with_terms(p_investment uuid)
RETURNS TABLE (
  investment_id uuid, consumption_id uuid, transaction_id uuid, transaction_number text,
  transaction_date timestamptz, product_id uuid, lot_share_id uuid, qty_sold numeric,
  unit_cost numeric, unit_revenue numeric, paid_ratio numeric,
  profit_share_pct numeric, reinvest_profit boolean
) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT r.*, coalesce(tm.profit_share_pct, i.profit_share_pct), coalesce(tm.reinvest_profit, i.reinvest_profit)
    FROM lots_private.investment_sale_rows(p_investment) r
    JOIN investments i ON i.id = r.investment_id
    LEFT JOIN LATERAL (
      SELECT t.profit_share_pct, t.reinvest_profit FROM investment_terms t
       WHERE t.investment_id = r.investment_id AND t.effective_from <= r.transaction_date
       ORDER BY t.effective_from DESC LIMIT 1
    ) tm ON true
$$;

-- Same outputs as before (00108); profit now follows the dated terms.
CREATE OR REPLACE FUNCTION lots_private.investment_figures(p_investment uuid)
RETURNS TABLE (
  investment_id      uuid,
  capital_in         numeric,
  withdrawals        numeric,
  payouts            numeric,
  units_tagged       numeric,
  tagged_cost        numeric,
  units_in_stock     numeric,
  stock_value        numeric,
  units_sold         numeric,
  revenue_collected  numeric,
  capital_returned   numeric,
  profit_earned      numeric,
  buybacks           numeric,
  available          numeric,
  owed_to_investor   numeric
) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH inv AS (
    SELECT * FROM investments WHERE p_investment IS NULL OR id = p_investment
  ),
  led AS (
    SELECT l.investment_id,
      COALESCE(SUM(l.amount) FILTER (WHERE l.entry_type IN ('capital', 'top_up')), 0) AS cap,
      COALESCE(SUM(l.amount) FILTER (WHERE l.entry_type = 'withdrawal'), 0)          AS wd,
      COALESCE(SUM(l.amount) FILTER (WHERE l.entry_type = 'payout'), 0)              AS po,
      -- Payouts out of profit owed vs out of available (by the terms on their date when not recorded).
      COALESCE(SUM(l.amount) FILTER (WHERE l.entry_type = 'payout'
        AND COALESCE(l.payout_from, CASE WHEN tm.reinvest_profit THEN 'available' ELSE 'owed' END) = 'owed'), 0)      AS po_owed,
      COALESCE(SUM(l.amount) FILTER (WHERE l.entry_type = 'payout'
        AND COALESCE(l.payout_from, CASE WHEN tm.reinvest_profit THEN 'available' ELSE 'owed' END) = 'available'), 0) AS po_available
    FROM investment_ledger l
    JOIN inv ON inv.id = l.investment_id
    LEFT JOIN LATERAL (
      -- Terms in force at the end of the payout's (Manila) date.
      SELECT t.reinvest_profit FROM investment_terms t
       WHERE t.investment_id = l.investment_id
         AND t.effective_from < ((l.entry_date + 1)::timestamp AT TIME ZONE 'Asia/Manila')
       ORDER BY t.effective_from DESC LIMIT 1
    ) tm ON true
    GROUP BY l.investment_id
  ),
  sh AS (
    SELECT s.investment_id,
      SUM(s.qty_tagged)                  AS units_tagged,
      SUM(s.qty_tagged * s.unit_cost)    AS tagged_cost,
      SUM(s.qty_remaining)               AS in_stock,
      SUM(s.qty_remaining * s.unit_cost) AS stock_value
    FROM investment_lot_shares s JOIN inv ON inv.id = s.investment_id
    GROUP BY s.investment_id
  ),
  sales AS (
    SELECT r.investment_id,
      SUM(r.qty_sold)                                             AS units_sold,
      SUM(r.qty_sold * r.unit_revenue * r.paid_ratio)             AS revenue_collected,
      SUM(r.qty_sold * r.unit_cost * r.paid_ratio)                AS capital_returned,
      COALESCE(SUM(r.qty_sold * (r.unit_revenue - r.unit_cost) * r.paid_ratio * r.profit_share_pct / 100)
               FILTER (WHERE NOT r.reinvest_profit), 0)          AS profit_held,
      COALESCE(SUM(r.qty_sold * (r.unit_revenue - r.unit_cost) * r.paid_ratio * r.profit_share_pct / 100)
               FILTER (WHERE r.reinvest_profit), 0)              AS profit_reinvested
    FROM lots_private.investment_sale_rows_with_terms(p_investment) r
    JOIN inv ON inv.id = r.investment_id
    GROUP BY r.investment_id
  ),
  buy AS (
    SELECT x.investment_id, SUM(x.amt) AS amt FROM (
      SELECT s.investment_id, w.qty_base * w.unit_cost AS amt
      FROM lot_writeoffs w JOIN investment_lot_shares s ON s.id = w.lot_share_id
      UNION ALL
      SELECT s.investment_id, r.qty_base * r.unit_cost
      FROM lot_return_restores r JOIN investment_lot_shares s ON s.id = r.lot_share_id
      WHERE r.restocked = false AND r.reversed_at IS NULL
    ) x JOIN inv ON inv.id = x.investment_id
    GROUP BY x.investment_id
  ),
  pay AS (
    SELECT inv.id AS investment_id, COALESCE(led.po_owed, 0) AS from_owed, COALESCE(led.po_available, 0) AS from_available
    FROM inv LEFT JOIN led ON led.investment_id = inv.id
  )
  SELECT
    inv.id,
    COALESCE(led.cap, 0),
    COALESCE(led.wd, 0),
    COALESCE(led.po, 0),
    COALESCE(sh.units_tagged, 0),
    ROUND(COALESCE(sh.tagged_cost, 0), 2),
    COALESCE(sh.in_stock, 0),
    ROUND(COALESCE(sh.stock_value, 0), 2),
    COALESCE(sales.units_sold, 0),
    ROUND(COALESCE(sales.revenue_collected, 0), 2),
    ROUND(COALESCE(sales.capital_returned, 0), 2),
    ROUND(COALESCE(sales.profit_held, 0) + COALESCE(sales.profit_reinvested, 0), 2),
    ROUND(COALESCE(buy.amt, 0), 2),
    ROUND(
      COALESCE(led.cap, 0) - COALESCE(led.wd, 0)
      - COALESCE(sh.tagged_cost, 0)
      + COALESCE(sales.capital_returned, 0)
      + COALESCE(buy.amt, 0)
      + COALESCE(sales.profit_reinvested, 0)
      - pay.from_available
    , 2),
    ROUND(COALESCE(sales.profit_held, 0) - pay.from_owed, 2)
  FROM inv
  JOIN pay        ON pay.investment_id   = inv.id
  LEFT JOIN led   ON led.investment_id   = inv.id
  LEFT JOIN sh    ON sh.investment_id    = inv.id
  LEFT JOIN sales ON sales.investment_id = inv.id
  LEFT JOIN buy   ON buy.investment_id   = inv.id;
$$;

-- Sales list: the investor's share uses the % in force on each sale date.
CREATE OR REPLACE FUNCTION public.get_investment_sales(p_investment_id uuid)
RETURNS TABLE (
  consumption_id uuid, transaction_id uuid, transaction_number text, transaction_date timestamptz,
  product_id uuid, product_name text, lot_share_id uuid, qty_sold numeric, unit_cost numeric,
  unit_revenue numeric, paid_ratio numeric, investor_share numeric
) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
BEGIN
  PERFORM lots_private.assert_admin();
  RETURN QUERY
    SELECT r.consumption_id, r.transaction_id, r.transaction_number, r.transaction_date,
           r.product_id, p.name::text, r.lot_share_id, r.qty_sold, r.unit_cost, r.unit_revenue, r.paid_ratio,
           ROUND(r.qty_sold * (r.unit_cost + (r.unit_revenue - r.unit_cost) * r.profit_share_pct / 100)
                 * r.paid_ratio, 2)
    FROM lots_private.investment_sale_rows_with_terms(p_investment_id) r
    JOIN products p ON p.id = r.product_id
    WHERE r.qty_sold > 0
    ORDER BY r.transaction_date DESC;
END;
$$;

-- P&L: total investor profit share on sales in the range, at each sale's %.
CREATE OR REPLACE FUNCTION public.get_investor_profit_share(p_date_from date, p_date_to date)
RETURNS numeric LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v numeric;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role IN ('admin', 'manager', 'accountant')) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT COALESCE(SUM(r.qty_sold * (r.unit_revenue - r.unit_cost) * r.paid_ratio * r.profit_share_pct / 100), 0)
  INTO v
  FROM lots_private.investment_sale_rows_with_terms(NULL) r
  WHERE (r.transaction_date AT TIME ZONE 'Asia/Manila')::date BETWEEN p_date_from AND p_date_to;
  RETURN ROUND(v, 2);
END;
$$;

-- Admin: new % and/or reinvest setting from a date (default now).
-- The date can't be in the future, nor before the last change (history is
-- only added to, never rewritten in the middle).
CREATE OR REPLACE FUNCTION public.change_investment_terms(
  p_investment_id  uuid,
  p_profit_share_pct numeric,
  p_reinvest_profit  boolean,
  p_effective_from   timestamptz DEFAULT now(),
  p_notes            text DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_inv  investments%ROWTYPE;
  v_last timestamptz;
  v_from timestamptz := coalesce(p_effective_from, now());
  v_id   uuid;
BEGIN
  PERFORM lots_private.assert_admin();
  SELECT * INTO v_inv FROM investments WHERE id = p_investment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Investment not found' USING ERRCODE = 'no_data_found'; END IF;
  IF p_profit_share_pct IS NULL OR p_profit_share_pct < 0 OR p_profit_share_pct > 100 THEN
    RAISE EXCEPTION 'Profit share must be between 0 and 100%%' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF v_from > now() + interval '1 minute' THEN
    RAISE EXCEPTION 'The change can''t start in the future' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  SELECT max(effective_from) INTO v_last FROM investment_terms WHERE investment_id = p_investment_id;
  IF v_last IS NOT NULL AND v_from <= v_last THEN
    RAISE EXCEPTION 'The change must start after the last change (%)', to_char(v_last AT TIME ZONE 'Asia/Manila', 'Mon DD, YYYY HH12:MI AM')
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF p_profit_share_pct = v_inv.profit_share_pct AND p_reinvest_profit = v_inv.reinvest_profit THEN
    RAISE EXCEPTION 'Nothing changed' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  INSERT INTO investment_terms (investment_id, effective_from, profit_share_pct, reinvest_profit, notes, created_by)
  VALUES (p_investment_id, v_from, round(p_profit_share_pct, 2), p_reinvest_profit, nullif(trim(p_notes), ''), auth.uid())
  RETURNING id INTO v_id;

  UPDATE investments
     SET profit_share_pct = round(p_profit_share_pct, 2), reinvest_profit = p_reinvest_profit, updated_at = now()
   WHERE id = p_investment_id;
  RETURN v_id;
END;
$$;

GRANT EXECUTE ON FUNCTION lots_private.investment_sale_rows_with_terms(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.change_investment_terms(uuid, numeric, boolean, timestamptz, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_investment_sales(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_investor_profit_share(date, date) TO authenticated;

-- ── Self-check: nothing may have moved ──────────────────────────────────
DO $$
DECLARE v_diff int; v_example text;
BEGIN
  SELECT count(*), min(coalesce(a.investment_id, b.investment_id)::text)
    INTO v_diff, v_example
    FROM _figures_before b
    FULL JOIN lots_private.investment_figures(NULL) a ON a.investment_id = b.investment_id
   WHERE a.investment_id IS NULL OR b.investment_id IS NULL
      OR (a.capital_in, a.withdrawals, a.payouts, a.units_tagged, a.tagged_cost, a.units_in_stock, a.stock_value,
          a.units_sold, a.revenue_collected, a.capital_returned, a.profit_earned, a.buybacks, a.available, a.owed_to_investor)
         IS DISTINCT FROM
         (b.capital_in, b.withdrawals, b.payouts, b.units_tagged, b.tagged_cost, b.units_in_stock, b.stock_value,
          b.units_sold, b.revenue_collected, b.capital_returned, b.profit_earned, b.buybacks, b.available, b.owed_to_investor);
  IF v_diff > 0 THEN
    RAISE EXCEPTION 'Investment figures changed for % investment(s) (e.g. %) — migration cancelled, nothing was changed.', v_diff, v_example;
  END IF;
  RAISE NOTICE 'Investment figures check: all % investment(s) unchanged.', (SELECT count(*) FROM _figures_before);
END $$;

COMMIT;
