/**
 * POST /api/content/generate-suggestion
 *
 * Drafts a script and caption via the Gemini API (free tier — see
 * https://aistudio.google.com/apikey) from a product, a media library
 * item, and/or a content_idea, then inserts it as a pending
 * content_suggestion for staff to review/edit/approve on the
 * Marketing > Feed page. Uses structured JSON output so the script
 * (master content, feeds creatives/voiceover) and the caption (the
 * actual post text) come back as two distinct fields in one call.
 *
 * Requires GEMINI_API_KEY (server-only, never NEXT_PUBLIC_*). Calls the
 * REST endpoint directly rather than a SDK — it's one simple request and
 * this avoids pinning to a specific SDK package/version.
 */

import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import type { ContentAudience, ContentFormat } from '@/hooks/useContentIdeas'
import { AUDIENCE_BRIEFS } from '@/lib/marketing/brand'
import { composeCaption, loadStoreContact } from '@/lib/marketing/store-contact'
import { CREATIVE_STYLES, isCreativeStyle, type CreativeStyle } from '@/lib/marketing/creative-styles'
import { geminiGenerate, GeminiError } from '@/lib/marketing/gemini'
import { NARRATION_LANGUAGE_RULES, parseNarrationLanguage, type NarrationLanguage } from '@/lib/marketing/narration-language'

// Gemini fallback (lib/marketing/gemini.ts) may try several models within 55 s.
export const maxDuration = 60

const BRAND_BRIEF = `You write social media content for SYD Construction Supplies Trading, a
hardware/construction supplies store in Talakag, Bukidnon, Philippines. The
audience is a mix of DIY homeowners and contractors/bulk buyers. Tone:
friendly, straightforward, locally-grounded, never overly formal or
corporate. Write in the LANGUAGE given in the brief. Do not invent
prices, stock levels, or claims not given to you in the brief below.

You produce two distinct outputs from the same brief — they serve different
purposes and should not just be copies of each other:

1. "script": a short spoken-style script (3-6 sentences) written to be read
   aloud as the voiceover for a video or reel. Natural spoken cadence, short
   sentences, no hashtags, no emoji.
2. "caption": a short written caption for the Facebook/Instagram post itself
   (2-4 short sentences), ending with a light call-to-action that asks people to call or
   text us first with their materials list (the number is below), or to
   visit the store; sydconstruct.com only as a second option for browsing). Do not write the phone
   number or a street address yourself — the store's real contact details
   are appended automatically.
3. "hashtags": up to 5 relevant hashtags (each including the leading #).`

// Reels are narrated by a TTS voice (Filipino voice for Taglish, Kore for
// English); Bisaya is avoided because the voices mispronounce it.
const REEL_INSTRUCTIONS = `This is a short vertical reel (15-30 seconds). The "script" is the
voiceover: 5-7 short sentences, about 60-80 words, in the requested LANGUAGE
(no Bisaya — it is read by a text-to-speech voice), with product names, sizes
and units in English. Open with a hook in the first sentence, and end by asking viewers
to call or text the store ("the number's on screen" — never say the
digits), with sydconstruct.com only as a second option.`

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

    const {
      source_product_id: requestedProductId,
      source_media_id,
      source_idea_id,
      notes,
      platform = 'facebook',
      language: requestedLanguage,
    } = await request.json() as {
      language?: string
      source_product_id?: string
      source_media_id?: string
      source_idea_id?: string
      notes?: string
      platform?: 'facebook' | 'instagram' | 'both'
    }

    if (!requestedProductId && !source_media_id && !source_idea_id && !notes?.trim()) {
      return NextResponse.json(
        { error: 'Pick a product, media item, or idea, or write a brief, before generating.' },
        { status: 400 }
      )
    }

    // An idea the planner tied to a product brings that product along.
    let source_product_id = requestedProductId
    if (!source_product_id && source_idea_id) {
      const { data: ideaProduct } = await (supabase as any)
        .from('content_ideas')
        .select('source_product_id')
        .eq('id', source_idea_id)
        .single() as { data: { source_product_id: string | null } | null }
      source_product_id = ideaProduct?.source_product_id ?? undefined
    }

    let storyNote = ''
    const briefParts: string[] = []

    if (source_product_id) {
      const { data: product } = await supabase
        .from('products')
        .select('name, description, current_selling_price')
        .eq('id', source_product_id)
        .single() as { data: { name: string; description: string | null; current_selling_price: number } | null }

      if (product) {
        briefParts.push(
          `Product: ${product.name}` +
          (product.description ? ` — ${product.description}` : '') +
          ` (price: ₱${Number(product.current_selling_price).toLocaleString('en-PH')})`
        )
      }
    }

    if (source_media_id) {
      const { data: media } = await supabase
        .from('content_media')
        .select('media_type, original_filename, transcript')
        .eq('id', source_media_id)
        .single() as { data: { media_type: string; original_filename: string; transcript: string | null } | null }

      if (media) {
        briefParts.push(
          `Attached ${media.media_type}: ${media.original_filename}` +
          (media.transcript ? ` — spoken content: "${media.transcript}"` : '')
        )
      }
    }

    let format: ContentFormat | null = null
    let audience: ContentAudience | null = null
    let conceptCode: string | null = null
    let creativeStyle: CreativeStyle | null = null
    let reelStickers: string[] | null = null
    let language: NarrationLanguage = parseNarrationLanguage(requestedLanguage)

    if (source_idea_id) {
      const { data: idea } = await (supabase as any)
        .from('content_ideas')
        .select('title, description, image_concept, format, creative_prompt, audience, angle, concept_code, hashtags, creative_style, reel_stickers, language')
        .eq('id', source_idea_id)
        .single() as {
          data: {
            title: string
            description: string | null
            image_concept: string | null
            format: ContentFormat
            creative_prompt: string | null
            audience: ContentAudience | null
            angle: string | null
            concept_code: string | null
            hashtags: string | null
            creative_style: string | null
            reel_stickers: string[] | null
            language: string | null
          } | null
        }

      if (idea) {
        format = idea.format
        audience = idea.audience ?? null
        conceptCode = idea.concept_code ?? null
        if (idea.audience && idea.audience !== 'general') {
          briefParts.push(`Speak to this audience: ${AUDIENCE_BRIEFS[idea.audience]}`)
        }
        if (idea.angle) briefParts.push(`Concept angle / hook to build the post around: ${idea.angle}`)
        if (idea.hashtags) briefParts.push(`Use these hashtags: ${idea.hashtags}`)
        if (isCreativeStyle(idea.creative_style)) {
          creativeStyle = idea.creative_style
          const style = CREATIVE_STYLES[idea.creative_style]
          briefParts.push(`Creative style: ${style.label} — ${style.recipe} Write the script and caption to fit this style.`)
        }
        reelStickers = idea.reel_stickers?.length ? idea.reel_stickers : null
        briefParts.push(
          `Post idea: ${idea.title}` +
          (idea.description ? ` — ${idea.description}` : '') +
          (idea.image_concept ? ` (suggested visual: ${idea.image_concept})` : '')
        )
        if (idea.creative_prompt) {
          briefParts.push(`Planned creative (for context, keep the caption consistent with it): ${idea.creative_prompt}`)
        }
        if (idea.language) language = parseNarrationLanguage(idea.language)
        // Keep the idea's own script and story: tighten, don't rewrite.
        const voiceover = idea.description?.match(/Voiceover:\s*([\s\S]+)$/)?.[1]?.trim()
        if (voiceover) {
          briefParts.push(`The idea already has this voiceover. Use it as the "script": keep its story, characters, facts, tone and language exactly; only tighten wording if it is too long. Do NOT rewrite it into something new:\n${voiceover}`)
        }
        const story = idea.description?.match(/Story:\s*([^.]+)\./)?.[1]
        if (story) {
          storyNote = `Story: ${story.trim()}.`
          // Topic reels (educational / history / did-you-know) carry a topic id instead of a problem.
          const topicKind = story.match(/problem (edu|his|info)-/)?.[1]
          briefParts.push(topicKind
            ? `This is a ${{ edu: 'educational explainer', his: 'history', info: 'did-you-know / myth vs fact' }[topicKind]} post hosted by a cast member (${story}). Keep the same host and teach it with its own beats, in both the script and the caption; state only facts already in the idea.`
            : `This is a story post (${story}). Keep the same character and the problem → wrong fix → right fix → result beats in both the script and the caption, in the same tone.`)
        }
      }
    }

    briefParts.push(`LANGUAGE: ${NARRATION_LANGUAGE_RULES[language]}`)
    if (format) briefParts.push(`Post format: ${format}`)
    if (format === 'reel') briefParts.push(REEL_INSTRUCTIONS)

    if (notes?.trim()) {
      briefParts.push(`Staff notes: ${notes.trim()}`)
    }

    briefParts.push(`Target platform: ${platform}`)

    let rawText: string
    try {
      // Falls back to lighter models when one hits its free-tier limit.
      ;({ text: rawText } = await geminiGenerate({
        feature: 'generate-suggestion',
        system: BRAND_BRIEF,
        prompt: briefParts.join('\n'),
        generationConfig: {
          maxOutputTokens: 500,
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'OBJECT',
            properties: {
              script: { type: 'STRING', description: 'A short spoken-style script (3-6 sentences) for a video/reel voiceover.' },
              caption: { type: 'STRING', description: 'A short written caption for the FB/IG post itself (2-4 sentences).' },
              hashtags: { type: 'ARRAY', items: { type: 'STRING' }, description: 'Up to 5 relevant hashtags, each including the leading #.' },
            },
            required: ['script', 'caption', 'hashtags'],
            propertyOrdering: ['script', 'caption', 'hashtags'],
          },
        },
      }))
    } catch (err) {
      const message = err instanceof GeminiError ? err.message : 'Failed to generate a draft — try again'
      return NextResponse.json({ error: message }, { status: 502 })
    }

    let script: string | null = null
    let caption_draft = ''
    try {
      const parsed = JSON.parse(rawText) as { script?: string; caption?: string; hashtags?: string[] }
      script = parsed.script?.trim() || null
      const caption = parsed.caption?.trim() || ''
      const hashtags = parsed.hashtags?.filter(Boolean) ?? []
      // Store address/phone come from shop settings, appended as-is.
      caption_draft = caption ? composeCaption(caption, await loadStoreContact(supabase as any), hashtags) : ''
    } catch (parseErr) {
      console.error('[generate-suggestion] Failed to parse Gemini JSON output', parseErr, rawText)
    }

    if (!caption_draft) {
      return NextResponse.json({ error: 'Gemini returned an empty draft — try again' }, { status: 502 })
    }

    // `content_suggestions` isn't in the hand-maintained Database type yet
    // (same as content_media) — cast, matching this codebase's established
    // pattern for querying tables the typed client doesn't know about.
    const { data: suggestion, error: insertError } = await (supabase as any)
      .from('content_suggestions')
      .insert({
        source_product_id: source_product_id || null,
        source_media_id: source_media_id || null,
        source_idea_id: source_idea_id || null,
        platform,
        // The story line lets later steps (voice script, storyboard) keep the character.
        notes: [storyNote, notes?.trim()].filter(Boolean).join(' ') || null,
        script,
        caption_draft,
        format,
        audience,
        concept_code: conceptCode,
        creative_style: creativeStyle,
        reel_stickers: reelStickers,
        language,
      })
      .select()
      .single()

    if (insertError) {
      return NextResponse.json({ error: insertError.message }, { status: 500 })
    }

    // Generating a script from an idea means it's no longer just an idea —
    // the one automatic status transition in the idea bank (the rest are
    // manual staff actions).
    if (source_idea_id) {
      await (supabase as any)
        .from('content_ideas')
        .update({ status: 'created' })
        .eq('id', source_idea_id)
    }

    return NextResponse.json({ suggestion })
  } catch (err: any) {
    console.error('[generate-suggestion]', err)
    return NextResponse.json({ error: err?.message || 'Failed to generate suggestion' }, { status: 500 })
  }
}
