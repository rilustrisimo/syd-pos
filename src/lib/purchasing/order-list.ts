import { getClient } from '@/lib/supabase/client'
import { checkLineMargin, type CheckLine } from '@/components/purchases/receive-price-check'

/** Only suppliers we bought from in this many days count for "cheapest". */
export const SUPPLIER_LOOKBACK_DAYS = 60

export interface OrderListItem {
  /** Name shown when there's one product (or no price found) */
  name: string
  qty: number
  uom: string
  /** One id, or every brand's id for a grouped row */
  products: { id: string; name: string }[]
  /** How fast it moves (higher = sells more often); orders the no-supplier section */
  velocity?: number
}

interface Best { supplier: string; costPerUnit: number; productId: string }

const CHUNK = 100

function manilaDay(d: Date) {
  return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
}

/**
 * Cheapest supplier per product over the last 60 days of POs (by PO date),
 * comparing unit price per SELLING unit so a box price and a piece price
 * compare fairly. Delivery charges are not included. Cancelled and deleted
 * POs are ignored.
 */
async function cheapestSuppliers(productIds: string[]): Promise<Map<string, Best>> {
  const supabase = getClient()
  const since = new Date()
  since.setDate(since.getDate() - SUPPLIER_LOOKBACK_DAYS)
  const cutoff = manilaDay(since)
  const ids = [...new Set(productIds)]

  type LineRow = {
    product_id: string; uom_id: string; unit_cost: number
    po: { po_date: string; status: string; is_deleted: boolean; supplier: { name: string } | null } | null
  }
  type ProductRow = { id: string; base_uom_id: string | null; selling_uom_id: string | null; conversion_factor: number | null }
  type UnitRow = { product_id: string; uom_id: string; conversion_factor: number }

  const lines: LineRow[] = []
  const products = new Map<string, ProductRow>()
  const units = new Map<string, number>()

  for (let i = 0; i < ids.length; i += CHUNK) {
    const chunk = ids.slice(i, i + CHUNK)
    const [l, p, u] = await Promise.all([
      supabase
        .from('purchase_order_lines')
        .select('product_id, uom_id, unit_cost, po:purchase_orders!inner(po_date, status, is_deleted, supplier:suppliers(name))')
        .in('product_id', chunk)
        .gte('po.po_date', cutoff)
        .eq('po.is_deleted', false)
        .neq('po.status', 'cancelled')
        .gt('unit_cost', 0)
        .limit(5000),
      supabase.from('products').select('id, base_uom_id, selling_uom_id, conversion_factor').in('id', chunk),
      supabase.from('product_selling_units').select('product_id, uom_id, conversion_factor').in('product_id', chunk).eq('is_active', true),
    ])
    if (l.error) throw l.error
    if (p.error) throw p.error
    if (u.error) throw u.error
    lines.push(...((l.data ?? []) as unknown as LineRow[]))
    for (const r of (p.data ?? []) as unknown as ProductRow[]) products.set(r.id, r)
    for (const r of (u.data ?? []) as unknown as UnitRow[]) {
      if (Number(r.conversion_factor) > 0) units.set(`${r.product_id}|${r.uom_id}`, Number(r.conversion_factor))
    }
  }

  const best = new Map<string, Best>()
  for (const line of lines) {
    const supplier = line.po?.supplier?.name
    if (!supplier) continue
    const product = products.get(line.product_id)
    const { cost } = checkLineMargin(
      {
        id: '', product_id: line.product_id, uom_id: line.uom_id, unit_cost: line.unit_cost,
        quantity_ordered: 0, quantity_received: 0, product: product ?? null,
      } as CheckLine,
      0,
      units
    )
    const prev = best.get(line.product_id)
    if (!prev || cost < prev.costPerUnit) best.set(line.product_id, { supplier, costPerUnit: cost, productId: line.product_id })
  }
  return best
}

function fmtQty(n: number) {
  return Math.ceil(n).toLocaleString('en-US')
}

/**
 * Plain-text order list grouped by cheapest recent supplier, e.g.
 *   -CDO Hardware-
 *   UNION Cement — 622 BAG
 */
export async function buildOrderListText(items: OrderListItem[], title: string) {
  const toOrder = items.filter(i => Math.ceil(i.qty) > 0)
  const best = await cheapestSuppliers(toOrder.flatMap(i => i.products.map(p => p.id)))

  const NONE = `No purchase in the last ${SUPPLIER_LOOKBACK_DAYS} days`
  const bySupplier = new Map<string, string[]>()
  // Fastest movers first, so the no-supplier section reads most important first
  // (supplier sections keep this order too).
  const ordered = [...toOrder].sort((a, b) => (b.velocity ?? 0) - (a.velocity ?? 0))
  for (const item of ordered) {
    // For a grouped row, the cheapest brand wins and is named on the list.
    let pick: Best | undefined
    for (const p of item.products) {
      const b = best.get(p.id)
      if (b && (!pick || b.costPerUnit < pick.costPerUnit)) pick = b
    }
    const name = pick && item.products.length > 1
      ? item.products.find(p => p.id === pick!.productId)?.name ?? item.name
      : item.name
    const key = pick?.supplier ?? NONE
    const list = bySupplier.get(key) ?? []
    list.push(`${name.trim()} — ${fmtQty(item.qty)} ${item.uom}`)
    bySupplier.set(key, list)
  }

  const suppliers = [...bySupplier.keys()].filter(s => s !== NONE).sort((a, b) => a.localeCompare(b))
  if (bySupplier.has(NONE)) suppliers.push(NONE)

  const date = new Date().toLocaleDateString('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric' })
  const blocks = suppliers.map(s => [`-${s}-`, ...bySupplier.get(s)!].join('\n'))
  const text = [`Order list · ${date}${title ? ` (${title})` : ''}`, ...blocks].join('\n\n')

  return { text, count: toOrder.length, skipped: items.length - toOrder.length, suppliers: suppliers.length }
}
