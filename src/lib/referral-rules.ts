// Referral program rule (owner, 2027-01-02): a sale gets EITHER a discount
// OR a referrer commission, never both. A sale with any discount (order
// discount amount / percent, or a per-item discount) can't be tagged to a
// referrer, and a tagged sale can't be given a discount. The database
// enforces the same rule (migration 00130); this is the friendly check.

export const REFERRAL_DISCOUNT_MESSAGE = 'A sale can have a discount OR a referrer, not both. Remove the discount to tag a referrer.'

interface SaleLike {
  discount_amount?: number | string | null
  discount_percentage?: number | string | null
  lines?: { discount_amount?: number | string | null }[] | null
}

/** True when the sale has any discount (order-wide or on any item). */
export function saleHasDiscount(s: SaleLike): boolean {
  if (Number(s.discount_amount ?? 0) > 0.004) return true
  if (Number(s.discount_percentage ?? 0) > 0) return true
  return (s.lines ?? []).some((l) => Number(l.discount_amount ?? 0) > 0.004)
}
