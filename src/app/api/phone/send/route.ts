/**
 * POST /api/phone/send  { number, message, order_id?, customer_id? }
 *
 * Sends a text from the store's own SIM: calls the MacroDroid webhook on
 * the store's Android phone (?phone=…&msg=… fills the macro's variables,
 * then its Send SMS action sends it). Free on an unlimited-text promo, and
 * customers see the store's real number. Logged as an 'sms_out' phone event.
 *
 * Returns { sent: true } or { sent: false, reason } — the browser then
 * offers the sms: link / QR fallback.
 */

import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { normalizePhone, isPhMobile } from '@/lib/phone'
import { DAILY_TEXT_LIMIT } from '@/lib/marketing/winback'

export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  const db = supabase as any

  const body = await request.json() as { number?: string; message?: string; order_id?: string; customer_id?: string; segment?: string }
  const number = normalizePhone(body.number ?? '')
  const message = (body.message ?? '').trim()
  if (!isPhMobile(number)) return NextResponse.json({ error: 'Not a valid mobile number (09XX XXX XXXX)' }, { status: 400 })
  if (!message) return NextResponse.json({ error: 'Write the message first' }, { status: 400 })
  if (message.length > 459) return NextResponse.json({ error: 'Message is too long for one text (max 459 characters = 3 SMS)' }, { status: 400 })

  // Win-back texts (Marketing → Text customers): daily cap, opt-outs, logged in contact_log.
  const segment = body.segment ? String(body.segment).slice(0, 40) : null
  const log = (status: 'sent' | 'failed', err?: string) => segment
    ? db.from('contact_log').insert({ customer_id: body.customer_id ?? null, phone: number, segment, message, status, error: err ?? null, sent_by: user.id })
    : Promise.resolve()
  if (segment) {
    // Midnight in Manila (UTC+8, no daylight saving).
    const DAY = 86_400_000, PH = 8 * 3_600_000
    const manilaMidnight = new Date(Math.floor((Date.now() + PH) / DAY) * DAY - PH)
    const { count } = await db.from('contact_log').select('id', { count: 'exact', head: true })
      .not('segment', 'is', null).eq('status', 'sent').gte('sent_at', manilaMidnight.toISOString())
    if ((count ?? 0) >= DAILY_TEXT_LIMIT) return NextResponse.json({ sent: false, limit: true, reason: `Today’s limit of ${DAILY_TEXT_LIMIT} customer texts is reached (keeps the SIM from being flagged). Continue tomorrow.` })
    const { data: out } = await db.from('sms_opt_outs').select('number').eq('number', number).maybeSingle()
    if (out) return NextResponse.json({ sent: false, skipped: true, reason: 'This number replied STOP.' })
  }

  const { data: webhook, error } = await db.rpc('phone_send_webhook')
  if (error) return NextResponse.json({ sent: false, reason: /phone_send_webhook/.test(error.message) ? 'Run migration 00122 first' : error.message })
  if (!webhook) return NextResponse.json({ sent: false, reason: 'The store phone isn’t connected for sending yet (Settings → Store phone).' })

  const url = new URL(webhook)
  url.searchParams.set('phone', number)
  url.searchParams.set('msg', message)
  try {
    const res = await fetch(url, { method: 'GET', signal: AbortSignal.timeout(10_000) })
    if (!res.ok) { await log('failed', `HTTP ${res.status}`); return NextResponse.json({ sent: false, reason: `The phone didn’t accept it (HTTP ${res.status})` }) }
  } catch (e) {
    await log('failed', e instanceof Error ? e.message : String(e))
    return NextResponse.json({ sent: false, reason: `Couldn’t reach the phone: ${e instanceof Error ? e.message : e}` })
  }
  await log('sent')

  await db.from('phone_events').insert({
    type: 'sms_out', number, body: message, sent_by: user.id,
    online_order_id: body.order_id ?? null, customer_id: body.customer_id ?? null,
  })
  if (body.customer_id) await db.from('customers').update({ last_texted_at: new Date().toISOString() }).eq('id', body.customer_id)
  return NextResponse.json({ sent: true })
}
