/**
 * POST /api/print-kit/write { brief, format, layout? }
 *
 * Gemini (free tier) writes the texts for a print design: kicker, headline,
 * highlighted words, sub line, bullets, body, badge, call-to-action label,
 * footer, plus a suggested layout / colour theme and a photo idea. The phone
 * number, address and prices are never written by the AI.
 */

import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { requireMarketingStaff } from '@/lib/marketing/staff-auth'
import { BUSINESS_CONTEXT } from '@/lib/marketing/brand'
import { GeminiError, geminiJson } from '@/lib/marketing/gemini'
import { LAYOUTS, PRINT_FORMATS, THEMES, type LayoutId, type PrintFormatId, type ThemeId } from '@/lib/print-design'

export const maxDuration = 60

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    kicker: { type: 'STRING' },
    headline: { type: 'STRING' },
    highlight: { type: 'STRING' },
    sub: { type: 'STRING' },
    bullets: { type: 'ARRAY', items: { type: 'STRING' } },
    body: { type: 'STRING' },
    badge: { type: 'STRING' },
    cta: { type: 'STRING' },
    footer: { type: 'STRING' },
    layout: { type: 'STRING', enum: Object.keys(LAYOUTS) },
    theme: { type: 'STRING', enum: Object.keys(THEMES) },
    photo_prompt: { type: 'STRING' },
  },
  required: ['kicker', 'headline', 'highlight', 'sub', 'bullets', 'body', 'badge', 'cta', 'footer', 'layout', 'theme', 'photo_prompt'],
}

const SYSTEM = `You write the words for printed materials of a hardware store: calling
cards, tarpaulins, banners, notices, signs, flyers and stickers.

${BUSINESS_CONTEXT}

Customers are local builders, foremen, masons and homeowners in rural
Bukidnon. Write natural Taglish (simple Filipino + English); no Bisaya.
Print is read in seconds from a distance: SHORT words, one idea.

Fields:
- kicker: tiny line above the headline (≤ 5 words), or "".
- headline: the main message (≤ 6 words; signs ≤ 3 words).
- highlight: 1–2 words copied EXACTLY from the headline to colour, or "".
- sub: one supporting line (≤ 12 words), or "".
- bullets: 0–5 short points (≤ 7 words each). Notices may use them for rules or hours.
- body: a short paragraph ONLY for notices (≤ 40 words), else "".
- badge: a 1–2 word sticker like "BAGO!" or "LIBRE QUOTE", or "".
- cta: the label above the phone number, e.g. "Tawag / Text:" or "I-text ang listahan:".
- footer: a sign-off for notices (e.g. "— Pamunuan"), else "".
- layout: ${Object.entries(LAYOUTS).map(([k, v]) => `${k} (${v.hint})`).join('; ')}.
- theme: ${Object.entries(THEMES).map(([k, v]) => `${k} (${v.label})`).join(', ')}. Use red only for sales/promos, white for notices.
- photo_prompt: if the layout uses a photo, describe a realistic photo (English, no text in it); else "".

Rules: NEVER write a phone number, address, price, discount, percentage or
promise (delivery time, stock) — the store's real number is added
automatically; leave any price blank like "₱___" only if the brief asks for
a price list. Calling or texting the store is always the first call to action.
Keep facts to what the brief says.`

export async function POST(request: Request) {
  try {
    const supabase = await createClient()
    const auth = await requireMarketingStaff(supabase as any)
    if (auth.error) return auth.error
    const { brief, format, layout } = await request.json() as { brief?: string; format?: PrintFormatId; layout?: LayoutId }
    const text = String(brief ?? '').trim().slice(0, 800)
    if (!text) return NextResponse.json({ error: 'Describe what the print is for first.' }, { status: 400 })
    const f = PRINT_FORMATS[format ?? 'a4'] ?? PRINT_FORMATS.a4

    const out = await geminiJson<{
      kicker: string; headline: string; highlight: string; sub: string; bullets: string[]; body: string
      badge: string; cta: string; footer: string; layout: LayoutId; theme: ThemeId; photo_prompt: string
    }>({
      feature: 'print-design',
      system: SYSTEM,
      prompt: `Print: ${f.label} (${f.w} × ${f.h} in).${layout ? ` Current layout: ${layout}.` : ''}\nBrief from the owner: ${text}`,
      schema: SCHEMA,
      maxOutputTokens: 1500,
      temperature: 0.8,
    })

    // Belt and braces: drop anything that looks like a phone number.
    const clean = (s: unknown) => String(s ?? '').replace(/(\+?63|0)9\d{2}[\s-]?\d{3}[\s-]?\d{4}/g, '').trim()
    const headline = clean(out.headline)
    const highlight = clean(out.highlight)
    return NextResponse.json({
      kicker: clean(out.kicker), headline,
      highlight: highlight && headline.toLowerCase().includes(highlight.toLowerCase()) ? highlight : '',
      sub: clean(out.sub), bullets: (out.bullets ?? []).map(clean).filter(Boolean).slice(0, 6),
      body: clean(out.body), badge: clean(out.badge).slice(0, 14), cta: clean(out.cta) || 'Tawag / Text:', footer: clean(out.footer),
      layout: out.layout in LAYOUTS ? out.layout : undefined,
      theme: out.theme in THEMES ? out.theme : undefined,
      photo_prompt: String(out.photo_prompt ?? '').trim(),
    })
  } catch (err: any) {
    if (err instanceof GeminiError) return NextResponse.json({ error: err.message }, { status: 502 })
    console.error('[print-kit/write]', err)
    return NextResponse.json({ error: err?.message || 'Writing failed' }, { status: 500 })
  }
}
