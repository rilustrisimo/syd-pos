/**
 * GET /api/content/voice-usage
 *
 * Today's Gemini voice requests per model and each model's learned daily
 * limit (lib/marketing/tts-quota.ts), for the counter in Script & voice.
 */

import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { readTtsUsage } from '@/lib/marketing/gemini-tts'

export async function GET() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  return NextResponse.json(await readTtsUsage(), { headers: { 'Cache-Control': 'no-store' } })
}
