// Gemini TTS free-tier budget. Google doesn't publish exact free limits, and
// each model has its own daily allowance that resets at midnight Pacific.
// So usage is counted from our own ai_usage_log, and each model's limit is
// learned: on a day it answered "rate limited", the number of successful
// calls before that is its limit.
//
// Rough drafts use the lite model (pacing and caption timing only — the owner
// heard it pronounce words differently). Word tests and the final take use
// the main model, so what you test is what the final narration says.

export const TTS_PREVIEW_MODELS = ['gemini-3.8-flash-lite-tts']
/** Word tests: the main voice only, so the pronunciation matches the final take. */
export const TTS_TEST_MODELS = ['gemini-3.8-flash-tts']
export const TTS_FINAL_MODELS = ['gemini-3.8-flash-tts', 'gemini-3.1-flash-tts-preview', 'gemini-3.8-flash-lite-tts']
export const TTS_ALL_MODELS = [...new Set([...TTS_FINAL_MODELS, ...TTS_PREVIEW_MODELS])]

export const TTS_MODEL_LABELS: Record<string, string> = {
  'gemini-3.8-flash-tts': 'Final voice',
  'gemini-3.1-flash-tts-preview': 'Final backup',
  'gemini-3.8-flash-lite-tts': 'Draft voice',
}

const PT = 'America/Los_Angeles'

/** Start of the current quota day (midnight Pacific) as a Date. */
export function quotaDayStart(now = new Date()): Date {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: PT, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(now).map((p) => [p.type, p.value]))
  const elapsed = ((Number(parts.hour) * 60 + Number(parts.minute)) * 60 + Number(parts.second)) * 1000 + now.getMilliseconds()
  return new Date(now.getTime() - elapsed)
}

/** The quota day (Pacific date) a timestamp belongs to. */
export const quotaDay = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: PT }).format(new Date(iso))

export interface TtsModelUsage {
  model: string
  label: string
  /** Successful requests since midnight Pacific. */
  used: number
  /** Learned daily limit (null until the model has hit it once in the last 14 days). */
  limit: number | null
  /** It answered "rate limited" today — skipped until the reset. */
  exhausted: boolean
}

export interface TtsUsage { resetsAt: string; models: TtsModelUsage[] }

/** Usage per TTS model from ai_usage_log rows (model, status, created_at) of the last 14 days. */
export function summarizeTtsUsage(rows: { model: string; status: string; created_at: string }[], now = new Date()): TtsUsage {
  const start = quotaDayStart(now)
  const today = quotaDay(now.toISOString())
  const models = TTS_ALL_MODELS.map((model) => {
    const mine = rows.filter((r) => r.model === model).sort((a, b) => a.created_at.localeCompare(b.created_at))
    const byDay = new Map<string, { ok: number; limitAt: number | null }>()
    for (const r of mine) {
      const day = quotaDay(r.created_at)
      const d = byDay.get(day) ?? { ok: 0, limitAt: null }
      if (r.status === 'ok') d.ok++
      else if (r.status === 'rate_limited' && d.limitAt === null) d.limitAt = d.ok
      byDay.set(day, d)
    }
    const learned = [...byDay.values()].map((d) => d.limitAt).filter((n): n is number => n != null && n > 0)
    return {
      model,
      label: TTS_MODEL_LABELS[model] ?? model,
      used: mine.filter((r) => r.status === 'ok' && new Date(r.created_at) >= start).length,
      limit: learned.length ? Math.max(...learned) : null,
      exhausted: byDay.get(today)?.limitAt != null,
    }
  })
  return { resetsAt: new Date(start.getTime() + 24 * 3600_000).toISOString(), models }
}

/** Requests one take of a script needs: one per run of lines with at most two different speakers. */
export function requestsNeeded(speakers: (string | null)[]): number {
  let n = 0
  let who = new Set<string>()
  for (const sp of speakers) {
    const id = sp ?? 'narrator'
    if (!n || (!who.has(id) && who.size >= 2)) { n++; who = new Set() }
    who.add(id)
  }
  return n
}
