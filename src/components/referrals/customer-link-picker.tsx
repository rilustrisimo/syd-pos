'use client'

// Referrer form: the customers this referrer brought in (a customer can be
// linked to several referrers). New Sale / Sale Entry suggest these
// referrers when the customer is chosen; tagging stays manual. Suggests the
// customer with the referrer's own phone.

import { useEffect, useState } from 'react'
import { Check, Loader2, Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { searchCustomers } from '@/lib/supabase/queries/customers'
import type { LinkedCustomer } from '@/lib/supabase/queries/referrers'

type Found = Awaited<ReturnType<typeof searchCustomers>>[number]

const digits = (s: string) => s.replace(/\D/g, '').replace(/^63/, '0')

export function CustomerLinksPicker({ value, onChange, phone, loading = false }: {
  value: LinkedCustomer[]
  onChange: (list: LinkedCustomer[]) => void
  /** The referrer's phone, used to suggest their own customer account */
  phone?: string
  loading?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [results, setResults] = useState<Found[]>([])
  const [searching, setSearching] = useState(false)
  const [suggestion, setSuggestion] = useState<Found | null>(null)
  const ids = new Set(value.map((c) => c.id))

  useEffect(() => {
    if (!open) return
    let live = true
    const t = setTimeout(() => {
      setSearching(true)
      searchCustomers(q, 20).then((r) => { if (live) setResults(r) }).catch(() => {}).finally(() => { if (live) setSearching(false) })
    }, 250)
    return () => { live = false; clearTimeout(t) }
  }, [q, open])

  const phoneDigits = digits(phone ?? '')
  const linkedIds = value.map((c) => c.id).join(',')
  useEffect(() => {
    let live = true
    const t = setTimeout(() => {
      if (phoneDigits.length < 7) { if (live) setSuggestion(null); return }
      searchCustomers(phoneDigits.slice(-7), 10)
        .then((r) => { if (live) setSuggestion(r.find((c) => c.phone && digits(c.phone).endsWith(phoneDigits.slice(-10)) && !linkedIds.split(',').includes(c.id)) ?? null) })
        .catch(() => {})
    }, 400)
    return () => { live = false; clearTimeout(t) }
  }, [phoneDigits, linkedIds])

  const toggle = (c: LinkedCustomer) => onChange(ids.has(c.id) ? value.filter((x) => x.id !== c.id) : [{ id: c.id, name: c.name, phone: c.phone }, ...value])

  return (
    <div className="space-y-2">
      {loading ? (
        <p className="text-xs text-muted-foreground"><Loader2 className="inline h-3 w-3 animate-spin mr-1" />Loading linked customers…</p>
      ) : value.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {value.map((c) => (
            <span key={c.id} className="inline-flex items-center gap-1 rounded-full border bg-muted/40 pl-2.5 pr-1 py-0.5 text-xs">
              {c.name}
              <button type="button" onClick={() => toggle(c)} className="rounded-full p-0.5 hover:bg-muted" title="Unlink"><X className="h-3 w-3" /></button>
            </span>
          ))}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">No customers linked yet.</p>
      )}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button type="button" variant="outline" size="sm" className="gap-1"><Plus className="h-3.5 w-3.5" /> Link a customer</Button>
        </PopoverTrigger>
        <PopoverContent className="w-[320px] p-0" align="start">
          <Command shouldFilter={false}>
            <CommandInput placeholder="Search customer name or phone…" value={q} onValueChange={setQ} />
            <CommandList>
              {searching ? <div className="py-4 text-center text-sm text-muted-foreground"><Loader2 className="inline h-4 w-4 animate-spin" /></div> : <CommandEmpty>No customers found.</CommandEmpty>}
              <CommandGroup>
                {results.map((c) => (
                  <CommandItem key={c.id} value={c.id} onSelect={() => toggle(c)} className="cursor-pointer">
                    <Check className={`mr-2 h-4 w-4 ${ids.has(c.id) ? 'opacity-100' : 'opacity-0'}`} />
                    <div className="flex-1">
                      <div className="font-medium">{c.name}</div>
                      {c.phone && <div className="text-xs text-muted-foreground">{c.phone}</div>}
                    </div>
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {suggestion && (
        <button type="button" onClick={() => toggle(suggestion)} className="block text-xs text-blue-700 hover:underline">
          Same phone as customer “{suggestion.name}” — link it
        </button>
      )}
      <p className="text-[11px] text-muted-foreground">When one of these customers buys, New Sale shows this referrer as a one-tap suggestion (tagging stays manual, no discount only). A customer can be linked to more than one referrer.</p>
    </div>
  )
}
