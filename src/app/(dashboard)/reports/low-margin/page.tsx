'use client'

// Low-margin stock: every product (and extra selling unit) that is in stock now,
// comparing today's selling price with the latest COGS (cost of the last
// received purchase, per selling unit). Receiving a PO updates the cost but not
// the price, so this is where margins quietly shrink.

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { getClient } from '@/lib/supabase/client'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { AlertTriangle, ArrowUpDown, Loader2, Percent, RefreshCw, Search, TrendingDown } from 'lucide-react'
import { formatCurrency } from '@/lib/utils/formatting'

interface MarginRow {
  key: string
  product_id: string
  code: string
  name: string
  category: string
  unit: string
  is_extra_unit: boolean
  stock: number          // in this row's unit
  cost: number           // latest COGS per unit
  price: number          // current selling price per unit
  profit: number         // price − cost
  margin: number         // profit ÷ price, in %
  markup: number         // profit ÷ cost, in %
  sales: Sales3m | null  // last 3 months (whole product; shown on its main row)
}

/** Last 3 months of sales: revenue net of discounts (fees shared out), cost = COGS recorded at each sale, returns subtracted. */
interface Sales3m { qty: number; revenue: number; cost: number; profit: number; margin: number }

const SALES_DAYS = 90
const manilaDay = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })

const PAGE = 1000

type Uom = { code: string | null; name: string | null } | null
interface ProductLite {
  id: string; code: string | null; name: string; latest_cogs: number | null; current_selling_price: number | null
  selling_uom_id: string; category: { name: string } | null; selling_uom: Uom
}
interface SellingUnitLite {
  id: string; product_id: string; uom_id: string; conversion_factor: number; selling_price: number; uom: Uom
}
type Page<T> = PromiseLike<{ data: T[] | null; error: unknown }>

/** Supabase returns at most 1000 rows per request, so read in pages. */
async function readAll<T>(query: (from: number, to: number) => Page<T>): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await query(from, from + PAGE - 1)
    if (error) throw error
    out.push(...(data || []))
    if (!data || data.length < PAGE) return out
  }
}

async function fetchMarginRows(): Promise<{ rows: MarginRow[]; noCost: number }> {
  const supabase = getClient()

  const since = new Date(Date.now() - SALES_DAYS * 86400000)
  type SalesRow = { product_id: string; quantity_sold: number; total_revenue: number; total_cost: number }
  const [stock, products, units, sold] = await Promise.all([
    readAll<{ product_id: string; quantity_on_hand: number }>((a, b) =>
      supabase.from('branch_inventory').select('product_id, quantity_on_hand').gt('quantity_on_hand', 0).range(a, b) as unknown as Page<{ product_id: string; quantity_on_hand: number }>),
    readAll<ProductLite>((a, b) =>
      supabase.from('products')
        .select('id, code, name, latest_cogs, current_selling_price, selling_uom_id, category:product_categories(name), selling_uom:units_of_measure!products_selling_uom_id_fkey(code, name)')
        .eq('is_active', true).order('name').range(a, b) as unknown as Page<ProductLite>),
    readAll<SellingUnitLite>((a, b) =>
      supabase.from('product_selling_units')
        .select('id, product_id, uom_id, conversion_factor, selling_price, uom:units_of_measure(code, name)')
        .eq('is_active', true).range(a, b) as unknown as Page<SellingUnitLite>),
    readAll<SalesRow>((a, b) =>
      supabase.rpc('get_sales_by_product_report', { p_date_from: manilaDay(since), p_date_to: manilaDay(new Date()), p_category_id: null })
        .range(a, b) as unknown as Page<SalesRow>),
  ])

  const salesOf = new Map<string, Sales3m>()
  for (const s of sold) {
    const revenue = Number(s.total_revenue) || 0
    const cost = Number(s.total_cost) || 0
    const profit = revenue - cost
    salesOf.set(s.product_id, { qty: Number(s.quantity_sold) || 0, revenue, cost, profit, margin: revenue > 0 ? (profit / revenue) * 100 : 0 })
  }

  // Stock summed across branches, in the product's selling unit.
  const onHand = new Map<string, number>()
  for (const s of stock) onHand.set(s.product_id, (onHand.get(s.product_id) || 0) + Number(s.quantity_on_hand || 0))

  const extraUnits = new Map<string, SellingUnitLite[]>()
  for (const u of units) {
    if (!extraUnits.has(u.product_id)) extraUnits.set(u.product_id, [])
    extraUnits.get(u.product_id)!.push(u)
  }

  const rows: MarginRow[] = []
  let noCost = 0
  const make = (p: ProductLite, key: string, unit: string, extra: boolean, stockQty: number, cost: number, price: number): MarginRow => {
    const profit = price - cost
    return {
      key, product_id: p.id, code: p.code || '—', name: p.name, category: p.category?.name || 'Uncategorized',
      unit, is_extra_unit: extra, stock: stockQty, cost, price, profit,
      margin: price > 0 ? (profit / price) * 100 : -100,
      markup: cost > 0 ? (profit / cost) * 100 : 0,
      sales: extra ? null : salesOf.get(p.id) ?? { qty: 0, revenue: 0, cost: 0, profit: 0, margin: 0 },
    }
  }

  for (const p of products) {
    const qty = onHand.get(p.id) || 0
    if (qty <= 0) continue
    const cost = Number(p.latest_cogs || 0)
    if (cost <= 0) { noCost++; continue }

    rows.push(make(p, p.id, p.selling_uom?.code || p.selling_uom?.name || 'pc', false, qty, cost, Number(p.current_selling_price || 0)))

    // Other ways the item is sold (e.g. sand per sack): cost = COGS ÷ units per selling unit.
    for (const u of extraUnits.get(p.id) || []) {
      if (u.uom_id === p.selling_uom_id) continue
      const factor = Number(u.conversion_factor) || 1
      rows.push(make(p, `${p.id}:${u.id}`, u.uom?.code || u.uom?.name || 'unit', true, qty * factor, cost / factor, Number(u.selling_price || 0)))
    }
  }
  return { rows, noCost }
}

/** Price that reaches the target margin, rounded up to the next peso (or 0.25 for cheap items). */
function priceFor(cost: number, targetPct: number) {
  const raw = cost / (1 - targetPct / 100)
  const step = raw < 20 ? 0.25 : 1
  return Math.ceil(raw / step - 1e-9) * step
}

type SortKey = 'margin' | 'profit' | 'stock' | 'gap' | 'revenue' | 'gp3'
type View = 'low' | 'lost'

function SortHead({ k, active, onSort, children }: { k: SortKey; active: SortKey; onSort: (k: SortKey) => void; children: React.ReactNode }) {
  return (
    <button className="inline-flex items-center gap-1 hover:text-foreground" onClick={() => onSort(k)}>
      {children}<ArrowUpDown className={`h-3 w-3 ${active === k ? 'text-primary' : 'opacity-30'}`} />
    </button>
  )
}
const NO_ROWS: MarginRow[] = []

export default function LowMarginPage() {
  const [threshold, setThreshold] = useState(10)
  const [target, setTarget] = useState(20)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('all')
  const [showExtra, setShowExtra] = useState(true)
  const [sortKey, setSortKey] = useState<SortKey>('margin')
  const [sortAsc, setSortAsc] = useState(true)
  const [view, setView] = useState<View>('low')

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ['low-margin-stock'],
    queryFn: fetchMarginRows,
    staleTime: 60 * 1000,
  })
  const rows = data?.rows ?? NO_ROWS

  const categories = useMemo(() => Array.from(new Set(rows.map((r) => r.category))).sort(), [rows])

  const flagged = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = rows.filter((r) =>
      (view === 'lost' ? !r.is_extra_unit && (r.sales?.profit ?? 0) < 0 : r.margin < threshold && (showExtra || !r.is_extra_unit)) &&
      (category === 'all' || r.category === category) &&
      (!q || r.name.toLowerCase().includes(q) || r.code.toLowerCase().includes(q)))
    const val = (r: MarginRow) =>
      sortKey === 'margin' ? r.margin
      : sortKey === 'profit' ? r.profit
      : sortKey === 'stock' ? r.stock * r.cost
      : sortKey === 'revenue' ? r.sales?.revenue ?? 0
      : sortKey === 'gp3' ? r.sales?.profit ?? 0
      : (priceFor(r.cost, target) - r.price) * r.stock
    return list.sort((a, b) => (sortAsc ? val(a) - val(b) : val(b) - val(a)))
  }, [rows, view, threshold, target, search, category, showExtra, sortKey, sortAsc])

  const summary = useMemo(() => {
    const main = flagged.filter((r) => !r.is_extra_unit)
    return {
      count: flagged.length,
      losing: flagged.filter((r) => r.profit < 0).length,
      revenue3m: main.reduce((s, r) => s + (r.sales?.revenue ?? 0), 0),
      profit3m: main.reduce((s, r) => s + (r.sales?.profit ?? 0), 0),
      lostCount: rows.filter((r) => !r.is_extra_unit && (r.sales?.profit ?? 0) < 0).length,
      stockValue: main.reduce((s, r) => s + r.stock * r.cost, 0),
      missed: main.reduce((s, r) => s + Math.max(0, priceFor(r.cost, target) - r.price) * r.stock, 0),
      checked: rows.filter((r) => !r.is_extra_unit).length,
    }
  }, [flagged, rows, target])

  const sortBy = (k: SortKey) => {
    if (sortKey === k) setSortAsc((v) => !v)
    else { setSortKey(k); setSortAsc(k === 'margin' || k === 'profit' || k === 'gp3') }
  }
  const sh = { active: sortKey, onSort: sortBy }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Low Margin Stock</h1>
          <p className="text-muted-foreground">In-stock items where the current price is too close to the latest cost (COGS).</p>
        </div>
        <Button onClick={() => refetch()} variant="outline" size="sm" disabled={isFetching}>
          <RefreshCw className={`mr-2 h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant={view === 'low' ? 'default' : 'outline'} onClick={() => setView('low')}>Low margin now</Button>
        <Button size="sm" variant={view === 'lost' ? 'default' : 'outline'} onClick={() => setView('lost')}>
          Lost money in last 3 months{summary.lostCount ? ` (${summary.lostCount})` : ''}
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <Card>
          <CardHeader className="pb-2"><CardDescription>{view === 'lost' ? 'Lost money (3 mo)' : `Below ${threshold}% margin`}</CardDescription></CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{summary.count}</p>
            <p className="text-xs text-muted-foreground">of {summary.checked} in-stock products checked</p>
          </CardContent>
        </Card>
        <Card className={summary.losing ? 'border-red-300' : ''}>
          <CardHeader className="pb-2"><CardDescription>Price below cost now</CardDescription></CardHeader>
          <CardContent>
            <p className={`text-2xl font-bold ${summary.losing ? 'text-red-600' : ''}`}>{summary.losing}</p>
            <p className="text-xs text-muted-foreground">current price is below the latest cost</p>
          </CardContent>
        </Card>
        <Card className={summary.profit3m < 0 ? 'border-red-300' : ''}>
          <CardHeader className="pb-2"><CardDescription>Last 3 months, these items</CardDescription></CardHeader>
          <CardContent>
            <p className={`text-2xl font-bold ${summary.profit3m < 0 ? 'text-red-600' : 'text-green-600'}`}>
              {summary.profit3m < 0 ? '−' : '+'}{formatCurrency(Math.abs(summary.profit3m))}
            </p>
            <p className="text-xs text-muted-foreground">gross profit on {formatCurrency(summary.revenue3m)} sales</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardDescription>Stock value (at cost)</CardDescription></CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{formatCurrency(summary.stockValue)}</p>
            <p className="text-xs text-muted-foreground">tied up in the flagged items</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardDescription>Extra profit at {target}% margin</CardDescription></CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-green-600">{formatCurrency(summary.missed)}</p>
            <p className="text-xs text-muted-foreground">if the current stock sells at the suggested prices</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="pt-5">
          <div className="flex flex-wrap items-end gap-4">
            <div className={`space-y-1 ${view === 'lost' ? 'pointer-events-none opacity-40' : ''}`}>
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Flag margin below</p>
              <div className="flex gap-1">
                {[0, 5, 10, 15, 20].map((t) => (
                  <Button key={t} size="sm" variant={threshold === t ? 'default' : 'outline'} onClick={() => setThreshold(t)}>
                    {t === 0 ? 'Loss' : `${t}%`}
                  </Button>
                ))}
              </div>
            </div>
            <div className="space-y-1">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Suggest price for</p>
              <Select value={String(target)} onValueChange={(v) => setTarget(Number(v))}>
                <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {[10, 15, 20, 25, 30].map((t) => <SelectItem key={t} value={String(t)}>{t}% margin</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="min-w-[200px] flex-1 space-y-1">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Search</p>
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input className="pl-8" placeholder="Product name or code…" value={search} onChange={(e) => setSearch(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Category</p>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All categories</SelectItem>
                  {categories.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <label className="flex h-9 items-center gap-2 text-sm">
              <input type="checkbox" checked={showExtra} onChange={(e) => setShowExtra(e.target.checked)} />
              Include other selling units
            </label>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><TrendingDown className="h-5 w-5" /> Items to reprice</CardTitle>
          <CardDescription>
            Margin = (price − latest cost) ÷ price. Latest cost is the last received purchase per selling unit, including delivery.
            Last 3 months = sales minus returns, after discounts, against the cost recorded at each sale.
            {data?.noCost ? ` ${data.noCost} in-stock product${data.noCost === 1 ? ' has' : 's have'} no cost recorded and ${data.noCost === 1 ? 'is' : 'are'} skipped.` : ''}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
          ) : error ? (
            <p className="flex items-center gap-2 py-8 text-red-600"><AlertTriangle className="h-4 w-4" /> Couldn&apos;t load: {(error as Error).message}</p>
          ) : flagged.length === 0 ? (
            <p className="py-12 text-center text-muted-foreground">
              <Percent className="mx-auto mb-2 h-8 w-8 opacity-40" />
              {view === 'lost'
                ? 'No in-stock item lost money in the last 3 months.'
                : `No in-stock items below ${threshold === 0 ? 'cost' : `${threshold}% margin`}.`}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Product</TableHead>
                    <TableHead className="text-right"><SortHead k="stock" {...sh}>In stock</SortHead></TableHead>
                    <TableHead className="text-right">Latest cost</TableHead>
                    <TableHead className="text-right">Price now</TableHead>
                    <TableHead className="text-right"><SortHead k="profit" {...sh}>Profit / unit</SortHead></TableHead>
                    <TableHead className="text-right"><SortHead k="margin" {...sh}>Margin</SortHead></TableHead>
                    <TableHead className="text-right"><SortHead k="gap" {...sh}>Price for {target}%</SortHead></TableHead>
                    <TableHead className="border-l text-right">Sold (3 mo)</TableHead>
                    <TableHead className="text-right"><SortHead k="revenue" {...sh}>Revenue (3 mo)</SortHead></TableHead>
                    <TableHead className="text-right"><SortHead k="gp3" {...sh}>Gross profit (3 mo)</SortHead></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {flagged.map((r) => {
                    const suggested = priceFor(r.cost, target)
                    return (
                      <TableRow key={r.key} className={r.profit < 0 ? 'bg-red-50/60 dark:bg-red-950/20' : ''}>
                        <TableCell>
                          <Link href={`/products/${r.product_id}`} className="font-medium hover:underline">{r.name}</Link>
                          <div className="text-xs text-muted-foreground">
                            {r.code} · {r.category}{r.is_extra_unit && <> · <Badge variant="outline" className="px-1 py-0 text-[10px]">per {r.unit}</Badge></>}
                          </div>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{Number(r.stock.toFixed(2)).toLocaleString()} {r.unit}</TableCell>
                        <TableCell className="text-right tabular-nums">{formatCurrency(r.cost)}</TableCell>
                        <TableCell className="text-right tabular-nums">{formatCurrency(r.price)}</TableCell>
                        <TableCell className={`text-right tabular-nums ${r.profit < 0 ? 'text-red-600' : ''}`}>{formatCurrency(r.profit)}</TableCell>
                        <TableCell className="text-right">
                          <Badge variant={r.profit < 0 ? 'destructive' : r.margin < 5 ? 'destructive' : 'secondary'}>
                            {r.price > 0 ? `${r.margin.toFixed(1)}%` : 'No price'}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          <span className="font-semibold text-green-700 dark:text-green-500">{formatCurrency(suggested)}</span>
                          {suggested > r.price && <div className="text-xs text-muted-foreground">+{formatCurrency(suggested - r.price)}</div>}
                        </TableCell>
                        {r.sales ? (
                          <>
                            <TableCell className="border-l text-right tabular-nums">
                              {r.sales.qty ? `${Number(r.sales.qty.toFixed(2)).toLocaleString()} ${r.unit}` : <span className="text-muted-foreground">No sales</span>}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">{r.sales.revenue ? formatCurrency(r.sales.revenue) : '—'}</TableCell>
                            <TableCell className="text-right tabular-nums">
                              {r.sales.revenue || r.sales.cost ? (
                                <>
                                  <span className={`font-semibold ${r.sales.profit < 0 ? 'text-red-600' : 'text-green-700 dark:text-green-500'}`}>
                                    {r.sales.profit < 0 ? '−' : '+'}{formatCurrency(Math.abs(r.sales.profit))}
                                  </span>
                                  {r.sales.revenue > 0 && <div className="text-xs text-muted-foreground">{r.sales.margin.toFixed(1)}% margin</div>}
                                </>
                              ) : '—'}
                            </TableCell>
                          </>
                        ) : (
                          <TableCell colSpan={3} className="border-l text-center text-xs text-muted-foreground">counted on the main unit row</TableCell>
                        )}
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
