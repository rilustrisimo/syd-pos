// Scripts for animated reels (45–75 s): a narrator plus short lines spoken by
// the cast, written like a director's script instead of a 15-second
// voiceover. Each script gets a randomly drawn TREATMENT (how it's told) and
// HOOK device, fitted to the post's creative style, and is told to avoid the
// opening lines of recent reels — so two reels about similar products still
// feel different.
//
// Format saved in content_suggestions.voice_script (staff can edit it):
//   one line per spoken line; "Name: text" for a cast member, plain for the narrator.
//     Umuulan na naman sa Talakag.
//     Kuya Ben: Na naman? Kakatapal ko lang nito kahapon!
// synthesize-voice reads it with parseScriptLines() and gives cast lines a
// second voice. Plain scripts (no "Name:" lines) still work as before.

import { CAST, CAST_IDS, castBrief, type CastId } from '@/lib/marketing/cast'
import { NARRATION_LANGUAGE_RULES, type NarrationLanguage } from '@/lib/marketing/narration-language'
import type { CreativeStyle } from '@/lib/marketing/creative-styles'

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
- Mention SYD once or twice, naturally (Boss J can be the SYD staff), and end
  with a soft call to action: sydconstruct.com or calling the store ("nasa
  screen ang number") — never read out a phone number.
- Never invent prices, discounts, delivery promises, dates, history or
  technical figures beyond the FACTS given. If there are no facts, stay
  general and true.
- Avoid these tired phrases: ${BANNED.join(' · ')}.`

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
          text: { type: 'STRING', description: 'What is said. One or two short sentences. No speaker name, no stage directions.' },
        },
        required: ['speaker', 'text'],
      },
    },
  },
  required: ['title', 'logline', 'lines'],
}

export interface ReelScriptLine { speaker: 'narrator' | CastId; text: string }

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
    'LENGTH: 10–16 lines, 130–200 words in total (about 45–75 seconds spoken), under 1,800 characters.',
    'Use at most two cast members besides the narrator.',
  ].filter(Boolean).join('\n')
}

const nameOf = (id: CastId) => CAST.find((c) => c.id === id)?.name ?? id

/** Lines → the editable text format ("Name: text" for the cast, plain for the narrator). */
export function formatScript(lines: ReelScriptLine[]): string {
  return lines
    .map((l) => ({ ...l, text: l.text.replace(/\s+/g, ' ').trim() }))
    .filter((l) => l.text)
    .map((l) => (l.speaker === 'narrator' ? l.text : `${nameOf(l.speaker)}: ${l.text}`))
    .join('\n')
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

/** The script as it will be spoken (names removed) — for length checks and captions. */
export const spokenText = (script: string) => parseScriptLines(script).map((l) => l.text).join(' ')

// ── Studio 3D explainer scripts ("Ang 5 layers ng…") ─────────────────────────
// Narrator only, built on one STUDIO kit (lib/marketing/studio-kits.ts): the
// problem, then the kit's five parts in order, a recap and the CTA. Every
// line is something the 3D model shows at that moment.

export const STUDIO_SCRIPT_SYSTEM = `You write premium 3D explainer reels (40–60 seconds) for SYD
Construction Supplies Trading, a hardware and construction supplies store in
Talakag, Bukidnon, Philippines. The video is a realistic 3D model in a dark
studio that builds up part by part while a narrator explains — like the
best "how it's built" explainers on Reels and TikTok.

Rules:
- One narrator, no characters.
- Structure: (1) a hook line about the PROBLEM the viewer has (what we see:
  the problem model), (2) one more line that sets up "the N layers/steps",
  (3) for each of the kit's 5 parts IN ORDER: the first line starts with the
  unit and number ("Layer 1:", "Step 2:" — or the language's natural
  equivalent) and names the part; a second short line may say WHY it
  matters, (4) a recap line ("Limang layer. Wala nang tulo."), (5) a soft
  CTA: sydconstruct.com or call the store ("nasa screen ang number") —
  never read out a phone number.
- Short, punchy, spoken sentences (max 14 words). Concrete, true, practical.
- Only state facts from the kit's part notes or general, well-known good
  practice. Never invent prices, brands, measurements or promises.
- Mention SYD once, naturally.
- Avoid these tired phrases: ${BANNED.join(' · ')}.`

export function studioScriptSchema(kitIds: string[]) {
  return {
    type: 'OBJECT',
    properties: {
      kit: { type: 'STRING', enum: kitIds },
      title: { type: 'STRING', description: 'Series title, e.g. "Ang 5 layers ng bubong na hindi tumutulo".' },
      lines: { type: 'ARRAY', items: { type: 'STRING', description: 'One spoken line (one or two short sentences).' } },
    },
    required: ['kit', 'title', 'lines'],
  }
}

export function studioScriptPrompt(opts: {
  language: NarrationLanguage
  kitsBrief: string
  suggestedKit: string
  hook: string
  idea: { title?: string; angle?: string; description?: string } | null
  productName: string | null
  facts: string | null
  recentOpenings: string[]
}): string {
  return [
    'KITS (the 3D models we can build; parts in order):', opts.kitsBrief, '',
    `SUGGESTED KIT: ${opts.suggestedKit} (pick another only if it clearly fits the post better).`,
    `LANGUAGE: ${NARRATION_LANGUAGE_RULES[opts.language]}`,
    `HOOK: open with ${opts.hook}. First line at most 10 words.`,
    opts.idea?.title ? `POST IDEA: ${opts.idea.title}${opts.idea.angle ? ` — ${opts.idea.angle}` : ''}` : '',
    opts.idea?.description ? `IDEA DETAILS: ${opts.idea.description.slice(0, 700)}` : '',
    opts.productName ? `FEATURED PRODUCT (mention it at the part it belongs to): ${opts.productName}` : '',
    opts.facts ? `EXTRA FACTS you may use: ${opts.facts}` : '',
    opts.recentOpenings.length ? `Recent reels opened like this — do NOT open the same way:\n${opts.recentOpenings.map((o) => `- ${o}`).join('\n')}` : '',
    '',
    'LENGTH: 11–15 lines, 110–170 words in total, under 1,500 characters.',
  ].filter(Boolean).join('\n')
}
