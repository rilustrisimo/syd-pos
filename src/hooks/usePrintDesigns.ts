'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getClient } from '@/lib/supabase/client'
import { blankDesign, type PrintDesignData, type PrintFormatId } from '@/lib/print-design'

export interface PrintDesign {
  id: string
  name: string
  format: PrintFormatId
  data: PrintDesignData
  updated_at: string
  created_at: string
}

const keys = { all: ['print_designs'] as const }
const NEEDS_MIGRATION = 'Run migration 00128_print_designs.sql in the Supabase SQL editor first.'
const friendly = (msg: string) => (/print_designs/.test(msg) ? NEEDS_MIGRATION : msg)
const normalize = (r: PrintDesign): PrintDesign => ({ ...r, data: { ...blankDesign(), ...(r.data ?? {}) } })

export function usePrintDesigns() {
  return useQuery({
    queryKey: keys.all,
    queryFn: async () => {
      const { data, error } = await (getClient() as any)
        .from('print_designs').select('id, name, format, data, updated_at, created_at')
        .eq('is_deleted', false).order('updated_at', { ascending: false }).limit(200)
      if (error) throw new Error(friendly(error.message))
      return ((data ?? []) as PrintDesign[]).map(normalize)
    },
    staleTime: 30_000,
  })
}

export function usePrintDesign(id: string | null) {
  return useQuery({
    queryKey: [...keys.all, id],
    enabled: !!id,
    queryFn: async () => {
      const { data, error } = await (getClient() as any)
        .from('print_designs').select('id, name, format, data, updated_at, created_at').eq('id', id).single()
      if (error) throw new Error(friendly(error.message))
      return normalize(data as PrintDesign)
    },
  })
}

export function useSavePrintDesign() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: { id?: string | null; name: string; format: PrintFormatId; data: PrintDesignData }) => {
      const supabase = getClient() as any
      const row = { name: input.name.trim() || 'Untitled design', format: input.format, data: input.data, updated_at: new Date().toISOString() }
      const q = input.id
        ? supabase.from('print_designs').update(row).eq('id', input.id)
        : supabase.from('print_designs').insert(row)
      const { data, error } = await q.select('id, name, format, data, updated_at, created_at').single()
      if (error) throw new Error(friendly(error.message))
      return normalize(data as PrintDesign)
    },
    onSuccess: (d) => {
      qc.setQueryData([...keys.all, d.id], d)
      qc.invalidateQueries({ queryKey: keys.all, exact: true })
    },
  })
}

export function useDeletePrintDesign() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (getClient() as any).from('print_designs').update({ is_deleted: true }).eq('id', id)
      if (error) throw new Error(friendly(error.message))
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  })
}
