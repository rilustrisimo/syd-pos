'use client'

import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { getClient } from '@/lib/supabase/client'
import { formatCurrency } from '@/lib/utils/formatting'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

interface FixCostLine {
  id: string
  productName: string
  uomCode?: string
  unitCost: number
  quantityOrdered: number
}

interface Props {
  poId: string
  line: FixCostLine | null
  onClose: () => void
}

/**
 * Admin: correct a wrong unit cost on a PO line that was already received.
 * The database function (00127) also re-costs the stock lot, the product's
 * latest cost and any sales made while the wrong cost was current.
 */
export function FixCostDialog({ poId, line, onClose }: Props) {
  const queryClient = useQueryClient()
  const [cost, setCost] = useState('')
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)

  const newCost = Number(cost)
  const valid = cost !== '' && newCost > 0 && line != null && newCost !== line.unitCost

  const close = () => {
    setCost('')
    setReason('')
    onClose()
  }

  const save = async () => {
    if (!line || !valid) return
    setSaving(true)
    try {
      const { data, error } = await getClient().rpc('correct_po_line_cost' as never, {
        p_po_line_id: line.id,
        p_new_unit_cost: newCost,
        p_reason: reason.trim() || null,
      } as never)
      if (error) throw error
      const res = (data ?? {}) as { sales_updated?: number }
      toast.success(
        `Cost corrected to ${formatCurrency(newCost)}` +
          (res.sales_updated ? `; ${res.sales_updated} sale line(s) re-costed` : '')
      )
      for (const key of [['purchase-order', poId], ['purchase-orders'], ['po-stats'], ['products'], ['branch-inventory']]) {
        queryClient.invalidateQueries({ queryKey: key })
      }
      close()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : (err as { message?: string })?.message || 'Could not fix the cost')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={line != null} onOpenChange={(open) => !open && close()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Fix unit cost</DialogTitle>
          <DialogDescription>
            {line?.productName}: now {line ? formatCurrency(line.unitCost) : ''} per {line?.uomCode ?? 'unit'}.
            This also corrects the stock cost, the product&apos;s latest cost and any sales made since it was received.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="fixCost">Correct unit cost</Label>
            <Input
              id="fixCost"
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              value={cost}
              onChange={(e) => setCost(e.target.value)}
              autoFocus
            />
            {line && newCost > 0 && (
              <p className="text-sm text-muted-foreground">
                Line total: {formatCurrency(line.quantityOrdered * line.unitCost)} →{' '}
                <span className="font-medium text-foreground">{formatCurrency(line.quantityOrdered * newCost)}</span>
              </p>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="fixReason">Reason (saved in the PO notes)</Label>
            <Input
              id="fixReason"
              placeholder="e.g. typo, misplaced decimal"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={close} disabled={saving}>Cancel</Button>
          <Button onClick={save} disabled={!valid || saving}>
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Save cost
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
