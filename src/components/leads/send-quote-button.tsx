'use client'

import { useState } from 'react'
import { Copy, Eye, Loader2, Send } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { SendTextDialog } from '@/components/leads/send-text-dialog'
import { getClient } from '@/lib/supabase/client'
import { STORE_CALL_NUMBER } from '@/lib/marketing/brand'
import { isPhMobile } from '@/lib/phone'

export const shopUrl = () => (process.env.NEXT_PUBLIC_SHOP_URL ?? 'https://sydconstruct.com').replace(/\/$/, '')

interface QuoteCanvas {
  id: string
  canvas_number: string
  share_token?: string | null
  share_viewed_at?: string | null
  customer?: { id: string; name: string; phone: string | null } | null
}

/** The canvas's share link, creating its secret token the first time. */
async function quoteLink(canvas: QuoteCanvas): Promise<string> {
  let token = canvas.share_token
  if (!token) {
    token = crypto.randomUUID()
    const { error } = await (getClient() as any).from('canvases').update({ share_token: token }).eq('id', canvas.id).is('share_token', null)
    if (error) throw new Error(/share_token/.test(error.message) ? 'Run migration 00123_quote_links.sql first.' : error.message)
    // Someone else may have created it at the same moment: use the saved one.
    const { data } = await (getClient() as any).from('canvases').select('share_token').eq('id', canvas.id).single()
    token = data?.share_token ?? token
  }
  return `${shopUrl()}/q/${token}`
}

/**
 * "Send to customer" on a saved canvas: a text from the store phone with a
 * link to the quote on sydconstruct.com, where the customer can tap
 * "I-order ito". Or copy the link for Messenger.
 */
export function SendQuoteButton({ canvas, onShared }: { canvas: QuoteCanvas; onShared?: (token: string) => void }) {
  const [busy, setBusy] = useState(false)
  const [text, setText] = useState<{ link: string } | null>(null)
  const first = canvas.customer?.name?.trim().split(/\s+/)[0]
  const phone = canvas.customer?.phone ?? ''

  async function run(fn: (link: string) => void | Promise<void>) {
    setBusy(true)
    try {
      const link = await quoteLink(canvas)
      if (!canvas.share_token) onShared?.(link.split('/q/')[1])
      await fn(link)
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not make the link') } finally { setBusy(false) }
  }

  const message = (link: string) =>
    `Hi${first ? ` ${first}` : ''}! Ito po ang quote ng SYD Construction Supplies (${canvas.canvas_number}): ${link}\nPindutin ang "I-order ito" para mag-order, o tumawag/text sa ${STORE_CALL_NUMBER}. Salamat po!`

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="sm" variant="outline" className="gap-2 text-emerald-700 border-emerald-200 hover:bg-emerald-50" disabled={busy}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            Send to customer
            {canvas.share_viewed_at && <span className="text-[10px] text-emerald-600">· viewed</span>}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            disabled={!isPhMobile(phone)}
            onSelect={() => run((link) => {
              setText({ link })
              ;(getClient() as any).from('canvases').update({ share_sent_at: new Date().toISOString() }).eq('id', canvas.id).then(() => {})
            })}
          >
            <Send className="h-4 w-4 mr-2" /> Text from store phone{!isPhMobile(phone) && ' (customer has no mobile number)'}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => run(async (link) => { await navigator.clipboard.writeText(message(link)); toast.success('Message with link copied — paste it in Messenger') })}>
            <Copy className="h-4 w-4 mr-2" /> Copy message for Messenger
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => run((link) => { window.open(`${link}?preview=1`, '_blank', 'noopener') })}>
            <Eye className="h-4 w-4 mr-2" /> See what the customer sees
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {text && (
        <SendTextDialog open onOpenChange={(o) => !o && setText(null)} number={phone} defaultMessage={message(text.link)} customerId={canvas.customer?.id} />
      )}
    </>
  )
}
