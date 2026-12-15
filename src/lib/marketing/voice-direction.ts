// How a reel's voice script is written so the AI voice (Gemini TTS) reads it
// like a person: sound-it-out spelling for words a voice gets wrong, delivery
// tags for emotion and pauses. The on-screen captions are a separate,
// correctly spelled copy of the same lines (content_suggestions.caption_script).
//
// Tested with gemini-3.8-flash-tts (Dec 2026): tags in [brackets] are acted,
// not read aloud; "Es-Way-Dee" is read as S-Y-D; Taglish lines keep Tagalog
// pronunciation.

import { WIRE_NAMING } from '@/lib/marketing/brand'

/** Delivery tags the writer may use (documented/common Gemini TTS tags work best). */
export const DELIVERY_TAGS = [
  // emotion / tone
  'warmly', 'excited', 'playful', 'confident', 'serious', 'curious', 'surprised',
  'worried', 'frustrated', 'relieved', 'proud', 'tired', 'hopeful', 'amused',
  // non-speech sounds
  'sigh', 'laughs', 'chuckles', 'gasp',
  // pace and volume
  'whispers', 'slow', 'fast', 'short pause', 'pause', 'long pause',
] as const

const TAG_RE = /\[[^\]\n]{1,30}\]/g

/**
 * How long a voice line runs, in "characters" of speech: the spoken text plus
 * an allowance for its pauses ("...", [pause]) — used to place line breaks
 * when timing captions against the audio.
 */
export function speechWeight(say: string): number {
  const pauses = (say.match(/\.\.\.|…|\[(short )?pause\]/g) ?? []).length
  const long = (say.match(/\[long pause\]/g) ?? []).length
  const sounds = (say.match(/\[(sigh|laughs|chuckles|gasp)\]/g) ?? []).length
  return Math.max(4, stripDeliveryTags(say).replace(/\.\.\.|…/g, '').length + 9 * pauses + 16 * long + 8 * sounds)
}

/** The voice line without delivery tags (for the Google TTS fallback, length checks and caption fallback). */
export function stripDeliveryTags(text: string): string {
  return text.replace(TAG_RE, ' ').replace(/\s+([,.!?…])/g, '$1').replace(/\s{2,}/g, ' ').trim()
}

// Spellings the owner checked by ear with the final voice (2026-12-05):
//   pa → "pah", mga → "Mga", SYD → "Es-Way-Dee", graba → "grába", i-check → "I-check".
// Applied to every voice line before Gemini reads it (AI-written or hand-edited),
// never to the on-screen text. Add new words here after testing them with "Hear it".
const keepCase = (match: string, spoken: string) => (match[0] === match[0].toUpperCase() ? spoken[0].toUpperCase() + spoken.slice(1) : spoken)
const VOICE_FIXES: [RegExp, (m: string, ...g: string[]) => string][] = [
  [/\bsydconstruct\.com\b/gi, () => 'Es-Way-Dee construct dot com'],
  [/\bS\.?Y\.?D\b\.?(?=\W|$)/gi, () => 'Es-Way-Dee'],
  [/(?<![\w-])pa(?![\w-])/gi, (m) => keepCase(m, 'pah')],
  [/(?<![\w-])mga(?![\w-])/gi, () => 'Mga'],
  [/(?<![\w-])graba(?![\w-])/gi, (m) => keepCase(m, 'grába')],
  [/(?<![\w-])i-(?=[a-z])/g, () => 'I-'],
  // Wire sizes typed the written way: "#12" → "number 12", "3.5 mm²" → "3.5 millimeter squared".
  [/#\s?(\d{1,2})\b/g, (_m, n) => `number ${n}`],
  [/\s?mm(²|2)(?!\w)/g, () => ' millimeter squared'],
]

/** A voice line with the owner-checked spellings applied (tags are left alone). */
export function voiceText(say: string): string {
  return say.split(/(\[[^\]\n]{1,30}\])/).map((part) => {
    if (/^\[[^\]]*\]$/.test(part)) return part
    let t = part
    for (const [re, fix] of VOICE_FIXES) t = t.replace(re, fix as (m: string) => string)
    return t
  }).join('')
}

// Sound-it-out spellings → how they're written on screen (captions sometimes
// copy the voice spelling; this puts it back).
const RESPELLINGS: [RegExp, string | ((m: string) => string)][] = [
  [/\bEs-?Way-?Dee\s+construct\s+dot\s+com\b/gi, 'sydconstruct.com'],
  [/\bEs-?Way-?Dee\b/gi, 'SYD'],
  [/\bSee-?Eych-?Bee\b/gi, 'CHB'],
  [/\bPee-?Vee-?See\b/gi, 'PVC'],
  [/\bPee-?Pee-?Ar\b/gi, 'PPR'],
  [/\bDee-?Ay-?Way\b/gi, 'DIY'],
  [/\bJee-?Ay\b/gi, 'G.I.'],
  [/\bTee-?Eych-?Eych-?En\b/gi, 'THHN'],
  // Wire sizes said the spoken way → written: "THHN number twelve" → "THHN #12", "3.5 millimeter squared" → "3.5 mm²".
  [/\b(THHN|THW|wire)\s+number\s+(two|four|six|eight|ten|twelve|fourteen|\d{1,2})\b/gi, '$1 #$2'],
  [/#(two|four|six|eight|ten|twelve|fourteen)\b/gi, (m: string) => '#' + ({ two: 2, four: 4, six: 6, eight: 8, ten: 10, twelve: 12, fourteen: 14 } as Record<string, number>)[m.slice(1).toLowerCase()]],
  [/\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|twenty-two|twenty two|thirty)(?:\s+point\s+(zero|one|two|three|four|five|six|seven|eight|nine))?\s+(?:millimeters?|millimetre)\s+squared\b/gi, (m: string) => {
    const N: Record<string, number> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, 'twenty-two': 22, 'twenty two': 22, thirty: 30 }
    const g = /^(.+?)(?:\s+point\s+(\w+))?\s+(?:millimeters?|millimetre)/i.exec(m)!
    return `${N[g[1].toLowerCase()]}${g[2] ? '.' + N[g[2].toLowerCase()] : ''} mm²`
  }],
  [/(\d)\s*(?:millimeters?|millimetre)\s+squared\b/gi, '$1 mm²'],
  [/(?<![\w-])pah(?![\w-])/g, 'pa'],
  [/(?<![\w-])Pah(?![\w-])/g, 'Pa'],
  [/grába/g, 'graba'],
  [/Grába/g, 'Graba'],
  // Capitals the voice needs, but not mid-sentence on screen.
  [/(?<=[\p{Ll},] )Mga\b/gu, 'mga'],
  [/(?<=[\p{Ll},] )I-(?=\p{Ll})/gu, 'i-'],
]

/** On-screen text: no tags, and acronyms/website in their written form. */
export function captionText(text: string): string {
  let t = stripDeliveryTags(text)
  for (const [re, written] of RESPELLINGS) t = t.replace(re, written as string)
  return t.replace(/\.\.\.\s*/g, ' ').replace(/\s{2,}/g, ' ').trim()
}

/**
 * Rules for writing the SPOKEN version of each line. Shared by every reel
 * script prompt (story and studio).
 */
export const VOICE_WRITING_RULES = `Each line has TWO versions:
1. "caption": what viewers READ on screen. Correct, normal spelling (SYD,
   sydconstruct.com, CHB, G.I. sheet, 40kg, ₱). Short and clean. No tags, no
   "...", and NEVER the sound-it-out spellings from "say" (write SYD, not Es-Way-Dee).
2. "say": what the AI voice READS ALOUD. Same meaning and words as the
   caption, rewritten so a text-to-speech voice says it right and with feeling:

PRONUNCIATION (write it the way a Filipino says it):
- Acronyms as letter sounds with hyphens: SYD → "Es-Way-Dee", CHB → "See-Eych-Bee",
  PVC → "Pee-Vee-See", G.I. → "Jee-Ay", PPR → "Pee-Pee-Ar", DIY → "Dee-Ay-Way".
- The website: "Es-Way-Dee construct dot com".
- Numbers and units as words, the way Filipinos say them: "40kg" → "forty kilos",
  "6 AM" → "alas-sais ng umaga", "2x3" → "two by three", "10mm" → "ten millimeter".
  Say amounts the natural Taglish way ("limang sako", "isang daan").
- Common English words stay in English spelling (semento, sealant, roof, tiles are fine).
  Only respell an English word if a voice would clearly misread it.
- Tagalog stays normal Tagalog spelling ("ng", "nang", "po"), except these
  checked-by-ear spellings: "pa" → "pah", "mga" → "Mga", "graba" → "grába",
  Tagalog i- verbs with a capital I ("I-check", "I-save").
- No symbols the voice would read oddly (₱, %, /, &, #, emoji): write them as words.

DELIVERY (no monotone robot voice):
- Start EVERY line with exactly one emotion tag in square brackets that fits
  the moment, e.g. [curious], [frustrated], [playful], [warmly], [excited],
  [relieved], [serious], [confident]. Vary them; follow the story's arc
  (hook = intrigue, problem = tension, fix = relief, ending = upbeat and warm).
- Allowed tags: ${DELIVERY_TAGS.map((t) => `[${t}]`).join(' ')}.
- Use pauses for timing: commas for small breaths; "..." or [short pause]
  only for a real beat of suspense or before a punchline — in at most 4 lines
  of the whole script, never more than one per line. Most lines need none. Sounds like [sigh] [laughs] [gasp] only where
  a real person would make them (max 3 in the whole script).
- Questions end with "?" and excitement with "!" so the voice rises naturally.
- Never put the speaker's name or stage directions in "say" or "caption".

${WIRE_NAMING}`

