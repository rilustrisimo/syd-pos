/**
 * POST /api/content/test-voice { text, voice }
 *
 * Reads a few tricky words or one line aloud with the MAIN Gemini voice
 * (same model as the final narration, so the pronunciation matches) and
 * returns the WAV — nothing is stored. Costs one final-voice request. Lets staff check spellings like "Es-Way-Dee" before spending a
 * whole narration. Admin/manager only.
 */

import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { GeminiTtsError, testVoice } from '@/lib/marketing/gemini-tts'
import { TTS_TEST_MODELS } from '@/lib/marketing/tts-quota'
import { getNarrationVoice, geminiVoiceName } from '@/lib/marketing/voices'
import { joinWav } from '@/lib/marketing/wav'
import { voiceText } from '@/lib/marketing/voice-direction'

export const maxDuration = 30
const MAX_CHARS = 300

export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  const { data: staff } = await supabase.from('users').select('role').eq('id', user.id).single() as { data: { role: string } | null }
  if (!staff || !['admin', 'manager'].includes(staff.role)) return NextResponse.json({ error: 'Not authorized' }, { status: 403 })

  const { text, voice: voiceId } = await request.json() as { text?: string; voice?: string }
  const clean = (text ?? '').replace(/\s+/g, ' ').trim()
  if (!clean) return NextResponse.json({ error: 'Type the words to test first.' }, { status: 400 })
  if (clean.length > MAX_CHARS) return NextResponse.json({ error: `Keep the test short (max ${MAX_CHARS} characters).` }, { status: 400 })
  const voice = getNarrationVoice(voiceId)
  try {
    // Cloud voices can't preview Gemini pronunciation; always test with a Gemini voice.
    const name = voice.kind === 'gemini' ? geminiVoiceName(voice) : 'Kore'
    const { audio } = await testVoice(voiceText(clean), name, TTS_TEST_MODELS)
    return new NextResponse(Buffer.from(joinWav([audio])), { headers: { 'Content-Type': 'audio/wav', 'Cache-Control': 'no-store' } })
  } catch (err) {
    const limited = err instanceof GeminiTtsError && err.rateLimited
    const busy = err instanceof GeminiTtsError && err.perMinute
    console.error('[test-voice]', err instanceof Error ? err.message : err)
    return NextResponse.json(
      { error: limited ? 'The final voice is used up for today — it resets at midnight Pacific (3–4 PM in the Philippines).'
          : busy ? 'Too many voice requests this minute — wait a minute and try again.'
          : 'The voice test failed — try again.' },
      { status: limited || busy ? 429 : 502 },
    )
  }
}
