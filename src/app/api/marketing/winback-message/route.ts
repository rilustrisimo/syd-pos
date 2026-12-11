/**
 * POST /api/marketing/winback-message  { segment, note? }  → { message }
 *
 * Gemini (free tier) writes the text for a group of past customers
 * (Marketing → Text customers): short, personal, Taglish, with {name}
 * where the first name goes. The STOP footer is added in code
 * (winback.ts), never by the model. Falls back to a ready text.
 */

import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { requireMarketingStaff } from '@/lib/marketing/staff-auth'
import { geminiJson } from '@/lib/marketing/gemini'
import { BUSINESS_CONTEXT } from '@/lib/marketing/brand'
import { FALLBACK_TEXTS, WINBACK_SEGMENTS, type WinbackSegment } from '@/lib/marketing/winback'

export const maxDuration = 60

const SYSTEM = `You write SMS texts for SYD Construction Supplies to its own past customers.
${BUSINESS_CONTEXT}

Rules:
- Taglish, warm and personal, like the store owner texting a suki — not an ad.
- Start with "Hi {name}!" ({name} is replaced with the customer's first name; keep it exactly).
- 140 to 210 characters. No emoji. No links. No hashtags.
- No prices, discounts, promos or delivery promises unless the note below gives them.
- End by inviting them to reply / text their materials list (or a photo of it).
- Do NOT add the store name, phone number or a STOP line — they are added automatically.`

export async function POST(request: Request) {
  const supabase = await createClient()
  const auth = await requireMarketingStaff(supabase as any)
  if (auth.error) return auth.error
  const { segment, note } = await request.json() as { segment?: WinbackSegment; note?: string }
  if (!segment || !(segment in WINBACK_SEGMENTS)) return NextResponse.json({ error: 'Pick a group' }, { status: 400 })

  try {
    const r = await geminiJson<{ message: string }>({
      feature: 'winback-text',
      system: SYSTEM,
      prompt: `Who: ${WINBACK_SEGMENTS[segment].who}\nGoal: ${WINBACK_SEGMENTS[segment].brief}${note?.trim() ? `\nStore's note for this text (use it): ${note.trim().slice(0, 300)}` : ''}\n\nWrite one text.`,
      schema: { type: 'OBJECT', properties: { message: { type: 'STRING' } }, required: ['message'] },
      maxOutputTokens: 400,
      temperature: 0.9,
    })
    let message = (r.message ?? '').replace(/\s+/g, ' ').trim()
    if (!/\{name\}/i.test(message)) message = message.replace(/^(hi|hello)[^!,.]*[!,.]?\s*/i, '').replace(/^/, 'Hi {name}! ')
    if (message.length < 40 || message.length > 320) throw new Error('unusable length')
    return NextResponse.json({ message })
  } catch {
    return NextResponse.json({ message: FALLBACK_TEXTS[segment], fallback: true })
  }
}
