/**
 * POST /api/content/check-narration  { suggestion_id }
 *   → { checked, spoken: [{ tag, line, heard }] }
 *
 * Listens to the post's current narration (free Gemini text model) and
 * reports delivery tags the voice read out loud, e.g. "[excited]" spoken
 * as "Excited para sa…". Called by the reel script panel right after a
 * narration is made; costs no voice (TTS) requests.
 */

import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { requireMarketingStaff } from '@/lib/marketing/staff-auth'
import { findSpokenTags } from '@/lib/marketing/voice-check'

export const maxDuration = 60

export async function POST(request: Request) {
  try {
    const supabase = await createClient()
    const auth = await requireMarketingStaff(supabase as any)
    if (auth.error) return auth.error
    const { suggestion_id } = await request.json() as { suggestion_id?: string }
    if (!suggestion_id) return NextResponse.json({ error: 'suggestion_id is required' }, { status: 400 })

    const { data: s } = await (supabase as any)
      .from('content_suggestions')
      .select('voice_script, voice:content_media!content_suggestions_voice_media_id_fkey(storage_key, mime_type)')
      .eq('id', suggestion_id)
      .single()
    if (!s?.voice?.storage_key || !s.voice_script) return NextResponse.json({ checked: false, spoken: [] })
    if (!/\[[^\]]+\]/.test(s.voice_script)) return NextResponse.json({ checked: true, spoken: [] })

    const base = (process.env.NEXT_PUBLIC_CLOUDFLARE_R2_PUBLIC_URL ?? '').replace(/\/$/, '')
    const res = await fetch(`${base}/${s.voice.storage_key}`)
    if (!res.ok) return NextResponse.json({ checked: false, spoken: [] })
    const audio = Buffer.from(await res.arrayBuffer())
    const lines = String(s.voice_script).split('\n').map((l) => l.trim()).filter(Boolean)
    return NextResponse.json(await findSpokenTags(audio, s.voice.mime_type || 'audio/wav', lines))
  } catch (err: any) {
    console.error('[check-narration]', err)
    return NextResponse.json({ checked: false, spoken: [] })
  }
}
