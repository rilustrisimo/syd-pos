-- Correct the unit cost of a PO line after it was received (typo fixes).
--
-- Receiving copies the cost into several places, so a wrong cost spreads:
--   purchase_order_lines.unit_cost / purchase_orders.total_amount
--   inventory_lots.unit_cost (and investor shares, consumptions, write-offs,
--     return restores that snapshot it)
--   products.latest_cogs / base_unit_cost (if this PO is still the latest cost)
--   transaction_lines.cogs_per_unit of sales made while the wrong cost was the
--     product's latest cost (the POS copies latest_cogs into each sale line)
-- This function fixes all of them in one go. With a delivery charge, changing
-- one line moves the charge's share on every line, so every line is re-costed.
-- Admin only. A note is added to the PO.

CREATE OR REPLACE FUNCTION public.correct_po_line_cost(
  p_po_line_id    uuid,
  p_new_unit_cost numeric,
  p_reason        text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_po        purchase_orders%ROWTYPE;
  v_target    purchase_order_lines%ROWTYPE;
  v_dc        numeric;
  v_old_merch numeric;
  v_new_merch numeric;
  v_line      record;
  v_old_eff   numeric;
  v_new_eff   numeric;
  v_ratio     numeric;
  v_lot       record;
  v_next_lot  timestamptz;
  v_sales     int := 0;
  v_n         int;
  v_lots      int := 0;
  v_name      text;
BEGIN
  PERFORM lots_private.assert_admin();

  IF p_new_unit_cost IS NULL OR p_new_unit_cost <= 0 THEN
    RAISE EXCEPTION 'New cost must be more than zero' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  SELECT * INTO v_target FROM purchase_order_lines WHERE id = p_po_line_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'PO line not found' USING ERRCODE = 'no_data_found';
  END IF;
  IF v_target.unit_cost = p_new_unit_cost THEN
    RAISE EXCEPTION 'Nothing changed' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF COALESCE(v_target.unit_cost, 0) <= 0 THEN
    RAISE EXCEPTION 'This line had no cost; it can''t be scaled. Fix it with a stock adjustment instead.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  SELECT * INTO v_po FROM purchase_orders WHERE id = v_target.po_id AND is_deleted = false FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Purchase order not found' USING ERRCODE = 'no_data_found';
  END IF;
  v_dc := COALESCE(v_po.delivery_charge, 0);

  SELECT COALESCE(SUM(quantity_ordered * unit_cost), 0) INTO v_old_merch
  FROM purchase_order_lines WHERE po_id = v_po.id;

  -- Old landed cost per line, before the change
  DROP TABLE IF EXISTS _old_eff;
  CREATE TEMP TABLE _old_eff ON COMMIT DROP AS
  SELECT id, product_id, variant_id,
         CASE WHEN v_old_merch > 0 AND v_dc > 0
              THEN unit_cost * (1 + v_dc / v_old_merch) ELSE unit_cost END AS eff
  FROM purchase_order_lines WHERE po_id = v_po.id;

  UPDATE purchase_order_lines SET unit_cost = p_new_unit_cost, updated_at = now()
  WHERE id = p_po_line_id;

  SELECT COALESCE(SUM(quantity_ordered * unit_cost), 0) INTO v_new_merch
  FROM purchase_order_lines WHERE po_id = v_po.id;

  FOR v_line IN
    SELECT l.id, l.product_id, l.variant_id, l.unit_cost, o.eff AS old_eff
    FROM purchase_order_lines l JOIN _old_eff o ON o.id = l.id
    WHERE l.po_id = v_po.id
  LOOP
    v_old_eff := v_line.old_eff;
    v_new_eff := CASE WHEN v_new_merch > 0 AND v_dc > 0
                      THEN v_line.unit_cost * (1 + v_dc / v_new_merch) ELSE v_line.unit_cost END;
    CONTINUE WHEN v_old_eff IS NULL OR v_old_eff <= 0 OR round(v_old_eff, 4) = round(v_new_eff, 4);
    v_ratio := v_new_eff / v_old_eff;

    -- Lots from this line, and everything that snapshotted their cost
    FOR v_lot IN
      SELECT id, branch_id, created_at FROM inventory_lots WHERE po_line_id = v_line.id FOR UPDATE
    LOOP
      UPDATE inventory_lots         SET unit_cost = unit_cost * v_ratio WHERE id = v_lot.id;
      UPDATE investment_lot_shares  SET unit_cost = unit_cost * v_ratio WHERE lot_id = v_lot.id;
      UPDATE lot_consumptions       SET unit_cost = unit_cost * v_ratio WHERE lot_id = v_lot.id;
      UPDATE lot_writeoffs          SET unit_cost = unit_cost * v_ratio WHERE lot_id = v_lot.id;
      UPDATE lot_return_restores    SET unit_cost = unit_cost * v_ratio WHERE lot_id = v_lot.id;
      v_lots := v_lots + 1;

      -- Sales made while this receipt set the product's latest cost: from the
      -- receipt until the next PO receipt of the same product (any branch,
      -- since latest_cogs is per product).
      SELECT min(created_at) INTO v_next_lot
      FROM inventory_lots
      WHERE product_id = v_line.product_id AND source = 'po'
        AND created_at > v_lot.created_at
        AND (po_line_id IS DISTINCT FROM v_line.id);

      UPDATE transaction_lines tl
      SET cogs_per_unit = round(tl.cogs_per_unit * v_ratio, 4)
      FROM transactions t
      WHERE t.id = tl.transaction_id
        AND tl.product_id = v_line.product_id
        AND tl.variant_id IS NOT DISTINCT FROM v_line.variant_id
        AND tl.cogs_per_unit > 0
        AND t.created_at >= v_lot.created_at
        AND (v_next_lot IS NULL OR t.created_at < v_next_lot);
      GET DIAGNOSTICS v_n = ROW_COUNT;
      v_sales := v_sales + v_n;
    END LOOP;

    -- Product's latest cost, only if this PO is still what set it
    UPDATE products p
    SET latest_cogs    = v_new_eff,
        base_unit_cost = round(v_new_eff * COALESCE(NULLIF(p.conversion_factor, 0), 1), 4),
        updated_at     = now()
    WHERE p.id = v_line.product_id
      AND round(p.latest_cogs, 2) = round(v_old_eff, 2);
  END LOOP;

  SELECT name INTO v_name FROM products WHERE id = v_target.product_id;

  UPDATE purchase_orders
  SET total_amount = v_new_merch + v_dc,
      notes = concat_ws(E'\n', NULLIF(notes, ''),
        format('[%s] Cost of %s corrected from %s to %s%s',
               to_char(now() AT TIME ZONE 'Asia/Manila', 'Mon DD, YYYY HH12:MI AM'),
               v_name, v_target.unit_cost, p_new_unit_cost,
               CASE WHEN NULLIF(trim(p_reason), '') IS NULL THEN '' ELSE ': ' || trim(p_reason) END)),
      updated_at = now()
  WHERE id = v_po.id;

  RETURN jsonb_build_object(
    'po_total',      v_new_merch + v_dc,
    'lots_updated',  v_lots,
    'sales_updated', v_sales
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.correct_po_line_cost(uuid, numeric, text) TO authenticated;
