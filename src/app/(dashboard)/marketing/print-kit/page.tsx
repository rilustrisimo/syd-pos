'use client'

import { useState } from 'react'
import { Loader2, Plus, Printer, QrCode } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { PrintDesignsPanel } from '@/components/print/print-designs-panel'
import { useCreateQrLink, useQrLinks, useToggleQrLink } from '@/hooks/useQrLinks'
import { useAllActiveReferrers } from '@/hooks/useReferrers'
import { CHANNEL_TEMPLATE, PRINT_TEMPLATES, QR_CHANNEL_LABELS, QR_TARGETS, qrTargetUrl, type PrintTemplate, type QrChannel } from '@/lib/print-kit'

const peso = (n: number) => '₱' + Number(n).toLocaleString('en-PH', { maximumFractionDigits: 0 })

/**
 * Marketing → Print kit: make a QR code per print run (calling cards,
 * flyers, tarp, truck, a foreman's cards), print the design, and see which
 * one brings scans, leads and orders.
 */
export default function PrintKitPage() {
  const { data: links = [], isLoading, error } = useQrLinks()
  const create = useCreateQrLink()
  const toggle = useToggleQrLink()
  const { data: referrers = [] } = useAllActiveReferrers()
  const [label, setLabel] = useState('')
  const [channel, setChannel] = useState<QrChannel>('card')
  const [target, setTarget] = useState('/listahan')
  const [referrerId, setReferrerId] = useState<string>('')

  function handleCreate() {
    const referrer = (referrers as { id: string; name: string }[]).find((r) => r.id === referrerId)
    const name = label.trim() || (channel === 'referrer' && referrer ? `${referrer.name} cards` : `${QR_CHANNEL_LABELS[channel]} ${new Date().toLocaleDateString('en-PH', { month: 'short', year: 'numeric' })}`)
    if (channel === 'referrer' && !referrerId) { toast.error('Pick the foreman / referrer'); return }
    create.mutate({ label: name, channel, target, referrer_id: channel === 'referrer' ? referrerId : null }, {
      onSuccess: (q) => { toast.success(`QR code ${q.code} ready — print it below`); setLabel('') },
      onError: (e) => toast.error(e.message),
    })
  }

  const openPrint = (code: string, template: PrintTemplate) => window.open(`/print-kit/${code}/${template}`, '_blank', 'noopener')

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2"><QrCode className="w-6 h-6" /> Print kit</h1>
        <p className="text-sm text-slate-500">Design and print calling cards, tarps, banners, notices, signs and flyers. Add a QR code per print run to see which one brings customers.</p>
      </div>

      <PrintDesignsPanel />

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">New QR code</CardTitle>
          <CardDescription>Make one per print run — e.g. &quot;Calling cards Dec&quot;, &quot;Tarp at store&quot;, &quot;Barangay hall flyer&quot;, or a foreman&apos;s own cards (their orders are tagged with them for commission).</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2 items-end">
          <label className="text-xs text-slate-500 space-y-1">
            <span>For</span>
            <Select value={channel} onValueChange={(v) => setChannel(v as QrChannel)}>
              <SelectTrigger className="w-52"><SelectValue /></SelectTrigger>
              <SelectContent>{(Object.keys(QR_CHANNEL_LABELS) as QrChannel[]).map((c) => <SelectItem key={c} value={c}>{QR_CHANNEL_LABELS[c]}</SelectItem>)}</SelectContent>
            </Select>
          </label>
          {channel === 'referrer' && (
            <label className="text-xs text-slate-500 space-y-1">
              <span>Foreman / referrer</span>
              <Select value={referrerId} onValueChange={setReferrerId}>
                <SelectTrigger className="w-52"><SelectValue placeholder="Pick one" /></SelectTrigger>
                <SelectContent>{(referrers as { id: string; name: string }[]).map((r) => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}</SelectContent>
              </Select>
            </label>
          )}
          <label className="text-xs text-slate-500 space-y-1 flex-1 min-w-[200px]">
            <span>Name (optional)</span>
            <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Tarp at the store, Dec 2026" />
          </label>
          <label className="text-xs text-slate-500 space-y-1">
            <span>Opens</span>
            <Select value={target} onValueChange={setTarget}>
              <SelectTrigger className="w-72"><SelectValue /></SelectTrigger>
              <SelectContent>{QR_TARGETS.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}</SelectContent>
            </Select>
          </label>
          <Button onClick={handleCreate} disabled={create.isPending} className="gap-1">
            {create.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} Make QR code
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="py-12 text-center text-sm text-slate-400">Loading…</div>
          ) : error ? (
            <div className="py-12 text-center text-sm text-amber-700">{(error as Error).message}</div>
          ) : !links.length ? (
            <div className="py-12 text-center text-sm text-slate-400">No QR codes yet — make the first one above.</div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>QR code</TableHead>
                  <TableHead className="text-right">Scans</TableHead>
                  <TableHead className="text-right">Leads</TableHead>
                  <TableHead className="text-right">Orders</TableHead>
                  <TableHead>Print</TableHead>
                  <TableHead>Active</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {links.map((q) => (
                  <TableRow key={q.id} className={q.is_active ? '' : 'opacity-50'}>
                    <TableCell>
                      <p className="font-medium text-sm">{q.label}</p>
                      <p className="text-xs text-slate-500">
                        <Badge variant="outline" className="mr-1 text-[10px]">{QR_CHANNEL_LABELS[q.channel]}</Badge>
                        <span className="font-mono">{qrTargetUrl(q.code).replace(/^https?:\/\//, '')}</span>
                        {q.referrer && <> · for {q.referrer.name}</>}
                      </p>
                    </TableCell>
                    <TableCell className="text-right font-semibold">{q.scans}</TableCell>
                    <TableCell className="text-right">{q.leads ?? 0}</TableCell>
                    <TableCell className="text-right">{q.orders ?? 0}{(q.order_value ?? 0) > 0 && <span className="block text-[11px] text-slate-500">{peso(q.order_value ?? 0)}</span>}</TableCell>
                    <TableCell>
                      <Select value="" onValueChange={(t) => openPrint(q.code, t as PrintTemplate)}>
                        <SelectTrigger className="h-8 w-48 text-xs"><Printer className="w-3.5 h-3.5" /><SelectValue placeholder={`Print ${PRINT_TEMPLATES[CHANNEL_TEMPLATE[q.channel]].label.split(' (')[0].toLowerCase()}…`} /></SelectTrigger>
                        <SelectContent>
                          {(Object.keys(PRINT_TEMPLATES) as PrintTemplate[]).map((t) => <SelectItem key={t} value={t}>{PRINT_TEMPLATES[t].label}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </TableCell>
                    <TableCell><Switch checked={q.is_active} onCheckedChange={(v) => toggle.mutate({ id: q.id, is_active: v })} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <p className="text-xs text-slate-500">
        Tips: hand a card with every sale and delivery; put a tarp at the store and a flyer at the barangay hall and partner sari-sari stores; give regular foremen and masons their own cards. A turned-off code still opens the &quot;send your list&quot; page, but stops counting.
      </p>
    </div>
  )
}
