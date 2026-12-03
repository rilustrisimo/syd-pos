// Prompt + schema for /api/content/generate-storyboard (kept here so it can be
// tested without the route).

import { SCENE_ROLES, POSES, MOODS, PROP_IDS, type PropId } from '@/lib/marketing/reel-styles'
import { CAST_IDS, castBrief } from '@/lib/marketing/cast'
import { NARRATION_LANGUAGE_RULES, type NarrationLanguage } from '@/lib/marketing/narration-language'
import { SHOT_SCHEMA, shotVocabulary } from '@/lib/marketing/shot-list'

/** Camera language for the whole reel, drawn at random so reels don't look alike. */
export const VISUAL_SIGNATURES = [
  'Handheld documentary: real-life framing, medium and over-shoulder shots, handheld and tracking moves, natural light.',
  'Slick commercial: clean compositions, product hero shots on a pedestal with orbit moves, glow and sparkle on the fix.',
  'Sitcom: medium two-shots, punchy reaction close-ups, quick whip transitions, comic effects (question_marks, anger, zzz).',
  'Epic: low angles, crane_up reveals, wide establishing shots, dramatic weather and sunset light.',
  'Storybook: wide establishing shots, slow push-ins, gentle fades, warm morning or sunset light.',
  'Music-video energy: fast cuts, dolly_zoom and zoom_through transitions, speed_lines, bold top_down and high_angle shots.',
  'News report: lower_third names, counters, steady medium shots, pan moves across the scene.',
]
export const pickSignature = () => VISUAL_SIGNATURES[Math.floor(Math.random() * VISUAL_SIGNATURES.length)]

export const STORYBOARD_SYSTEM = `You are the storyboard artist for short animated social-media reels for
SYD Construction Supplies Trading, a hardware/construction supplies store in
Talakag, Bukidnon, Philippines. A narrator reads the script; you design what
appears on screen for each narration sentence: short text, a character
acting it out, and objects (props) tied to the action. The visuals must
follow THIS post's story — never generic filler.

On-screen text:
- headline: 1–4 words, the key idea of that sentence, punchy, never a full sentence.
- sub: optional, at most 6 words, only when it adds something new.
- stamp: optional 1–2 words with "!" — use stamps on AT MOST 2 scenes in the
  whole reel, never the same stamp twice, never the word "Matibay" unless the
  narrator says it.
- items: only for "proof" scenes that list things (2–3 entries, max 4 words each).
- No two headlines share their main word. Echo the narrator's own words.
- Never invent prices, discounts, delivery promises, schedules or qualities
  the narrator doesn't say. The call-to-action site and phone are added
  automatically — don't write them.

Roles (the scene's job): hook (first scene), problem (what went wrong),
solution (the fix / SYD materials), product (showing a product), proof
(reasons, options, steps), cta (last scene). A story reel follows
hook → problem → solution → cta. A wrong or failed fix (the cheap patch that
breaks again) is still a "problem" scene; "solution" starts when the right
fix with SYD materials appears.

Other reel types (see CREATIVE STYLE):
- Explainer (educational): hook (the question) → one "proof" scene per step
  or fact, with the number or key word as the headline (e.g. "12.5 BLOCKS",
  "1 : 2 : 4") → solution or product (how SYD helps) → cta.
- History: hook → "proof" scenes for the past (headline = the year, name or
  place the narrator says) → solution (what we build with today) → cta.
- Did you know / myth vs fact: hook (the surprising fact, or "MYTH" as the
  stamp) → problem (the myth or the risk) → proof (the fact explained; "FACT"
  as the stamp) → solution/product (the takeaway) → cta.
For these, the character is the HOST explaining (point, think, thumbs_up);
keep the same host through the reel. Never add dates, names or numbers the
narrator doesn't say.

Characters: pick the cast member who fits the story (keep the SAME character
through a story; Boss J (id "lyn") can appear in the solution as the helpful SYD staff).
Choose a pose and mood that act out the sentence (worried/think in the
problem, happy/thumbs_up in the solution, point in the cta). Use "none" when
a scene works better without a person.

Props: 0–3 objects from the list that are literally in the sentence or its
action (a leaking roof → roof, rain_cloud, water_drop; pig fence → pig,
fence, cyclone_wire; delivery → truck; mixing concrete → cement_bag, sand, gravel; termites / rotting posts → termite, rotten_post; wet ground → wet_soil; concrete or G.I. posts → concrete_post, gi_pipe; formwork → formwork; "matibay" result → shield). Use the product's own prop for the
product/solution scene. No unrelated props.`

/** Extra direction for the detailed shot list (3D styles act it out). */
export const DIRECTOR_RULES = `You are also the DIRECTOR. For every scene, fill "shot": a real film shot,
as detailed as a storyboard artist's brief, built only from the vocabulary
given. Make the reel feel like a short film, never a slideshow:
- Establish the place first (a wide shot), then move closer as the story
  heats up; come back wide for the payoff.
- Vary shot sizes and camera moves: never the same size or move twice in a
  row; use at least 5 different camera moves in the reel.
- Keep continuity: the same location while the action stays there; change
  location only when the story moves (e.g. house → SYD store → house).
- Weather and time tell the story (rain or storm for the problem, clear sky
  or sunset for the payoff) — but keep them consistent within a location.
- Put objects where they belong: sheets on_roof, a bag in a character's
  hands while carrying, the fix on a pedestal in a hero shot, debris falling.
  Use highlight "warn" on the problem objects and "ok" on the fix, with short
  labels.
- Characters act: give each an action and a target that matches the line.
  When a cast member SPEAKS the line, they must be in the shot with action
  "talk" (or a fitting gesture), and text "speech_bubble".
- Effects only when they add meaning (rain on a leak, check_burst on the fix,
  coins on savings, question_marks on confusion); at most half the shots.
- Text: karaoke for most narrator lines; title_card for the opening or a
  chapter turn; counter for numbers; myth_fact for myths; lower_third the
  first time a character appears ("Mang Mario · Mason"); quote_card for one
  memorable line. Vary them.
- Transitions: mostly cut; whip, zoom_through or flash on energy; fade_black
  or iris for time jumps.
- "direction": write it like a storyboard note a human animator could follow.`

export const STORYBOARD_SCHEMA = {
  type: 'OBJECT',
  properties: {
    scenes: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          role: { type: 'STRING', enum: SCENE_ROLES },
          headline: { type: 'STRING' },
          sub: { type: 'STRING' },
          stamp: { type: 'STRING' },
          items: { type: 'ARRAY', items: { type: 'STRING' } },
          character: { type: 'STRING', enum: [...CAST_IDS, 'none'] },
          pose: { type: 'STRING', enum: [...POSES] },
          mood: { type: 'STRING', enum: [...MOODS, 'none'] },
          props: { type: 'ARRAY', items: { type: 'STRING', enum: [...PROP_IDS] } },
          shot: SHOT_SCHEMA,
        },
        required: ['role', 'headline', 'character', 'pose', 'props', 'shot'],
      },
    },
  },
  required: ['scenes'],
}

export interface GeminiScene {
  role?: string; headline?: string; sub?: string; stamp?: string; items?: string[]
  character?: string; pose?: string; mood?: string; props?: string[]
  shot?: unknown
}

export function storyboardPrompt(opts: {
  sentences: { text: string; speaker?: string }[]
  signature?: string
  language: NarrationLanguage
  idea: { title?: string; angle?: string; description?: string } | null
  style: { label: string; recipe: string } | null
  productName: string | null
  productProp: PropId | null
}): string {
  const { sentences, language, idea, style, productName, productProp, signature } = opts
  return [
    'SHOT VOCABULARY:', shotVocabulary(), '',
    signature ? `VISUAL SIGNATURE for this reel: ${signature}` : '',
    'CAST (character ids):', castBrief(), '',
    `PROPS you can use: ${PROP_IDS.join(', ')}.`,
    `POSES: ${POSES.join(', ')}. MOODS: ${MOODS.join(', ')}.`, '',
    `LANGUAGE for on-screen text: ${NARRATION_LANGUAGE_RULES[language]}`,
    idea?.title ? `POST IDEA: ${idea.title}${idea.angle ? ` — hook: ${idea.angle}` : ''}` : '',
    idea?.description ? `IDEA DETAILS (keep its story, character and tone): ${idea.description.slice(0, 900)}` : '',
    style ? `CREATIVE STYLE: ${style.label} — ${style.recipe}` : '',
    productName ? `PRODUCT: ${productName}${productProp ? ` (its prop: ${productProp})` : ''}` : 'No single product (general store post).',
    '',
    `There are ${sentences.length} scenes. Design exactly ${sentences.length} scenes, in order:`,
    ...sentences.map((s, i) => `${i + 1}. ${s.speaker ? `${s.speaker} (cast) says` : 'Narrator says'}: "${s.text}"`),
  ].filter(Boolean).join('\n')
}

// ── Studio 3D explainer storyboards ─────────────────────────────────────────
// One beat per spoken line: which step of the kit's model is on screen, the
// key word boxed in the caption, and an optional spec card.

export const STUDIO_STORYBOARD_SYSTEM = `You are the motion designer of a premium 3D explainer reel: one
realistic model builds up part by part in a dark studio while the narrator
speaks. For EVERY spoken line you decide what the model shows (its STEP),
the KEY word to highlight in the caption, and a small spec CARD.

STEPS: 0 = the problem (the bad/old version), 1–5 = the kit's parts in
order (each part appears on the line that names it and stays), 6 = the
recap (all parts exploded apart) and the call to action.
- Steps never go backwards. The first line is step 0. The last line is 6.
- A line that names "Layer/Step N" or the part gets that part's step; a
  "why it matters" line keeps the same step.
- KEY: 1–3 words copied EXACTLY from the line (the part name or the most
  important word).
- CARD (on about 2 of every 3 lines, never two identical): monospace spec
  card, like a technical label. label = 1–3 words in CAPS ("ROOF SHEET",
  "LEAK RISK"), value = 1–4 words ("Pre-painted G.I."), note = a short true
  detail (≤ 5 words) or empty. tone: warn on the problem line ("LEAK RISK" /
  "HIGH", meter 85–95), ok on the recap ("LEAK RISK" / "LOW", meter 5–10),
  neutral otherwise (no meter). Use only true, general facts — no prices,
  brands or measurements that aren't in the line or the kit notes.
- headline: 1–4 words for the line (used by other styles).`

export function studioStoryboardSchema(kitIds: string[]) {
  return {
    type: 'OBJECT',
    properties: {
      kit: { type: 'STRING', enum: kitIds },
      scenes: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            step: { type: 'INTEGER', description: '0 = problem, 1–5 = part, 6 = recap/CTA.' },
            key: { type: 'STRING' },
            headline: { type: 'STRING' },
            card: {
              type: 'OBJECT',
              properties: {
                label: { type: 'STRING' }, value: { type: 'STRING' }, note: { type: 'STRING' },
                tone: { type: 'STRING', enum: ['neutral', 'warn', 'ok'] }, meter: { type: 'INTEGER' },
              },
            },
          },
          required: ['step', 'key', 'headline'],
        },
      },
    },
    required: ['kit', 'scenes'],
  }
}

export function studioStoryboardPrompt(opts: { lines: string[]; kitsBrief: string; suggestedKit: string; language: string; productName: string | null }): string {
  return [
    'KITS (the models; parts in order):', opts.kitsBrief, '',
    `SUGGESTED KIT: ${opts.suggestedKit} (choose the kit the script is about).`,
    `Card and headline language: ${opts.language} (labels may stay in English caps).`,
    opts.productName ? `FEATURED PRODUCT: ${opts.productName}` : '',
    '',
    `SPOKEN LINES (return exactly ${opts.lines.length} scenes, in order):`,
    ...opts.lines.map((l, i) => `${i + 1}. ${l}`),
  ].filter(Boolean).join('\n')
}
