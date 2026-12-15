// Server side: Gemini designs an image/carousel post once, as a structured
// spec (canva-prompt.ts). The spec is saved (design_spec, migration 00121)
// together with the Canva prompt formatted from it, so the in-app designer
// and the Canva prompt always describe the same design.

import { geminiJson } from '@/lib/marketing/gemini'
import {
  CANVA_DESIGNER_SYSTEM,
  CANVA_SPEC_SCHEMA,
  canvaSpecPrompt,
  formatCanvaPrompt,
  isLayoutPattern,
  layoutPatternOf,
  pickLayoutPattern,
  type CanvaPostContext,
  type CanvaSpec,
  type LayoutPattern,
} from '@/lib/marketing/canva-prompt'

export interface SavedDesignSpec {
  pattern: LayoutPattern
  format: 'image' | 'carousel'
  spec: CanvaSpec
  created_at: string
}

export class DesignSpecError extends Error {
  constructor(message: string, public status = 400) { super(message) }
}

async function loadProduct(db: any, productId: string | null): Promise<CanvaPostContext['product']> {
  if (!productId) return null
  const [{ data: product }, { count }] = await Promise.all([
    db.from('products').select('name, category:product_categories(name)').eq('id', productId).single(),
    db.from('product_images').select('id', { count: 'exact', head: true }).eq('product_id', productId),
  ])
  if (!product) return null
  return { name: product.name, category: product.category?.name ?? null, hasPhoto: (count ?? 0) > 0 }
}

/**
 * Designs (or redesigns) the post and saves the spec + Canva prompt on the
 * idea, or on the Feed post when it has no idea.
 */
export async function generateDesignSpec(db: any, input: { idea_id?: string | null; suggestion_id?: string | null; pattern?: string | null }) {
  let ideaId = input.idea_id ?? null
  let suggestionId: string | null = null
  let ctx: CanvaPostContext | null = null

  if (input.suggestion_id) {
    const { data: s } = await db
      .from('content_suggestions')
      .select('id, source_idea_id, source_product_id, format, audience, creative_style, caption_final, caption_draft, script, notes, creative_prompt')
      .eq('id', input.suggestion_id)
      .single()
    if (!s) throw new DesignSpecError('Post not found', 404)
    if (s.source_idea_id) {
      ideaId = s.source_idea_id
    } else {
      suggestionId = s.id
      ctx = {
        title: (s.notes || s.script || 'Feed post').slice(0, 120),
        format: s.format === 'carousel' ? 'carousel' : 'image',
        audience: s.audience,
        creative_style: s.creative_style,
        description: s.script,
        caption: s.caption_final || s.caption_draft,
        product: await loadProduct(db, s.source_product_id),
        previous_prompt: s.creative_prompt,
        pattern: 'type_led',
      }
    }
  }

  if (!ctx) {
    if (!ideaId) throw new DesignSpecError('idea_id or suggestion_id is required')
    const { data: idea } = await db
      .from('content_ideas')
      .select('id, title, description, image_concept, format, audience, angle, creative_style, creative_prompt, source_product_id')
      .eq('id', ideaId)
      .single()
    if (!idea) throw new DesignSpecError('Idea not found', 404)
    ctx = {
      title: idea.title,
      format: idea.format,
      audience: idea.audience,
      creative_style: idea.creative_style,
      angle: idea.angle,
      description: idea.description,
      image_concept: idea.image_concept,
      product: await loadProduct(db, idea.source_product_id),
      previous_prompt: idea.creative_prompt,
      pattern: 'type_led',
    }
  }

  if (ctx.format === 'reel') throw new DesignSpecError('Reels are built with the reel builder, not as image designs')

  ctx.pattern = isLayoutPattern(input.pattern)
    ? input.pattern
    : pickLayoutPattern(ctx.format, ctx.creative_style, layoutPatternOf(ctx.previous_prompt), [ctx.title, ctx.description, ctx.angle])

  const spec = await geminiJson<CanvaSpec>({
    feature: 'canva-prompt',
    system: CANVA_DESIGNER_SYSTEM,
    prompt: canvaSpecPrompt(ctx),
    schema: CANVA_SPEC_SCHEMA,
    maxOutputTokens: 6000,
    temperature: 0.8,
  })
  if (!spec.slides?.length) throw new DesignSpecError('Gemini returned no design — try again', 502)
  spec.slides = ctx.format === 'carousel' ? spec.slides.slice(0, 6) : spec.slides.slice(0, 1)

  const creative_prompt = formatCanvaPrompt(spec, ctx)
  const design_spec: SavedDesignSpec = {
    pattern: ctx.pattern,
    format: ctx.format === 'carousel' ? 'carousel' : 'image',
    spec,
    created_at: new Date().toISOString(),
  }
  const save = async (fields: Record<string, unknown>) => suggestionId
    ? db.from('content_suggestions').update(fields).eq('id', suggestionId)
    : db.from('content_ideas').update(fields).eq('id', ideaId)
  let { error } = await save({ creative_prompt, design_spec })
  // Before migration 00121 the column doesn't exist: keep the Canva prompt working.
  if (error && /design_spec/.test(error.message)) ({ error } = await save({ creative_prompt }))
  if (error) throw new DesignSpecError(error.message, 500)

  return { creative_prompt, pattern: ctx.pattern, design_spec }
}
