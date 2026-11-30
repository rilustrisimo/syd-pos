'use client'

// Stock type on the product page: Regular / Special order / Not reordering,
// with a reason and (for dropped products) the product that replaces it.
// Admins and managers can change it; Insights uses it for stockouts,
// lost sales, the order plan and forecasts.

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, Tags, X } from 'lucide-react'
import { toast } from 'sonner'
import { getClient } from '@/lib/supabase/client'
import { useAuthStore } from '@/lib/stores/auth'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { setStockType, STOCK_REASONS, STOCK_TYPES, type StockType } from '@/lib/stock-types'

interface Info {
  stock_type: StockType; stock_type_reason: string | null; replacement_product_id: string | null
  replacement: { id: string; code: string; name: string } | null
}

export function StockTypeCard({ productId }: { productId: string }) {
  const role = useAuthStore((s) => s.user?.role)
  const canEdit = role === 'admin' || role === 'manager'
  const qc = useQueryClient()
  const { data, isLoading, error } = useQuery<Info>({
    queryKey: ['product-stock-type', productId],
    queryFn: async () => {
      const { data, error } = await (getClient() as any).from('products')
        .select('stock_type, stock_type_reason, replacement_product_id, replacement:products!products_replacement_product_id_fkey(id, code, name)')
        .eq('id', productId).single()
      if (error) throw new Error(error.message)
      return data
    },
  })

  const [editing, setEditing] = useState(false)
  const [type, setType] = useState<StockType>('regular')
  const [reason, setReason] = useState('')
  const [replacement, setReplacement] = useState<Info['replacement']>(null)
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    if (!data || editing) return
    setType(data.stock_type); setReason(data.stock_type_reason ?? ''); setReplacement(data.replacement)
  }, [data, editing])

  if (error) return null // migration 00117 not run yet
  const save = async () => {
    setSaving(true)
    try {
      await setStockType(productId, type, reason, type === 'not_reordering' ? replacement?.id : null)
      toast.success('Stock type saved')
      setEditing(false)
      qc.invalidateQueries({ queryKey: ['product-stock-type', productId] })
      qc.invalidateQueries({ queryKey: ['insights'] })
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setSaving(false)
    }
  }

  const current = data?.stock_type ?? 'regular'
  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-base"><Tags className="h-5 w-5" />Stock type</CardTitle>
            <CardDescription>How we keep this product. Used by Insights for stockouts and the order plan.</CardDescription>
          </div>
          {canEdit && !editing && !isLoading && <Button size="sm" variant="outline" onClick={() => setEditing(true)}>Change</Button>}
        </div>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {isLoading ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" /> : !editing ? (
          <div className="space-y-1">
            <Badge variant={current === 'regular' ? 'secondary' : 'default'} className={cn(current === 'not_reordering' && 'bg-amber-600 hover:bg-amber-600', current === 'special_order' && 'bg-blue-600 hover:bg-blue-600')}>{STOCK_TYPES[current].label}</Badge>
            <p className="text-xs text-muted-foreground">{STOCK_TYPES[current].help}</p>
            {data?.stock_type_reason && <p><span className="text-muted-foreground">Reason:</span> {data.stock_type_reason}</p>}
            {data?.replacement && <p><span className="text-muted-foreground">Replaced by:</span> <Link href={`/products/${data.replacement.id}`} className="underline">{data.replacement.name}</Link></p>}
          </div>
        ) : (
          <>
            <div className="grid gap-2 sm:grid-cols-3">
              {(Object.keys(STOCK_TYPES) as StockType[]).map((t) => (
                <button key={t} type="button" onClick={() => { setType(t); if (t !== type) setReason('') }}
                  className={cn('rounded-md border p-2 text-left transition-colors', type === t ? 'border-primary bg-primary/5' : 'hover:bg-muted')}>
                  <p className="font-medium text-sm">{STOCK_TYPES[t].label}</p>
                  <p className="text-[11px] text-muted-foreground leading-snug">{STOCK_TYPES[t].help}</p>
                </button>
              ))}
            </div>
            {type !== 'regular' && (
              <div className="space-y-1.5">
                <Label className="text-xs">Reason</Label>
                <div className="flex flex-wrap gap-1">
                  {STOCK_REASONS[type].map((r) => (
                    <button key={r} type="button" onClick={() => setReason(r)}
                      className={cn('rounded-full border px-2 py-0.5 text-xs', reason === r ? 'border-primary bg-primary/10' : 'hover:bg-muted')}>{r}</button>
                  ))}
                </div>
                <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Or type a reason" className="h-8" maxLength={200} />
              </div>
            )}
            {type === 'not_reordering' && <ReplacementPicker productId={productId} value={replacement} onChange={setReplacement} />}
            <div className="flex gap-2">
              <Button size="sm" onClick={save} disabled={saving}>{saving && <Loader2 className="h-3 w-3 mr-1 animate-spin" />}Save</Button>
              <Button size="sm" variant="ghost" onClick={() => setEditing(false)} disabled={saving}>Cancel</Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}

function ReplacementPicker({ productId, value, onChange }: { productId: string; value: Info['replacement']; onChange: (v: Info['replacement']) => void }) {
  const [q, setQ] = useState('')
  const [results, setResults] = useState<NonNullable<Info['replacement']>[]>([])
  useEffect(() => {
    const term = q.trim()
    if (term.length < 2) { setResults([]); return }
    const t = setTimeout(async () => {
      const safe = term.replace(/[%,()]/g, ' ')
      const { data } = await (getClient() as any).from('products').select('id, code, name')
        .eq('is_active', true).neq('id', productId).or(`name.ilike.%${safe}%,code.ilike.%${safe}%`).order('name').limit(8)
      setResults(data ?? [])
    }, 250)
    return () => clearTimeout(t)
  }, [q, productId])

  return (
    <div className="space-y-1.5">
      <Label className="text-xs">Replaced by (optional)</Label>
      <p className="text-[11px] text-muted-foreground">Its past sales are added to the replacement&apos;s forecast (same base unit only).</p>
      {value ? (
        <div className="flex items-center justify-between rounded-md border px-2 py-1.5">
          <span>{value.name} <span className="text-xs text-muted-foreground">{value.code}</span></span>
          <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => onChange(null)}><X className="h-3 w-3" /></Button>
        </div>
      ) : (
        <div className="relative">
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search product name or code" className="h-8" />
          {results.length > 0 && (
            <div className="absolute z-20 mt-1 w-full rounded-md border bg-popover shadow-md">
              {results.map((r) => (
                <button key={r.id} type="button" className="block w-full px-2 py-1.5 text-left text-sm hover:bg-muted" onClick={() => { onChange(r); setQ(''); setResults([]) }}>
                  {r.name} <span className="text-xs text-muted-foreground">{r.code}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
