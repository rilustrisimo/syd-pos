'use client'

import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Ban, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { getClient } from '@/lib/supabase/client'
import { useUpdatePurchaseOrderLine } from '@/hooks/usePurchases'
import { useUpdateProduct } from '@/hooks/useProducts'
import { calculateMarkupPercentage } from '@/lib/utils/calculations'
import { formatCurrency } from '@/lib/utils/formatting'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

/** Below this gross margin (on the selling price) receiving needs a confirm. */
export const LOW_MARGIN_PCT = 10

interface CheckProduct {
  name?: string
  current_selling_price?: number | string | null
  markup_percentage?: number | string | null
  base_uom_id?: string | null
  selling_uom_id?: string | null
  conversion_factor?: number | string | null
}

export interface CheckLine {
  id: string
  product_id: string
  uom_id: string
  unit_cost: number | string
  quantity_ordered: number | string
  quantity_received: number | string
  product?: CheckProduct | null
  uom?: { code?: string } | null
}

export interface MarginCheck {
  line: CheckLine
  /** Landed cost (incl. delivery share) per SELLING unit */
  cost: number
  price: number
  margin: number // % of price; -Infinity when price is 0
  status: 'ok' | 'low' | 'negative'
}

type SellingUnitMap = Map<string, number> // `${product_id}|${uom_id}` → units per base unit

/**
 * Landed cost per selling unit, using the same unit conversion as
 * receive_purchase_order_atomic: cost per base unit = landed PO cost × (PO
 * units per base unit), then ÷ selling units per base unit.
 */
export function checkLineMargin(
  line: CheckLine,
  deliveryShare: number,
  sellingUnits: SellingUnitMap
): MarginCheck {
  const p = line.product ?? {}
  const landed = (Number(line.unit_cost) || 0) * (1 + deliveryShare)
  const baseUom = p.base_uom_id
  const sellingUom = p.selling_uom_id
  const sellConv = Number(p.conversion_factor) > 0 ? Number(p.conversion_factor) : 1

  let poUnitsPerBase = 1
  if (line.uom_id !== baseUom) {
    poUnitsPerBase =
      sellingUnits.get(`${line.product_id}|${line.uom_id}`) ??
      (line.uom_id === sellingUom ? sellConv : 1)
  }
  const costPerBase = landed * poUnitsPerBase
  const cost = sellingUom && baseUom && sellingUom !== baseUom ? costPerBase / sellConv : costPerBase

  const price = Number(p.current_selling_price) || 0
  const margin = price > 0 ? ((price - cost) / price) * 100 : -Infinity
  const status = margin <= 0 ? 'negative' : margin < LOW_MARGIN_PCT ? 'low' : 'ok'
  return { line, cost, price, margin, status }
}

/** Delivery charge as a share of merchandise (same rule as receiving). */
export function deliveryShareOf(lines: CheckLine[], deliveryCharge: number) {
  const merch = lines.reduce((s, l) => s + Number(l.quantity_ordered) * Number(l.unit_cost), 0)
  return merch > 0 && deliveryCharge > 0 ? deliveryCharge / merch : 0
}

/** Conversion factors of extra selling units for the PO's products. */
export function useSellingUnitMap(productIds: string[]) {
  const key = [...new Set(productIds)].sort()
  return useQuery({
    queryKey: ['po-selling-units', key],
    enabled: key.length > 0,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await getClient()
        .from('product_selling_units')
        .select('product_id, uom_id, conversion_factor')
        .in('product_id', key)
        .eq('is_active', true)
      if (error) throw error
      const map: SellingUnitMap = new Map()
      for (const r of (data ?? []) as { product_id: string; uom_id: string; conversion_factor: number }[]) {
        if (Number(r.conversion_factor) > 0) map.set(`${r.product_id}|${r.uom_id}`, Number(r.conversion_factor))
      }
      return map
    },
  })
}

interface Props {
  open: boolean
  poId: string
  /** Lines about to be received, from the live PO data (re-checked after edits). */
  lines: CheckLine[]
  allLines: CheckLine[]
  deliveryCharge: number
  sellingUnits: SellingUnitMap
  isAdmin: boolean
  receiving: boolean
  onProceed: () => void
  onCancel: () => void
}

/**
 * Shown before receiving when a line would sell at a loss (blocked: fix the
 * cost typo or raise the price first) or under 10% margin (confirm to go on).
 */
export function ReceivePriceCheckDialog({
  open, poId, lines, allLines, deliveryCharge, sellingUnits, isAdmin, receiving, onProceed, onCancel,
}: Props) {
  const share = deliveryShareOf(allLines, deliveryCharge)
  const checks = useMemo(
    () => lines.map((l) => checkLineMargin(l, share, sellingUnits)).filter((c) => c.status !== 'ok'),
    [lines, share, sellingUnits]
  )
  const blocked = checks.filter((c) => c.status === 'negative')
  const low = checks.filter((c) => c.status === 'low')
  const [confirmed, setConfirmed] = useState(false)

  const canReceive = blocked.length === 0 && (low.length === 0 || confirmed)

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onCancel()}>
      <DialogContent className="sm:max-w-4xl max-h-[90vh] flex flex-col">
        <DialogHeader className="shrink-0">
          <DialogTitle>Check prices before receiving</DialogTitle>
          <DialogDescription>
            Cost below is the PO cost per selling unit, including the delivery share.
            {blocked.length > 0 && ' Items selling at or below cost can’t be received until the cost or the selling price is fixed.'}
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 min-h-0 overflow-y-auto space-y-3 pr-1">
          {checks.length === 0 && (
            <p className="text-sm text-green-700">All prices look fine now. You can receive.</p>
          )}
          {checks.map((c) => (
            <CheckRow key={c.line.id} check={c} poId={poId} share={share} isAdmin={isAdmin} />
          ))}
        </div>

        {blocked.length === 0 && low.length > 0 && (
          <label className="shrink-0 flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm dark:bg-amber-950/30">
            <Checkbox checked={confirmed} onCheckedChange={(v) => setConfirmed(v === true)} className="mt-0.5" />
            <span>
              I checked these prices. Receive anyway with {low.length === 1 ? 'this item' : 'these items'} under{' '}
              {LOW_MARGIN_PCT}% margin.
            </span>
          </label>
        )}

        <DialogFooter className="shrink-0">
          <Button variant="outline" onClick={onCancel} disabled={receiving}>Cancel</Button>
          <Button onClick={onProceed} disabled={!canReceive || receiving}>
            {receiving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {blocked.length > 0 ? `Fix ${blocked.length} item${blocked.length > 1 ? 's' : ''} first` : 'Receive'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function CheckRow({ check, poId, share, isAdmin }: { check: MarginCheck; poId: string; share: number; isAdmin: boolean }) {
  const { line, cost, price, margin, status } = check
  const queryClient = useQueryClient()
  const updateLine = useUpdatePurchaseOrderLine()
  const updateProduct = useUpdateProduct()
  const [newCost, setNewCost] = useState('')
  const [newPrice, setNewPrice] = useState('')
  const [saving, setSaving] = useState<'cost' | 'price' | null>(null)
  const received = Number(line.quantity_received) > 0
  const unit = line.uom?.code ?? 'unit'

  // Cost per selling unit if the PO unit cost were `c` (for the live preview)
  const ratio = Number(line.unit_cost) > 0 ? cost / Number(line.unit_cost) : 1 + share
  const previewCost = newCost !== '' && Number(newCost) > 0 ? Number(newCost) * ratio : cost
  const previewPrice = newPrice !== '' && Number(newPrice) > 0 ? Number(newPrice) : price
  const previewMargin = previewPrice > 0 ? ((previewPrice - previewCost) / previewPrice) * 100 : null
  const changed = newCost !== '' || newPrice !== ''

  const saveCost = async () => {
    const v = Number(newCost)
    if (!(v > 0)) return
    setSaving('cost')
    try {
      if (received) {
        // Part already received: the stock lot must be re-costed too.
        const { error } = await getClient().rpc('correct_po_line_cost' as never, {
          p_po_line_id: line.id, p_new_unit_cost: v, p_reason: 'Fixed before receiving the rest',
        } as never)
        if (error) throw error
        queryClient.invalidateQueries({ queryKey: ['purchase-order', poId] })
      } else {
        await updateLine.mutateAsync({ lineId: line.id, poId, updates: { unit_cost: v } })
      }
      toast.success(`Cost updated to ${formatCurrency(v)} per ${unit}`)
      setNewCost('')
    } catch (err) {
      toast.error((err as { message?: string })?.message || 'Could not update the cost')
    } finally {
      setSaving(null)
    }
  }

  const savePrice = async () => {
    const v = Number(newPrice)
    if (!(v > 0)) return
    setSaving('price')
    try {
      await updateProduct.mutateAsync({
        id: line.product_id,
        updates: { current_selling_price: v, markup_percentage: calculateMarkupPercentage(cost, v) },
      })
      queryClient.invalidateQueries({ queryKey: ['purchase-order', poId] })
      toast.success(`Selling price updated to ${formatCurrency(v)}`)
      setNewPrice('')
    } catch (err) {
      toast.error((err as { message?: string })?.message || 'Could not update the price')
    } finally {
      setSaving(null)
    }
  }

  const negative = status === 'negative'
  return (
    <div className={`rounded-lg border p-3 space-y-3 ${negative ? 'border-red-300 bg-red-50 dark:bg-red-950/30' : 'border-amber-300 bg-amber-50 dark:bg-amber-950/30'}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2">
          {negative ? <Ban className="h-4 w-4 mt-0.5 text-red-600 shrink-0" /> : <AlertTriangle className="h-4 w-4 mt-0.5 text-amber-600 shrink-0" />}
          <div>
            <p className="font-medium">{line.product?.name}</p>
            <p className="text-xs text-muted-foreground">
              PO cost {formatCurrency(Number(line.unit_cost))} per {unit}
            </p>
          </div>
        </div>
        <div className="text-right text-sm">
          <p>Cost {formatCurrency(cost)} · Price {formatCurrency(price)}</p>
          <p className={`font-semibold ${negative ? 'text-red-700' : 'text-amber-700'}`}>
            {Number.isFinite(margin)
              ? negative ? `Loses ${formatCurrency(cost - price)} each (${margin.toFixed(1)}%)` : `${margin.toFixed(1)}% margin`
              : 'No selling price set'}
          </p>
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="flex gap-2">
          <Input
            type="number" inputMode="decimal" min={0} step="0.01"
            placeholder={`Fix PO cost per ${unit}`}
            value={newCost} onChange={(e) => setNewCost(e.target.value)}
            disabled={received && !isAdmin}
            title={received && !isAdmin ? 'Part of this line is already received: ask an admin to fix the cost' : undefined}
          />
          <Button size="sm" variant="outline" onClick={saveCost} disabled={!(Number(newCost) > 0) || saving != null}>
            {saving === 'cost' ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save cost'}
          </Button>
        </div>
        <div className="flex gap-2">
          <Input
            type="number" inputMode="decimal" min={0} step="0.01"
            placeholder="New selling price"
            value={newPrice} onChange={(e) => setNewPrice(e.target.value)}
          />
          <Button size="sm" variant="outline" onClick={savePrice} disabled={!(Number(newPrice) > 0) || saving != null}>
            {saving === 'price' ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save price'}
          </Button>
        </div>
      </div>
      {changed && previewMargin != null && (
        <p className="text-xs text-muted-foreground">
          With these values: cost {formatCurrency(previewCost)}, price {formatCurrency(previewPrice)} →{' '}
          <span className={previewMargin <= 0 ? 'text-red-700 font-medium' : previewMargin < LOW_MARGIN_PCT ? 'text-amber-700 font-medium' : 'text-green-700 font-medium'}>
            {previewMargin.toFixed(1)}% margin
          </span>
        </p>
      )}
    </div>
  )
}
