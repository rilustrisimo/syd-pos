/**
 * POST /api/marketing/concepts  { topic, source_product_id?, audiences[], count?, kind?, reel_type? }
 *
 * reel_type (problem_fix | educational | historical | informative | mix |
 * none) sets the animated reels each batch must include: about 1 in 3 post
 * concepts, 1–2 ad concepts, picked from the problem and topic banks.
 *
 * Gemini (free tier) generates distinct Meta ad concepts — different
 * audience and/or proof type, mixed formats — informed by the insights
 * digest. Returns them for review; the Ideas page saves the ones picked.
 */

import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { requireMarketingStaff } from '@/lib/marketing/staff-auth'
import { buildDigest, loadInsights } from '@/lib/marketing/insights-data'
import { loadProductContext, productIdsByCode } from '@/lib/marketing/product-signals'
import { geminiJson, GeminiError } from '@/lib/marketing/gemini'
import { toConceptCode } from '@/lib/marketing/concept-code'
import { PLANNER_SYSTEM, conceptsSchema, conceptsPrompt, storyCount, type AdConcept, type ConceptKind } from '@/lib/marketing/planner-prompts'
import { loadRecentProblemIds, pickReels } from '@/lib/marketing/story-picks'
import { isReelKindChoice } from '@/lib/marketing/topic-bank'
import type { ContentAudience } from '@/hooks/useContentIdeas'
import { parseNarrationLanguage } from '@/lib/marketing/narration-language'

// Gemini fallback (lib/marketing/gemini.ts) may try several models within 55 s.
export const maxDuration = 60

const VALID_AUDIENCES: ContentAudience[] = ['contractor', 'business_farm', 'family_build', 'general']

export async function POST(request: Request) {
  try {
    const supabase = await createClient()
    const auth = await requireMarketingStaff(supabase as any)
    if (auth.error) return auth.error

    const body = await request.json() as { topic?: string; source_product_id?: string; audiences?: string[]; count?: number; kind?: string; language?: string; reel_type?: string }
    const language = parseNarrationLanguage(body.language)
    const kind: ConceptKind = body.kind === 'post' ? 'post' : 'ad'
    const audiences = (body.audiences ?? []).filter((a): a is ContentAudience => VALID_AUDIENCES.includes(a as ContentAudience))
    if (!audiences.length) return NextResponse.json({ error: 'Pick at least one audience' }, { status: 400 })
    const count = Math.min(Math.max(Math.round(body.count ?? 6), 2), 10)

    let productName: string | null = null
    if (body.source_product_id) {
      const { data: product } = await (supabase as any).from('products').select('name').eq('id', body.source_product_id).single()
      productName = product?.name ?? null
    }

    // With a product picked, the concepts are about it; otherwise the
    // planner picks products from the store signals.
    const [data, products] = await Promise.all([
      loadInsights(supabase as any),
      body.source_product_id ? Promise.resolve({ digest: '', topNames: [] as string[] }) : loadProductContext(supabase as any),
    ])
    const productDigest = products.digest
    const topic = body.topic?.trim().slice(0, 200) ?? ''
    const recent = await loadRecentProblemIds(supabase as any)
    const note = topic || productName || undefined
    const reelType = body.reel_type === 'none' ? null : isReelKindChoice(body.reel_type) ? body.reel_type : 'mix'
    const reels = reelType ? (kind === 'post' ? storyCount(count) : Math.max(1, Math.round(count / 4))) : 0
    const picks = reelType ? pickReels(reels, reelType, { note, recent, topNames: products.topNames }) : []
    const result = await geminiJson<{ concepts: AdConcept[] }>({
      feature: 'concepts',
      system: PLANNER_SYSTEM,
      prompt: conceptsPrompt(buildDigest(data) + productDigest, { topic, productName, audiences, count, kind, language, story: { recent, note, picks, topNames: products.topNames } }),
      schema: conceptsSchema(kind),
      maxOutputTokens: 9000,
    })

    // Make codes unique against each other and against existing ideas.
    const taken = new Set(data.ideas.map((i) => i.concept_code).filter(Boolean))
    const productIds = body.source_product_id ? null : await productIdsByCode(supabase as any, (result.concepts ?? []).map((c) => c.product_code ?? ''))
    const concepts = (result.concepts ?? []).map((c) => {
      let code = toConceptCode(c.concept_code || c.title)
      for (let n = 2; taken.has(code); n++) code = `${toConceptCode(c.concept_code || c.title).slice(0, 36)}-${n}`
      taken.add(code)
      const source_product_id = body.source_product_id ?? productIds?.get(c.product_code?.trim() ?? '') ?? null
      return { ...c, concept_code: code, source_product_id }
    })

    return NextResponse.json({ concepts })
  } catch (err: any) {
    console.error('[marketing/concepts]', err)
    return NextResponse.json({ error: err instanceof GeminiError ? err.message : err?.message || 'Failed to generate concepts' }, { status: 500 })
  }
}
