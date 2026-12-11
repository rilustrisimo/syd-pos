'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { LEAD_SOURCE_LABELS, MANUAL_SOURCES, useCreateLead, type LeadSource } from '@/hooks/usePhoneBridge'
import { isPhMobile } from '@/lib/phone'

const tomorrow = () => { const d = new Date(Date.now() + 86_400_000); d.setHours(9, 0, 0, 0); return d.toISOString().slice(0, 10) }

/**
 * Quick form for inquiries that don't come through the website or the
 * store phone: walk-ins, Facebook group comments, Page messages, a
 * foreman's referral. Takes 10 seconds, so every inquiry gets a follow-up.
 */
export function NewLeadDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const router = useRouter()
  const create = useCreateLead()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [source, setSource] = useState<LeadSource>('walk_in')
  const [notes, setNotes] = useState('')
  const [followUp, setFollowUp] = useState(tomorrow())

  function handleSave() {
    if (!isPhMobile(phone)) { toast.error('Enter a mobile number (09XX XXX XXXX)'); return }
    create.mutate(
      { name, phone, source, notes, follow_up: followUp ? new Date(`${followUp}T09:00:00`).toISOString() : null },
      {
        onSuccess: ({ id }) => {
          toast.success('Lead saved')
          onOpenChange(false)
          setName(''); setPhone(''); setNotes(''); setFollowUp(tomorrow())
          router.push(`/orders/online/${id}`)
        },
        onError: (e) => toast.error(e.message),
      },
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><UserPlus className="w-4 h-4" /> New lead</DialogTitle>
          <DialogDescription>Someone asked about materials (in person, in a Facebook group, on Messenger…). Calls and texts to the store phone are added automatically.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" />
            <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="09XX XXX XXXX" inputMode="tel" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs text-slate-500 space-y-1">
              <span>Where they asked</span>
              <Select value={source} onValueChange={(v) => setSource(v as LeadSource)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{MANUAL_SOURCES.map((s) => <SelectItem key={s} value={s}>{LEAD_SOURCE_LABELS[s]}</SelectItem>)}</SelectContent>
              </Select>
            </label>
            <label className="text-xs text-slate-500 space-y-1">
              <span>Follow up on</span>
              <Input type="date" value={followUp} onChange={(e) => setFollowUp(e.target.value)} />
            </label>
          </div>
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} placeholder="What they need, e.g. 'roofing for a 6x8 m house, wants price of G.I. sheet ga.26 + screws'" />
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleSave} disabled={create.isPending} className="gap-1.5">
            {create.isPending && <Loader2 className="w-4 h-4 animate-spin" />} Save lead
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
