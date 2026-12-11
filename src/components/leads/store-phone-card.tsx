'use client'

import { useState } from 'react'
import { Copy, KeyRound, Loader2, Smartphone } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { useNewPhoneKey, usePhoneBridgeStatus, useSetSendWebhook } from '@/hooks/usePhoneBridge'

const ago = (iso: string) => {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000)
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`
}

/**
 * Settings → Store phone: connects the store's Android phone (MacroDroid)
 * so its calls and texts become leads, and texts can be sent from the
 * store's own number. Setup steps: docs/store-phone-setup.md.
 */
export function StorePhoneCard() {
  const { data: status, isLoading } = usePhoneBridgeStatus()
  const newKey = useNewPhoneKey()
  const setWebhook = useSetSendWebhook()
  const [key, setKey] = useState<string | null>(null)
  const [webhook, setWebhookUrl] = useState('')
  const eventsUrl = typeof window !== 'undefined' ? `${window.location.origin}/api/phone/events` : '/api/phone/events'

  const copy = (text: string, what: string) => navigator.clipboard.writeText(text).then(() => toast.success(`${what} copied`))

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <Smartphone className="h-5 w-5" />
          <CardTitle>Store phone</CardTitle>
          {status?.last_event_at && <Badge variant="outline" className="bg-green-50 text-green-700 border-green-200">Last call/text {ago(status.last_event_at)}</Badge>}
        </div>
        <CardDescription>
          Connect the store&apos;s Android phone (free MacroDroid app): every call and text becomes a lead here, and staff can text customers from the store&apos;s own number. Suppliers, staff and numbers marked &quot;Not a lead&quot; are skipped.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : !status ? (
          <p className="text-amber-700">Run migration 00122_leads_sources.sql in the Supabase SQL editor first.</p>
        ) : (
          <>
            <div className="space-y-2">
              <p className="font-medium">1. Calls and texts → leads</p>
              <div className="flex items-center gap-2 flex-wrap">
                <code className="rounded bg-slate-100 px-2 py-1 text-xs">{eventsUrl}</code>
                <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={() => copy(eventsUrl, 'Link')}><Copy className="w-3 h-3" /> Copy</Button>
              </div>
              {key ? (
                <div className="rounded-md border border-amber-200 bg-amber-50 p-2 space-y-1">
                  <p className="text-xs text-amber-800">Phone key — copy it into MacroDroid now. It&apos;s shown only once; making a new key disconnects the old one.</p>
                  <div className="flex items-center gap-2"><code className="text-xs break-all">{key}</code><Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={() => copy(key, 'Key')}><Copy className="w-3 h-3" /> Copy</Button></div>
                </div>
              ) : (
                <Button size="sm" variant="outline" className="gap-1" disabled={newKey.isPending}
                  onClick={() => newKey.mutate(undefined, { onSuccess: setKey, onError: (e) => toast.error(e.message) })}>
                  <KeyRound className="w-3.5 h-3.5" /> {status.has_key ? 'Make a new phone key' : 'Make the phone key'}
                </Button>
              )}
              <p className="text-xs text-slate-500">{status.has_key ? 'A key is set.' : 'No key yet (admins only).'} The phone sends it in the header <code>x-syd-phone-secret</code>.</p>
            </div>

            <div className="space-y-2">
              <p className="font-medium">2. Send texts from the store phone</p>
              <div className="flex items-center gap-2 flex-wrap">
                <Input value={webhook} onChange={(e) => setWebhookUrl(e.target.value)} placeholder={status.can_send ? 'Connected — paste a new link to replace it' : 'https://trigger.macrodroid.com/…/syd-send'} className="max-w-xl" />
                <Button size="sm" disabled={setWebhook.isPending || !webhook.trim()}
                  onClick={() => setWebhook.mutate(webhook, { onSuccess: () => { toast.success('Store phone connected for sending'); setWebhookUrl('') }, onError: (e) => toast.error(e.message) })}>
                  Save
                </Button>
              </div>
              <p className="text-xs text-slate-500">{status.can_send ? 'Sending is connected.' : 'Not connected — texts fall back to a QR code the store phone scans.'} The POS adds <code>?phone=…&amp;msg=…</code> to this link.</p>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}
