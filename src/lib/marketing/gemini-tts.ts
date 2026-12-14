// Expressive narration with Gemini TTS (Gemini API key, free tier — the key's
// project has no billing, so it can never be charged). Delivery tags in the
// voice script ([excited], [short pause], [sigh]) are acted, not read.
//
// Gemini returns one audio clip per request and no word timings. Up to two
// speakers fit in one request, so the script is sent in as few requests as
// possible (runs of lines with at most two speakers), and each line's start
// and end inside a clip are found from the pauses between lines
// (alignLines). Captions are then spread across each line.
//
// Free daily limits are small, so callers pass which models to use: the lite
// model for previews and word tests, the main model for the final take
// (lib/marketing/tts-quota.ts). Before starting, a model that hasn't enough
// requests left today for the whole script is skipped, so a reel is never
// half-made on one model.

import { logAiUsage } from '@/lib/ai-usage-log'
import { createClient } from '@/lib/supabase/server'
import { summarizeTtsUsage, TTS_ALL_MODELS, type TtsUsage } from '@/lib/marketing/tts-quota'
import type { PcmAudio } from '@/lib/marketing/wav'
import { parseWav } from '@/lib/marketing/wav'

export interface TtsLine { speaker: string; say: string; voice: string }

/** Models that refuse multi-speaker requests ("Speech metadata is not supported"). */
const SINGLE_SPEAKER_ONLY = new Set(['gemini-3.1-flash-tts-preview'])

/**
 * The very first words of a request are sometimes read literally when they're
 * a tag (owner heard "Curious. Mas maraming…", Dec 2026). So the opening
 * emotion tag of each request is dropped; sounds ([sigh]) and later tags stay.
 */
const OPENING_TAG = /^\s*\[(?!sigh|laughs|chuckles|gasp)[^\]\n]{1,30}\]\s*/i
const dropOpeningTag = (say: string) => say.replace(OPENING_TAG, '') || say

function withoutOpeningTag(lines: TtsLine[]): TtsLine[] {
  if (!lines.length) return lines
  const [first, ...rest] = lines
  return [{ ...first, say: dropOpeningTag(first.say) }, ...rest]
}

/**
 * Multi-speaker parts: one part per speaker TURN (consecutive lines of the
 * same speaker joined by newlines), without the tag that would open it.
 * A tag at the very start of a part is read aloud now and then — tested
 * Dec 2026: "[excited] Para sa…" right after a cast line came out as
 * "Excited para sa…". Tags between lines inside a turn are acted, not read.
 */
export function speakerTurns(lines: TtsLine[]): { speaker: string; text: string }[] {
  const turns: { speaker: string; text: string }[] = []
  for (const l of lines) {
    const last = turns[turns.length - 1]
    if (last && last.speaker === l.speaker) last.text += `\n${l.say}`
    else turns.push({ speaker: l.speaker, text: dropOpeningTag(l.say) })
  }
  return turns
}

export class GeminiTtsError extends Error {
  /** rateLimited: the model's DAILY free limit is used up. perMinute: only the per-minute limit (try again shortly). */
  constructor(message: string, public rateLimited = false, public perMinute = false) { super(message) }
}

function toPcm(b64: string, mime: string): PcmAudio {
  const bytes = new Uint8Array(Buffer.from(b64, 'base64'))
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46) return parseWav(bytes) // "RIFF"
  const rate = Number(/rate=(\d+)/.exec(mime)?.[1] ?? 24000)
  return { pcm: bytes, sampleRate: rate, channels: 1, bitsPerSample: 16 }
}

async function callModel(model: string, lines: TtsLine[]): Promise<PcmAudio> {
  const speakers = [...new Map(lines.map((l) => [l.speaker, l.voice])).entries()]
  const voiceConfig = (name: string) => ({ prebuiltVoiceConfig: { voiceName: name } })
  const body = speakers.length > 1
    ? {
        contents: [{ role: 'user', parts: speakerTurns(lines).map((t) => ({ text: t.text, speechMetadata: { speaker: t.speaker } })) }],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: { multiSpeakerVoiceConfig: { speakerVoiceConfigs: speakers.map(([speaker, voice]) => ({ speaker, voiceConfig: voiceConfig(voice) })) } },
        },
      }
    : {
        contents: [{ role: 'user', parts: [{ text: lines.map((l) => l.say).join('\n') }] }],
        generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: voiceConfig(speakers[0][1]) } },
      }
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY ?? '' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(50_000),
  })
  if (!res.ok) {
    const text = await res.text()
    // 429s name the quota hit and its size, e.g. quotaId "GenerateRequestsPerDayPerProjectPerModel-FreeTier",
    // quotaValue "10". The logged message keeps them ("limit 10/day") so the app knows the real limit.
    const quotaId = /"quotaId":\s*"([^"]+)"/.exec(text)?.[1] ?? ''
    const quotaValue = /"quotaValue":\s*"(\d+)"/.exec(text)?.[1]
    const perMinute = res.status === 429 && /PerMinute/i.test(quotaId || text)
    const summary = res.status === 429 && quotaValue
      ? `limit ${quotaValue}/${perMinute ? 'minute' : 'day'} (${quotaId})`
      : text.slice(0, 300)
    throw new GeminiTtsError(`${model} ${res.status}: ${summary}`, res.status === 429 && !perMinute, perMinute)
  }
  const data = await res.json()
  const part = (data.candidates?.[0]?.content?.parts as { inlineData?: { data?: string; mimeType?: string } }[] | undefined)?.find((p) => p.inlineData?.data)
  if (!part) throw new GeminiTtsError(`${model}: no audio returned (${data.candidates?.[0]?.finishReason ?? 'unknown'})`)
  return toPcm(part.inlineData!.data!, part.inlineData!.mimeType ?? '')
}

/** Today's TTS usage per model (from ai_usage_log). Empty counts if the log can't be read. */
export async function readTtsUsage(): Promise<TtsUsage> {
  try {
    const supabase = await createClient()
    const { data } = await supabase
      .from('ai_usage_log' as never)
      .select('model, status, created_at, error')
      .eq('provider', 'gemini')
      .in('model', TTS_ALL_MODELS)
      .gte('created_at', new Date(Date.now() - 14 * 86400_000).toISOString())
      .limit(5000)
    return summarizeTtsUsage((data ?? []) as { model: string; status: string; created_at: string; error?: string | null }[])
  } catch {
    return summarizeTtsUsage([])
  }
}

/**
 * The models worth trying for `requests` requests, in order: drops models
 * that are used up today or don't have enough requests left (when their
 * limit is known). Empty when none can do it.
 */
export async function usableModels(models: string[], requests: number): Promise<string[]> {
  const usage = await readTtsUsage()
  return models.filter((m) => {
    const u = usage.models.find((x) => x.model === m)
    if (!u) return true
    if (u.exhausted) return false
    return u.limit == null || u.limit - u.used >= requests
  })
}

/** One clip for the given lines, trying the given models in order (next one on limits/errors). */
async function synthesizeGroup(lines: TtsLine[], models: string[], feature: string): Promise<{ audio: PcmAudio; model: string }> {
  if (!process.env.GEMINI_API_KEY) throw new GeminiTtsError('GEMINI_API_KEY is not configured')
  const chars = lines.reduce((a, l) => a + l.say.length, 0)
  const multi = new Set(lines.map((l) => l.speaker)).size > 1
  const safe = withoutOpeningTag(lines)
  let last: GeminiTtsError | null = null
  for (const model of models.filter((m) => !(multi && SINGLE_SPEAKER_ONLY.has(m)))) {
    try {
      const audio = await callModel(model, safe)
      await logAiUsage({ feature, provider: 'gemini', model, status: 'ok', characters: chars })
      return { audio, model }
    } catch (e) {
      last = e instanceof GeminiTtsError ? e : new GeminiTtsError(String((e as Error)?.message ?? e))
      // Only a daily refusal counts as 'rate_limited' (it teaches the daily limit); per-minute is 'unavailable'.
      await logAiUsage({ feature, provider: 'gemini', model, status: last.rateLimited ? 'rate_limited' : last.perMinute ? 'unavailable' : 'error', characters: chars, error: last.message.slice(0, 500) })
    }
  }
  throw last ?? new GeminiTtsError('Gemini TTS failed')
}

/**
 * Finds where each line starts and ends in a clip: the clip's pauses are
 * matched (in order) to where the line breaks should fall by text length,
 * preferring longer pauses. Falls back to splitting by text length.
 */
export function alignLines(audio: PcmAudio, weights: number[]): { start: number; end: number }[] {
  const n = weights.length
  const bytesPerSample = audio.bitsPerSample / 8
  const view = new DataView(audio.pcm.buffer, audio.pcm.byteOffset, audio.pcm.byteLength)
  const total = Math.floor(audio.pcm.byteLength / (bytesPerSample * audio.channels))
  const seconds = total / audio.sampleRate
  const hop = Math.max(1, Math.round(audio.sampleRate * 0.01)) // 10 ms frames
  const frames: number[] = []
  for (let f = 0; f * hop < total; f++) {
    let sum = 0, count = 0
    for (let i = f * hop; i < Math.min(total, (f + 1) * hop); i++) {
      const v = view.getInt16(i * bytesPerSample * audio.channels, true)
      sum += v * v; count++
    }
    frames.push(Math.sqrt(sum / Math.max(1, count)))
  }
  const sorted = [...frames].sort((a, b) => a - b)
  const loud = sorted[Math.floor(sorted.length * 0.95)] || 1
  const thr = Math.max(loud * 0.05, 120)
  const speech = frames.map((r) => r > thr)
  let first = speech.indexOf(true)
  let last = speech.lastIndexOf(true)
  if (first < 0) { first = 0; last = frames.length - 1 }
  const sec = (f: number) => Math.min(seconds, (f * hop) / audio.sampleRate)
  const W = weights.reduce((a, b) => a + b, 0) || 1
  const proportional = () => {
    let acc = 0
    return weights.map((w) => {
      const s = first + ((last - first) * acc) / W
      acc += w
      return { start: sec(s), end: sec(first + ((last - first) * acc) / W) }
    })
  }
  if (n <= 1) return [{ start: sec(first), end: sec(last + 1) }]

  // Pauses of 150 ms+ inside the speech.
  const gaps: { a: number; b: number }[] = []
  for (let f = first; f <= last; f++) {
    if (speech[f]) continue
    let g = f
    while (g <= last && !speech[g]) g++
    if (g - f >= 15) gaps.push({ a: f, b: g })
    f = g
  }
  const cuts = n - 1
  if (gaps.length < cuts) return proportional()

  // Choose one pause per line break, in order, so that every line's length
  // matches its text length (each line judged on its own, so an early
  // mistake doesn't shift all later lines). Longer pauses are preferred a little.
  const rate = (last - first) / W // frames per unit of text
  const lineCost = (k: number, from: number, to: number) => {
    const want = weights[k] * rate
    return Math.abs(to - from - want) / (want + 30)
  }
  const bonus = (j: number) => 0.15 * Math.min(1, (gaps[j].b - gaps[j].a) / 80)
  const INF = 1e9
  const dp: number[][] = Array.from({ length: cuts }, () => new Array(gaps.length).fill(INF))
  const from: number[][] = Array.from({ length: cuts }, () => new Array(gaps.length).fill(-1))
  for (let j = 0; j < gaps.length; j++) dp[0][j] = lineCost(0, first, gaps[j].a) - bonus(j)
  for (let k = 1; k < cuts; k++) {
    for (let j = k; j < gaps.length; j++) {
      for (let i = k - 1; i < j; i++) {
        if (dp[k - 1][i] >= INF) continue
        const c = dp[k - 1][i] + lineCost(k, gaps[i].b, gaps[j].a) - bonus(j)
        if (c < dp[k][j]) { dp[k][j] = c; from[k][j] = i }
      }
    }
  }
  let j = -1, best = INF
  for (let x = cuts - 1; x < gaps.length; x++) {
    if (dp[cuts - 1][x] >= INF) continue
    const c = dp[cuts - 1][x] + lineCost(n - 1, gaps[x].b, last)
    if (c < best) { best = c; j = x }
  }
  if (j < 0) return proportional()
  const chosen: number[] = new Array(cuts)
  for (let k = cuts - 1; k >= 0; k--) { chosen[k] = j; j = from[k][j] }
  return weights.map((_, i) => ({
    start: sec(i === 0 ? first : gaps[chosen[i - 1]].b),
    end: sec(i === n - 1 ? last + 1 : gaps[chosen[i]].a),
  }))
}

/** Consecutive runs of lines with at most two different speakers (one request each). */
export function groupForRequests(lines: TtsLine[]): TtsLine[][] {
  const groups: TtsLine[][] = []
  let cur: TtsLine[] = []
  let who = new Set<string>()
  for (const l of lines) {
    if (!who.has(l.speaker) && who.size >= 2) { groups.push(cur); cur = []; who = new Set() }
    cur.push(l); who.add(l.speaker)
  }
  if (cur.length) groups.push(cur)
  return groups
}

/**
 * Synthesizes all lines; returns each request's clip and every line's
 * start/end within the joined audio (gapSeconds of silence between clips).
 */
export async function synthesizeGeminiLines(lines: TtsLine[], weights: number[], opts: { models: string[]; feature?: string; gapSeconds?: number }) {
  const gapSeconds = opts.gapSeconds ?? 0.3
  const groups = groupForRequests(lines)
  const models = await usableModels(opts.models, groups.length)
  if (!models.length) throw new GeminiTtsError(`Not enough voice requests left today for this script (needs ${groups.length}).`, true)
  // Free tier allows only a few requests per minute: at most 2 at a time.
  const results: { audio: PcmAudio; model: string }[] = []
  for (let i = 0; i < groups.length; i += 2) results.push(...await Promise.all(groups.slice(i, i + 2).map((g) => synthesizeGroup(g, models, opts.feature ?? 'synthesize-voice'))))
  const timings: { start: number; end: number }[] = []
  let offset = 0, w = 0
  results.forEach((r, gi) => {
    const groupWeights = weights.slice(w, w + groups[gi].length); w += groups[gi].length
    const seconds = r.audio.pcm.byteLength / (r.audio.sampleRate * r.audio.channels * (r.audio.bitsPerSample / 8))
    for (const t of alignLines(r.audio, groupWeights)) timings.push({ start: offset + t.start, end: offset + t.end })
    offset += seconds + gapSeconds
  })
  return { clips: results.map((r) => r.audio), timings, models: [...new Set(results.map((r) => r.model))] }
}

/** Reads a short text (tricky words) once with the first usable model — for checking pronunciation. */
export async function testVoice(text: string, voice: string, models: string[]): Promise<{ audio: PcmAudio; model: string }> {
  const usable = await usableModels(models, 1)
  if (!usable.length) throw new GeminiTtsError('This voice is used up for today.', true)
  return synthesizeGroup([{ speaker: 'narrator', say: text, voice }], usable, 'test-voice')
}
