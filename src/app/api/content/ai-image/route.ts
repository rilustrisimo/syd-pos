/**
 * GET  /api/content/ai-image             → { used, cap, configured }
 * POST /api/content/ai-image { prompt }  → { media, url, used, cap }
 *
 * AI photos for the post designer (FLUX.1 schnell on Cloudflare Workers AI,
 * free daily allowance, capped — see ai-image.ts). The image is saved to
 * the media library and returned for the slide.
 */

import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { requireMarketingStaff } from '@/lib/marketing/staff-auth'
import { AI_IMAGE_DAILY_CAP, AiImageError, aiImagesConfigured, aiImagesUsedToday, generateAiImage } from '@/lib/marketing/ai-image'

export const maxDuration = 60

export async function GET() {
  const supabase = await createClient()
  const auth = await requireMarketingStaff(supabase as any)
  if (auth.error) return auth.error
  return NextResponse.json({ used: await aiImagesUsedToday(supabase), cap: AI_IMAGE_DAILY_CAP, configured: aiImagesConfigured() })
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient()
    const auth = await requireMarketingStaff(supabase as any)
    if (auth.error) return auth.error
    const { prompt } = await request.json() as { prompt?: string }
    const { media, url } = await generateAiImage(supabase, String(prompt ?? ''), auth.userId)
    return NextResponse.json({ media, url, used: await aiImagesUsedToday(supabase), cap: AI_IMAGE_DAILY_CAP })
  } catch (err: any) {
    if (err instanceof AiImageError) return NextResponse.json({ error: err.message }, { status: err.status })
    console.error('[ai-image]', err)
    return NextResponse.json({ error: err?.message || 'AI image failed' }, { status: 500 })
  }
}
