// Scripts for animated reels (45–75 s): a narrator plus short lines spoken by
// the cast, written like a director's script instead of a 15-second
// voiceover. Each script gets a randomly drawn TREATMENT (how it's told) and
// HOOK device, fitted to the post's creative style, and is told to avoid the
// opening lines of recent reels — so two reels about similar products still
// feel different.
//
// Two line-aligned copies are saved (staff can edit both):
//   voice_script   — what the voice READS: sound-it-out spelling + delivery tags
//       [curious] Alas-sais ng umaga sa Talakag... umuulan na naman.
//       Kuya Ben: [frustrated] Na naman?! [sigh] Kakatapal ko lang nito kahapon!
//   caption_script — what viewers SEE: same lines, correct spelling, no tags
//       6:00 AM sa Talakag. Umuulan na naman.
//       Kuya Ben: Na naman? Kakatapal ko lang nito kahapon!
// One line per spoken line; "Name: text" for a cast member, plain for the
// narrator. synthesize-voice reads voice_script with parseScriptLines() and
// times line N of caption_script to line N of the audio. Plain scripts (no
// "Name:" lines, no tags) still work as before.

import { CAST, CAST_IDS, castBrief, type CastId } from '@/lib/marketing/cast'
import { NARRATION_LANGUAGE_RULES, type NarrationLanguage } from '@/lib/marketing/narration-language'
import type { CreativeStyle } from '@/lib/marketing/creative-styles'
import { VOICE_WRITING_RULES, captionText, stripDeliveryTags } from '@/lib/marketing/voice-direction'

export interface Treatment { id: string; label: string; direction: string; fits: CreativeStyle[] | 'any' }

/** How the reel is told. One is drawn at random per script (from those that fit the style). */
export const TREATMENTS: Treatment[] = [
  { id: 'teleserye', label: 'Teleserye moment', fits: ['story', 'customer_story', 'before_after', 'pov'],
    direction: 'Told like a short Pinoy teleserye: a small drama with real stakes (family, money, the rain), a tense beat, a turn when the right fix arrives, and a warm ending. Light, never cheesy.' },
  { id: 'sitcom', label: 'Barangay sitcom', fits: ['story', 'pov', 'qa', 'did_you_know', 'customer_story'],
    direction: 'Told like a sitcom scene: comic timing, a misunderstanding or overconfident shortcut, a funny reaction line, then the punchline that lands the lesson. Humor comes from the situation, never mocking anyone.' },
  { id: 'documentary', label: 'Mini documentary', fits: 'any',
    direction: 'Calm observational documentary: time stamps or places ("6:00 AM, Talakag"), concrete real-life details, the narrator explains what we see; one quote from a character.' },
  { id: 'news_flash', label: 'Barangay news flash', fits: ['did_you_know', 'story', 'qa', 'listicle'],
    direction: 'Played as a playful local "news flash": an anchor-style narrator, a "reporter" moment with a character, the facts, and a sign-off. Fun, not fake news — clearly a skit.' },
  { id: 'myth_buster', label: 'Myth buster', fits: ['did_you_know', 'explainer', 'qa', 'how_to'],
    direction: 'Myth buster: state the common belief people repeat, test it with a simple example on screen, give the verdict, then the practical takeaway.' },
  { id: 'countdown', label: 'Countdown', fits: ['listicle', 'explainer', 'how_to', 'types_of', 'did_you_know'],
    direction: 'A numbered countdown (3, 2, 1) — each number one clear point with a visual, the last one the strongest. A character reacts to the number 1.' },
  { id: 'pov', label: 'POV', fits: ['pov', 'story', 'how_to', 'explainer'],
    direction: 'Second person "POV": put the viewer in the situation ("Ikaw ang may-ari ng bahay…"), with a character who helps them through it.' },
  { id: 'reveal', label: 'Ending first', fits: ['before_after', 'story', 'customer_story', 'product_demo'],
    direction: 'Open on the finished result, then rewind ("Pero tatlong araw lang ang nakaraan…") and show how it got there, ending back on the result.' },
  { id: 'host_tutorial', label: 'Host tutorial', fits: ['how_to', 'explainer', 'product_demo', 'types_of'],
    direction: 'A cast member hosts and talks to the viewer like a friendly expert: a quick demo in steps, one "common mistake" moment, a pro tip.' },
  { id: 'flashback', label: 'Flashback history', fits: ['history', 'explainer', 'did_you_know'],
    direction: 'Starts in the present with a question, then a flashback to the past told like a story (who, where, what problem they had), then back to today at SYD.' },
  { id: 'challenge', label: 'Race against time', fits: ['story', 'customer_story', 'pov', 'behind_the_scenes'],
    direction: 'A deadline drives it ("Bukas na ang buhos…", "Darating na ang bagyo…"): rising stakes, a smart decision, and the win just in time.' },
  { id: 'interview', label: 'Quick interview', fits: ['customer_story', 'qa', 'behind_the_scenes', 'did_you_know', 'history'],
    direction: 'The narrator asks, a character answers in their own words — short back-and-forth, like a street interview, ending with their best advice.' },
]

/** How the very first line grabs attention. */
export const HOOKS = [
  'a question the viewer has asked themselves',
  'a surprising number or fact',
  'mid-action: we start in the middle of the problem',
  'a sound word (onomatopoeia) and what caused it',
  'a relatable complaint said by a character',
  'a bold claim that the reel then proves',
  'a contradiction ("Mas maraming semento, mas mahina?")',
  'a time stamp and place that sets a scene',
]

const BANNED = [
  'Ano pang hinihintay mo', 'Tara na', 'one-stop shop', 'quality products', 'matibay at maaasahan', 'Huwag nang mag-alala',
  'Sa SYD, ', 'we got you', 'the best', 'game changer', 'Hello mga ka-',
]

const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]

export function drawTreatment(style: CreativeStyle | null): { treatment: Treatment; hook: string } {
  const fit = TREATMENTS.filter((t) => t.fits === 'any' || (style && t.fits.includes(style)))
  return { treatment: pick(fit.length ? fit : TREATMENTS), hook: pick(HOOKS) }
}

export const REEL_SCRIPT_SYSTEM = `You are the head writer for short animated reels (45–75 seconds) for SYD
Construction Supplies Trading, a hardware and construction supplies store in
Talakag, Bukidnon, Philippines. The reels are 3D cartoons with a recurring
cast. Your scripts are read by a narrator voice, and cast members speak their
own short lines in a second voice.

Write like a filmmaker, not an ad copywriter:
- A real story arc with stakes, a turn and a payoff. Show, don't list.
- Specific, sensory, local details (the sound of rain on yero, the smell of
  fresh cement, the habal-habal, the barangay, merienda, payday) — never
  generic.
- Every line must give the animator something to SHOW (an action, a place, an
  object, a reaction). No abstract filler.
- One moment of humor or heart.
- Characters sound like real people: short, natural, Taglish when the
  language is Taglish. Max 14 words per character line.
- The narrator carries the story; cast lines are 25–45% of the lines.
- ONE speaking character: only one cast member has lines (the main character);
  others may be seen or mentioned by the narrator but never speak. Each extra
  voice costs a scarce narration request.
- Mention SYD once or twice, naturally (the narrator can say Boss J of SYD
  helped; Boss J speaks only if Boss J is the speaking character), and end
  with a soft call to action to call or text the store first ("tawag o
  text lang, nasa screen ang number"), sydconstruct.com only as a second
  option — never read out a phone number.
- Never invent prices, discounts, delivery promises, dates, history or
  technical figures beyond the FACTS given. If there are no facts, stay
  general and true.
- Avoid these tired phrases: ${BANNED.join(' · ')}.

${VOICE_WRITING_RULES}`

export const REEL_SCRIPT_SCHEMA = {
  type: 'OBJECT',
  properties: {
    title: { type: 'STRING', description: 'Working title, 3–7 words.' },
    logline: { type: 'STRING', description: 'One sentence: what happens in this reel.' },
    lines: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          speaker: { type: 'STRING', enum: ['narrator', ...CAST_IDS] },
          caption: { type: 'STRING', description: 'On-screen text: what is said, in correct normal spelling. One or two short sentences. No tags, no speaker name.' },
          say: { type: 'STRING', description: 'The same line for the voice: starts with one [emotion] tag, sound-it-out spelling, pauses. No speaker name.' },
        },
        required: ['speaker', 'caption', 'say'],
        propertyOrdering: ['speaker', 'caption', 'say'],
      },
    },
  },
  required: ['title', 'logline', 'lines'],
}

export interface ReelScriptLine { speaker: 'narrator' | CastId; caption: string; say?: string }

export function reelScriptPrompt(opts: {
  language: NarrationLanguage
  treatment: Treatment
  hook: string
  styleLabel: string | null
  idea: { title?: string; angle?: string; description?: string } | null
  postScript: string | null
  productName: string | null
  character: CastId | null
  facts: string | null
  recentOpenings: string[]
}): string {
  const who = opts.character ? CAST.find((c) => c.id === opts.character) : null
  return [
    'CAST (speaker ids):', castBrief(), '',
    `LANGUAGE: ${NARRATION_LANGUAGE_RULES[opts.language]}`,
    `TREATMENT: ${opts.treatment.label} — ${opts.treatment.direction}`,
    `HOOK: open with ${opts.hook}. First line at most 10 words.`,
    opts.styleLabel ? `POST TYPE: ${opts.styleLabel}` : '',
    opts.idea?.title ? `POST IDEA: ${opts.idea.title}${opts.idea.angle ? ` — ${opts.idea.angle}` : ''}` : '',
    opts.idea?.description ? `IDEA DETAILS: ${opts.idea.description.slice(0, 900)}` : '',
    opts.postScript ? `CURRENT DRAFT (keep its subject and facts, not its wording): ${opts.postScript.slice(0, 900)}` : '',
    opts.productName ? `FEATURED PRODUCT: ${opts.productName}` : '',
    who ? `MAIN CHARACTER: ${who.name} (${who.id}) — keep them at the centre.` : 'Pick the cast member who fits best as the main character.',
    opts.facts ? `FACTS (state only these; no other dates, names or figures): ${opts.facts}` : '',
    opts.recentOpenings.length ? `Recent reels opened like this — do NOT open the same way or reuse their phrasing:\n${opts.recentOpenings.map((o) => `- ${o}`).join('\n')}` : '',
    '',
    'LENGTH: 10–16 lines, 130–200 words in total (about 45–75 seconds spoken), captions under 1,800 characters.',
    'Exactly ONE cast member speaks besides the narrator (the main character). Other characters may appear or be mentioned, but have no lines.',
  ].filter(Boolean).join('\n')
}

const nameOf = (id: CastId) => CAST.find((c) => c.id === id)?.name ?? id

/** Lines → the editable text format ("Name: text" for the cast, plain for the narrator). */
export function formatScript(lines: ReelScriptLine[], which: 'say' | 'caption' = 'caption'): string {
  return lines
    .map((l) => ({ ...l, text: (which === 'say' ? (l.say || l.caption || '') : captionText(l.caption || '')).replace(/\s+/g, ' ').trim() }))
    .filter((l) => l.text)
    .map((l) => (l.speaker === 'narrator' ? l.text : `${nameOf(l.speaker)}: ${l.text}`))
    .join('\n')
}

/** Both saved copies of a generated script: what the voice reads and what's shown. */
export function formatScripts(lines: ReelScriptLine[]): { voice_script: string; caption_script: string } {
  const usable = lines.filter((l) => l.caption?.trim())
  return { voice_script: formatScript(usable, 'say').slice(0, 2600), caption_script: formatScript(usable, 'caption').slice(0, 2000) }
}

/**
 * The on-screen text for each spoken line: line N of the caption script when
 * both scripts have the same lines, else the spoken line without its tags.
 */
export function captionLinesFor(voiceScript: string, captionScript: string | null | undefined): string[] {
  const spoken = parseScriptLines(voiceScript)
  const shown = captionScript ? parseScriptLines(captionScript) : []
  const aligned = shown.length === spoken.length
  return spoken.map((l, i) => captionText(aligned ? shown[i].text : l.text))
}

const SPEAKER_RE = new RegExp(`^\\s*(${CAST.flatMap((c) => [c.name, c.id]).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\s*:\\s*(.+)$`, 'i')

/** The editable text → spoken lines with their speaker (null = narrator). */
export function parseScriptLines(script: string): { speaker: CastId | null; text: string }[] {
  return script.split(/\n+/).map((raw) => {
    const m = raw.match(SPEAKER_RE)
    if (!m) return { speaker: null, text: raw.trim() }
    const id = CAST.find((c) => c.name.toLowerCase() === m[1].toLowerCase() || c.id === m[1].toLowerCase())?.id ?? null
    return { speaker: id, text: m[2].trim().replace(/^["“]|["”]$/g, '') }
  }).filter((l) => l.text)
}

/** True when any line is spoken by a cast member. */
export const hasCastLines = (script: string) => parseScriptLines(script).some((l) => l.speaker)

/** The script as it will be spoken (names and delivery tags removed) — for length checks. */
export const spokenText = (script: string) => parseScriptLines(script).map((l) => stripDeliveryTags(l.text)).join(' ')

// ── Studio 3D explainer scripts ("Ang 5 layers ng…") ─────────────────────────
// A narrator explains how one thing is built right, step by step, while a
// realistic 3D model of it builds up; one cast member appears beside
// the model with short lines. The model is designed afterwards from this
// script (studio-design.ts), so any build the store's products go into works.

export const STUDIO_SCRIPT_SYSTEM = `You write premium 3D explainer reels (40–60 seconds) for SYD
Construction Supplies Trading, a hardware and construction supplies store in
Talakag, Bukidnon, Philippines. The video is a realistic 3D model in a dark
studio that builds up part by part while a narrator explains — like the
best "how it's built" explainers on Reels and TikTok. Studio-styled
characters from the cast can stand beside the model.

Two kinds of explainer — pick the one the post is about:
A. BUILD (how something is built or fixed right): the model builds up part
   by part. Structure below.
B. CALCULATE (how much / how many to buy: hollow blocks for a wall, bags
   of cement for a slab, sheets for a roof, paint for a room, tiles for a
   floor): the 3D model is the real object, and every number you say is
   MEASURED, COUNTED and CALCULATED on screen (dimension lines, a 1 m²
   square with the blocks counted, an equation, extra pieces for the
   allowance). Structure: hook (the buying worry) → "the simple formula" →
   3–4 steps ("Step 1:" … each with ONE number idea per line) → a WORKED
   EXAMPLE with real numbers (e.g. a 3 m × 2 m wall → 6 m² × 12.5 = 75 pcs
   + 5% = 79 pcs) → the answer → CTA. Use standard, published sizes and
   rules of thumb (CHB 40 × 20 cm → 12.5 pcs per m²; 5–10% allowance for
   cuts and breakage) and make the arithmetic correct. Say numbers the
   way they'll be shown, with units (meters, square meters, pieces, %).

Rules:
- Subject: ONE thing people build, fix, renovate, install or buy materials
  for (a roof, a slab, a wall, a CR, a ceiling, a fence, wiring, a store
  extension, a water tank stand…) that fits the post. 3–6 parts or steps.
- BUILD structure: (1) a hook line about the PROBLEM the viewer has, (2) one line
  that sets up "the N layers/steps", (3) for each part IN ORDER: a line that
  starts with the unit and number ("Layer 1:", "Step 2:" — or the language's
  natural equivalent) and names the part, and optionally one short line on
  WHY it matters, (4) a recap line, (5) a soft CTA: call or text the
  store first ("nasa screen ang number"), sydconstruct.com only as a second
  option — never read out a phone number.
- Cast: ONE cast member with 2–4 short lines in total (a reaction to
  the problem, a tip, the thumbs-up at the end). The narrator carries it.
- Short, punchy, spoken sentences (max 14 words). Concrete, true, practical.
- Only state facts from the reference notes or general, well-known good
  practice and standard sizes. Never invent prices, brands or promises.
  Measurements: only standard sizes and the worked example's own numbers.
- Mention SYD once, naturally.
- Avoid these tired phrases: ${BANNED.join(' · ')}.

${VOICE_WRITING_RULES}`

export function studioScriptSchema() {
  return {
    type: 'OBJECT',
    properties: {
      title: { type: 'STRING', description: 'Series title, e.g. "Ang 5 layers ng bubong na hindi tumutulo".' },
      lines: REEL_SCRIPT_SCHEMA.properties.lines,
    },
    required: ['title', 'lines'],
  }
}

export function studioScriptPrompt(opts: {
  language: NarrationLanguage
  reference: string | null
  hook: string
  idea: { title?: string; angle?: string; description?: string } | null
  productName: string | null
  character: CastId | null
  facts: string | null
  recentOpenings: string[]
}): string {
  const who = opts.character ? CAST.find((c) => c.id === opts.character) : null
  return [
    'CAST (speaker ids):', castBrief(), '',
    opts.reference ? `REFERENCE (usual parts and true facts for similar builds — follow them when the subject matches):\n${opts.reference}` : '',
    `LANGUAGE: ${NARRATION_LANGUAGE_RULES[opts.language]}`,
    `HOOK: open with ${opts.hook}. First line at most 10 words.`,
    opts.idea?.title ? `POST IDEA: ${opts.idea.title}${opts.idea.angle ? ` — ${opts.idea.angle}` : ''}` : '',
    opts.idea?.description ? `IDEA DETAILS: ${opts.idea.description.slice(0, 700)}` : '',
    opts.productName ? `FEATURED PRODUCT (mention it at the part it belongs to): ${opts.productName}` : '',
    who ? `CHARACTER who fits this post: ${who.name} (${who.id}).` : '',
    opts.facts ? `EXTRA FACTS you may use: ${opts.facts}` : '',
    opts.recentOpenings.length ? `Recent reels opened like this — do NOT open the same way:\n${opts.recentOpenings.map((o) => `- ${o}`).join('\n')}` : '',
    '',
    'LENGTH: 11–16 lines, 110–180 words in total, captions under 1,600 characters.',
  ].filter(Boolean).join('\n')
}
