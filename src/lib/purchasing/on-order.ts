import { getClient } from '@/lib/supabase/client'

/** PO statuses whose unreceived quantity counts as "on order". */
export const OPEN_PO_STATUSES = ['draft', 'sent', 'confirmed', 'partially_received'] as const

/**
 * Quantity still to arrive per product, in BASE units (what branch_inventory
 * and the demand forecast use). Same conversion as receiving:
 * base = PO qty ÷ (PO units per base unit).
 */
export async function fetchOnOrderBase(): Promise<Map<string, number>> {
  const supabase = getClient()
  type Row = {
    product_id: string; uom_id: string; quantity_ordered: number; quantity_received: number
    product: { base_uom_id: string | null; selling_uom_id: string | null; conversion_factor: number | null } | null
  }
  const rows: Row[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from('purchase_order_lines')
      .select('product_id, uom_id, quantity_ordered, quantity_received, po:purchase_orders!inner(status, is_deleted), product:products(base_uom_id, selling_uom_id, conversion_factor)')
      .in('po.status', OPEN_PO_STATUSES as unknown as string[])
      .eq('po.is_deleted', false)
      .range(from, from + 999)
    if (error) throw error
    rows.push(...((data ?? []) as unknown as Row[]))
    if (!data || data.length < 1000) break
  }
  if (rows.length === 0) return new Map()

  const ids = [...new Set(rows.map(r => r.product_id))]
  const units = new Map<string, number>()
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await supabase
      .from('product_selling_units')
      .select('product_id, uom_id, conversion_factor')
      .in('product_id', ids.slice(i, i + 100))
      .eq('is_active', true)
    if (error) throw error
    for (const r of (data ?? []) as { product_id: string; uom_id: string; conversion_factor: number }[]) {
      if (Number(r.conversion_factor) > 0) units.set(`${r.product_id}|${r.uom_id}`, Number(r.conversion_factor))
    }
  }

  const out = new Map<string, number>()
  for (const r of rows) {
    const remaining = Number(r.quantity_ordered) - Number(r.quantity_received)
    if (!(remaining > 0)) continue
    const p = r.product
    let perBase = 1
    if (r.uom_id !== p?.base_uom_id) {
      perBase = units.get(`${r.product_id}|${r.uom_id}`)
        ?? (r.uom_id === p?.selling_uom_id && Number(p?.conversion_factor) > 0 ? Number(p!.conversion_factor) : 1)
    }
    out.set(r.product_id, (out.get(r.product_id) ?? 0) + remaining / perBase)
  }
  return out
}
