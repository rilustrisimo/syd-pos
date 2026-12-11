'use client'

import { useMemo, useRef, useState } from 'react'
import { CheckCircle2, Loader2, MessageSquareText, Send, Square, Wand2, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { usePhoneBridgeStatus } from '@/hooks/usePhoneBridge'
import { useLogManualText, useTextsSentToday, useWinbackCandidates, useWinbackMessage } from '@/hooks/useWinback'
import {
  DAILY_TEXT_LIMIT, FALLBACK_TEXTS, TEXT_SPACING_SECONDS, WINBACK_SEGMENTS,
  personalize, segmentsOf, skipReason, type WinbackCandidate, type WinbackSegment,
} from '@/lib/marketing/winback'
import { formatPhone, smsLink } from '@/lib/phone'

const peso = (n: number) => '₱' + Math.round(n).toLocaleString('en-PH')
type RowState = 'queued' | 'sending' | 'sent' | 'failed' | 'manual'

/**
 * Marketing → Text customers: pick a group of past customers, let Gemini
 * draft a short personal Taglish text, and send it from the store phone
 * at a gentle pace (Reply STOP always included, honoured automatically).
 */
export default function TextCustomersPage() {
  const { data: candidates = [], isLoading, error, refetch } = useWinbackCandidates()
  const { data: sentToday = 0, refetch: refetchToday } = useTextsSentToday()
  const { data: bridge } = usePhoneBridgeStatus()
  const write = useWinbackMessage()
  const logManual = useLogManualText()
  const [segment, setSegment] = useState<WinbackSegment>('slipping')
  const [note, setNote] = useState('')
  const [template, setTemplate] = useState(FALLBACK_TEXTS.slipping)
  const [excluded, setExcluded] = useState<Set<string>>(new Set())
  const [rows, setRows] = useState<Record<string, RowState>>({})
  const [running, setRunning] = useState(false)
  const stopRef = useRef(false)

  const bySegment = useMemo(() => {
    const out = Object.fromEntries(Object.keys(WINBACK_SEGMENTS).map((k) => [k, [] as WinbackCandidate[]])) as Record<WinbackSegment, WinbackCandidate[]>
    for (const c of candidates) for (const s of segmentsOf(c)) out[s].push(c)
    for (const k of Object.keys(out) as WinbackSegment[]) out[k].sort((a, b) => b.revenue - a.revenue)
    return out
  }, [candidates])

  const group = bySegment[segment] ?? []
  const eligible = group.filter((c) => !skipReason(c))
  const skipped = group.filter((c) => skipReason(c))
  const left = Math.max(0, DAILY_TEXT_LIMIT - sentToday)
  const chosen = eligible.filter((c) => !excluded.has(c.customer_id) && rows[c.customer_id] !== 'sent' && rows[c.customer_id] !== 'manual').slice(0, left)
  const sample = eligible[0] ?? group[0]
  const preview = sample ? personalize(template, sample) : personalize(template, { name: 'Juan' })

  function pickSegment(s: WinbackSegment) {
    if (running) return
    setSegment(s)
    setTemplate(FALLBACK_TEXTS[s])
    setExcluded(new Set())
    setRows({})
  }

  function draft() {
    write.mutate({ segment, note }, {
      onSuccess: (r) => { setTemplate(r.message); if (r.fallback) toast.info('Gemini is busy — used a ready text. Edit it if you like.') },
      onError: (e) => toast.error(e.message),
    })
  }

  async function sendAll() {
    if (!chosen.length) return
    if (!template.includes('{name}') && !confirm('The text has no {name} — send the same text to everyone?')) return
    setRunning(true)
    stopRef.current = false
    const queue = [...chosen]
    for (let i = 0; i < queue.length; i++) {
      if (stopRef.current) break
      const c = queue[i]
      setRows((r) => ({ ...r, [c.customer_id]: 'sending' }))
      try {
        const res = await fetch('/api/phone/send', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ number: c.phone, message: personalize(template, c), customer_id: c.customer_id, segment }),
        })
        const data = await res.json()
        if (data.sent) setRows((r) => ({ ...r, [c.customer_id]: 'sent' }))
        else {
          setRows((r) => ({ ...r, [c.customer_id]: data.skipped ? 'failed' : 'queued' }))
          if (!data.skipped) { toast.error(data.reason ?? data.error ?? 'Not sent'); break }
        }
      } catch (e) {
        setRows((r) => ({ ...r, [c.customer_id]: 'failed' }))
        toast.error(e instanceof Error ? e.message : 'Not sent')
        break
      }
      refetchToday()
      if (i < queue.length - 1 && !stopRef.current) await new Promise((r) => setTimeout(r, TEXT_SPACING_SECONDS * 1000))
    }
    setRunning(false)
    refetch()
  }

  function markManual(c: WinbackCandidate) {
    logManual.mutate({ customer_id: c.customer_id, phone: c.phone, segment, message: personalize(template, c) }, {
      onSuccess: () => { setRows((r) => ({ ...r, [c.customer_id]: 'manual' })); refetchToday() },
      onError: (e) => toast.error(e.message),
    })
  }

  const canSend = !!bridge?.can_send

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2"><MessageSquareText className="w-6 h-6" /> Text customers</h1>
        <p className="text-sm text-slate-500">Personal texts to past customers from the store phone — so they remember to text their next list to SYD. Every text ends with &quot;Reply STOP&quot;; STOP replies are honoured automatically.</p>
      </div>

      {isLoading ? <p className="text-sm text-slate-400">Loading customers…</p> : error ? (
        <p className="text-sm text-amber-700">{(error as Error).message}</p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {(Object.keys(WINBACK_SEGMENTS) as WinbackSegment[]).map((s) => {
              const all = bySegment[s] ?? []
              const ok = all.filter((c) => !skipReason(c)).length
              return (
                <button key={s} type="button" onClick={() => pickSegment(s)} disabled={running}
                  className={`text-left rounded-lg border p-3 ${segment === s ? 'border-blue-500 bg-blue-50' : 'bg-white hover:border-slate-400'}`}>
                  <p className="text-sm font-semibold">{WINBACK_SEGMENTS[s].label}</p>
                  <p className="text-2xl font-bold">{ok}<span className="text-xs font-normal text-slate-500"> can be texted{all.length > ok ? ` · ${all.length - ok} skipped` : ''}</span></p>
                  <p className="text-[11px] text-slate-500 mt-1">{WINBACK_SEGMENTS[s].who}</p>
                </button>
              )
            })}
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">The text</CardTitle>
                <CardDescription>{'{name}'} becomes each customer&apos;s first name. The store name, number and STOP line are added at the end.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex gap-2">
                  <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional: what to mention (e.g. bagong dating na G.I. sheet ga.26)" disabled={running} />
                  <Button variant="outline" onClick={draft} disabled={write.isPending || running} className="gap-1 shrink-0">
                    {write.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />} Write with AI
                  </Button>
                </div>
                <Textarea value={template} onChange={(e) => setTemplate(e.target.value)} rows={4} disabled={running} />
                <div className="rounded-md bg-slate-100 p-3 text-sm whitespace-pre-wrap">
                  <p className="text-[11px] text-slate-500 mb-1">Preview{sample ? ` for ${sample.name}` : ''} · {preview.length} characters ({Math.ceil(preview.length / 153)} text{preview.length > 160 ? 's' : ''})</p>
                  {preview}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  Send
                  <Badge variant="outline" className={left ? '' : 'bg-red-50 text-red-700'}>{sentToday}/{DAILY_TEXT_LIMIT} today</Badge>
                  {!canSend && <Badge variant="outline" className="bg-amber-50 text-amber-800 border-amber-200">Store phone not connected</Badge>}
                </CardTitle>
                <CardDescription>
                  {canSend
                    ? `Sends from the store phone, one every ${TEXT_SPACING_SECONDS} s (keep this page open). Up to ${DAILY_TEXT_LIMIT} a day so the SIM isn’t flagged as spam.`
                    : 'Connect the store phone in Settings → Store phone to send automatically. Until then, open each text on a phone and mark it sent.'}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {canSend && (
                  <div className="flex gap-2">
                    {running ? (
                      <Button variant="outline" onClick={() => { stopRef.current = true }} className="gap-1"><Square className="w-4 h-4" /> Stop after this one</Button>
                    ) : (
                      <Button onClick={sendAll} disabled={!chosen.length || !template.trim()} className="gap-1">
                        <Send className="w-4 h-4" /> Send to {chosen.length} customer{chosen.length === 1 ? '' : 's'}
                      </Button>
                    )}
                  </div>
                )}
                <ul className="divide-y max-h-[420px] overflow-y-auto rounded-md border">
                  {eligible.map((c) => {
                    const st = rows[c.customer_id]
                    const off = excluded.has(c.customer_id)
                    return (
                      <li key={c.customer_id} className={`flex items-center gap-2 px-3 py-2 text-sm ${off ? 'opacity-50' : ''}`}>
                        <input type="checkbox" checked={!off} disabled={running || !!st} className="accent-blue-600"
                          onChange={() => setExcluded((s) => { const n = new Set(s); if (n.has(c.customer_id)) n.delete(c.customer_id); else n.add(c.customer_id); return n })} />
                        <div className="flex-1 min-w-0">
                          <p className="font-medium truncate">{c.name}</p>
                          <p className="text-[11px] text-slate-500">{formatPhone(c.phone)} · {c.orders} order{c.orders === 1 ? '' : 's'} · {peso(c.revenue)} · last {c.days_since} days ago{c.usual_gap_days ? ` (usually every ${Math.round(c.usual_gap_days)})` : ''}</p>
                        </div>
                        {st === 'sending' && <Loader2 className="w-4 h-4 animate-spin text-slate-400" />}
                        {(st === 'sent' || st === 'manual') && <CheckCircle2 className="w-4 h-4 text-green-600" />}
                        {st === 'failed' && <XCircle className="w-4 h-4 text-red-500" />}
                        {!canSend && !st && !off && (
                          <>
                            <a href={smsLink(c.phone, personalize(template, c))}><Button size="sm" variant="outline" className="h-7 text-xs">Open text</Button></a>
                            <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => markManual(c)} disabled={logManual.isPending}>Mark sent</Button>
                          </>
                        )}
                      </li>
                    )
                  })}
                  {!eligible.length && <li className="px-3 py-6 text-center text-sm text-slate-400">Nobody to text in this group right now.</li>}
                </ul>
                {skipped.length > 0 && (
                  <details className="text-xs text-slate-500">
                    <summary className="cursor-pointer">{skipped.length} skipped</summary>
                    <ul className="mt-1 space-y-0.5">{skipped.map((c) => <li key={c.customer_id}>{c.name} — {skipReason(c)}</li>)}</ul>
                  </details>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  )
}
