'use client'

// "Please review": suggested stock types, confirmed with one click.
// Insights never relabels a product by itself.

import { useState } from 'react'
import Link from 'next/link'
import { useQueryClient } from '@tanstack/react-query'
import { Check, Loader2, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import type { InsightsBundle } from '@/lib/insights/bundle'
import { setStockType, STOCK_TYPES, type StockType } from '@/lib/stock-types'
import { MiniTable, Panel, Pill, num, peso } from './ui'

const DEFAULT_REASON: Record<StockType, string | null> = {
  regular: null, special_order: 'Customer request only', not_reordering: null,
}

export function ReviewPanel({ b }: { b: InsightsBundle }) {
  const qc = useQueryClient()
  const [busy, setBusy] = useState<string | null>(null)
  const [done, setDone] = useState<Record<string, StockType>>({})
  const { items, notCarried } = b.inventory.review

  const apply = async (productId: string, type: StockType, keep: boolean, reason: string | null) => {
    setBusy(productId)
    try {
      await setStockType(productId, type, keep ? reason : DEFAULT_REASON[type])
      setDone((d) => ({ ...d, [productId]: type }))
      toast.success(keep ? 'Kept as is' : `Marked as ${STOCK_TYPES[type].short.toLowerCase()}`)
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setBusy(null)
    }
  }
  const refresh = () => { qc.invalidateQueries({ queryKey: ['insights'] }); setDone({}) }
  const pending = items.filter((i) => !done[i.product_id])
  const lostUnderReview = pending.filter((i) => i.suggest !== 'regular').reduce((a, i) => a + i.lostSales90, 0)

  if (!items.length && !notCarried.length) return null
  return (
    <Panel
      title={`Please review${pending.length ? ` (${pending.length})` : ''}`}
      takeaway={<>Products whose label looks wrong. Special orders and products we stopped ordering are left out of stockouts, lost sales and the order plan.{lostUnderReview > 0 && <> Confirming these removes about <b>{peso(lostUnderReview, { compact: true })}</b> of lost-sales estimate.</>} Add a reason or a replacement on the product page.</>}
      action={Object.keys(done).length > 0 && <Button size="sm" variant="outline" className="h-7 text-xs" onClick={refresh}>Recalculate</Button>}
    >
      <MiniTable
        head={['Product', 'Suggested', 'Why', 'On hand', '']}
        align={['l', 'l', 'l', 'r', 'r']}
        rows={items.slice(0, 30).map((i) => {
          const set = done[i.product_id]
          return [
            <Link key="n" href={`/products/${i.product_id}`} className="hover:underline">{i.name}</Link>,
            <Pill key="s" tone={i.suggest === 'regular' ? 'green' : i.suggest === 'special_order' ? 'blue' : 'amber'}>{STOCK_TYPES[i.suggest].short}</Pill>,
            <span key="w" className="text-xs text-muted-foreground">{i.why}</span>,
            `${num(i.onHand, 1)} ${i.uom}`,
            set ? <span key="d" className="text-xs text-green-600">{set === i.current ? 'Kept' : 'Done'}</span> : (
              <div key="b" className="flex justify-end gap-1">
                <Button size="sm" className="h-7 px-2 text-xs" disabled={busy === i.product_id} onClick={() => apply(i.product_id, i.suggest, false, null)}>
                  {busy === i.product_id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}<span className="ml-1">Confirm</span>
                </Button>
                <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" title={`Keep as ${STOCK_TYPES[i.current].short.toLowerCase()}; don't suggest again for 6 months`} disabled={busy === i.product_id} onClick={() => apply(i.product_id, i.current, true, i.currentReason)}>
                  <X className="h-3 w-3" /><span className="ml-1">Keep</span>
                </Button>
              </div>
            ),
          ]
        })}
        empty="Nothing to review."
      />
      {notCarried.length > 0 && (
        <div className="mt-4">
          <p className="text-xs font-medium mb-1">Asked for often, but we don’t carry it</p>
          <MiniTable head={['Item asked for', 'Times (90d)', 'Qty', 'Last asked']}
            rows={notCarried.slice(0, 10).map((r) => [r.name, num(r.times), r.qty ? num(r.qty, 1) : '—', r.lastDay])} />
        </div>
      )}
    </Panel>
  )
}
