'use client'

// "Customer asked, not available": logs a request we could not fill — an
// out-of-stock product, or something we don't carry. Insights uses these
// as real missed sales (migration 00117: product_requests).

import { useEffect, useState } from 'react'
import { Loader2, PackageX } from 'lucide-react'
import { toast } from 'sonner'
import { getClient } from '@/lib/supabase/client'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

export interface RequestTarget { productId: string | null; name: string; uom?: string | null }

export function RequestLogDialog({ target, onClose, branchId, customerId, userId }: {
  target: RequestTarget | null; onClose: () => void
  branchId: string | null; customerId: string | null; userId: string | null
}) {
  const [name, setName] = useState('')
  const [qty, setQty] = useState('')
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    if (target) { setName(target.productId ? target.name : target.name.trim()); setQty(''); setNote('') }
  }, [target])

  const save = async () => {
    if (!target) return
    if (!target.productId && !name.trim()) { toast.error('Type what the customer asked for'); return }
    const q = qty.trim() ? Number(qty) : null
    if (q != null && !(q > 0)) { toast.error('Quantity must be more than 0'); return }
    setSaving(true)
    try {
      const { error } = await (getClient() as any).from('product_requests').insert({
        product_id: target.productId,
        requested_name: target.productId ? null : name.trim(),
        quantity: q,
        reason: target.productId ? 'out_of_stock' : 'not_carried',
        branch_id: branchId,
        customer_id: customerId,
        note: note.trim() || null,
        created_by: userId,
      })
      if (error) throw new Error(/product_requests/.test(error.message) && /not find|does not exist/i.test(error.message) ? 'Run migration 00117 first.' : error.message)
      toast.success('Request logged. Thanks!')
      onClose()
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><PackageX className="h-5 w-5" />Customer asked, not available</DialogTitle>
          <DialogDescription>
            {target?.productId ? <>Log that a customer wanted <b>{target.name}</b> while it was out of stock.</> : 'Log something a customer asked for that we don’t carry.'} This helps decide what to stock.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {!target?.productId && (
            <div className="space-y-1.5">
              <Label>What did they ask for?</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Marine plywood 1/2" maxLength={120} autoFocus />
            </div>
          )}
          <div className="space-y-1.5">
            <Label>How many? <span className="text-muted-foreground font-normal">(optional{target?.uom ? `, in ${target.uom}` : ''})</span></Label>
            <Input type="number" inputMode="decimal" min={0} step="any" value={qty} onChange={(e) => setQty(e.target.value)} placeholder="Quantity" autoFocus={!!target?.productId} />
          </div>
          <div className="space-y-1.5">
            <Label>Note <span className="text-muted-foreground font-normal">(optional)</span></Label>
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Brand, size, when they need it…" maxLength={200} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={save} disabled={saving}>{saving && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}Log request</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
