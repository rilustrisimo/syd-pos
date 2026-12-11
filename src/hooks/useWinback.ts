'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getClient } from '@/lib/supabase/client'
import type { WinbackCandidate, WinbackSegment } from '@/lib/marketing/winback'

/** Past customers with a mobile number, their buying rhythm and textability (migration 00125). */
export function useWinbackCandidates() {
  return useQuery({
    queryKey: ['winback_candidates'],
    queryFn: async () => {
      const { data, error } = await (getClient() as any).rpc('winback_candidates')
      if (error) throw new Error(/winback_candidates/.test(error.message) ? 'Run migration 00125_winback_texts.sql in the Supabase SQL editor first.' : error.message)
      return ((data ?? []) as WinbackCandidate[]).map((c) => ({ ...c, revenue: Number(c.revenue), outstanding: Number(c.outstanding), usual_gap_days: c.usual_gap_days == null ? null : Number(c.usual_gap_days) }))
    },
    staleTime: 60_000,
  })
}

/** Customer texts sent today (Manila day). */
export function useTextsSentToday() {
  return useQuery({
    queryKey: ['contact_log', 'today'],
    queryFn: async () => {
      const DAY = 86_400_000, PH = 8 * 3_600_000
      const since = new Date(Math.floor((Date.now() + PH) / DAY) * DAY - PH).toISOString()
      const { count } = await (getClient() as any).from('contact_log').select('id', { count: 'exact', head: true })
        .not('segment', 'is', null).in('status', ['sent', 'manual']).gte('sent_at', since)
      return count ?? 0
    },
    refetchInterval: 30_000,
  })
}

export function useWinbackMessage() {
  return useMutation({
    mutationFn: async (input: { segment: WinbackSegment; note?: string }) => {
      const res = await fetch('/api/marketing/winback-message', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to write the text')
      return data as { message: string; fallback?: boolean }
    },
  })
}

/** A text sent by hand from a phone (when the store phone bridge isn't connected). */
export function useLogManualText() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: { customer_id: string; phone: string; segment: WinbackSegment; message: string }) => {
      const supabase = getClient() as any
      const { data: { user } } = await supabase.auth.getUser()
      const { error } = await supabase.from('contact_log').insert({ ...input, status: 'manual', sent_by: user?.id ?? null })
      if (error) throw new Error(error.message)
      await supabase.from('customers').update({ last_texted_at: new Date().toISOString() }).eq('id', input.customer_id)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['contact_log'] })
    },
  })
}
