/**
 * POST /api/content/generate-storyboard  { suggestion_id }
 *
 * Turns a reel post's narration into an animated-reel storyboard: one scene
 * per narration sentence (timed from voice_timepoints), with short on-screen
 * text, a cast character with a pose, and props tied to what's said — all
 * written by Gemini from the post's own idea, story and language, so the
 * visuals follow the story instead of a generic template. Saved to
 * content_suggestions.reel_storyboard for staff to edit before rendering.
 */

import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { requireMarketingStaff } from '@/lib/marketing/staff-auth'
import { geminiJson, GeminiError } from '@/lib/marketing/gemini'
import { timepointsToSentences, sanitizeStoryboard, propForProduct, type Storyboard } from '@/lib/marketing/reel-styles'
import { DIRECTOR_RULES, STORYBOARD_SYSTEM, STORYBOARD_SCHEMA, pickSignature, storyboardPrompt, STUDIO_STORYBOARD_SYSTEM, studioStoryboardPrompt, studioStoryboardSchema, type GeminiScene } from '@/lib/marketing/storyboard-prompt'
import { isStudioKit, kitForText, STUDIO_KIT_IDS, STUDIO_RECAP_STEP, studioKitsBrief } from '@/lib/marketing/studio-kits'
import { sanitizeShot } from '@/lib/marketing/shot-list'
import { CAST } from '@/lib/marketing/cast'
import { CREATIVE_STYLES, isCreativeStyle } from '@/lib/marketing/creative-styles'
import { parseNarrationLanguage } from '@/lib/marketing/narration-language'

export const maxDuration = 60

export async function POST(request: Request) {
  try {
    const supabase = await createClient()
    const auth = await requireMarketingStaff(supabase)
    if (auth.error) return auth.error
    const db = supabase as any

    const { suggestion_id, format } = await request.json() as { suggestion_id?: string; format?: string }
    if (!suggestion_id) return NextResponse.json({ error: 'suggestion_id is required' }, { status: 400 })

    const { data: suggestion } = await db
      .from('content_suggestions')
      .select('id, format, voice_script, voice_timepoints, voice_media_id, source_product_id, creative_style, language, idea:content_ideas(title, angle, description)')
      .eq('id', suggestion_id)
      .single()
    if (!suggestion) return NextResponse.json({ error: 'Post not found' }, { status: 404 })
    if (!suggestion.voice_media_id || !Array.isArray(suggestion.voice_timepoints) || suggestion.voice_timepoints.length === 0) {
      return NextResponse.json({ error: 'Make the narration first (Voice → Synthesize). The animation is timed to it.' }, { status: 400 })
    }

    const sentences = timepointsToSentences(suggestion.voice_timepoints)
    const language = parseNarrationLanguage(suggestion.language)

    let productName: string | null = null
    let productImageUrl: string | null = null
    if (suggestion.source_product_id) {
      const { data: product } = await db
        .from('products')
        .select('name, images:product_images(url, is_primary, sort_order)')
        .eq('id', suggestion.source_product_id)
        .single()
      if (product) {
        productName = product.name
        const images = (product.images ?? []).sort((a: any, b: any) => Number(b.is_primary) - Number(a.is_primary) || a.sort_order - b.sort_order)
        productImageUrl = images[0]?.url ?? null
      }
    }

    const idea = suggestion.idea as { title?: string; angle?: string; description?: string } | null
    if (format === 'studio') {
      const storyboard = await studioStoryboard({ sentences, language, idea, productName, productImageUrl })
      if (!storyboard) return NextResponse.json({ error: 'Gemini returned an unusable storyboard — try again' }, { status: 502 })
      const { error } = await db.from('content_suggestions').update({ reel_storyboard: storyboard }).eq('id', suggestion_id)
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json({ storyboard })
    }
    const styleKey: unknown = suggestion.creative_style
    const style = isCreativeStyle(styleKey) ? CREATIVE_STYLES[styleKey] : null
    const productProp = propForProduct(productName)
    const nameOf = (id?: string) => CAST.find((c) => c.id === id)?.name ?? id
    const prompt = storyboardPrompt({
      sentences: sentences.map((s) => ({ text: s.text, ...(s.speaker ? { speaker: `${nameOf(s.speaker)} [${s.speaker}]` } : {}) })),
      language, idea, style, productName, productProp, signature: pickSignature(),
    })

    const result = await geminiJson<{ scenes: GeminiScene[] }>({
      feature: 'generate-storyboard',
      system: `${STORYBOARD_SYSTEM}\n\n${DIRECTOR_RULES}`,
      prompt,
      schema: STORYBOARD_SCHEMA,
      // A full shot list for up to 18 shots.
      maxOutputTokens: 12000,
      temperature: 0.95,
    })

    // One scene per sentence whatever Gemini returned; timing always comes
    // from the narration. First = hook, last = cta.
    const rawScenes = sentences.map((s, i) => {
      const g = result.scenes?.[i] ?? {}
      let role = g.role
      if (i === 0) role = 'hook'
      if (i === sentences.length - 1 && sentences.length > 1) role = 'cta'
      return {
        role,
        spoken: s.text,
        start: s.start,
        headline: g.headline || s.text.split(/\s+/).slice(0, 4).join(' '),
        sub: g.sub,
        stamp: g.stamp,
        items: g.items,
        character: g.character && g.character !== 'none' ? { cast: g.character, pose: g.pose, mood: g.mood } : undefined,
        props: g.props,
        speaker: s.speaker,
        shot: g.shot,
      }
    })
    // Stamps on at most 2 scenes, never repeated (the prompt asks; this enforces).
    const seenStamps = new Set<string>()
    for (const sc of rawScenes) {
      const key = sc.stamp?.trim().toLowerCase()
      if (!key) continue
      if (seenStamps.size >= 2 || seenStamps.has(key)) sc.stamp = undefined
      else seenStamps.add(key)
    }

    const storyboard: Storyboard | null = sanitizeStoryboard({ scenes: rawScenes, productName, productImageUrl }, sanitizeShot)
    if (!storyboard) return NextResponse.json({ error: 'Gemini returned an unusable storyboard — try again' }, { status: 502 })
    // A cast member speaking a line is always in that shot, talking, with a speech bubble.
    for (const sc of storyboard.scenes) {
      if (!sc.speaker || !sc.shot) continue
      const c = sc.shot.cast.find((x) => x.cast === sc.speaker)
      if (c) { if (['stand', 'walk_in', 'walk_out'].includes(c.action)) c.action = 'talk' }
      else sc.shot.cast = [{ cast: sc.speaker, action: 'talk' as const, position: 'center' as const }, ...sc.shot.cast].slice(0, 3)
      sc.shot.text = 'speech_bubble'
    }
    const { error } = await db.from('content_suggestions').update({ reel_storyboard: storyboard }).eq('id', suggestion_id)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    return NextResponse.json({ storyboard })
  } catch (err: any) {
    if (err instanceof GeminiError) return NextResponse.json({ error: err.message }, { status: 502 })
    console.error('[generate-storyboard]', err)
    return NextResponse.json({ error: err?.message || 'Failed to make the storyboard' }, { status: 500 })
  }
}

/** Studio 3D explainer: one beat per line (model step, key word, spec card). */
async function studioStoryboard(opts: {
  sentences: { text: string; start: number; speaker?: string }[]
  language: string
  idea: { title?: string; description?: string } | null
  productName: string | null
  productImageUrl: string | null
}): Promise<Storyboard | null> {
  const lines = opts.sentences.map((s) => s.text)
  const suggestedKit = kitForText([lines.join(' '), opts.productName, opts.idea?.title].filter(Boolean).join(' '))
  const result = await geminiJson<{ kit?: string; scenes?: { step?: number; key?: string; headline?: string; card?: Record<string, unknown> }[] }>({
    feature: 'generate-storyboard',
    system: STUDIO_STORYBOARD_SYSTEM,
    prompt: studioStoryboardPrompt({ lines, kitsBrief: studioKitsBrief(), suggestedKit, language: opts.language, productName: opts.productName }),
    schema: studioStoryboardSchema(STUDIO_KIT_IDS),
    maxOutputTokens: 6000,
    temperature: 0.7,
  })
  const kit = isStudioKit(result.kit) ? result.kit : suggestedKit
  let prev = 0
  const n = opts.sentences.length
  const scenes = opts.sentences.map((s, i) => {
    const g = result.scenes?.[i] ?? {}
    // Steps only move forward; first line = problem, last = recap.
    let step = Math.round(Number(g.step))
    if (!Number.isFinite(step)) step = prev
    step = i === 0 ? 0 : i === n - 1 ? STUDIO_RECAP_STEP : Math.min(STUDIO_RECAP_STEP, Math.max(prev, step))
    prev = step
    // The key word must really be in the line (it's boxed in the caption).
    const key = g.key && s.text.toLowerCase().includes(g.key.toLowerCase()) ? g.key : undefined
    return {
      role: step === 0 ? (i === 0 ? 'hook' : 'problem') : step === STUDIO_RECAP_STEP ? (i === n - 1 ? 'cta' : 'proof') : 'solution',
      spoken: s.text,
      start: s.start,
      headline: g.headline || s.text.split(/\s+/).slice(0, 4).join(' '),
      speaker: s.speaker,
      studio: { step, key, card: g.card },
    }
  })
  return sanitizeStoryboard({ scenes, productName: opts.productName, productImageUrl: opts.productImageUrl, kit })
}
