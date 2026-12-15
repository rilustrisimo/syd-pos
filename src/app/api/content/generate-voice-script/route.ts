/**
 * POST /api/content/generate-voice-script
 *
 * Rewrites a suggestion's script into a shorter, spoken-cadence version
 * for narration, via Gemini. Does not synthesize audio — staff review
 * and edit the spoken text first (same draft-then-use pattern as
 * captions), then trigger synthesize-voice separately once it reads
 * the way they want.
 *
 * mode: 'animated' writes a 45–75 s animated-reel script instead: a
 * narrator plus short cast lines ("Name: text"), with a random treatment
 * and hook so reels don't repeat (lib/marketing/reel-script.ts).
 *
 * Requires GEMINI_API_KEY (server-only, never NEXT_PUBLIC_*).
 */

import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { NARRATION_LANGUAGE_RULES, parseNarrationLanguage } from '@/lib/marketing/narration-language'
import { geminiGenerate, geminiJson, GeminiError } from '@/lib/marketing/gemini'
import { drawTreatment, formatScripts, HOOKS, REEL_SCRIPT_SCHEMA, REEL_SCRIPT_SYSTEM, reelScriptPrompt, STUDIO_SCRIPT_SYSTEM, studioScriptPrompt, studioScriptSchema, type ReelScriptLine } from '@/lib/marketing/reel-script'
import { STUDIO_KIT_IDS, STUDIO_KITS, studioKitsBrief } from '@/lib/marketing/studio-kits'
import { CREATIVE_STYLES, isCreativeStyle } from '@/lib/marketing/creative-styles'
import { CAST, type CastId } from '@/lib/marketing/cast'
import { stripDeliveryTags } from '@/lib/marketing/voice-direction'
import { TOPIC_BANK } from '@/lib/marketing/topic-bank'
import { PROBLEM_BANK } from '@/lib/marketing/problem-bank'

// Gemini fallback (lib/marketing/gemini.ts) may try several models within 55 s.
export const maxDuration = 60

const VOICE_BRIEF = `You rewrite a social media post's script into a short voiceover
script for SYD Construction Supplies Trading, a hardware/construction
supplies store in Talakag, Bukidnon, Philippines. Spoken cadence: short
sentences, natural contractions, no bullet points, no emoji, no hashtags —
this will be read aloud by a text-to-speech voice over a 15-20 second
video clip. Keep the same key facts and tone as the original script, just
tighter and more natural to say out loud. If it ends with a call to
action, ask people to call or text the store first ("the number's on
screen"), with sydconstruct.com only as a second option — never read out
a phone number. Return only the rewritten
script text, nothing else.`

export async function POST(request: Request) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
    }

    const { data: staffUser } = await supabase
      .from('users')
      .select('role')
      .eq('id', user.id)
      .single() as { data: { role: string } | null }

    if (!staffUser || !['admin', 'manager'].includes(staffUser.role)) {
      return NextResponse.json({ error: 'Not authorized' }, { status: 403 })
    }

    const { suggestion_id, language: rawLanguage, mode, format } = await request.json() as { suggestion_id?: string; language?: string; mode?: string; format?: string }
    const language = parseNarrationLanguage(rawLanguage)
    if (!suggestion_id) {
      return NextResponse.json({ error: 'suggestion_id is required' }, { status: 400 })
    }

    if (mode === 'animated') return animatedScript(supabase as any, suggestion_id, language, format === 'studio')

    const { data: suggestion } = await (supabase as any)
      .from('content_suggestions')
      .select('script, notes')
      .eq('id', suggestion_id)
      .single() as { data: { script: string | null; notes: string | null } | null }

    if (!suggestion?.script?.trim()) {
      return NextResponse.json({ error: 'This suggestion has no script to rewrite yet.' }, { status: 400 })
    }

    // Story posts (notes start "Story: <character> · problem <id>.") keep their character and beats.
    const story = suggestion.notes?.match(/^Story: ([^.]+)\./)?.[1]
    const storyRule = story ? `\n\nThis is a story post (${story}): keep the same character, the problem → fix beats and their order.` : ''

    let voice_script: string
    try {
      // Falls back to lighter models when one hits its free-tier limit.
      const { text } = await geminiGenerate({
        feature: 'generate-voice-script',
        system: `${VOICE_BRIEF}\n\nLanguage: ${NARRATION_LANGUAGE_RULES[language]}${storyRule}`,
        prompt: suggestion.script,
        // Bisaya runs longer than English for the same message.
        generationConfig: { maxOutputTokens: 600 },
      })
      voice_script = text.trim()
    } catch (err) {
      const message = err instanceof GeminiError ? err.message : 'Failed to generate a voice script — try again'
      return NextResponse.json({ error: message }, { status: 502 })
    }

    if (!voice_script) {
      return NextResponse.json({ error: 'Gemini returned an empty voice script — try again' }, { status: 502 })
    }

    const { error: updateError } = await (supabase as any)
      .from('content_suggestions')
      // A plain voiceover has no separate on-screen script (captions follow the voice).
      .update({ voice_script, caption_script: null })
      .eq('id', suggestion_id)

    if (updateError) {
      return NextResponse.json({ error: updateError.message }, { status: 500 })
    }

    return NextResponse.json({ voice_script })
  } catch (err: any) {
    console.error('[generate-voice-script]', err)
    return NextResponse.json({ error: err?.message || 'Failed to generate voice script' }, { status: 500 })
  }
}

/** The facts a script may state: the topic's facts, or the problem's wrong/right fix (from "… problem <id>." notes). */
function factsFor(notes: string | null): { facts: string | null; character: CastId | null } {
  const id = notes?.match(/problem ([a-z0-9-]+)/)?.[1]
  const name = notes?.match(/^Story: ([^·.]+)/)?.[1]?.trim()
  const character = CAST.find((c) => c.name === name)?.id ?? null
  const topic = TOPIC_BANK.find((t) => t.id === id)
  if (topic) return { facts: topic.facts, character: character ?? topic.host }
  const problem = PROBLEM_BANK.find((p) => p.id === id)
  if (problem) return { facts: `Problem: ${problem.problem}. Wrong fix people try: ${problem.wrong_fix}. Right fix: ${problem.right_fix}.`, character }
  return { facts: null, character }
}

async function animatedScript(db: any, suggestionId: string, language: ReturnType<typeof parseNarrationLanguage>, studio = false) {
  const { data: suggestion } = await db
    .from('content_suggestions')
    .select('id, script, voice_script, caption_script, notes, creative_style, source_product_id, idea:content_ideas(title, angle, description)')
    .eq('id', suggestionId)
    .single()
  if (!suggestion) return NextResponse.json({ error: 'Post not found' }, { status: 404 })

  const styleKey: unknown = suggestion.creative_style
  const style = isCreativeStyle(styleKey) ? styleKey : null
  const { treatment, hook } = drawTreatment(style)
  const { facts, character } = factsFor(suggestion.notes)
  let productName: string | null = null
  if (suggestion.source_product_id) {
    const { data: product } = await db.from('products').select('name').eq('id', suggestion.source_product_id).single()
    productName = product?.name ?? null
  }
  // Openings of recent reel scripts, so this one starts differently.
  const { data: recent } = await db.from('content_suggestions')
    .select('voice_script, caption_script').not('voice_script', 'is', null).neq('id', suggestionId)
    .order('created_at', { ascending: false }).limit(15)
  const recentOpenings = (recent ?? []).map((r: any) => stripDeliveryTags(String(r.caption_script || r.voice_script)).split(/\n|(?<=[.!?])\s/)[0].trim()).filter((o: string) => o.length > 4).slice(0, 12)

  if (studio) {
    const about = [productName, suggestion.idea?.title, suggestion.idea?.description, facts].filter(Boolean).join(' ')
    const kits = STUDIO_KIT_IDS.filter((id) => new RegExp(STUDIO_KITS[id].match.source, 'i').test(about)).slice(0, 2)
    let result: { title?: string; lines?: ReelScriptLine[] }
    try {
      result = await geminiJson({
        feature: 'generate-reel-script',
        system: STUDIO_SCRIPT_SYSTEM,
        prompt: studioScriptPrompt({
          language, reference: kits.length ? kits.map((id) => studioKitsBrief(id)).join('\n') : null,
          hook: HOOKS[Math.floor(Math.random() * HOOKS.length)],
          idea: suggestion.idea, productName, character, facts, recentOpenings,
        }),
        schema: studioScriptSchema(),
        maxOutputTokens: 6000,
        temperature: 0.9,
      })
    } catch (err) {
      const message = err instanceof GeminiError ? err.message : 'Failed to write the reel script — try again'
      return NextResponse.json({ error: message }, { status: 502 })
    }
    const studioLines = (result.lines ?? []).filter((l) => l?.caption?.trim())
    if (studioLines.length < 6) return NextResponse.json({ error: 'Gemini returned a script that is too short — try again' }, { status: 502 })
    const scripts = formatScripts(studioLines)
    const { error } = await db.from('content_suggestions').update(scripts).eq('id', suggestionId)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ ...scripts, treatment: 'Studio explainer' })
  }

  let lines: ReelScriptLine[]
  try {
    const result = await geminiJson<{ title?: string; logline?: string; lines?: ReelScriptLine[] }>({
      feature: 'generate-reel-script',
      system: REEL_SCRIPT_SYSTEM,
      prompt: reelScriptPrompt({
        language, treatment, hook,
        styleLabel: style ? CREATIVE_STYLES[style].label : null,
        idea: suggestion.idea, postScript: suggestion.caption_script || (suggestion.voice_script ? stripDeliveryTags(suggestion.voice_script) : suggestion.script),
        productName, character, facts, recentOpenings,
      }),
      schema: REEL_SCRIPT_SCHEMA,
      maxOutputTokens: 6000,
      temperature: 1.0,
    })
    lines = (result.lines ?? []).filter((l) => l?.caption?.trim())
  } catch (err) {
    const message = err instanceof GeminiError ? err.message : 'Failed to write the reel script — try again'
    return NextResponse.json({ error: message }, { status: 502 })
  }
  if (lines.length < 4) return NextResponse.json({ error: 'Gemini returned a script that is too short — try again' }, { status: 502 })

  const scripts = formatScripts(lines)
  const { error } = await db.from('content_suggestions').update(scripts).eq('id', suggestionId)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ...scripts, treatment: treatment.label })
}
