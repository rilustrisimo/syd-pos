'use client'

import { useState } from 'react'
import QRCode from 'qrcode'
import { Loader2, MessageSquare, Send } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { useSendText } from '@/hooks/usePhoneBridge'
import { formatPhone, normalizePhone, smsLink } from '@/lib/phone'

/** Texts per SMS segment (plain GSM characters). */
const SEGMENT = 160

/**
 * Text a customer from the store's own number: the POS asks the store's
 * Android phone (MacroDroid) to send it. When the phone can't be reached,
 * it falls back to opening a texting app with the message filled in, or a
 * QR code the store phone can scan to do the same.
 * Mount it only while open, so the message starts fresh each time.
 */
export function SendTextDialog({ open, onOpenChange, number, defaultMessage, orderId, customerId }: {
  open: boolean
  onOpenChange: (o: boolean) => void
  number: string
  defaultMessage: string
  orderId?: string
  customerId?: string | null
}) {
  const send = useSendText()
  const [message, setMessage] = useState(defaultMessage)
  const [fallback, setFallback] = useState<{ reason: string; qr: string } | null>(null)


  async function handleSend() {
    try {
      const r = await send.mutateAsync({ number, message, order_id: orderId, customer_id: customerId ?? undefined })
      if (r.sent) {
        toast.success(`Text sent from the store phone to ${formatPhone(number)}`)
        onOpenChange(false)
        return
      }
      // SMSTO:number:message — phone cameras open the texting app with it filled in.
      const qr = await QRCode.toDataURL(`SMSTO:${normalizePhone(number)}:${message}`, { margin: 1, width: 220 })
      setFallback({ reason: r.reason ?? 'The store phone didn’t answer.', qr })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to send')
    }
  }

  const parts = Math.max(1, Math.ceil(message.length / SEGMENT))

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><MessageSquare className="w-4 h-4" /> Text {formatPhone(number)}</DialogTitle>
          <DialogDescription>Sent from the store phone, so the customer sees the store&apos;s number and can reply or call back.</DialogDescription>
        </DialogHeader>
        <Textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={6} className="text-sm" maxLength={459} />
        <p className="text-[11px] text-slate-500">{message.length} characters · {parts} text{parts > 1 ? 's' : ''}</p>

        {fallback ? (
          <div className="rounded-md border border-amber-200 bg-amber-50 p-3 space-y-2 text-sm">
            <p className="text-amber-800">{fallback.reason}</p>
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={fallback.qr} alt="Scan to text" className="w-28 h-28 rounded bg-white p-1" />
              <div className="space-y-2 text-xs text-slate-600">
                <p>Scan with the store phone&apos;s camera — it opens the text, ready to send.</p>
                <a href={smsLink(number, message)} className="inline-flex"><Button size="sm" variant="outline" className="h-7 text-xs">Open texting app</Button></a>
              </div>
            </div>
          </div>
        ) : null}

        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Close</Button>
          <Button onClick={handleSend} disabled={send.isPending || !message.trim()} className="gap-1.5">
            {send.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Send from store phone
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
