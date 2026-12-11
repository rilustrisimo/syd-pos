/**
 * POST /api/phone/events
 *   header x-syd-phone-secret: <the phone's key from Settings → Store phone>
 *   fields (query parameters, JSON or form): { type: 'call' | 'missed_call' | 'sms', number, body? }
 *
 * Called by MacroDroid on the store's Android phone for every incoming
 * call, missed call and text (see docs/store-phone-setup.md). The database
 * function record_phone_event (migration 00122) checks the key, skips
 * suppliers / staff / ignored numbers, links known customers and opens a
 * lead for new numbers — which rings the POS bell like a website lead.
 * No login: the key is the only credential, so it's checked in the database.
 */

import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

const TYPES = new Set(['call', 'missed_call', 'sms'])

async function readBody(request: Request): Promise<Record<string, string>> {
  const type = request.headers.get('content-type') ?? ''
  if (type.includes('application/json')) return await request.json().catch(() => ({}))
  if (type.includes('form')) return Object.fromEntries((await request.formData()).entries()) as Record<string, string>
  // MacroDroid may send plain text; accept query-string style too.
  const text = await request.text().catch(() => '')
  try { return JSON.parse(text) } catch { return Object.fromEntries(new URLSearchParams(text)) }
}

export async function POST(request: Request) {
  const query = new URL(request.url).searchParams
  const secret = request.headers.get('x-syd-phone-secret') ?? query.get('key')
  // MacroDroid's "query parameters" encode text safely, so fields may come in the URL.
  const body = { ...Object.fromEntries([...query.entries()].filter(([k]) => k !== 'key')), ...(await readBody(request)) }
  const type = String(body.type ?? '').trim().toLowerCase()
  const number = String(body.number ?? body.from ?? '').trim()
  if (!secret) return NextResponse.json({ ok: false, error: 'Missing key' }, { status: 401 })
  if (!TYPES.has(type) || !number) return NextResponse.json({ ok: false, error: 'type and number are required' }, { status: 400 })

  const supabase = await createClient()
  const { data, error } = await (supabase as any).rpc('record_phone_event', {
    p_secret: secret,
    p_type: type,
    p_number: number,
    p_body: body.body ? String(body.body).slice(0, 1000) : null,
  })
  if (error) {
    console.error('[phone/events]', error.message)
    const migration = /record_phone_event/.test(error.message)
    return NextResponse.json({ ok: false, error: migration ? 'Run migration 00122_leads_sources.sql' : 'Could not record the event' }, { status: 500 })
  }
  if (data?.error === 'bad_secret') return NextResponse.json({ ok: false, error: 'Wrong key' }, { status: 401 })
  return NextResponse.json(data)
}
