'use client'

// Leads from every channel + the store phone bridge (migration 00122):
// staff-entered leads (walk-in, FB group, Messenger), lead follow-up, the
// call/text timeline, sending texts from the store SIM, and Settings.

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getClient } from '@/lib/supabase/client'
import { normalizePhone } from '@/lib/phone'

export type LeadSource = 'website' | 'call' | 'sms' | 'messenger' | 'walk_in' | 'fb_group' | 'referral' | 'qr' | 'quote_link'

export const LEAD_SOURCE_LABELS: Record<LeadSource, string> = {
  website: 'Website',
  call: 'Phone call',
  sms: 'Text',
  messenger: 'Messenger',
  walk_in: 'Walk-in',
  fb_group: 'FB group',
  referral: 'Referral',
  qr: 'QR code',
  quote_link: 'Quote link',
}
/** Sources staff pick when typing a lead in themselves. */
export const MANUAL_SOURCES: LeadSource[] = ['call', 'sms', 'messenger', 'fb_group', 'walk_in', 'referral']

export interface PhoneEvent {
  id: string
  type: 'call' | 'missed_call' | 'sms' | 'sms_out'
  number: string
  body: string | null
  created_at: string
}

export interface PhoneBridgeStatus { has_key: boolean; can_send: boolean; last_event_at: string | null }

const invalidateOrders = (qc: ReturnType<typeof useQueryClient>) => qc.invalidateQueries({ queryKey: ['online_orders'] })

export function useCreateLead() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: { name: string; phone: string; source: LeadSource; notes?: string; follow_up?: string | null }) => {
      const supabase = getClient() as any
      const phone = normalizePhone(input.phone)
      const { data: found } = await supabase.rpc('find_customer_by_phone', { p_phone: phone })
      const customer = (found as { id: string; name: string }[] | null)?.[0] ?? null
      const { data, error } = await supabase.from('online_orders').insert({
        status: 'lead',
        fulfillment: 'pickup',
        customer_name: input.name.trim() || customer?.name || phone,
        customer_phone: phone,
        payment_status: 'unpaid',
        subtotal: 0, delivery_fee: 0, total_amount: 0,
        customer_id: customer?.id ?? null,
        source: input.source,
        lead_notes: input.notes?.trim() || null,
        next_follow_up_at: input.follow_up || null,
        lead_captured_at: new Date().toISOString(),
      }).select('id').single()
      if (error) throw new Error(/source|lead_notes|next_follow_up_at/.test(error.message) ? 'Run migration 00122_leads_sources.sql first.' : error.message)
      return data as { id: string }
    },
    onSuccess: () => invalidateOrders(qc),
  })
}

export function useUpdateLead() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, ...fields }: { id: string; source?: LeadSource; lead_notes?: string | null; next_follow_up_at?: string | null; customer_name?: string }) => {
      const { error } = await (getClient() as any).from('online_orders').update(fields).eq('id', id)
      if (error) throw new Error(error.message)
    },
    onSuccess: () => invalidateOrders(qc),
  })
}

/** Calls and texts with this number (newest first). */
export function usePhoneEvents(number: string | null | undefined) {
  const n = number ? normalizePhone(number) : ''
  return useQuery({
    queryKey: ['phone_events', n],
    queryFn: async () => {
      const { data, error } = await (getClient() as any).from('phone_events')
        .select('id, type, number, body, created_at').eq('number', n)
        .order('created_at', { ascending: false }).limit(50)
      if (error) throw new Error(error.message)
      return (data ?? []) as PhoneEvent[]
    },
    enabled: !!n,
    staleTime: 15_000,
    refetchInterval: 30_000,
    retry: false,
  })
}

/** "Not a lead": this number (supplier, family, spam) is skipped from now on. */
export function useIgnoreNumber() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ number, label, orderId }: { number: string; label?: string; orderId?: string }) => {
      const supabase = getClient() as any
      const { error } = await supabase.from('phone_ignore').upsert({ number: normalizePhone(number), label: label ?? null })
      if (error) throw new Error(error.message)
      if (orderId) await supabase.from('online_orders').update({ status: 'cancelled', lead_notes: 'Not a lead (number ignored)' }).eq('id', orderId)
    },
    onSuccess: () => invalidateOrders(qc),
  })
}

/** Sends a text from the store SIM; { sent:false, reason } means use the fallback. */
export function useSendText() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: { number: string; message: string; order_id?: string; customer_id?: string }) => {
      const res = await fetch('/api/phone/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to send')
      return data as { sent: boolean; reason?: string }
    },
    onSuccess: (_r, v) => qc.invalidateQueries({ queryKey: ['phone_events', normalizePhone(v.number)] }),
  })
}

export function usePhoneBridgeStatus() {
  return useQuery({
    queryKey: ['phone_bridge_status'],
    queryFn: async () => {
      const { data, error } = await (getClient() as any).rpc('phone_bridge_status')
      if (error) return null
      return data as PhoneBridgeStatus | null
    },
    staleTime: 60_000,
  })
}

/** Admin: a new key for the phone (shown once; only its hash is stored). */
export function useNewPhoneKey() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      const bytes = crypto.getRandomValues(new Uint8Array(24))
      const key = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
      const { error } = await (getClient() as any).rpc('set_phone_bridge_secret', { p_secret: key })
      if (error) throw new Error(error.message)
      return key
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['phone_bridge_status'] }),
  })
}

export function useSetSendWebhook() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (url: string) => {
      const clean = url.trim()
      if (clean && !/^https:\/\/trigger\.macrodroid\.com\/\S+$/.test(clean)) throw new Error('Paste the MacroDroid webhook link (it starts with https://trigger.macrodroid.com/)')
      const { error } = await (getClient() as any).from('phone_bridge').update({ send_webhook: clean || null, updated_at: new Date().toISOString() }).eq('id', 1)
      if (error) throw new Error(error.message)
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['phone_bridge_status'] }),
  })
}
