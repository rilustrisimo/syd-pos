/**
 * POST /api/content/synthesize-voice
 *
 * Turns a suggestion's (staff-reviewed) voice_script into an MP3 via
 * Google Cloud Text-to-Speech, uploads it to the same R2 bucket used
 * by the media library, records it as a content_media row (media_type:
 * 'audio'), and attaches it to the suggestion.
 *
 * Switched from Cloudflare Workers AI's MeloTTS model after confirming
 * (via direct testing and Cloudflare's own community forum) that model
 * currently fails ~100% of the time with a platform-side error, not
 * anything in our request.
 *
 * Requires GOOGLE_TTS_SERVICE_ACCOUNT_JSON — the full service account
 * key JSON (as one line) for a Google Cloud project with the
 * Text-to-Speech API enabled. Unlike Gemini, this API requires
 * OAuth2/service-account auth, not a simple API key — google-auth-library
 * handles exchanging the service account key for a short-lived access
 * token (the same role aws4fetch plays for R2's signing protocol).
 *
 * Since Dec 2026 the default voices are Gemini TTS (lib/marketing/gemini-tts.ts):
 * the voice script carries delivery tags ([excited], [short pause]) and
 * sound-it-out spelling; captions come from caption_script, line by line.
 * When Gemini's free daily limit is hit, the same lines are read by the
 * matching Google Cloud voice (tags removed).
 */

import { NextResponse } from 'next/server'
import { AwsClient } from 'aws4fetch'
import { GoogleAuth } from 'google-auth-library'
import { createClient } from '@/lib/supabase/server'
import { splitIntoCaptionChunks, splitIntoSentences, captionChunksToSsml } from '@/lib/marketing/captions'
import { logAiUsage } from '@/lib/ai-usage-log'
import { pronunciationSsml } from '@/lib/marketing/pronunciation'
import { castVoiceFor, getNarrationVoice, type NarrationVoice } from '@/lib/marketing/voices'
import { captionLinesFor, hasCastLines, parseScriptLines, spokenText } from '@/lib/marketing/reel-script'
import { CAST, type CastId } from '@/lib/marketing/cast'
import { joinWav, parseWav, pcmSeconds } from '@/lib/marketing/wav'
import { captionText, speechWeight, stripDeliveryTags, voiceText } from '@/lib/marketing/voice-direction'
import { fallbackCloudVoice, geminiVoiceName } from '@/lib/marketing/voices'
import { synthesizeGeminiLines } from '@/lib/marketing/gemini-tts'
import { TTS_FINAL_MODELS, TTS_PREVIEW_MODELS } from '@/lib/marketing/tts-quota'

// Gemini TTS can take ~25 s for a 70 s reel; Cloud fallback after it.
export const maxDuration = 60

// 2,000 chars ≈ 75 s of speech (animated reels). 300 × 2,000 = 600k chars/month,
// inside the 1M free characters for each voice type.
const MAX_VOICE_SCRIPT_CHARS = 2000
const MAX_NARRATIONS_PER_MONTH = 300
const TTS_URL = 'https://texttospeech.googleapis.com'

interface SynthesizedNarration {
  audio: Buffer
  mime: string
  ext: string
  durationSeconds: number | null
  voiceTimepoints: { text: string; start: number; speaker?: CastId }[] | null
}

async function callTts(accessToken: string, version: 'v1' | 'v1beta1', body: Record<string, unknown>) {
  const res = await fetch(`${TTS_URL}/${version}/text:synthesize`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`TTS ${res.status}: ${(await res.text()).slice(0, 300)}`)
  const data = await res.json() as { audioContent?: string; timepoints?: { markName: string; timeSeconds: number }[] }
  if (!data.audioContent) throw new Error('TTS returned no audio')
  return data
}

/**
 * Neural2: one request as SSML with a mark before each caption chunk;
 * v1beta1 reports when each mark is reached, which times the captions.
 */
async function synthesizeWithMarks(accessToken: string, voiceId: string, languageCode: string, script: string): Promise<SynthesizedNarration> {
  const chunks = splitIntoCaptionChunks(script)
  const data = await callTts(accessToken, 'v1beta1', {
    // Captions keep the written words; only the audio gets pronunciation hints.
    input: { ssml: captionChunksToSsml(chunks, pronunciationSsml) },
    voice: { languageCode, name: voiceId },
    audioConfig: { audioEncoding: 'MP3' },
    enableTimePointing: ['SSML_MARK'],
  })
  // Null (not a partial list) when any mark is missing, so the reel
  // builder falls back to its even-spread timing.
  const marks = new Map((data.timepoints ?? []).map((t) => [t.markName, t.timeSeconds]))
  const voiceTimepoints = chunks.every((_, i) => marks.has(`c${i}`))
    ? chunks.map((text, i) => ({ text, start: Math.round(marks.get(`c${i}`)! * 1000) / 1000 }))
    : null
  return { audio: Buffer.from(data.audioContent!, 'base64'), mime: 'audio/mpeg', ext: 'mp3', durationSeconds: null, voiceTimepoints }
}

/**
 * Chirp 3 HD: far more natural, but returns no mark timepoints (tested).
 * Each sentence is synthesized on its own as uncompressed audio, so its
 * exact length is known; the pieces are joined into one WAV and every
 * sentence's start time is exact. Caption chunks inside a sentence are
 * spread by character count, which is close enough for short phrases.
 * Same total characters as one request, so the free tier is unaffected.
 */
async function synthesizeBySentence(accessToken: string, voiceId: string, script: string): Promise<SynthesizedNarration> {
  const sentences = splitIntoSentences(script)
  const pieces = await Promise.all(sentences.map(async (sentence) => {
    const data = await callTts(accessToken, 'v1', {
      input: { text: sentence },
      voice: { languageCode: 'en-US', name: voiceId },
      audioConfig: { audioEncoding: 'LINEAR16', sampleRateHertz: 24000 },
    })
    return parseWav(new Uint8Array(Buffer.from(data.audioContent!, 'base64')))
  }))

  const voiceTimepoints: { text: string; start: number }[] = []
  let cursor = 0
  sentences.forEach((sentence, i) => {
    const length = pcmSeconds(pieces[i])
    const chunks = splitIntoCaptionChunks(sentence)
    const chars = chunks.reduce((s, c) => s + c.length, 0) || 1
    let offset = 0
    for (const text of chunks) {
      voiceTimepoints.push({ text, start: Math.round((cursor + offset) * 1000) / 1000 })
      offset += (text.length / chars) * length
    }
    cursor += length
  })

  return {
    audio: Buffer.from(joinWav(pieces)),
    mime: 'audio/wav',
    ext: 'wav',
    durationSeconds: Math.round(cursor * 100) / 100,
    voiceTimepoints,
  }
}

const escapeXml = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')

/**
 * Animated-reel scripts with cast lines ("Kuya Ben: …"): every line is
 * synthesized on its own — the narrator's lines in the chosen voice, each
 * cast member's in a second voice from the same family — and joined with a
 * short pause. Each line's start time is exact; caption chunks inside a line
 * are spread by length and carry who's speaking (for speech bubbles).
 * Same characters as one request (names aren't spoken), so the free tier is unaffected.
 */
/** One spoken line: who says it, what the voice reads (may carry tags) and what's shown. */
interface ScriptUnit { speaker: CastId | null; say: string; caption: string }

/**
 * The script as spoken units, each with its on-screen text. A plain
 * one-paragraph voiceover is split into sentences so captions stay in step.
 */
function scriptUnits(voiceScript: string, captionScript: string | null): ScriptUnit[] {
  const lines = parseScriptLines(voiceScript)
  const captions = captionLinesFor(voiceScript, captionScript)
  if (lines.length === 1 && !lines[0].speaker) {
    const says = splitIntoSentences(lines[0].text)
    const shows = splitIntoSentences(captions[0])
    if (says.length > 1) return says.map((say, i) => ({ speaker: null, say, caption: shows.length === says.length ? shows[i] : captionText(say) }))
  }
  return lines.map((l, i) => ({ speaker: l.speaker, say: l.text, caption: captions[i] }))
}

/** Caption chunks of each unit spread over that unit's time in the audio. */
function unitTimepoints(units: ScriptUnit[], timings: { start: number; end: number }[]) {
  const out: { text: string; start: number; speaker?: CastId }[] = []
  units.forEach((u, i) => {
    const { start, end } = timings[i]
    const chunks = splitIntoCaptionChunks(u.caption)
    const chars = chunks.reduce((s, c) => s + c.length, 0) || 1
    let offset = 0
    for (const text of chunks) {
      out.push({ text, start: Math.round((start + offset) * 1000) / 1000, ...(u.speaker ? { speaker: u.speaker } : {}) })
      offset += (text.length / chars) * Math.max(0.2, end - start)
    }
  })
  return out
}

/** Gemini TTS: expressive, acts the delivery tags; one request per run of ≤2 speakers. */
async function synthesizeGemini(narrator: NarrationVoice, units: ScriptUnit[], models: string[]): Promise<SynthesizedNarration & { models: string[] }> {
  const voiceFor = (speaker: CastId | null) => speaker
    ? castVoiceFor(narrator, CAST.find((c) => c.id === speaker)?.voice ?? 'other').voice
    : narrator
  const lines = units.map((u) => ({ speaker: u.speaker ?? 'narrator', say: voiceText(u.say), voice: geminiVoiceName(voiceFor(u.speaker)) }))
  const weights = units.map((u) => speechWeight(u.say))
  const { clips, timings, models: used } = await synthesizeGeminiLines(lines, weights, { models })
  const fmt = clips[0]
  const gap = { ...fmt, pcm: new Uint8Array(Math.round(0.3 * fmt.sampleRate) * fmt.channels * (fmt.bitsPerSample / 8)) }
  const joined = clips.flatMap((c, i) => (i ? [gap, c] : [c]))
  const duration = clips.reduce((a, c) => a + pcmSeconds(c), 0) + 0.3 * (clips.length - 1)
  return {
    audio: Buffer.from(joinWav(joined)),
    mime: 'audio/wav',
    ext: 'wav',
    durationSeconds: Math.round(duration * 100) / 100,
    voiceTimepoints: unitTimepoints(units, timings),
    models: used,
  }
}

async function synthesizeMultiVoice(accessToken: string, narrator: NarrationVoice, units: ScriptUnit[]): Promise<SynthesizedNarration> {
  const lines = units.map((u) => ({ speaker: u.speaker, text: stripDeliveryTags(u.say), caption: u.caption }))
  const voiceFor = (speaker: CastId | null) => {
    if (!speaker) return { voice: narrator, pitch: 0 }
    return castVoiceFor(narrator, CAST.find((c) => c.id === speaker)?.voice ?? 'other')
  }
  const synth = async (line: { speaker: CastId | null; text: string }) => {
    const { voice, pitch } = voiceFor(line.speaker)
    const data = await callTts(accessToken, 'v1', {
      input: voice.kind === 'neural2' ? { ssml: `<speak>${pronunciationSsml(escapeXml(line.text))}</speak>` } : { text: line.text },
      voice: { languageCode: voice.languageCode, name: voice.id },
      audioConfig: { audioEncoding: 'LINEAR16', sampleRateHertz: 24000, ...(pitch ? { pitch } : {}) },
    })
    return parseWav(new Uint8Array(Buffer.from(data.audioContent!, 'base64')))
  }
  // A few at a time to stay well inside TTS rate limits.
  const pieces: Awaited<ReturnType<typeof synth>>[] = []
  for (let i = 0; i < lines.length; i += 4) pieces.push(...await Promise.all(lines.slice(i, i + 4).map(synth)))

  const fmt = pieces[0]
  const gap = (seconds: number) => ({ ...fmt, pcm: new Uint8Array(Math.round(seconds * fmt.sampleRate) * fmt.channels * (fmt.bitsPerSample / 8)) })
  const joined: typeof pieces = []
  const voiceTimepoints: { text: string; start: number; speaker?: CastId }[] = []
  let cursor = 0
  lines.forEach((line, i) => {
    if (i > 0) {
      // A slightly longer pause when the speaker changes, like a cut.
      const pause = line.speaker !== lines[i - 1].speaker ? 0.35 : 0.18
      joined.push(gap(pause)); cursor += pause
    }
    const length = pcmSeconds(pieces[i])
    const chunks = splitIntoCaptionChunks(line.caption)
    const chars = chunks.reduce((s, c) => s + c.length, 0) || 1
    let offset = 0
    for (const text of chunks) {
      voiceTimepoints.push({ text, start: Math.round((cursor + offset) * 1000) / 1000, ...(line.speaker ? { speaker: line.speaker } : {}) })
      offset += (text.length / chars) * length
    }
    joined.push(pieces[i]); cursor += length
  })
  return {
    audio: Buffer.from(joinWav(joined)),
    mime: 'audio/wav',
    ext: 'wav',
    durationSeconds: Math.round(cursor * 100) / 100,
    voiceTimepoints,
  }
}

async function getGoogleAccessToken(): Promise<string> {
  const credentialsJson = process.env.GOOGLE_TTS_SERVICE_ACCOUNT_JSON
  if (!credentialsJson) {
    throw new Error('GOOGLE_TTS_SERVICE_ACCOUNT_JSON is not configured on the server')
  }
  const credentials = JSON.parse(credentialsJson)
  const auth = new GoogleAuth({ credentials, scopes: ['https://www.googleapis.com/auth/cloud-platform'] })
  const client = await auth.getClient()
  const { token } = await client.getAccessToken()
  if (!token) throw new Error('Failed to obtain a Google Cloud access token')
  return token
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
    }

    const { data: staffUser } = await supabase
      .from('users')
      .select('role')
      .eq('id', user.id)
      .single() as { data: { role: string } | null }

    if (!staffUser || !['admin', 'manager'].includes(staffUser.role)) {
      return NextResponse.json({ error: 'Not authorized' }, { status: 403 })
    }

    // take 'preview': a rough draft with the lite Gemini voice (its own daily allowance) —
    // for pacing and caption timing only; it pronounces some words differently.
    const { suggestion_id, voice: voiceId, take: rawTake } = await request.json() as { suggestion_id?: string; voice?: string; take?: string }
    const take: 'preview' | 'final' = rawTake === 'preview' ? 'preview' : 'final'
    if (!suggestion_id) {
      return NextResponse.json({ error: 'suggestion_id is required' }, { status: 400 })
    }
    const voice = getNarrationVoice(voiceId)

    const { data: suggestion } = await (supabase as any)
      .from('content_suggestions')
      .select('voice_script, caption_script, language')
      .eq('id', suggestion_id)
      .single() as { data: { voice_script: string | null; caption_script: string | null; language: 'english' | 'taglish' | null } | null }

    if (!suggestion?.voice_script?.trim()) {
      return NextResponse.json({ error: 'Write or generate a voice script first.' }, { status: 400 })
    }

    // Free-tier guard: the Cloud project has billing enabled (TTS requires
    // it), so nothing on Google's side stops charges. Chirp 3 HD and Neural2
    // are each free up to 1M characters/month; capping script length and
    // narrations per month keeps the worst case (incl. SSML mark overhead)
    // around 70% of that.
    const multiVoice = hasCastLines(suggestion.voice_script)
    const spoken = spokenText(suggestion.voice_script)
    const units = scriptUnits(suggestion.voice_script, suggestion.caption_script)
    // Tags or a separate caption script need line-by-line synthesis on the Cloud voices too.
    const lineByLine = multiVoice || !!suggestion.caption_script || spoken !== parseScriptLines(suggestion.voice_script).map((l) => l.text).join(' ')
    if (spoken.length > MAX_VOICE_SCRIPT_CHARS) {
      return NextResponse.json(
        { error: `Voice script is too long (${spoken.length} characters, max ${MAX_VOICE_SCRIPT_CHARS}). Shorten it first.` },
        { status: 400 }
      )
    }
    const monthStart = new Date()
    monthStart.setUTCDate(1)
    monthStart.setUTCHours(0, 0, 0, 0)
    const { count: narrationsThisMonth } = await (supabase as any)
      .from('content_media')
      .select('id', { count: 'exact', head: true })
      .eq('media_type', 'audio')
      .gte('created_at', monthStart.toISOString())
    if ((narrationsThisMonth ?? 0) >= MAX_NARRATIONS_PER_MONTH) {
      return NextResponse.json(
        { error: `Monthly narration limit reached (${MAX_NARRATIONS_PER_MONTH}) — this keeps text-to-speech inside Google's free tier. It resets on the 1st.` },
        { status: 429 }
      )
    }

    let narration: SynthesizedNarration | null = null
    let notice: string | null = null
    let usedModels: string[] = []
    if (voice.kind === 'gemini') {
      try {
        const result = await synthesizeGemini(voice, units, take === 'preview' ? TTS_PREVIEW_MODELS : TTS_FINAL_MODELS)
        narration = result
        usedModels = result.models
        if (take === 'final' && usedModels.every((m) => TTS_PREVIEW_MODELS.includes(m))) {
          notice = 'The final voice is used up for today, so the draft voice read this one (some words may sound off). Make the final narration again after the reset.'
        } else if (take === 'final' && usedModels.some((m) => TTS_PREVIEW_MODELS.includes(m))) {
          notice = 'The final voice ran out partway, so some lines were read by the draft voice and may sound off. Make the final narration again after the reset.'
        }
      } catch (gemErr: any) {
        console.error('[synthesize-voice] Gemini TTS failed', gemErr?.message)
        // A preview never falls back: a standard voice pronounces differently, so it wouldn't be a fair check.
        if (take === 'preview') {
          return NextResponse.json({ error: 'The draft voice is used up or busy right now. Try again later, or make the final narration.' }, { status: 429 })
        }
        notice = 'The expressive voice is busy or at its free daily limit, so a standard voice read this one. Try again later for the expressive voice.'
      }
    }

    // Google Cloud voices: chosen directly, or as the fallback for Gemini.
    const cloudVoice = fallbackCloudVoice(voice, suggestion.language)
    if (!narration) try {
      let accessToken: string
      try {
        accessToken = await getGoogleAccessToken()
      } catch (authErr: any) {
        console.error('[synthesize-voice] Google auth failed', authErr)
        return NextResponse.json({ error: 'Text-to-speech is not configured on the server' }, { status: 500 })
      }
      const plain = stripDeliveryTags(suggestion.voice_script)
      narration = lineByLine
        ? await synthesizeMultiVoice(accessToken, cloudVoice, units)
        : cloudVoice.kind === 'chirp3hd'
        ? await synthesizeBySentence(accessToken, cloudVoice.id, plain)
        : await synthesizeWithMarks(accessToken, cloudVoice.id, cloudVoice.languageCode, plain)
    } catch (ttsErr: any) {
      console.error('[synthesize-voice] Google TTS error', ttsErr?.message)
      await logAiUsage({
        feature: 'synthesize-voice',
        provider: 'google-tts',
        model: cloudVoice.id,
        status: /TTS 429/.test(ttsErr?.message ?? '') ? 'rate_limited' : 'error',
        characters: spoken.length,
        error: String(ttsErr?.message ?? '').slice(0, 500),
      })
      return NextResponse.json({ error: 'Failed to synthesize narration — try again' }, { status: 502 })
    }
    if (!narration) return NextResponse.json({ error: 'Failed to synthesize narration — try again' }, { status: 502 })
    if (voice.kind !== 'gemini' || notice) {
      await logAiUsage({ feature: 'synthesize-voice', provider: 'google-tts', model: cloudVoice.id, status: 'ok', characters: spoken.length })
    }
    const { audio: mp3Buffer, voiceTimepoints } = narration

    const r2AccessKeyId = process.env.CLOUDFLARE_R2_ACCESS_KEY_ID
    const r2SecretAccessKey = process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY
    const accountId = process.env.CLOUDFLARE_ACCOUNT_ID
    const bucket = process.env.CLOUDFLARE_R2_BUCKET

    if (!accountId || !r2AccessKeyId || !r2SecretAccessKey || !bucket) {
      return NextResponse.json(
        { error: 'R2 is not configured on the server (missing CLOUDFLARE_* env vars)' },
        { status: 500 }
      )
    }

    const key = `voice/${crypto.randomUUID()}.${narration.ext}`
    const r2 = new AwsClient({ accessKeyId: r2AccessKeyId, secretAccessKey: r2SecretAccessKey, service: 's3', region: 'auto' })
    const endpoint = `https://${accountId}.r2.cloudflarestorage.com/${bucket}/${key}`
    const putRes = await r2.fetch(endpoint, {
      method: 'PUT',
      // Explicit Content-Length: R2 rejects PUTs without it
      // (MissingContentLength), and the Vercel runtime's fetch doesn't
      // always add it for a Uint8Array body.
      headers: { 'Content-Type': narration.mime, 'Content-Length': String(mp3Buffer.byteLength) },
      body: new Uint8Array(mp3Buffer),
    })
    if (!putRes.ok) {
      const errBody = await putRes.text()
      console.error('[synthesize-voice] R2 upload failed', putRes.status, errBody)
      // R2's S3-style error code (e.g. InvalidAccessKeyId, NoSuchBucket) is
      // safe to show and says which R2 setting on the server is wrong.
      const code = errBody.match(/<Code>([^<]+)<\/Code>/)?.[1] ?? `HTTP ${putRes.status}`
      return NextResponse.json({ error: `Failed to store the narration audio (R2: ${code})` }, { status: 502 })
    }

    // duration_seconds is otherwise a video-only field, reused for audio;
    // known exactly for per-sentence (WAV) narration, null for MP3.
    const { data: media, error: insertError } = await (supabase as any)
      .from('content_media')
      .insert({
        media_type: 'audio',
        storage_key: key,
        // "-preview-" marks a draft take (shown as "Preview" in the app).
        original_filename: `voice-${(usedModels.length ? voice : cloudVoice).id.split('-').pop()}-${take === 'preview' ? 'preview-' : ''}${Date.now()}.${narration.ext}`,
        mime_type: narration.mime,
        size_bytes: mp3Buffer.byteLength,
        duration_seconds: narration.durationSeconds,
        uploaded_by: user.id,
      })
      .select()
      .single()

    if (insertError) {
      return NextResponse.json({ error: insertError.message }, { status: 500 })
    }

    const { error: attachError } = await (supabase as any)
      .from('content_suggestions')
      .update({ voice_media_id: media.id, voice_timepoints: voiceTimepoints })
      .eq('id', suggestion_id)

    if (attachError) {
      return NextResponse.json({ error: attachError.message }, { status: 500 })
    }

    return NextResponse.json({ media, notice, take, models: usedModels })
  } catch (err: any) {
    console.error('[synthesize-voice]', err)
    return NextResponse.json({ error: err?.message || 'Failed to synthesize narration' }, { status: 500 })
  }
}
