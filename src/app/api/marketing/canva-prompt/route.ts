/**
 * POST /api/marketing/canva-prompt  { idea_id? | suggestion_id?, pattern? }
 *
 * (Re)generates a detailed Canva prompt for an image/carousel post:
 * Gemini designs the post as a structured spec on one curated layout
 * pattern (picked to suit the creative style, and different from the
 * previous prompt's, unless one is requested), then the spec is formatted
 * with SYD's fixed brand kit (canva-prompt.ts).
 *
 * The spec itself is saved too (design_spec) — the in-app designer builds
 * the same design from it. Saved on the idea (or, for a Feed post made
 * without an idea, on the suggestion). Returns { creative_prompt, pattern }.
 */

import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { requireMarketingStaff } from '@/lib/marketing/staff-auth'
import { GeminiError } from '@/lib/marketing/gemini'
import { DesignSpecError, generateDesignSpec } from '@/lib/marketing/design-spec'

export const maxDuration = 60

export async function POST(request: Request) {
  try {
    const supabase = await createClient()
    const auth = await requireMarketingStaff(supabase as any)
    if (auth.error) return auth.error

    const body = await request.json() as { idea_id?: string; suggestion_id?: string; pattern?: string }
    const { creative_prompt, pattern } = await generateDesignSpec(supabase as any, body)
    return NextResponse.json({ creative_prompt, pattern })
  } catch (err: any) {
    if (err instanceof GeminiError) return NextResponse.json({ error: err.message }, { status: 502 })
    if (err instanceof DesignSpecError) return NextResponse.json({ error: err.message }, { status: err.status })
    console.error('[canva-prompt]', err)
    return NextResponse.json({ error: err?.message || 'Failed to generate the Canva prompt' }, { status: 500 })
  }
}
