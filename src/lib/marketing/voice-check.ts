// After a narration is made: a free Gemini text model listens to it and
// we look for delivery tags spoken out loud ("Excited para sa…"). The
// voice reads a tag now and then however carefully the request is built,
// so this catches it before the reel is rendered. Best-effort: when no
// model is available it simply reports "not checked".

import { logAiUsage } from '@/lib/ai-usage-log'
import { GEMINI_MODELS } from '@/lib/marketing/gemini'
import { stripDeliveryTags } from '@/lib/marketing/voice-direction'

export interface SpokenTag { tag: string; line: number; heard: string }

const TAG = /\[([^\]\n]{1,30})\]/g
const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ').trim()

async function transcribe(audio: Buffer, mime: string): Promise<string | null> {
  for (const { id } of GEMINI_MODELS) {
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${id}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY ?? '' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [
            { inlineData: { mimeType: mime, data: audio.toString('base64') } },
            { text: 'Transcribe this narration word for word, exactly as spoken (Tagalog and English). Keep every spoken word, including any that sound like stage directions (e.g. "excited", "warmly"). One sentence per line. Output only the transcript.' },
          ] }],
          generationConfig: { temperature: 0 },
        }),
        signal: AbortSignal.timeout(45_000),
      })
      const data = await res.json().catch(() => null)
      const text = (data?.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? '').join('').trim()
      await logAiUsage({ feature: 'narration-check', provider: 'gemini', model: id, status: res.ok && text ? 'ok' : res.status === 429 ? 'unavailable' : 'error', http_status: res.status })
      if (res.ok && text) return text
    } catch {
      // try the next model
    }
  }
  return null
}

/**
 * Tags from the voice script that were spoken aloud. A tag word only counts
 * when the transcript has it right before the word that follows the tag in
 * the script (so a real "excited" in the script itself isn't flagged).
 */
export async function findSpokenTags(audio: Buffer, mime: string, voiceLines: string[]): Promise<{ checked: boolean; spoken: SpokenTag[] }> {
  const transcript = await transcribe(audio, mime)
  if (!transcript) return { checked: false, spoken: [] }
  const heard = norm(transcript)
  const spoken: SpokenTag[] = []
  voiceLines.forEach((raw, i) => {
    const line = raw.replace(/^[^:\[]{1,40}:\s*/, '') // "Kuya Ben: [curious] …" → "[curious] …"
    for (const m of line.matchAll(TAG)) {
      const tag = norm(m[1])
      if (!tag || /^(sigh|laughs?|chuckles?|gasp|pause|short pause|long pause)$/.test(tag)) continue
      // The tag word followed by the first word that comes after it in the script.
      const next = norm(stripDeliveryTags(line.slice((m.index ?? 0) + m[0].length))).split(' ')[0]
      if (!next) continue
      const probe = `${tag} ${next}`
      if (` ${heard} `.includes(` ${probe} `)) spoken.push({ tag: m[1], line: i + 1, heard: probe })
    }
  })
  return { checked: true, spoken }
}
