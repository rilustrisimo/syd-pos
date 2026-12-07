/**
 * POST /api/content/post-design  { suggestion_id, redesign?, pattern? }
 *
 * Opens the in-app designer for an image/carousel Feed post. Returns the
 * saved design when there is one (and the Canva prompt hasn't been
 * regenerated since); otherwise builds a design from the post's design
 * spec — the same spec that wrote the Canva prompt — and fills in photos.
 * With redesign (or when the post has no spec yet), Gemini designs it anew
 * first, which also refreshes the Canva prompt so both stay the same design.
 *
 * Returns { design, redesigned }.
 */

import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { requireMarketingStaff } from '@/lib/marketing/staff-auth'
import { GeminiError } from '@/lib/marketing/gemini'
import { DesignSpecError, generateDesignSpec, type SavedDesignSpec } from '@/lib/marketing/design-spec'
import { designFromSpec, sanitizeDesign } from '@/lib/marketing/post-design'
import { fillDesignPhotos } from '@/lib/marketing/design-render'

export const maxDuration = 60

const NEEDS_MIGRATION = 'Run migration 00121_post_designs.sql in the Supabase SQL editor first.'

export async function POST(request: Request) {
  try {
    const supabase = await createClient()
    const auth = await requireMarketingStaff(supabase as any)
    if (auth.error) return auth.error
    const db = supabase as any

    const body = await request.json() as { suggestion_id?: string; redesign?: boolean; pattern?: string }
    if (!body.suggestion_id) return NextResponse.json({ error: 'suggestion_id is required' }, { status: 400 })

    const { data: s, error } = await db
      .from('content_suggestions')
      .select('id, format, source_product_id, source_idea_id, design_spec, post_design, idea:content_ideas(design_spec)')
      .eq('id', body.suggestion_id)
      .single()
    if (error && /design_spec|post_design/.test(error.message)) return NextResponse.json({ error: NEEDS_MIGRATION }, { status: 400 })
    if (!s) return NextResponse.json({ error: 'Post not found' }, { status: 404 })
    if (s.format === 'reel') return NextResponse.json({ error: 'Reels are made with the reel builder' }, { status: 400 })

    let spec: SavedDesignSpec | null = (s.source_idea_id ? s.idea?.design_spec : s.design_spec) ?? null
    const saved = sanitizeDesign(s.post_design)
    if (!body.redesign && saved && (!spec || saved.specAt === spec.created_at)) {
      return NextResponse.json({ design: saved, redesigned: false })
    }

    let redesigned = false
    if (body.redesign || !spec?.spec?.slides?.length) {
      spec = (await generateDesignSpec(db, { suggestion_id: s.id, pattern: body.pattern })).design_spec
      redesigned = true
    }

    const design = await fillDesignPhotos(db, designFromSpec(spec!), s.source_product_id, auth.userId)
    const { error: saveErr } = await db.from('content_suggestions').update({ post_design: design }).eq('id', s.id)
    if (saveErr) return NextResponse.json({ error: /post_design/.test(saveErr.message) ? NEEDS_MIGRATION : saveErr.message }, { status: 500 })

    return NextResponse.json({ design, redesigned })
  } catch (err: any) {
    if (err instanceof GeminiError) return NextResponse.json({ error: err.message }, { status: 502 })
    if (err instanceof DesignSpecError) return NextResponse.json({ error: err.message }, { status: err.status })
    console.error('[post-design]', err)
    return NextResponse.json({ error: err?.message || 'Failed to design the post' }, { status: 500 })
  }
}
