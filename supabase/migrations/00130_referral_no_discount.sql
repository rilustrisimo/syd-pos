-- Referral program rule (owner, 2027-01-02): a sale gets EITHER a discount
-- OR a referrer commission, never both.
--   - A sale with a discount (order discount amount / percent, or any item
--     discount) can't be tagged to a referrer.
--   - A tagged sale can't be given a discount (remove the referrer first).
-- The app already clears the referrer when a discount is applied; these
-- triggers are the safety net. Existing rows are NOT changed: payments and
-- other updates on old sales keep working. The last query lists old sales
-- that break the rule so the owner can review them.

CREATE OR REPLACE FUNCTION public.sale_has_discount(p_transaction_id uuid, p_amount numeric, p_percentage numeric)
RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT COALESCE(p_amount, 0) > 0.004
      OR COALESCE(p_percentage, 0) > 0
      OR EXISTS (SELECT 1 FROM transaction_lines l WHERE l.transaction_id = p_transaction_id AND COALESCE(l.discount_amount, 0) > 0.004)
$$;

-- Sale header: tagging a discounted sale, or discounting a tagged sale.
CREATE OR REPLACE FUNCTION public.referral_no_discount_txn() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.referrer_id IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE'
     AND NEW.referrer_id IS NOT DISTINCT FROM OLD.referrer_id
     AND NEW.discount_amount IS NOT DISTINCT FROM OLD.discount_amount
     AND NEW.discount_percentage IS NOT DISTINCT FROM OLD.discount_percentage THEN
    RETURN NEW;  -- nothing relevant changed (e.g. a payment on an old sale)
  END IF;
  IF public.sale_has_discount(NEW.id, NEW.discount_amount, NEW.discount_percentage) THEN
    RAISE EXCEPTION 'A sale can have a discount OR a referrer, not both. Remove the discount to tag a referrer.'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_referral_no_discount_txn ON transactions;
CREATE TRIGGER trg_referral_no_discount_txn
  BEFORE INSERT OR UPDATE OF referrer_id, discount_amount, discount_percentage ON transactions
  FOR EACH ROW EXECUTE FUNCTION public.referral_no_discount_txn();

-- Sale items: adding an item discount to a tagged sale.
CREATE OR REPLACE FUNCTION public.referral_no_discount_line() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF COALESCE(NEW.discount_amount, 0) <= 0.004 THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND NEW.discount_amount IS NOT DISTINCT FROM OLD.discount_amount THEN RETURN NEW; END IF;
  IF EXISTS (SELECT 1 FROM transactions t WHERE t.id = NEW.transaction_id AND t.referrer_id IS NOT NULL) THEN
    RAISE EXCEPTION 'This sale is tagged to a referrer, so it can''t have a discount. Remove the referrer first.'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_referral_no_discount_line ON transaction_lines;
CREATE TRIGGER trg_referral_no_discount_line
  BEFORE INSERT OR UPDATE OF discount_amount ON transaction_lines
  FOR EACH ROW EXECUTE FUNCTION public.referral_no_discount_line();

-- Commissions: no new commission on a discounted sale.
CREATE OR REPLACE FUNCTION public.referral_no_discount_commission() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE t record;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.transaction_id IS NOT DISTINCT FROM OLD.transaction_id AND NEW.referrer_id IS NOT DISTINCT FROM OLD.referrer_id THEN
    RETURN NEW;
  END IF;
  SELECT id, discount_amount, discount_percentage INTO t FROM transactions WHERE id = NEW.transaction_id;
  IF FOUND AND public.sale_has_discount(t.id, t.discount_amount, t.discount_percentage) THEN
    RAISE EXCEPTION 'A sale can have a discount OR a referrer, not both. Remove the discount to tag a referrer.'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_referral_no_discount_commission ON referrer_commissions;
CREATE TRIGGER trg_referral_no_discount_commission
  BEFORE INSERT OR UPDATE OF transaction_id, referrer_id ON referrer_commissions
  FOR EACH ROW EXECUTE FUNCTION public.referral_no_discount_commission();

-- Review: existing sales that have BOTH a referrer and a discount.
SELECT t.transaction_number, (t.transaction_date AT TIME ZONE 'Asia/Manila')::date AS sale_date,
       r.name AS referrer, t.total_amount,
       GREATEST(t.discount_amount, COALESCE((SELECT SUM(l.discount_amount) FROM transaction_lines l WHERE l.transaction_id = t.id), 0)) AS discount,
       t.discount_percentage, c.commission_amount, c.status AS commission_status
FROM transactions t
JOIN referrers r ON r.id = t.referrer_id
LEFT JOIN referrer_commissions c ON c.transaction_id = t.id
WHERE t.is_deleted = false
  AND public.sale_has_discount(t.id, t.discount_amount, t.discount_percentage)
ORDER BY t.transaction_date;
