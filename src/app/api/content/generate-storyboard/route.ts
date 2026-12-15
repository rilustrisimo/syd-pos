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
import { DIRECTOR_RULES, STORYBOARD_SYSTEM, STORYBOARD_SCHEMA, pickSignature, storyboardPrompt, type GeminiScene } from '@/lib/marketing/storyboard-prompt'
import { STUDIO_KIT_IDS, STUDIO_KITS, studioKitsBrief } from '@/lib/marketing/studio-kits'
import { blueprintPieces, countTarget, sanitizeShowItems, sanitizeStudioDesign, STUDIO_BEATS_SCHEMA, STUDIO_BEATS_SYSTEM, STUDIO_DESIGN_SCHEMA, STUDIO_DESIGN_SYSTEM, studioBeatsPrompt, studioDesignPrompt, type StudioDesign } from '@/lib/marketing/studio-design'
import { sanitizeShot } from '@/lib/marketing/shot-list'
import { CAST } from '@/lib/marketing/cast'
import { checkShowItems, type ShowWarning } from '@/lib/marketing/explain-math'
import { directGuide, scriptSteps, withExactModel } from '@/lib/marketing/studio-exact'
import { CREATIVE_STYLES, isCreativeStyle } from '@/lib/marketing/creative-styles'
import { parseNarrationLanguage } from '@/lib/marketing/narration-language'

export const maxDuration = 60

export async function POST(request: Request) {
  try {
    const supabase = await createClient()
    const auth = await requireMarketingStaff(supabase)
    if (auth.error) return auth.error
    const db = supabase as any

    const { suggestion_id, format, phase, design: rawDesign } = await request.json() as { suggestion_id?: string; format?: string; phase?: string; design?: unknown }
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
      // Two calls, each within the route's time limit: design the 3D model, then direct each line.
      if (phase === 'design') {
        const lines = sentences.map((s) => s.text)
        const designed = await designStudioModel({ lines, productName, idea })
        if (!designed) return NextResponse.json({ error: 'Gemini returned an unusable 3D design — try again' }, { status: 502 })
        // Exact model (CHB walls on the real block grid) and the script's own step names.
        let design = withExactModel(designed, lines)
        const order = scriptSteps(lines, design)
        if (order) design = { ...design, steps: order.names }
        return NextResponse.json({ design })
      }
      const design = sanitizeStudioDesign(rawDesign)
      if (!design) return NextResponse.json({ error: 'Design the 3D model first' }, { status: 400 })
      const made = await studioStoryboard({ sentences, language, design, productName, productImageUrl })
      if (!made) return NextResponse.json({ error: 'Gemini returned an unusable storyboard — try again' }, { status: 502 })
      const { error } = await db.from('content_suggestions').update({ reel_storyboard: made.storyboard }).eq('id', suggestion_id)
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json({ storyboard: made.storyboard, warnings: made.warnings })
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
        caption: g.caption && g.caption.trim() !== s.text.trim() ? g.caption : undefined,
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

/** Usual parts and true facts for builds we know well (helps Gemini design accurately). */
function referenceFor(text: string): string | null {
  const hits = STUDIO_KIT_IDS.filter((id) => new RegExp(STUDIO_KITS[id].match.source, 'i').test(text)).slice(0, 2)
  return hits.length ? hits.map((id) => studioKitsBrief(id)).join('\n') : null
}

/** Studio 3D, call 1: the model (blueprints), its build steps, the problem version and product props. */
async function designStudioModel(opts: { lines: string[]; productName: string | null; idea: { title?: string } | null }): Promise<StudioDesign | null> {
  const prompt = studioDesignPrompt({ ...opts, reference: referenceFor([opts.lines.join(' '), opts.productName, opts.idea?.title].filter(Boolean).join(' ')) })
  const ask = async (extra: string) => sanitizeStudioDesign(await geminiJson<unknown>({
    feature: 'generate-storyboard', system: STUDIO_DESIGN_SYSTEM, prompt: prompt + extra, schema: STUDIO_DESIGN_SCHEMA, maxOutputTokens: 12000, temperature: 0.6,
  }))
  const t0 = Date.now()
  let design = await ask('')
  // Busy free-tier models fall back to lighter ones, which can sketch a token model: ask once more.
  // (only when there's time left inside the route's 60 s).
  if ((!design || design.model.parts.length < 6 || blueprintPieces(design.model) < 20) && Date.now() - t0 < 22000) {
    const again = await ask('\n\nYour last design was too simple. Build the COMPLETE model: every course, sheet, bar and tile, with repeats.').catch(() => null)
    if (again && (!design || blueprintPieces(again.model) > blueprintPieces(design.model))) design = again
  }
  return design
}

/** Studio 3D, call 2: one beat per line (step, camera, cast, prop, card, caption). */
async function studioStoryboard(opts: {
  sentences: { text: string; start: number; speaker?: string }[]
  language: string
  design: StudioDesign
  productName: string | null
  productImageUrl: string | null
}): Promise<{ storyboard: Storyboard; warnings: ShowWarning[] } | null> {
  const nameOf = (id?: string) => CAST.find((c) => c.id === id)?.name ?? id
  const result = await geminiJson<{ scenes?: Record<string, any>[] }>({
    feature: 'generate-storyboard',
    system: STUDIO_BEATS_SYSTEM,
    prompt: studioBeatsPrompt({ lines: opts.sentences.map((s) => ({ text: s.text, ...(s.speaker ? { speaker: `${nameOf(s.speaker)} [${s.speaker}]` } : {}) })), design: opts.design, language: opts.language }),
    schema: STUDIO_BEATS_SCHEMA,
    maxOutputTokens: 12000,
    temperature: 0.8,
  })
  // The script's own "Step N:" lines decide the steps (Gemini numbers them its own way otherwise).
  const order = scriptSteps(opts.sentences.map((s) => s.text), opts.design)
  if (order && order.names.length !== opts.design.steps.length) opts.design = { ...opts.design, steps: order.names }
  const recap = opts.design.steps.length + 1
  // Calculation explainers have no problem model: they open on the real object (step 1).
  const firstStep = opts.design.explainer === 'calculate' || !opts.design.problem ? 1 : 0
  let prev = 0
  const n = opts.sentences.length
  const scenes = opts.sentences.map((s, i) => {
    const g = result.scenes?.[i] ?? {}
    // Steps only move forward; first line = problem, last = recap.
    let step = Math.round(Number(g.step))
    if (!Number.isFinite(step)) step = prev
    step = i === 0 ? (firstStep === 1 ? Math.max(1, Math.min(step || 1, recap - 1)) : 0) : i === n - 1 ? recap : Math.min(recap, Math.max(prev, step, firstStep))
    if (order) step = order.steps[i]
    prev = step
    const caption = typeof g.caption === 'string' && g.caption.trim() && g.caption.trim() !== s.text.trim() ? g.caption.trim() : undefined
    const shown = (caption ?? s.text).toLowerCase()
    // The key word must really be on screen (it's boxed in the caption).
    const key = typeof g.key === 'string' && g.key && shown.includes(g.key.toLowerCase()) ? g.key : undefined
    // A cast member speaking the line is always in the shot, talking.
    let cast = Array.isArray(g.cast) ? g.cast : []
    if (s.speaker && !cast.some((c: any) => c?.cast === s.speaker)) cast = [{ cast: s.speaker, action: 'talk', side: 'left' }, ...cast].slice(0, 2)
    return {
      role: step === 0 ? (i === 0 ? 'hook' : 'problem') : step === recap ? (i === n - 1 ? 'cta' : 'proof') : 'solution',
      spoken: s.text,
      caption,
      start: s.start,
      headline: g.headline || (caption ?? s.text).split(/\s+/).slice(0, 4).join(' '),
      speaker: s.speaker,
      studio: { step, key, card: g.card, focus: g.focus, size: g.size, move: g.move, effects: g.effects, cast, prop: g.prop, show: sanitizeShowItems(g.show), ...(order?.noPill[i] ? { noPill: true } : {}) },
    }
  })
  // Size guides: each step line frames its station, with the host pointing at it.
  directGuide(scenes, opts.design)
  // Precision guard: equations recomputed in code; quantities said but not shown are reported.
  const checked = checkShowItems(scenes.map((sc) => ({ text: sc.caption ?? sc.spoken, show: sc.studio.show })), opts.design.explainer === 'calculate' ? countTarget(opts.design) : undefined)
  scenes.forEach((sc, i) => { sc.studio.show = checked.lines[i].show ?? [] })
  const storyboard = sanitizeStoryboard({ scenes, productName: opts.productName, productImageUrl: opts.productImageUrl, studio: opts.design })
  // Sizes pinned on the model as tags ("10 mm" over its station) are on screen too.
  const tagged = new Set([...opts.design.model.parts, ...(opts.design.problem?.parts ?? [])].map((p) => p.tag?.match(/\d+(\.\d+)?/)?.[0]).filter(Boolean))
  const warnings = checked.warnings.filter((w) => !tagged.has(/“([\d.]+)”/.exec(w.message)?.[1]))
  return storyboard ? { storyboard, warnings } : null
}
