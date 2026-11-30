// Stock types (migration 00117): how a product is meant to be stocked.
// Insights uses them to keep special orders and products we dropped on
// purpose out of stockouts, lost sales, the order plan and alerts.

import { getClient } from '@/lib/supabase/client'

export type StockType = 'regular' | 'special_order' | 'not_reordering'

export const STOCK_TYPES: Record<StockType, { label: string; short: string; help: string }> = {
  regular: { label: 'Regular stock', short: 'Regular', help: 'Always kept on the shelf. Counted in stockouts and the order plan.' },
  special_order: { label: 'Special order', short: 'Special order', help: 'Bought only when a customer asks. Never counted as out of stock.' },
  not_reordering: { label: 'Not reordering', short: 'Not reordering', help: 'Dropped on purpose. Sell what is left; its demand moves to the replacement.' },
}

export const STOCK_REASONS: Record<Exclude<StockType, 'regular'>, string[]> = {
  special_order: ['Customer request only', 'Big or costly item', 'For a specific project', 'Slow seller, order on demand'],
  not_reordering: ['Bad quality', 'Replaced by another product', 'Supplier stopped / unavailable', 'Too slow to sell', 'Cost too high to resell'],
}

/** Admins and managers only (checked in the database). */
export async function setStockType(productId: string, type: StockType, reason?: string | null, replacementId?: string | null) {
  const { error } = await (getClient() as any).rpc('set_product_stock_type', {
    p_product: productId, p_type: type, p_reason: reason ?? null, p_replacement: replacementId ?? null,
  })
  if (error) {
    if (/set_product_stock_type/.test(error.message) && /not find|does not exist/i.test(error.message)) {
      throw new Error('Run migration 00117_stock_types_and_requests.sql first.')
    }
    throw new Error(error.message)
  }
}
