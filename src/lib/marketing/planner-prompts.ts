// Prompts + JSON schemas for the Gemini marketing planner: daily/weekly
// post plans, distinct ad concepts, and an insights analysis. Kept in one
// place (and free of server-only imports) so they can be exercised directly
// against the API when tuning.

import { AUDIENCE_BRIEFS, BUSINESS_CONTEXT, CALL_HEADLINE, CALL_MENTION, SITE_LINE, CONTENT_RULES } from '@/lib/marketing/brand'
import { CREATIVE_STYLE_KEYS, creativeStylesBrief, type CreativeStyle } from '@/lib/marketing/creative-styles'
import type { ContentAudience } from '@/hooks/useContentIdeas'
import { CAST_IDS, castBrief } from '@/lib/marketing/cast'
import { problemsForPrompt } from '@/lib/marketing/problem-bank'
import { storyPickLine, type StoryPick } from '@/lib/marketing/story-picks'
import { TOPIC_BANK } from '@/lib/marketing/topic-bank'
import { NARRATION_LANGUAGE_RULES, type NarrationLanguage } from '@/lib/marketing/narration-language'

/** What keeps stories varied: problems used lately, the owner's note, and pre-picked problems. */
export interface StoryOptions {
  /** Problem ids used in recent ideas/posts — not to be reused. */
  recent?: string[]
  /** Owner's note / topic: stories are about it when given. */
  note?: string
  /** Server-picked problem + character per required story (see story-picks.ts). */
  picks?: StoryPick[]
  /** This month's top-selling product names (stories that use them come first). */
  topNames?: string[]
}

/** Story posts: the recurring cast + this season's problem bank (built per request, shuffled). */
function storyContext(story: StoryOptions = {}): string {
  const note = story.note?.trim()
  return [
    'RECURRING CAST for "story" posts (use their names; one character per story, Boss J from SYD can appear as the helpful SYD staff):',
    castBrief(),
    '',
    'PROBLEM BANK — real local problems with the wrong fix people try and the right fix (a starting point, not the only options; pick products from PRODUCT SIGNALS that match the right fix):',
    problemsForPrompt({ recent: story.recent, note, topNames: story.topNames }),
    story.recent?.length ? `RECENTLY USED problems — do NOT use these again: ${story.recent.join(', ')}.` : '',
    note ? `OWNER'S NOTE / TOPIC: "${note}". Story posts must be about this: use the matching PROBLEM BANK problem, or write a NEW realistic local problem about it (give it a short new slug as problem_id).` : '',
    'Variety: never use the same problem twice in one plan, and you may write a NEW common local problem (new short slug as problem_id) whenever it fits the products or the season better than the bank.',
    'SCENARIOS: spread posts across house repairs and fixes, home renovations (kitchen, bathroom, extra room, second floor, repainting, ceiling, carport), store and small-business fixes and expansions (sari-sari store, carinderia, rental units, warehouse, awnings, shelving, lighting), construction sites, and farms. At most ONE farm, pig pen, poultry or fencing post per plan or batch unless the owner\'s note asks for it.',
    '',
    topicContext(story.recent),
  ].filter(Boolean).join('\n')
}

/** Educational / history / did-you-know reels: the topic bank, with the only facts each may state. */
function topicContext(recent: string[] = []): string {
  const skip = new Set(recent)
  const topics = TOPIC_BANK.filter((t) => !skip.has(t.id))
  return [
    'TOPIC BANK for creative styles "explainer" (educational), "history" and "did_you_know" (informative / myth vs fact). Present them with a cast member as host (set character), set problem_id to the topic id, and state ONLY the facts given — never invent dates, names, numbers or history:',
    ...topics.map((t) => `- [${t.id}] (${t.kind}, ${t.audience}, host ${t.host}) ${t.title}. Facts: ${t.facts}`),
  ].join('\n')
}

/** Language for everything written in the plan: captions, scripts, voiceovers, on-screen text. */
function languageRule(language: NarrationLanguage): string {
  return `LANGUAGE for captions, scripts, voiceovers and on-screen text: ${NARRATION_LANGUAGE_RULES[language]}`
}

const ROLE = `You are SYD Construction Supplies' social media manager and Meta ads
specialist. You plan content for the Facebook Page and Instagram account,
grow followers, and feed Meta's ad delivery with genuinely different creative
concepts (on Meta, the creative itself decides who sees an ad, so concepts
must differ in WHO they speak to and WHAT problem or proof they show — not
just wording).`

const AUDIENCES = (Object.entries(AUDIENCE_BRIEFS) as [ContentAudience, string][])
  .map(([key, brief]) => `- ${key}: ${brief}`)
  .join('\n')

export const PLANNER_SYSTEM = `${ROLE}

${BUSINESS_CONTEXT}

Audiences (use these exact keys):
${AUDIENCES}

${CONTENT_RULES}

Creative styles (HOW a post is made — use these exact keys). Meta treats
creatives that look alike as one and limits their reach ("Creative limited"
/ "Creative fatigue"), so rotate styles for everyday posts as well as ads,
and make each Canva prompt or reel shot list follow its style's recipe:
${creativeStylesBrief()}

Base your choices on the performance data provided: repeat what works,
drop what doesn't, and say so in plain words. When there's little or no
data, say that the plan is a starting point.`

const FORMAT_ENUM = ['image', 'carousel', 'reel']
const STYLE_ENUM = CREATIVE_STYLE_KEYS as string[]
const AUDIENCE_ENUM = ['contractor', 'business_farm', 'family_build', 'general']

// ── Daily / weekly plan ─────────────────────────────────────────

export interface PlannedPost {
  date: string
  format: 'image' | 'carousel' | 'reel'
  audience: ContentAudience
  creative_style: CreativeStyle
  title: string
  product_code: string
  angle: string
  best_time: string
  caption: string
  hashtags: string[]
  tags: string[]
  creative_prompt: string
  shot_list: string
  stickers: string[]
  voice_script: string
  stock_keywords: string
  why: string
  /** Story posts: cast id ('none' otherwise) and problem bank id. */
  character?: string
  problem_id?: string
}

export const PLAN_SCHEMA = {
  type: 'OBJECT',
  properties: {
    posts: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          date: { type: 'STRING', description: 'YYYY-MM-DD (Manila) this post is for.' },
          format: { type: 'STRING', enum: FORMAT_ENUM },
          audience: { type: 'STRING', enum: AUDIENCE_ENUM },
          creative_style: { type: 'STRING', enum: STYLE_ENUM, description: 'How the post is made; its recipe shapes the creative prompt / shot list.' },
          title: { type: 'STRING', description: 'Short internal title.' },
          product_code: { type: 'STRING', description: 'Code of the featured product from PRODUCT SIGNALS (the text in [brackets]), or empty if the post is not about one product.' },
          angle: { type: 'STRING', description: 'The hook / problem / proof this post is built on, one line.' },
          best_time: { type: 'STRING', description: 'Posting time copied from the BEST TIMES list for that weekday, e.g. "Tue 8:00 PM".' },
          caption: { type: 'STRING', description: 'Ready-to-post caption in the requested LANGUAGE, 2-5 short sentences, ends with a call to action that asks people to ' + CALL_MENTION + ' with their materials list first, and mentions sydconstruct.com only as a second option for browsing products). No phone number, no hashtags inside.' },
          hashtags: { type: 'ARRAY', items: { type: 'STRING' }, description: '5-8 hashtags incl. local ones (e.g. #TalakagBukidnon), each with #.' },
          tags: { type: 'ARRAY', items: { type: 'STRING' }, description: 'Tagging suggestions: location tag, product tags, collaborator/supplier accounts to tag if relevant.' },
          creative_prompt: { type: 'STRING', description: 'Image/carousel only: paste-ready Canva prompt (1080x1350; carousel = slide by slide; brand colors; logo top-left; on-screen text; CTA strip with "' + CALL_HEADLINE + '" as its main line and "' + SITE_LINE + '" smaller below — the only phone number allowed on a creative). Empty for reels.' },
          shot_list: { type: 'STRING', description: 'Reel only: numbered shots following the creative style recipe (transition = 8-12 quick shots, others 4-6). Empty otherwise.' },
          stickers: { type: 'ARRAY', items: { type: 'STRING' }, description: 'Reel only: short on-screen text sticker per shot (max 6 words each, taglish ok), same count and order as the shot list; empty strings for shots without text. Empty array for non-reels.' },
          voice_script: { type: 'STRING', description: 'Reel only: casual voiceover in the requested LANGUAGE (no Bisaya), 50-80 words; story posts are narrated as the mini story; ending by asking viewers to call or text the store ("the number\'s on screen" — never say the digits), with sydconstruct.com only as a second option. Empty otherwise.' },
          stock_keywords: { type: 'STRING', description: 'Reel only: stock video search terms separated by semicolons. Empty otherwise.' },
          why: { type: 'STRING', description: 'One sentence: why this post, today, at this time — cite the data when there is some.' },
          character: { type: 'STRING', enum: [...CAST_IDS, 'none'], description: 'Story posts: the cast member the story is about. "none" otherwise.' },
          problem_id: { type: 'STRING', description: 'Story posts: the PROBLEM BANK id in [brackets], or empty.' },
        },
        required: ['date', 'format', 'audience', 'creative_style', 'title', 'product_code', 'angle', 'best_time', 'caption', 'hashtags', 'tags', 'creative_prompt', 'shot_list', 'stickers', 'voice_script', 'stock_keywords', 'why', 'character', 'problem_id'],
        propertyOrdering: ['date', 'format', 'audience', 'creative_style', 'title', 'product_code', 'angle', 'best_time', 'caption', 'hashtags', 'tags', 'creative_prompt', 'shot_list', 'stickers', 'voice_script', 'stock_keywords', 'why', 'character', 'problem_id'],
      },
    },
  },
  required: ['posts'],
}

/** The required animated reels in a concept batch: each built exactly as its pre-picked line. */
function requiredReelsBlock(picks: StoryPick[] | undefined): string {
  if (!picks?.length) return ''
  return [
    `REQUIRED REELS: exactly ${picks.length} of the concepts must be format "reel", each built exactly as its line below (its creative_style, its character as the story's person or the host, and problem_id). Problem → fix ("story") reels go setup → problem → wrong fix → right fix with SYD products → result; "explainer", "history" and "did_you_know" reels follow their own beats and state ONLY the given FACTS. Their voiceover (creative_prompt) narrates it. The other concepts use character "none" and an empty problem_id unless they are one of these reel types too.`,
    ...picks.map((p, i) => storyPickLine(p, `Reel ${i + 1}`)),
  ].join('\n')
}

/** Most story reels the planner can be asked for in one plan. */
export const MAX_STORY_REELS = 3

/** Spreads n story reels over the plan's dates (e.g. 2 in a week → days 2 and 6). */
export function storyReelDates(dates: string[], n: number): string[] {
  const count = Math.min(n, dates.length)
  return Array.from({ length: count }, (_, i) => dates[Math.floor(((i + 0.5) * dates.length) / count)])
}

/**
 * PLAN_SCHEMA with required problem → fix story reels: they go in their own
 * "story_reels" array whose items can only be format "reel", style "story",
 * a real cast member and one of `storyDates`, with exactly that many items —
 * so Gemini can't skip them. "posts" covers the other dates.
 */
export function planSchema(storyDates: string[], otherDates: string[], styles: string[] = ['story']) {
  if (storyDates.length === 0) return PLAN_SCHEMA
  const storyReels = storyDates.length
  const story = structuredClone(PLAN_SCHEMA.properties.posts.items) as any
  story.properties.date = { type: 'STRING', enum: storyDates, description: 'One of the story reel dates, each used once.' }
  story.properties.format = { type: 'STRING', enum: ['reel'] }
  story.properties.creative_style = { type: 'STRING', enum: styles }
  story.properties.character = { type: 'STRING', enum: [...CAST_IDS], description: 'The cast member the story is about.' }
  story.properties.problem_id = { type: 'STRING', description: 'The PROBLEM BANK or TOPIC BANK id in [brackets] this reel is built on.' }
  const rest = otherDates.length
  const properties: Record<string, unknown> = {
    story_reels: { type: 'ARRAY', items: story, minItems: storyReels, maxItems: storyReels },
  }
  if (rest > 0) {
    const post = structuredClone(PLAN_SCHEMA.properties.posts.items) as any
    post.properties.date = { type: 'STRING', enum: otherDates, description: 'One of the remaining dates, each used once.' }
    properties.posts = { type: 'ARRAY', items: post, minItems: rest, maxItems: rest }
  }
  return { type: 'OBJECT', properties, required: Object.keys(properties) }
}

export function planPrompt(digest: string, dates: string[], note?: string, language: NarrationLanguage = 'taglish', storyDates: string[] = [], story: StoryOptions = {}): string {
  const week = dates.length > 1
  const forced = storyDates.length
  const otherDates = dates.filter((d) => !storyDates.includes(d))
  const onlyStories = !story.picks?.some((p) => p.kind && p.kind !== 'problem_fix')
  return [
    'PERFORMANCE DATA AND CONTEXT:',
    digest,
    '',
    storyContext({ ...story, note: story.note ?? note }),
    '',
    languageRule(language),
    forced > 0 && story.picks?.length
      ? `Use these ${onlyStories ? 'problems and characters for the story reels' : 'topics, styles and hosts for the required reels'} (already chosen so reels stay varied):\n${story.picks.slice(0, forced).map((p, i) => storyPickLine(p, `Reel on ${storyDates[i]}`)).join('\n')}`
      : '',
    forced > 0 && !onlyStories
      ? `REQUIRED REELS: put exactly ${forced} post${forced > 1 ? 's' : ''} in "story_reels" (format reel), each built exactly as its line above says — its creative_style, host (character) and problem_id. Problem → fix reels ("story") go setup → problem → wrong fix → right fix → result → call to action; explainer, history and did_you_know reels follow their own beats and state only the given FACTS. The voice_script narrates it and the shot_list and stickers follow the same beats.${week ? ` Reel dates: ${storyDates.join(', ')} (one each). "posts" has exactly one post for each of: ${otherDates.join(', ')} — every date gets exactly one post across both lists; those posts use character "none" and an empty problem_id unless they are a story, explainer, history or did_you_know post.` : ''}`
      : forced > 0
      ? `STORY REELS (required): put exactly ${forced} post${forced > 1 ? 's' : ''} in "story_reels" — reels in creative_style "story": a recurring cast member hits a real problem from the PROBLEM BANK, tries the wrong fix, then fixes it with SYD products (from PRODUCT SIGNALS when one fits) and shows the result. The voice_script narrates that mini story (setup → problem → wrong fix → right fix → result → call to action) and the shot_list and stickers follow the same beats.${forced > 1 ? ' Each story uses a DIFFERENT cast member (or Boss J from SYD as the helper) and a DIFFERENT problem, for different audiences.' : ''}${week ? ` Story reel dates: ${storyDates.join(', ')} (one story each). "posts" has exactly one post for each of: ${otherDates.join(', ')} — every date gets exactly one post across both lists; the non-story posts use character "none" and an empty problem_id.` : ''}`
      : week
      ? 'Stories: make about 1 in 3 posts creative_style "story" — a recurring cast member with a problem from the PROBLEM BANK, the wrong fix, then the right fix with SYD products. Use different characters and problems; set character and problem_id for them (character "none" and empty problem_id for the rest). Include an educational, history or did-you-know post from the TOPIC BANK when the week has room.'
      : 'If a story fits today, use creative_style "story" with a cast member and a PROBLEM BANK problem; otherwise character "none".',
    week
      ? `Plan one organic post for each of these dates: ${dates.join(', ')}. Balance the week: about 2-3 reels, 2 carousels, 2-3 single images; rotate audiences (contractor, business_farm, family_build) with at most 1 general post; no two posts on the same topic or hook. Creative styles: use at least 4 different styles across the week, no style more than twice, and never the same style on two consecutive days.`
      : `Plan today's single best organic post for ${dates[0]}. Pick the format and audience that the data (and this week's plan, if any) suggests is most needed now, and a creative style different from the last 2 posts listed in the data.`,
    'Choose products from PRODUCT SIGNALS when there are some: favour trending, in-season and asked-for items, spread posts across different products and categories, and never feature the same product twice in one plan. A product featured before is fine with a new angle, creative style and audience.',
    'Each post must be ready to produce: a creative prompt for images/carousels, or a shot list + voice script for reels.',
    'Its best_time must be one of the listed BEST TIMES for that weekday.',
    note ? `Owner's note for this plan: ${note}` : '',
  ].filter(Boolean).join('\n')
}

// ── Ad concepts ─────────────────────────────────────────────────

/** Ad concepts chase results; post concepts are everyday organic posts. */
export type ConceptKind = 'ad' | 'post'

export const CONCEPT_GOALS: Record<ConceptKind, string[]> = {
  ad: ['leads', 'page_follows', 'interactions', 'sales'],
  post: ['reach', 'saves', 'shares', 'comments', 'trust'],
}

export interface AdConcept {
  title: string
  goal: string
  product_code: string
  audience: ContentAudience
  angle: string
  proof_type: string
  format: 'image' | 'carousel' | 'reel'
  creative_style: CreativeStyle
  stickers: string[]
  description: string
  image_concept: string
  creative_prompt: string
  stock_keywords: string
  concept_code: string
  /** Story concepts: cast id ('none' otherwise) and problem bank id. */
  character?: string
  problem_id?: string
  /** Set by the concepts route from product_code (not part of the schema). */
  source_product_id?: string | null
}

export function conceptsSchema(kind: ConceptKind) {
  const s = structuredClone(CONCEPTS_SCHEMA)
  const item = s.properties.concepts.items
  item.properties.goal.enum = CONCEPT_GOALS[kind]
  if (kind === 'post') {
    item.properties.proof_type.description = 'Why people will stop and engage: useful tip, local pride, real store/people, relatable situation, question to answer, quick how-to, product knowledge.'
    item.properties.description.description = 'What the post shows and says, and its soft call to action (save this, comment, share with someone building, follow for more tips; calling or texting the store when it fits, sydconstruct.com second).'
  }
  return s
}

export const CONCEPTS_SCHEMA = {
  type: 'OBJECT',
  properties: {
    concepts: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          title: { type: 'STRING' },
          goal: { type: 'STRING', enum: CONCEPT_GOALS.ad, description: 'The one result this concept is built to get.' },
          product_code: { type: 'STRING', description: 'Code of the featured product from PRODUCT SIGNALS (the text in [brackets]), or empty if the concept is not about one product.' },
          audience: { type: 'STRING', enum: AUDIENCE_ENUM },
          angle: { type: 'STRING', description: 'The single hook this concept is built on.' },
          proof_type: { type: 'STRING', description: 'The argument that convinces (separate from the creative style): convenience (one quote for everything), delivery to site/farm, completeness (full materials list), local trust (real store in Talakag), clarity (no hidden costs, COD), durability, speed.' },
          format: { type: 'STRING', enum: FORMAT_ENUM },
          creative_style: { type: 'STRING', enum: STYLE_ENUM, description: 'How the ad is made; its recipe shapes the visual.' },
          stickers: { type: 'ARRAY', items: { type: 'STRING' }, description: 'Reel only: short on-screen text per shot (max 6 words), in shot order. Empty array otherwise.' },
          description: { type: 'STRING', description: 'What the ad shows and says, and its call to action (call or text the store first — the number is on the creative; sydconstruct.com only as a second option for browsing).' },
          image_concept: { type: 'STRING', description: 'The visual in one line; for reels a numbered shot list.' },
          creative_prompt: { type: 'STRING', description: 'Image/carousel: paste-ready Canva prompt (1080x1350, brand colors, logo top-left, on-screen text in the requested LANGUAGE, CTA strip with "' + CALL_HEADLINE + '" as its main line and "' + SITE_LINE + '" smaller below — the only phone number allowed on a creative). Reel: a casual voiceover script in the requested LANGUAGE (no Bisaya) of 50-80 words — narrated as the mini story for "story" concepts — ending by asking viewers to call or text the store ("the number\'s on screen" — never say the digits), with sydconstruct.com only as a second option.' },
          stock_keywords: { type: 'STRING', description: 'Reel: stock video search terms separated by semicolons. Empty otherwise.' },
          concept_code: { type: 'STRING', description: 'Unique lowercase slug: audience prefix (ctr / biz / fam / gen) + 2-3 word topic + format, e.g. "ctr-one-quote-reel".' },
          character: { type: 'STRING', enum: [...CAST_IDS, 'none'], description: 'Story concepts: the cast member the story is about. "none" otherwise.' },
          problem_id: { type: 'STRING', description: 'Story concepts: the PROBLEM BANK id in [brackets], or empty.' },
        },
        required: ['title', 'goal', 'product_code', 'audience', 'angle', 'proof_type', 'format', 'creative_style', 'stickers', 'description', 'image_concept', 'creative_prompt', 'stock_keywords', 'concept_code', 'character', 'problem_id'],
        propertyOrdering: ['title', 'goal', 'product_code', 'audience', 'angle', 'proof_type', 'format', 'creative_style', 'stickers', 'description', 'image_concept', 'creative_prompt', 'stock_keywords', 'concept_code', 'character', 'problem_id'],
      },
    },
  },
  required: ['concepts'],
}

export function conceptsPrompt(
  digest: string,
  opts: { topic: string; productName?: string | null; audiences: ContentAudience[]; count: number; kind?: ConceptKind; language?: NarrationLanguage; story?: StoryOptions }
): string {
  if (opts.kind === 'post') return postConceptsPrompt(digest, opts)
  return [
    'PERFORMANCE DATA AND CONTEXT:',
    digest,
    '',
    storyContext({ ...opts.story, note: opts.story?.note ?? (opts.topic || undefined) }),
    '',
    languageRule(opts.language ?? 'taglish'),
    opts.story?.picks?.length
      ? requiredReelsBlock(opts.story.picks)
      : 'A "story" concept (cast member + PROBLEM BANK problem → right fix with SYD products) is welcome for one of the concepts when it fits the goal; set character and problem_id for it, character "none" for the rest.',
    `Create ${opts.count} DISTINCT Meta ad concepts${opts.topic ? ` about: ${opts.topic}` : ''}${opts.productName ? ` (product: ${opts.productName})` : ''}.`,
    'Ads exist to get results: each concept targets one goal — leads (calls or texts to the store first, messages, or visits to sydconstruct.com), page_follows, interactions (comments, shares, reactions) or sales — with a clear, direct call to action for that goal. Spread the goals, with leads the most common.',
    `Spread them across these audiences as evenly as possible: ${opts.audiences.join(', ')}.`,
    'Diversity rules (this is what lets Meta find different people): every concept must differ from the others in audience OR proof type, no two share the same hook, mix formats (include at least one reel and one non-reel when count >= 3), and give every concept a DIFFERENT creative_style so they look visibly different, not just read differently.',
    opts.productName ? '' : 'Unless a topic is given, build concepts around products from PRODUCT SIGNALS (best sellers and trending items suit ads best), with no product used twice.',
    'Lean toward the concepts and formats that performed well in the data; avoid repeating ones that did poorly.',
    'Every concept_code must be unique.',
  ].filter(Boolean).join('\n')
}

/** How many of a batch of post concepts are stories (~1 in 3). */
export const storyCount = (count: number) => Math.max(1, Math.round(count / 3))

// Everyday organic posts: build the audience and trust, not hard selling.
function postConceptsPrompt(
  digest: string,
  opts: { topic: string; productName?: string | null; audiences: ContentAudience[]; count: number; language?: NarrationLanguage; story?: StoryOptions }
): string {
  const stories = storyCount(opts.count)
  return [
    'PERFORMANCE DATA AND CONTEXT:',
    digest,
    '',
    storyContext({ ...opts.story, note: opts.story?.note ?? (opts.topic || undefined) }),
    requiredReelsBlock(opts.story?.picks),
    '',
    languageRule(opts.language ?? 'taglish'),
    opts.story?.picks?.length
      ? 'The required reels above count toward the total; put their story or lesson in description.'
      : `Stories: make ${stories} of the ${opts.count} concepts creative_style "story" — each with a DIFFERENT cast member and a DIFFERENT problem from the PROBLEM BANK (matching its audience), told as setup → problem → wrong fix → right fix with SYD products → result. Set character and problem_id on them; character "none" and empty problem_id on the rest. The story goes in description, and for reels the voiceover narrates it.`,
    `Create ${opts.count} DISTINCT everyday (organic) post concepts for the Facebook Page and Instagram${opts.topic ? ` about: ${opts.topic}` : ''}${opts.productName ? ` (product: ${opts.productName})` : ''}.`,
    'These are NOT ads. Their job is reach and engagement so people follow and remember SYD: each targets one goal — reach, saves, shares, comments or trust. Mix post types: useful tips and how-tos (how much cement/sand for a slab, choosing roofing), product knowledge (types and uses), behind the scenes at the store and yard, deliveries and finished projects, relatable situations (POV), questions that invite comments, local Talakag/Bukidnon pride. At most one in four can be product-focused; keep the call to action soft (save, share, comment, follow) and mention calling or texting the store (or sydconstruct.com as a second option) only when it fits naturally.',
    `Spread them across these audiences: ${opts.audiences.join(', ')}.`,
    'Diversity rules: no two share the same hook, mix formats (include at least one reel, one carousel and one single image when count >= 4), and give every concept a DIFFERENT creative_style.',
    opts.productName ? '' : 'When a concept is about products, pick from PRODUCT SIGNALS (new arrivals, in-season and trending items suit everyday posts), no product used twice.',
    'Lean toward the post types and formats that performed well in the data; avoid ones that did poorly.',
    'Every concept_code must be unique and start with "post-" after the audience prefix, e.g. "fam-post-slab-sand-carousel".',
  ].filter(Boolean).join('\n')
}

// ── Insights analysis ───────────────────────────────────────────

export interface InsightsAnalysis {
  summary: string
  working: string[]
  not_working: string[]
  next_tests: string[]
  posting_times: string
  budget_advice: string
}

export const ANALYSIS_SCHEMA = {
  type: 'OBJECT',
  properties: {
    summary: { type: 'STRING', description: '2-3 sentences, plain words.' },
    working: { type: 'ARRAY', items: { type: 'STRING' } },
    not_working: { type: 'ARRAY', items: { type: 'STRING' } },
    next_tests: { type: 'ARRAY', items: { type: 'STRING' }, description: 'Concrete concepts or changes to try next (audience + angle + format).' },
    posting_times: { type: 'STRING', description: 'When to post, from the best-times data, with its confidence.' },
    budget_advice: { type: 'STRING', description: 'How to split a PHP 3,000-5,000/month budget between reach/follower ads and retargeting right now, and which ads to pause or scale.' },
  },
  required: ['summary', 'working', 'not_working', 'next_tests', 'posting_times', 'budget_advice'],
  propertyOrdering: ['summary', 'working', 'not_working', 'next_tests', 'posting_times', 'budget_advice'],
}

export function analysisPrompt(digest: string): string {
  return [
    'PERFORMANCE DATA AND CONTEXT:',
    digest,
    '',
    'Analyze this like a social media manager reporting to the owner. Be specific and brief; reference concept codes and post types from the data. If data is thin, say what to import or run next to learn more.',
    'Ads can have different goals (calls, follows, link clicks/website visits): judge each against its own goal, never compare cost per result across goals. Phone calls are a strong result for a local hardware store. Use reach, impressions, frequency and CPM to judge whether an ad is still reaching new people (frequency above ~3 means refresh the creative) and whether it is cheap to show.',
    'If an ad drives calls but not the website, say whether to keep it and whether to add a website-traffic or retargeting ad next to it.',
    'Check creative differentiation: if Meta flagged any creative as limited or fatigued, or recent posts reuse the same creative style, say which styles and formats to switch to next. Mention which creative styles performed best when the data shows it.',
  ].join('\n')
}
