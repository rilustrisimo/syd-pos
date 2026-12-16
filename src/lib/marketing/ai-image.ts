// AI photos for post designs: FLUX.1 [schnell] on Cloudflare Workers AI.
// Workers AI gives 10,000 free "neurons" a day (resets 00:00 UTC); one
// 1024x1024 schnell image at 6 steps costs well under 100, so the daily cap
// below keeps us far inside the free allowance — never paid usage. Each
// image is saved to the media library (R2) like a stock photo.
//
// Tested Dec 2026: realistic rural Philippine scenes in ~2.5 s. The model
// can't spell, so prompts always ask for no text — the designer adds text.
//
// Needs CLOUDFLARE_AI_TOKEN (or CLOUDFLARE_API_TOKEN) with Workers AI
// permission, and CLOUDFLARE_ACCOUNT_ID.

import { logAiUsage } from '@/lib/ai-usage-log'
import { uploadToR2 } from '@/lib/marketing/design-render'

export const AI_IMAGE_MODEL = '@cf/black-forest-labs/flux-1-schnell'
/** Images per UTC day — about a third of the free neuron allowance at most. */
export const AI_IMAGE_DAILY_CAP = 40
const STEPS = 6

export class AiImageError extends Error {
  constructor(message: string, public status = 502) { super(message) }
}

const token = () => process.env.CLOUDFLARE_AI_TOKEN || process.env.CLOUDFLARE_API_TOKEN
export const aiImagesConfigured = () => !!(token() && process.env.CLOUDFLARE_ACCOUNT_ID)

const utcDayStart = () => { const d = new Date(); d.setUTCHours(0, 0, 0, 0); return d.toISOString() }

/** AI images made today (UTC day, as Cloudflare counts it). */
export async function aiImagesUsedToday(db: any): Promise<number> {
  const { count } = await db.from('ai_usage_log')
    .select('id', { count: 'exact', head: true })
    .eq('provider', 'cloudflare-ai').eq('model', AI_IMAGE_MODEL).eq('status', 'ok').gte('created_at', utcDayStart())
  return count ?? 0
}

/** The prompt as sent: realistic, local, and never any text in the picture. */
export function aiImagePrompt(prompt: string): string {
  const p = prompt.replace(/\s+/g, ' ').trim().slice(0, 600)
  return `${p}. Realistic photo, natural light, Philippines. No text, no letters, no words, no signs with writing, no logos, no watermark.`
}

/**
 * Generates one image and saves it as a content_media row.
 * Returns the row (with its public URL) — throws AiImageError when the daily
 * cap is reached, the token is missing, or Cloudflare refuses.
 */
export async function generateAiImage(db: any, prompt: string, userId: string | null, feature = 'post-image') {
  if (!aiImagesConfigured()) throw new AiImageError('AI images aren’t set up yet: add CLOUDFLARE_AI_TOKEN (Workers AI permission) to the server environment.', 400)
  if (!prompt.trim()) throw new AiImageError('Describe the picture first.', 400)
  if (await aiImagesUsedToday(db) >= AI_IMAGE_DAILY_CAP) {
    throw new AiImageError(`Daily limit of ${AI_IMAGE_DAILY_CAP} AI images reached (keeps it free). It resets at 8 AM Philippine time.`, 429)
  }

  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/ai/run/${AI_IMAGE_MODEL}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: aiImagePrompt(prompt), steps: STEPS }),
  }).catch((e) => { throw new AiImageError(`Could not reach Cloudflare: ${e.message}`) })
  const json = await res.json().catch(() => null) as { success?: boolean; result?: { image?: string }; errors?: { message?: string }[] } | null
  const image = json?.result?.image
  if (!res.ok || !image) {
    const msg = json?.errors?.map((e) => e.message).filter(Boolean).join('; ') || `HTTP ${res.status}`
    const limited = res.status === 429 || /neuron|limit|quota/i.test(msg)
    await logAiUsage({ feature, provider: 'cloudflare-ai', model: AI_IMAGE_MODEL, status: limited ? 'rate_limited' : 'error', http_status: res.status, error: msg.slice(0, 300) })
    throw new AiImageError(limited ? 'Cloudflare’s free daily AI allowance is used up — try again after 8 AM Philippine time.' : `AI image failed: ${msg}`, limited ? 429 : 502)
  }
  await logAiUsage({ feature, provider: 'cloudflare-ai', model: AI_IMAGE_MODEL, status: 'ok', http_status: 200 })

  const body = Buffer.from(image, 'base64')
  const key = `creatives/ai/${crypto.randomUUID()}.jpg`
  await uploadToR2(key, body, 'image/jpeg')
  const { data: media, error } = await db.from('content_media').insert({
    media_type: 'image',
    storage_key: key,
    original_filename: `ai-${prompt.trim().slice(0, 40).replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'image'}-${Date.now()}.jpg`,
    mime_type: 'image/jpeg',
    size_bytes: body.byteLength,
    attribution: 'AI image (FLUX.1 schnell, Cloudflare Workers AI)',
    uploaded_by: userId,
  }).select('id, storage_key, original_filename').single()
  if (error) throw new AiImageError(error.message, 500)

  const base = (process.env.NEXT_PUBLIC_CLOUDFLARE_R2_PUBLIC_URL ?? '').replace(/\/$/, '')
  return { media, url: `${base}/${key}` }
}
