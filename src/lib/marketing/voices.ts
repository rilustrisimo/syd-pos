// Narration voices for reels. Gemini voices (default since Dec 2026) act
// out delivery tags — emotion, pauses, sighs — so reels don't sound like a
// monotone robot; they run on the Gemini API free tier (lib/marketing/gemini-tts.ts)
// and fall back to the Google Cloud voices below when Gemini's daily limit is hit.
// Google Cloud Text-to-Speech voices (free tier:
// 1M characters/month for both Chirp 3 HD and Neural2). Chirp 3 HD voices
// sound far more natural; Kore was picked by the owner as the default.
// Chirp 3 HD voices are en-US: natural, but they read Tagalog with English
// phonics. Taglish posts default to Google's native Filipino voices
// (fil-PH Neural2), which the owner preferred by ear; acronyms get spelled
// out via SSML (lib/marketing/pronunciation.ts).

export interface NarrationVoice {
  id: string
  label: string
  /** Chirp 3 HD returns no SSML mark timepoints, so it's synthesized per sentence. */
  kind: 'gemini' | 'chirp3hd' | 'neural2'
  /** BCP-47 code sent to Google TTS with the voice name. */
  languageCode: 'en-US' | 'fil-PH'
  /** Voice sound (female/male), used to give cast lines a matching second voice. */
  gender: 'f' | 'm'
  /** Not offered as a narrator; only used for cast lines. */
  castOnly?: boolean
}

export const NARRATION_VOICES: NarrationVoice[] = [
  // Gemini voices (id after "gemini-" is Gemini's prebuilt voice name). Speak Taglish and English.
  { id: 'gemini-Kore', label: 'Kore — female, firm (expressive)', kind: 'gemini', languageCode: 'fil-PH', gender: 'f' },
  { id: 'gemini-Sulafat', label: 'Sulafat — female, warm (expressive)', kind: 'gemini', languageCode: 'fil-PH', gender: 'f' },
  { id: 'gemini-Leda', label: 'Leda — female, youthful (expressive)', kind: 'gemini', languageCode: 'fil-PH', gender: 'f' },
  { id: 'gemini-Achird', label: 'Achird — male, friendly (expressive)', kind: 'gemini', languageCode: 'fil-PH', gender: 'm' },
  { id: 'gemini-Puck', label: 'Puck — male, upbeat (expressive)', kind: 'gemini', languageCode: 'fil-PH', gender: 'm' },
  { id: 'gemini-Charon', label: 'Charon — male, calm (expressive)', kind: 'gemini', languageCode: 'fil-PH', gender: 'm' },
  { id: 'en-US-Chirp3-HD-Kore', label: 'Kore — female, firm (English default)', kind: 'chirp3hd', languageCode: 'en-US', gender: 'f' },
  { id: 'en-US-Chirp3-HD-Aoede', label: 'Aoede — female, warm', kind: 'chirp3hd', languageCode: 'en-US', gender: 'f' },
  { id: 'en-US-Chirp3-HD-Charon', label: 'Charon — male, calm', kind: 'chirp3hd', languageCode: 'en-US', gender: 'm' },
  { id: 'en-US-Chirp3-HD-Puck', label: 'Puck — male, upbeat', kind: 'chirp3hd', languageCode: 'en-US', gender: 'm' },
  { id: 'fil-ph-Neural2-A', label: 'Filipino — female (Taglish default)', kind: 'neural2', languageCode: 'fil-PH', gender: 'f' },
  { id: 'fil-ph-Neural2-D', label: 'Filipino — male', kind: 'neural2', languageCode: 'fil-PH', gender: 'm' },
  { id: 'en-US-Neural2-C', label: 'Classic (older voice)', kind: 'neural2', languageCode: 'en-US', gender: 'f' },
  { id: 'en-US-Neural2-D', label: 'Classic male (cast lines)', kind: 'neural2', languageCode: 'en-US', gender: 'm', castOnly: true },
]

export const NARRATOR_VOICES = NARRATION_VOICES.filter((v) => !v.castOnly)

/**
 * The voice for a cast member's lines: same family as the narrator (so a
 * Filipino narration keeps Filipino pronunciation), matching the character's
 * voice ('other' = the opposite of the narrator). When the only match is the
 * narrator's own voice, it's pitched up a little so the two still sound apart
 * (Neural2 only — Chirp 3 HD has two voices of each kind).
 */
export function castVoiceFor(narrator: NarrationVoice, want: 'f' | 'm' | 'other'): { voice: NarrationVoice; pitch: number } {
  const gender = want === 'other' ? (narrator.gender === 'f' ? 'm' : 'f') : want
  const family = NARRATION_VOICES.filter((v) => v.kind === narrator.kind && v.languageCode === narrator.languageCode && v.gender === gender)
  const other = family.find((v) => v.id !== narrator.id)
  if (other) return { voice: other, pitch: 0 }
  return { voice: narrator, pitch: narrator.kind === 'neural2' ? 3 : 0 }
}

export const DEFAULT_NARRATION_VOICE = NARRATION_VOICES[0].id

/** Gemini's expressive Kore for both languages (it speaks Taglish with Tagalog pronunciation). */
export function defaultVoiceFor(language: 'english' | 'taglish' | null | undefined): string {
  void language // same voice for both; kept so callers can pass the post's language
  return 'gemini-Kore'
}

/** Gemini's prebuilt voice name for a gemini-* voice id. */
export const geminiVoiceName = (v: NarrationVoice) => v.id.replace(/^gemini-/, '')

/**
 * The Google Cloud voice used when Gemini's free daily limit is reached:
 * the native Filipino voice for Taglish, Chirp 3 HD for English, same gender.
 */
export function fallbackCloudVoice(voice: NarrationVoice, language: 'english' | 'taglish' | null | undefined): NarrationVoice {
  if (voice.kind !== 'gemini') return voice
  const id = language === 'english'
    ? (voice.gender === 'm' ? 'en-US-Chirp3-HD-Charon' : 'en-US-Chirp3-HD-Kore')
    : (voice.gender === 'm' ? 'fil-ph-Neural2-D' : 'fil-ph-Neural2-A')
  return NARRATION_VOICES.find((v) => v.id === id)!
}

export function getNarrationVoice(id: string | null | undefined): NarrationVoice {
  return NARRATION_VOICES.find((v) => v.id === id) ?? NARRATION_VOICES[0]
}
