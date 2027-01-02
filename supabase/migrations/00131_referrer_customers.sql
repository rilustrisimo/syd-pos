-- Referrers ↔ customers (owner, 2027-01-02): a customer can be linked to
-- several referrers (they change foreman or electrician), and a referrer can
-- have many customers. New Sale / Sale Entry show a linked customer's
-- referrers as one-tap suggestions; tagging stays manual (no discount only).
-- One sale still has exactly ONE referrer, tagged once: it can't be moved
-- to another referrer unless the tag is removed first.

CREATE TABLE IF NOT EXISTS referrer_customers (
  referrer_id uuid NOT NULL REFERENCES referrers(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id) DEFAULT auth.uid(),
  PRIMARY KEY (referrer_id, customer_id)
);
CREATE INDEX IF NOT EXISTS idx_referrer_customers_customer ON referrer_customers (customer_id, created_at DESC);

ALTER TABLE referrer_customers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS staff_referrer_customers ON referrer_customers;
CREATE POLICY staff_referrer_customers ON referrer_customers TO authenticated USING (true) WITH CHECK (true);

-- Keep any link already saved on the referrer itself.
INSERT INTO referrer_customers (referrer_id, customer_id)
SELECT id, customer_id FROM referrers WHERE customer_id IS NOT NULL
ON CONFLICT DO NOTHING;

-- One referrer per sale, tagged once: moving a sale from one referrer to
-- another is refused (remove the tag first, then tag again).
CREATE OR REPLACE FUNCTION public.referral_tag_once() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.referrer_id IS NOT NULL AND NEW.referrer_id IS NOT NULL AND NEW.referrer_id <> OLD.referrer_id THEN
    RAISE EXCEPTION 'This sale is already tagged to another referrer. A sale can only be tagged to one referrer.'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_referral_tag_once ON transactions;
CREATE TRIGGER trg_referral_tag_once
  BEFORE UPDATE OF referrer_id ON transactions
  FOR EACH ROW EXECUTE FUNCTION public.referral_tag_once();
