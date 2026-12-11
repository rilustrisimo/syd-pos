'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Ban, FileText, MessageSquare, Phone, PhoneIncoming, PhoneMissed, Save, Send } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { SendTextDialog } from '@/components/leads/send-text-dialog'
import { LEAD_SOURCE_LABELS, useIgnoreNumber, usePhoneEvents, useUpdateLead, type LeadSource, type PhoneEvent } from '@/hooks/usePhoneBridge'
import type { OnlineOrder } from '@/hooks/useOnlineOrders'
import { getClient } from '@/lib/supabase/client'
import { useCanvasStore, type CanvasCustomer } from '@/lib/stores/canvasStore'
import { STORE_CALL_NUMBER } from '@/lib/marketing/brand'
import { formatPhone } from '@/lib/phone'

const EVENT_LABEL: Record<PhoneEvent['type'], string> = { call: 'Called the store', missed_call: 'Missed call', sms: 'Texted the store', sms_out: 'Store texted' }
const EVENT_ICON: Record<PhoneEvent['type'], typeof Phone> = { call: PhoneIncoming, missed_call: PhoneMissed, sms: MessageSquare, sms_out: Send }

const firstName = (name: string) => (/^(Call|Text) from /.test(name) ? '' : name.trim().split(/\s+/)[0])
const toDateInput = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString('en-CA') : '')

/**
 * Follow-up for a lead from any channel: where it came from, when to follow
 * up, notes, the calls and texts with this number, and quick actions —
 * call back, text from the store phone, make a quote, or "not a lead".
 */
export function LeadPanel({ order }: { order: OnlineOrder }) {
  const router = useRouter()
  const update = useUpdateLead()
  const ignore = useIgnoreNumber()
  const { data: events = [] } = usePhoneEvents(order.customer_phone)
  const setCustomer = useCanvasStore((s) => s.setCustomer)
  const [notes, setNotes] = useState(order.lead_notes ?? '')
  const [name, setName] = useState(order.customer_name)
  const [texting, setTexting] = useState(false)
  const [quoting, setQuoting] = useState(false)
  useEffect(() => { setNotes(order.lead_notes ?? ''); setName(order.customer_name) }, [order.lead_notes, order.customer_name])

  const source = (order.source ?? 'website') as LeadSource
  const isLead = order.status === 'lead'
  const hi = firstName(order.customer_name)
  const defaultText = `Hi${hi ? ` ${hi}` : ''}! Salamat sa pag-contact sa SYD Construction Supplies. Ano pong materials ang kailangan ninyo? I-text lang ang listahan (o picture nito) dito at gagawan namin kayo ng quote. Tawag/text: ${STORE_CALL_NUMBER}`

  const save = (fields: Parameters<typeof update.mutate>[0]) => update.mutate(fields, { onSuccess: () => toast.success('Saved'), onError: (e) => toast.error(e.message) })

  async function makeQuote() {
    setQuoting(true)
    try {
      const supabase = getClient() as any
      let customerId = order.customer_id
      if (!customerId) {
        const { data: created, error } = await supabase.from('customers')
          .insert({ name: name.trim() || formatPhone(order.customer_phone), phone: order.customer_phone, customer_type: 'cash' })
          .select('id').single()
        if (error) throw new Error(error.message)
        customerId = created.id
        await supabase.from('online_orders').update({ customer_id: customerId, customer_name: name.trim() || order.customer_name }).eq('id', order.id)
      }
      const { data: c, error } = await supabase.from('customers').select('id, name, phone, customer_type, credit_limit, outstanding_balance').eq('id', customerId).single()
      if (error) throw new Error(error.message)
      setCustomer({ ...c, credit_limit: Number(c.credit_limit ?? 0), outstanding_balance: Number(c.outstanding_balance ?? 0) } as CanvasCustomer)
      router.push('/pos/canvas')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not start the quote')
      setQuoting(false)
    }
  }

  return (
    <Card className="border-sky-200">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold flex items-center gap-2 flex-wrap">
          <Phone className="w-4 h-4" /> Lead follow-up
          <span className="text-xs font-normal text-slate-500">from {LEAD_SOURCE_LABELS[source] ?? source}{order.source_detail ? ` · ${order.source_detail}` : ''}{order.utm_content ? ` · ${order.utm_content}` : ''}</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <div className="flex flex-wrap gap-2">
          <a href={`tel:${order.customer_phone}`}><Button size="sm" className="gap-1"><Phone className="w-3.5 h-3.5" /> Call {formatPhone(order.customer_phone)}</Button></a>
          <Button size="sm" variant="outline" className="gap-1" onClick={() => setTexting(true)}><MessageSquare className="w-3.5 h-3.5" /> Text</Button>
          <Button size="sm" variant="outline" className="gap-1" onClick={makeQuote} disabled={quoting}><FileText className="w-3.5 h-3.5" /> Make quote</Button>
          {isLead && (
            <Button size="sm" variant="ghost" className="gap-1 text-slate-500 hover:text-red-600" disabled={ignore.isPending}
              onClick={() => ignore.mutate({ number: order.customer_phone, label: order.customer_name, orderId: order.id }, { onSuccess: () => toast.success('Number ignored — its calls and texts won’t become leads'), onError: (e) => toast.error(e.message) })}>
              <Ban className="w-3.5 h-3.5" /> Not a lead
            </Button>
          )}
        </div>

        <div className="grid sm:grid-cols-3 gap-2">
          <label className="text-xs text-slate-500 space-y-1">
            <span>Name</span>
            <Input value={name} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() && name !== order.customer_name && save({ id: order.id, customer_name: name.trim() })} />
          </label>
          <label className="text-xs text-slate-500 space-y-1">
            <span>Came from</span>
            <Select value={source} onValueChange={(v) => save({ id: order.id, source: v as LeadSource })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{(Object.keys(LEAD_SOURCE_LABELS) as LeadSource[]).map((s) => <SelectItem key={s} value={s}>{LEAD_SOURCE_LABELS[s]}</SelectItem>)}</SelectContent>
            </Select>
          </label>
          <label className="text-xs text-slate-500 space-y-1">
            <span>Follow up on</span>
            <Input type="date" value={toDateInput(order.next_follow_up_at)}
              onChange={(e) => save({ id: order.id, next_follow_up_at: e.target.value ? new Date(`${e.target.value}T09:00:00`).toISOString() : null })} />
          </label>
        </div>

        <div className="space-y-1">
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="What they need, what you told them, when to call back…" />
          {notes !== (order.lead_notes ?? '') && (
            <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={() => save({ id: order.id, lead_notes: notes.trim() || null })}><Save className="w-3 h-3" /> Save notes</Button>
          )}
        </div>

        {events.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-slate-500">Calls and texts with this number</p>
            <ul className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
              {events.map((ev) => {
                const Icon = EVENT_ICON[ev.type]
                return (
                  <li key={ev.id} className={`flex gap-2 text-xs ${ev.type === 'sms_out' ? 'text-slate-500' : ''}`}>
                    <Icon className={`w-3.5 h-3.5 mt-0.5 flex-shrink-0 ${ev.type === 'missed_call' ? 'text-red-500' : ''}`} />
                    <div>
                      <span className="font-medium">{EVENT_LABEL[ev.type]}</span>
                      <span className="text-slate-400"> · {new Date(ev.created_at).toLocaleString('en-PH', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span>
                      {ev.body && <p className="whitespace-pre-wrap text-slate-700">{ev.body}</p>}
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>
        )}
      </CardContent>
      {texting && <SendTextDialog open={texting} onOpenChange={setTexting} number={order.customer_phone} defaultMessage={defaultText} orderId={order.id} customerId={order.customer_id} />}
    </Card>
  )
}
