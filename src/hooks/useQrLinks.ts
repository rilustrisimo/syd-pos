'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getClient } from '@/lib/supabase/client'
import { newQrCode, type QrChannel } from '@/lib/print-kit'

export interface QrLink {
  id: string
  code: string
  label: string
  channel: QrChannel
  referrer_id: string | null
  target: string
  scans: number
  last_scan_at: string | null
  is_active: boolean
  created_at: string
  referrer?: { id: string; name: string } | null
  // from qr_link_results
  leads?: number
  orders?: number
  order_value?: number
}

const keys = { all: ['qr_links'] as const }

/** QR codes with scans, leads and orders made after a scan. */
export function useQrLinks() {
  return useQuery({
    queryKey: keys.all,
    queryFn: async () => {
      const supabase = getClient() as any
      const [{ data, error }, { data: results }] = await Promise.all([
        supabase.from('qr_links').select('*, referrer:referrers(id, name)').order('created_at', { ascending: false }),
        supabase.from('qr_link_results').select('id, leads, orders, order_value'),
      ])
      if (error) throw new Error(/qr_links/.test(error.message) ? 'Run migration 00124_qr_links.sql in the Supabase SQL editor first.' : error.message)
      const byId = new Map(((results ?? []) as { id: string; leads: number; orders: number; order_value: number }[]).map((r) => [r.id, r]))
      return ((data ?? []) as QrLink[]).map((q) => ({ ...q, ...byId.get(q.id) }))
    },
    staleTime: 30_000,
  })
}

export function useQrLink(code: string) {
  return useQuery({
    queryKey: [...keys.all, code],
    queryFn: async () => {
      const { data, error } = await (getClient() as any).from('qr_links').select('*, referrer:referrers(id, name)').eq('code', code).single()
      if (error) throw new Error(error.message)
      return data as QrLink
    },
  })
}

export function useCreateQrLink() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: { label: string; channel: QrChannel; target: string; referrer_id?: string | null }) => {
      const supabase = getClient() as any
      const { data: { user } } = await supabase.auth.getUser()
      // Retry on the (unlikely) clash of a random code.
      for (let i = 0; i < 3; i++) {
        const { data, error } = await supabase.from('qr_links').insert({
          code: newQrCode(input.channel), label: input.label.trim(), channel: input.channel, target: input.target,
          referrer_id: input.referrer_id ?? null, created_by: user?.id ?? null,
        }).select('*').single()
        if (!error) return data as QrLink
        if (!/duplicate key/.test(error.message)) throw new Error(error.message)
      }
      throw new Error('Could not make a unique code — try again')
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  })
}

export function useToggleQrLink() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, is_active }: { id: string; is_active: boolean }) => {
      const { error } = await (getClient() as any).from('qr_links').update({ is_active }).eq('id', id)
      if (error) throw new Error(error.message)
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  })
}
