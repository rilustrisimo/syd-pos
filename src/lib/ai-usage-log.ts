// Best-effort log of every Gemini / Google TTS call (table ai_usage_log,
// migration 00105). Shows which feature uses the free-tier quota, and when
// a model hit its limit and the call moved to a lighter one. Logging
// failures are swallowed: they must never break the feature itself.

import { createClient } from '@/lib/supabase/server'

export interface AiUsageEntry {
  feature: string
  provider: 'gemini' | 'google-tts' | 'cloudflare-ai'
  model: string
  status: 'ok' | 'rate_limited' | 'unavailable' | 'error'
  http_status?: number | null
  /** 0 = top model; higher = how many models down the fallback list. */
  fallback_level?: number
  input_tokens?: number | null
  output_tokens?: number | null
  characters?: number | null
  error?: string | null
}

/**
 * Gemini models that answered 429 (free-tier limit) within the last `withinMs`,
 * so the fallback can skip them instead of waiting on another refusal.
 * Best-effort: an empty set if the log can't be read.
 */
export async function recentlyRateLimitedModels(withinMs: number): Promise<Set<string>> {
  try {
    const supabase = await createClient()
    const { data } = await supabase
      .from('ai_usage_log' as never)
      .select('model')
      .eq('provider', 'gemini')
      .eq('status', 'rate_limited')
      .gte('created_at', new Date(Date.now() - withinMs).toISOString())
    return new Set(((data ?? []) as { model: string }[]).map((r) => r.model))
  } catch {
    return new Set()
  }
}

/** Successful calls today (UTC day — how Cloudflare counts its free allowance) for one provider/model. Best-effort: 0 if unreadable. */
export async function usageToday(provider: AiUsageEntry['provider'], model: string): Promise<number> {
  try {
    const supabase = await createClient()
    const start = new Date(); start.setUTCHours(0, 0, 0, 0)
    const { count } = await supabase
      .from('ai_usage_log' as never)
      .select('id', { count: 'exact', head: true })
      .eq('provider', provider).eq('model', model).eq('status', 'ok')
      .gte('created_at', start.toISOString())
    return count ?? 0
  } catch {
    return 0
  }
}

export async function logAiUsage(entry: AiUsageEntry): Promise<void> {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    // ai_usage_log isn't in the hand-maintained Database type, so the
    // table name is untyped here (same pattern as content_suggestions).
    const { error } = await supabase
      .from('ai_usage_log' as never)
      .insert({ ...entry, user_id: user?.id ?? null } as never)
    if (error) console.error('[ai-usage-log] insert failed', error.message)
  } catch (err) {
    console.error('[ai-usage-log] insert failed', err instanceof Error ? err.message : err)
  }
}
