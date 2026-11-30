// "Please review": products whose stock type looks wrong, for the owner to
// confirm with one click. Insights never relabels a product by itself.
//
//   Looks like a special order  regular item, sold in ≤4 of the last 26 weeks
//                               and out of stock ≥60% of that time
//   Looks discontinued          regular item, out of stock 8+ weeks in a row
//                               and not bought in 120+ days
//   Consider stocking it        special order asked for / sold often:
//                               4+ requests or sales in 6+ of the last 13 weeks
//   Not carried, often asked    typed-in requests (no product) 3+ times
//
// A product whose type was set (or confirmed "keep as is") in the last 180
// days is not suggested again.

import type { RawInsights, StockType } from './types'
import type { ProductSeries } from './forecast'
import type { ReorderRow } from './reorder'
import { daysBetween } from './dates'

export interface ReviewItem {
  product_id: string; code: string; name: string; uom: string
  current: StockType; currentReason: string | null; suggest: StockType; why: string
  onHand: number; stockValue: number
  /** Lost-sales estimate this label would remove (or add back). */
  lostSales90: number
}
export interface NotCarriedItem { name: string; times: number; qty: number; lastDay: string }

const QUIET_DAYS = 180

export function reviewSuggestions(raw: RawInsights, reorder: ReorderRow[], series: Map<string, ProductSeries>) {
  const inv = new Map(raw.inventory.map((i) => [i.product_id, i]))
  const items: ReviewItem[] = []

  for (const r of reorder) {
    const i = inv.get(r.product_id)
    if (!i) continue
    if (i.stock_type_set && daysBetween(i.stock_type_set, raw.today) < QUIET_DAYS) continue
    const s = series.get(r.product_id)
    const base = { product_id: r.product_id, code: r.code, name: r.name, uom: r.uom, current: r.stockType, currentReason: r.stockReason, onHand: r.onHand, stockValue: r.stockValue, lostSales90: r.lostSales90 }

    if (r.stockType === 'regular') {
      if (!s || !s.qty.some((q) => q > 0) || r.onHand > 0) continue
      // Weeks in a row (ending last week) fully out of stock.
      let outRun = 0
      for (let k = s.outDays.length - 1; k >= 0 && s.outDays[k] >= 7; k--) outRun++
      const lastIn = [i.last_po, i.last_received].filter(Boolean).sort().pop() ?? null
      const sinceBuy = lastIn ? daysBetween(lastIn, raw.today) : null
      const q26 = s.qty.slice(-26), o26 = s.outDays.slice(-26)
      const sellWeeks = q26.filter((q) => q > 0).length
      const outShare = o26.reduce((a, b) => a + b, 0) / (Math.max(1, o26.length) * 7)

      if (outRun >= 8 && (sinceBuy == null || sinceBuy >= 120)) {
        items.push({ ...base, suggest: 'not_reordering', why: `Out of stock ${outRun} weeks; last bought ${sinceBuy == null ? 'never (no PO)' : `${sinceBuy} days ago`}.` })
      } else if (sellWeeks <= 4 && outShare >= 0.6) {
        items.push({ ...base, suggest: 'special_order', why: `Sold in only ${sellWeeks} of the last 26 weeks and out of stock ${Math.round(outShare * 100)}% of that time.` })
      }
    } else if (r.stockType === 'special_order') {
      const sellWeeks13 = s ? s.qty.slice(-13).filter((q) => q > 0).length : 0
      if (r.requests90 >= 4 || sellWeeks13 >= 6) {
        const why = [r.requests90 >= 4 && `asked for ${r.requests90} times in 90 days`, sellWeeks13 >= 6 && `sold in ${sellWeeks13} of the last 13 weeks`].filter(Boolean).join(' and ')
        items.push({ ...base, suggest: 'regular', why: `Special order, but ${why}. Keeping some on the shelf may win those sales.` })
      }
    }
  }

  const notCarried: NotCarriedItem[] = raw.requests
    .filter((r) => !r.product_id && r.times >= 3)
    .map((r) => ({ name: r.name, times: r.times, qty: r.qty, lastDay: r.last_day }))
    .sort((a, b) => b.times - a.times)

  const order: Record<StockType, number> = { not_reordering: 0, special_order: 1, regular: 2 }
  items.sort((a, b) => order[a.suggest] - order[b.suggest] || b.lostSales90 - a.lostSales90)
  return { items, notCarried }
}

/** Customer requests we could not fill (last 90 days). */
export function requestSummary(raw: RawInsights, reorder: ReorderRow[]) {
  const byId = new Map(reorder.map((r) => [r.product_id, r]))
  const rows = new Map<string, { key: string; product_id: string | null; name: string; outOfStock: number; notCarried: number; qty: number; lastDay: string; value: number; stockType: StockType | null }>()
  for (const r of raw.requests) {
    const key = r.product_id ?? `name:${r.name.toLowerCase()}`
    const p = r.product_id ? byId.get(r.product_id) : undefined
    const x = rows.get(key) ?? { key, product_id: r.product_id, name: p?.name ?? r.name, outOfStock: 0, notCarried: 0, qty: 0, lastDay: r.last_day, value: 0, stockType: p?.stockType ?? null }
    if (r.reason === 'out_of_stock') x.outOfStock += r.times; else x.notCarried += r.times
    x.qty += r.qty
    if (r.last_day > x.lastDay) x.lastDay = r.last_day
    rows.set(key, x)
  }
  // Value of the logged quantity (entered in the selling unit) at the current selling price.
  const inv = new Map(raw.inventory.map((i) => [i.product_id, i]))
  for (const x of rows.values()) {
    const i = x.product_id ? inv.get(x.product_id) : undefined
    if (i && x.qty > 0) x.value = x.qty * i.selling_price
  }
  const list = [...rows.values()].sort((a, b) => (b.outOfStock + b.notCarried) - (a.outOfStock + a.notCarried))
  return {
    total: list.reduce((a, x) => a + x.outOfStock + x.notCarried, 0),
    outOfStock: list.reduce((a, x) => a + x.outOfStock, 0),
    notCarried: list.reduce((a, x) => a + x.notCarried, 0),
    loggedValue: list.reduce((a, x) => a + x.value, 0),
    list: list.slice(0, 40),
  }
}
