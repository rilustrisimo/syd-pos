// How a reel's voice script is written so the AI voice (Gemini TTS) reads it
// like a person: sound-it-out spelling for words a voice gets wrong, delivery
// tags for emotion and pauses. The on-screen captions are a separate,
// correctly spelled copy of the same lines (content_suggestions.caption_script).
//
// Tested with gemini-3.8-flash-tts (Dec 2026): tags in [brackets] are acted,
// not read aloud; "Es-Way-Dee" is read as S-Y-D; Taglish lines keep Tagalog
// pronunciation.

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

// Sound-it-out spellings → how they're written on screen (captions sometimes
// copy the voice spelling; this puts it back).
const RESPELLINGS: [RegExp, string][] = [
  [/\bEs-?Way-?Dee\s+construct\s+dot\s+com\b/gi, 'sydconstruct.com'],
  [/\bEs-?Way-?Dee\b/gi, 'SYD'],
  [/\bSee-?Eych-?Bee\b/gi, 'CHB'],
  [/\bPee-?Vee-?See\b/gi, 'PVC'],
  [/\bPee-?Pee-?Ar\b/gi, 'PPR'],
  [/\bDee-?Ay-?Way\b/gi, 'DIY'],
  [/\bJee-?Ay\b/gi, 'G.I.'],
]

/** On-screen text: no tags, and acronyms/website in their written form. */
export function captionText(text: string): string {
  let t = stripDeliveryTags(text)
  for (const [re, written] of RESPELLINGS) t = t.replace(re, written)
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
- Tagalog stays normal Tagalog spelling ("ng", "nang", "mga", "po").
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
- Never put the speaker's name or stage directions in "say" or "caption".`

/** Gemini TTS voices for narration (free tier, Gemini API key — no Cloud billing). */
export const GEMINI_TTS_MODELS = ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts', 'gemini-3.1-flash-tts-preview']
