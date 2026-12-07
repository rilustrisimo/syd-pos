/**
 * POST /api/content/render-design  { suggestion_id, design }
 *
 * Saves the designer's design and renders its slides at 1080x1350 (4:5,
 * the tallest size both the Facebook and Instagram feeds show uncropped)
 * with next/og — the same markup as the live preview. Each slide is
 * uploaded to R2 as a content_media row; the post gets them in order as
 * creative_slide_ids, and the first one as creative_media_id.
 *
 * Returns { media: [...] } in slide order.
 */

import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { requireMarketingStaff } from '@/lib/marketing/staff-auth'
import { sanitizeDesign } from '@/lib/marketing/post-design'
import { renderDesign, uploadToR2 } from '@/lib/marketing/design-render'

export const maxDuration = 60

export async function POST(request: Request) {
  try {
    const supabase = await createClient()
    const auth = await requireMarketingStaff(supabase as any)
    if (auth.error) return auth.error
    const db = supabase as any

    const body = await request.json() as { suggestion_id?: string; design?: unknown }
    if (!body.suggestion_id) return NextResponse.json({ error: 'suggestion_id is required' }, { status: 400 })
    const design = sanitizeDesign(body.design)
    if (!design) return NextResponse.json({ error: 'The design is empty — reopen the designer and try again.' }, { status: 400 })

    const { data: s } = await db.from('content_suggestions').select('id').eq('id', body.suggestion_id).single()
    if (!s) return NextResponse.json({ error: 'Post not found' }, { status: 404 })

    const slides = await renderDesign(design, new URL(request.url).origin)

    const stamp = Date.now()
    const batch = crypto.randomUUID()
    const media = []
    for (const [i, slide] of slides.entries()) {
      const key = `creatives/designs/${batch}-${i + 1}.${slide.ext}`
      await uploadToR2(key, slide.body, slide.contentType)
      const { data: row, error } = await db.from('content_media').insert({
        media_type: 'image',
        storage_key: key,
        original_filename: slides.length > 1
          ? `design-${design.pattern}-${stamp}-slide-${i + 1}-of-${slides.length}.${slide.ext}`
          : `design-${design.pattern}-${stamp}.${slide.ext}`,
        mime_type: slide.contentType,
        size_bytes: slide.body.byteLength,
        uploaded_by: auth.userId,
      }).select('id, media_type, storage_key, original_filename').single()
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      media.push(row)
    }

    const { error: attachErr } = await db.from('content_suggestions').update({
      post_design: design,
      creative_media_id: media[0].id,
      creative_slide_ids: media.map((m) => m.id),
    }).eq('id', s.id)
    if (attachErr) {
      const migration = /post_design|creative_slide_ids/.test(attachErr.message)
      return NextResponse.json({ error: migration ? 'Run migration 00121_post_designs.sql in the Supabase SQL editor first.' : attachErr.message }, { status: 500 })
    }

    return NextResponse.json({ media })
  } catch (err: any) {
    console.error('[render-design]', err)
    return NextResponse.json({ error: err?.message || 'Failed to make the images' }, { status: 500 })
  }
}
