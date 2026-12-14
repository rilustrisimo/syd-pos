'use client'

import { use, useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import { ArrowLeft, Download, Loader2, Percent, Plus, Undo2 } from 'lucide-react'
import {
  useInvestment,
  useInvestmentLedger,
  useInvestmentShares,
  useInvestmentSales,
  useAddLedgerEntry,
  useUpdateInvestment,
  useUntagInvestment,
  useInvestmentTerms,
  useChangeInvestmentTerms,
} from '@/hooks/useInvestments'
import { isOriginalTerm, reinvestedInAvailable, termAt, type InvestmentShare, type InvestmentTerm, type LedgerEntryType, type PayoutFrom } from '@/lib/supabase/queries/investments'
import { Switch } from '@/components/ui/switch'
import { useAuthStore } from '@/lib/stores/auth'
import { formatCurrency, formatDate, formatNumber } from '@/lib/utils/formatting'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })

/** When a terms change starts: now for today, else the start of that day in Manila. */
const effectiveFromDate = (date: string) => (date === today() ? new Date().toISOString() : new Date(`${date}T00:00:00+08:00`).toISOString())
const termLabel = (t: Pick<InvestmentTerm, 'profit_share_pct' | 'reinvest_profit'>) => `${t.profit_share_pct}% of profit · ${t.reinvest_profit ? 'reinvested' : 'paid out'}`
const termStart = (t: InvestmentTerm) => (isOriginalTerm(t) ? 'From the start' : `From ${formatDate(t.effective_from)}`)

const ENTRY_LABELS: Record<LedgerEntryType, string> = {
  capital: 'Capital',
  top_up: 'Top-up',
  payout: 'Profit payout',
  withdrawal: 'Capital withdrawal',
}

export default function InvestmentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const user = useAuthStore((s) => s.user)
  const { data: inv, isLoading } = useInvestment(id)
  const { data: ledger = [] } = useInvestmentLedger(id)
  const { data: shares = [] } = useInvestmentShares(id)
  const { data: sales = [] } = useInvestmentSales(id)
  const { data: terms = [] } = useInvestmentTerms(id)
  const changeTerms = useChangeInvestmentTerms()
  const [termsOpen, setTermsOpen] = useState(false)
  const [termsForm, setTermsForm] = useState({ pct: '', reinvest: false, date: today(), notes: '' })
  const addEntry = useAddLedgerEntry()
  const updateInv = useUpdateInvestment()
  const untag = useUntagInvestment()

  const [entryOpen, setEntryOpen] = useState(false)
  const [entry, setEntry] = useState({ entry_type: 'top_up' as LedgerEntryType, amount: '', entry_date: today(), notes: '', payout_from: 'owed' as PayoutFrom })
  const [untagShare, setUntagShare] = useState<InvestmentShare | null>(null)
  const [untagQty, setUntagQty] = useState('')

  if (isLoading) {
    return <div className="flex justify-center py-24"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>
  }
  if (!inv) {
    return <p className="text-center text-muted-foreground py-24">Investment not found (admins only).</p>
  }
  const f = inv.figures
  const isPayout = entry.entry_type === 'payout'
  const payoutFrom: PayoutFrom = entry.payout_from

  const handleAddEntry = async () => {
    const amount = Number(entry.amount)
    if (!(amount > 0)) return toast.error('Amount must be greater than zero')
    if (isPayout && payoutFrom === 'owed' && f && amount > f.owed_to_investor + 0.005) {
      return toast.error(`Only ${formatCurrency(f.owed_to_investor)} is owed to the investor`)
    }
    if ((entry.entry_type === 'withdrawal' || (isPayout && payoutFrom === 'available')) && f && amount > f.available + 0.005) {
      return toast.error(`Only ${formatCurrency(f.available)} is available (the rest is in stock or uncollected)`)
    }
    try {
      await addEntry.mutateAsync({
        entry: {
          investment_id: id, entry_type: entry.entry_type, amount, entry_date: entry.entry_date, notes: entry.notes,
          ...(isPayout ? { payout_from: payoutFrom } : {}),
        },
        userId: user!.id,
      })
      toast.success(`${ENTRY_LABELS[entry.entry_type]} recorded`)
      setEntryOpen(false)
      setEntry({ entry_type: 'top_up', amount: '', entry_date: today(), notes: '', payout_from: 'owed' })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to record')
    }
  }

  const handleUntag = async () => {
    if (!untagShare) return
    const qty = Number(untagQty)
    if (!(qty > 0) || qty > untagShare.qty_remaining) {
      return toast.error(`Enter up to ${formatNumber(untagShare.qty_remaining, 4)} unsold unit(s)`)
    }
    try {
      await untag.mutateAsync({ shareId: untagShare.id, qty })
      toast.success('Untagged; the money is available again')
      setUntagShare(null)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to untag')
    }
  }

  const openTerms = () => {
    setTermsForm({ pct: String(inv.profit_share_pct), reinvest: inv.reinvest_profit, date: today(), notes: '' })
    setTermsOpen(true)
  }

  // Sales already recorded on/after the chosen start date: they move to the new terms.
  const termsFrom = effectiveFromDate(termsForm.date)
  const salesAffected = sales.filter((s) => Date.parse(s.transaction_date) >= Date.parse(termsFrom))
  const lastChange = [...terms].reverse().find((t) => !isOriginalTerm(t))

  const handleChangeTerms = async () => {
    const pct = Number(termsForm.pct)
    if (!(pct >= 0 && pct <= 100) || termsForm.pct.trim() === '') return toast.error('Profit share must be between 0 and 100%')
    if (pct === inv.profit_share_pct && termsForm.reinvest === inv.reinvest_profit) return toast.error('Nothing changed')
    if (termsForm.date > today()) return toast.error('The change can’t start in the future')
    try {
      await changeTerms.mutateAsync({ investmentId: id, profitSharePct: pct, reinvestProfit: termsForm.reinvest, effectiveFrom: termsFrom, notes: termsForm.notes })
      toast.success('Terms changed — sales from that date on use the new terms')
      setTermsOpen(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to change the terms')
    }
  }

  const toggleStatus = async () => {
    try {
      await updateInv.mutateAsync({ id, updates: { status: inv.status === 'active' ? 'closed' : 'active' } })
      toast.success(inv.status === 'active' ? 'Investment closed' : 'Investment reopened')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update')
    }
  }

  const downloadStatement = () => {
    const doc = new jsPDF()
    doc.setFontSize(16)
    doc.text('Investment Statement', 14, 18)
    doc.setFontSize(10)
    doc.text('SYD Construction Supplies Trading', 14, 25)
    doc.text(`${inv.investor_name}  (${inv.code})`, 14, 33)
    doc.text(`Start: ${formatDate(inv.start_date)}   Profit share: ${inv.profit_share_pct}%   ${inv.reinvest_profit ? 'Profit reinvested' : 'Profit paid out'}`, 14, 39)
    doc.text(`As of ${formatDate(new Date())}`, 14, 45)
    const pastTerms = terms.filter((t) => t.effective_from !== terms[terms.length - 1]?.effective_from)
    if (pastTerms.length) {
      doc.setFontSize(8)
      doc.text(`Terms history: ${terms.map((t) => `${termStart(t)}: ${termLabel(t)}`).join(' | ')}`, 14, 50, { maxWidth: 182 })
      doc.setFontSize(10)
    }

    autoTable(doc, {
      startY: pastTerms.length ? 58 : 51,
      head: [['Summary', 'Amount']],
      body: f ? [
        ['Capital in (incl. top-ups)', formatCurrency(f.capital_in)],
        ['Capital withdrawn', formatCurrency(f.withdrawals)],
        ['Cost of stock tagged', formatCurrency(f.tagged_cost)],
        [`Stock on hand (${formatNumber(f.units_in_stock, 2)} units, at cost)`, formatCurrency(f.stock_value)],
        ['Sales collected', formatCurrency(f.revenue_collected)],
        ['Capital returned from sales', formatCurrency(f.capital_returned)],
        ['Profit share earned', formatCurrency(f.profit_earned)],
        ['Bought back by the store (damaged/lost, at cost)', formatCurrency(f.buybacks)],
        ['Profit paid out', formatCurrency(f.payouts)],
        ['Available to reinvest', formatCurrency(f.available)],
        ['Owed to investor', formatCurrency(f.owed_to_investor)],
      ] : [],
      styles: { fontSize: 9 },
      headStyles: { fillColor: [30, 41, 59] },
      columnStyles: { 1: { halign: 'right' } },
    })

    const afterSummary = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8
    autoTable(doc, {
      startY: afterSummary,
      head: [['Tagged', 'Product', 'PO', 'Qty', 'Sold', 'Left', 'Cost/unit', 'Price at tag']],
      body: shares.map((s) => [
        formatDate(s.tagged_at),
        s.lot?.product?.name ?? '',
        s.lot?.purchase_order?.po_number ?? '',
        formatNumber(s.qty_tagged, 2),
        formatNumber(s.qty_tagged - s.qty_remaining, 2),
        formatNumber(s.qty_remaining, 2),
        formatCurrency(s.unit_cost),
        s.price_at_tag == null ? '' : formatCurrency(s.price_at_tag),
      ]),
      styles: { fontSize: 8 },
      headStyles: { fillColor: [30, 41, 59] },
    })

    const afterShares = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8
    autoTable(doc, {
      startY: afterShares,
      head: [['Date', 'Sale', 'Product', 'Qty', 'Sold at', 'Cost', 'Paid', 'Share', 'Investor gets']],
      body: sales.map((s) => [
        formatDate(s.transaction_date),
        s.transaction_number,
        s.product_name,
        formatNumber(s.qty_sold, 2),
        formatCurrency(s.unit_revenue),
        formatCurrency(s.unit_cost),
        `${Math.round(s.paid_ratio * 100)}%`,
        `${termAt(terms, s.transaction_date)?.profit_share_pct ?? inv.profit_share_pct}%`,
        formatCurrency(s.investor_share),
      ]),
      styles: { fontSize: 8 },
      headStyles: { fillColor: [30, 41, 59] },
    })

    doc.save(`${inv.code}-statement.pdf`)
    toast.success('Statement downloaded')
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <Button variant="ghost" size="icon" asChild>
            <Link href="/investments" aria-label="Back to investments"><ArrowLeft className="h-5 w-5" /></Link>
          </Button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight">{inv.investor_name}</h1>
              <Badge variant={inv.status === 'active' ? 'default' : 'secondary'}>{inv.status === 'active' ? 'Active' : 'Closed'}</Badge>
            </div>
            <p className="text-sm text-muted-foreground">
              {inv.code} · since {formatDate(inv.start_date)} · {inv.profit_share_pct}% of profit ·{' '}
              {inv.reinvest_profit ? 'profit reinvested' : 'profit paid out'}
              {inv.contact ? ` · ${inv.contact}` : ''}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={downloadStatement}><Download className="mr-2 h-4 w-4" />Statement</Button>
          <Button variant="outline" onClick={openTerms} disabled={inv.status !== 'active'}><Percent className="mr-2 h-4 w-4" />Change terms</Button>
          <Button variant="outline" onClick={toggleStatus} disabled={updateInv.isPending}>
            {inv.status === 'active' ? 'Close' : 'Reopen'}
          </Button>
          <Button onClick={() => setEntryOpen(true)}><Plus className="mr-2 h-4 w-4" />Record Money</Button>
        </div>
      </div>

      {f && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Figure label="Capital in" value={formatCurrency(f.capital_in - f.withdrawals)} hint={f.withdrawals > 0 ? `after ${formatCurrency(f.withdrawals)} withdrawn` : undefined} />
          <Figure label="Available to tag" value={formatCurrency(f.available)}
            hint={reinvestedInAvailable(f) > 0.005 ? `incl. ${formatCurrency(reinvestedInAvailable(f))} reinvested profit` : undefined} />
          <Figure label="In stock (at cost)" value={formatCurrency(f.stock_value)} hint={`${formatNumber(f.units_in_stock, 2)} units`} />
          <Figure label="Owed to investor" value={formatCurrency(f.owed_to_investor)}
            hint={`new profit is ${inv.reinvest_profit ? 'reinvested' : 'paid out'}${lastChange ? ` since ${formatDate(lastChange.effective_from)}` : ''}`} />
          <Figure label="Units sold" value={formatNumber(f.units_sold, 2)} hint={`of ${formatNumber(f.units_tagged, 2)} tagged`} />
          <Figure label="Sales collected" value={formatCurrency(f.revenue_collected)} />
          <Figure label="Profit share earned" value={formatCurrency(f.profit_earned)} negative={f.profit_earned < 0} />
          <Figure label="Bought back (at cost)" value={formatCurrency(f.buybacks)} hint="damaged or lost units" />
        </div>
      )}

      <Tabs defaultValue="stock">
        <TabsList>
          <TabsTrigger value="stock">Tagged Stock ({shares.length})</TabsTrigger>
          <TabsTrigger value="sales">Sales ({sales.length})</TabsTrigger>
          <TabsTrigger value="money">Money ({ledger.length})</TabsTrigger>
          <TabsTrigger value="terms">Terms ({Math.max(terms.length, 1)})</TabsTrigger>
        </TabsList>

        <TabsContent value="terms" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Profit Terms</CardTitle>
              <CardDescription>
                Each sale uses the terms in force on its sale date, so changing the terms never rewrites earlier sales.
                Profit under &quot;paid out&quot; terms is owed to the investor; under &quot;reinvested&quot; terms it&apos;s added to the amount available to tag.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="border rounded-lg overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Starts</TableHead>
                      <TableHead className="text-right">Profit share</TableHead>
                      <TableHead>Profit</TableHead>
                      <TableHead>Notes</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(terms.length ? [...terms].reverse() : [{ id: 'current', investment_id: id, effective_from: '-infinity', profit_share_pct: inv.profit_share_pct, reinvest_profit: inv.reinvest_profit, notes: null, created_at: inv.created_at }]).map((t, i) => (
                      <TableRow key={t.id}>
                        <TableCell className="text-sm">{termStart(t)}{i === 0 && <Badge variant="outline" className="ml-2">Current</Badge>}</TableCell>
                        <TableCell className="text-right font-mono">{t.profit_share_pct}%</TableCell>
                        <TableCell className="text-sm">{t.reinvest_profit ? 'Reinvested' : 'Paid out'}</TableCell>
                        <TableCell className="text-sm text-muted-foreground">{t.notes ?? ''}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="stock" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Tagged Stock</CardTitle>
              <CardDescription>Tag stock from a received purchase order (Purchases → PO → Tag to investment).</CardDescription>
            </CardHeader>
            <CardContent>
              {shares.length === 0 ? (
                <p className="text-center text-muted-foreground py-8">Nothing tagged yet.</p>
              ) : (
                <div className="border rounded-lg overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Product</TableHead>
                        <TableHead>PO</TableHead>
                        <TableHead className="text-right">Tagged</TableHead>
                        <TableHead className="text-right">Sold</TableHead>
                        <TableHead className="text-right">Left</TableHead>
                        <TableHead className="text-right">Cost / unit</TableHead>
                        <TableHead className="text-right">Price at tag</TableHead>
                        <TableHead>Tagged on</TableHead>
                        <TableHead />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {shares.map((s) => (
                        <TableRow key={s.id} className={s.qty_tagged === 0 ? 'opacity-60' : ''}>
                          <TableCell className="font-medium">{s.lot?.product?.name ?? '—'}</TableCell>
                          <TableCell>
                            {s.lot?.po_id ? (
                              <Link href={`/purchases/${s.lot.po_id}`} className="hover:underline hover:text-primary">
                                {s.lot.purchase_order?.po_number ?? 'PO'}
                              </Link>
                            ) : '—'}
                          </TableCell>
                          <TableCell className="text-right font-mono">{formatNumber(s.qty_tagged, 2)}</TableCell>
                          <TableCell className="text-right font-mono">{formatNumber(s.qty_tagged - s.qty_remaining, 2)}</TableCell>
                          <TableCell className="text-right font-mono">{formatNumber(s.qty_remaining, 2)}</TableCell>
                          <TableCell className="text-right font-mono text-sm">{formatCurrency(s.unit_cost)}</TableCell>
                          <TableCell className="text-right font-mono text-sm">{s.price_at_tag == null ? '—' : formatCurrency(s.price_at_tag)}</TableCell>
                          <TableCell className="text-sm text-muted-foreground">{formatDate(s.tagged_at)}</TableCell>
                          <TableCell className="text-right">
                            {s.qty_remaining > 0 && (
                              <Button size="sm" variant="ghost" onClick={() => { setUntagShare(s); setUntagQty(String(s.qty_remaining)) }}>
                                <Undo2 className="mr-1 h-3.5 w-3.5" />Untag
                              </Button>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="sales" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Sales of This Investor&apos;s Stock</CardTitle>
              <CardDescription>
                &quot;Investor gets&quot; = cost + the profit share in force on the sale date (column &quot;Share&quot;), times the share of the sale the customer has paid.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {sales.length === 0 ? (
                <p className="text-center text-muted-foreground py-8">No sales yet.</p>
              ) : (
                <div className="border rounded-lg overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Date</TableHead>
                        <TableHead>Sale</TableHead>
                        <TableHead>Product</TableHead>
                        <TableHead className="text-right">Qty</TableHead>
                        <TableHead className="text-right">Sold at</TableHead>
                        <TableHead className="text-right">Cost</TableHead>
                        <TableHead className="text-right">Paid</TableHead>
                        <TableHead className="text-right">Share</TableHead>
                        <TableHead className="text-right">Investor gets</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {sales.map((s) => (
                        <TableRow key={s.consumption_id}>
                          <TableCell className="text-sm">{formatDate(s.transaction_date)}</TableCell>
                          <TableCell className="text-sm">{s.transaction_number}</TableCell>
                          <TableCell className="font-medium">{s.product_name}</TableCell>
                          <TableCell className="text-right font-mono">{formatNumber(s.qty_sold, 2)}</TableCell>
                          <TableCell className={`text-right font-mono text-sm ${s.unit_revenue < s.unit_cost ? 'text-red-600' : ''}`}>
                            {formatCurrency(s.unit_revenue)}
                          </TableCell>
                          <TableCell className="text-right font-mono text-sm">{formatCurrency(s.unit_cost)}</TableCell>
                          <TableCell className="text-right">
                            <Badge variant={s.paid_ratio >= 1 ? 'default' : 'outline'}>{Math.round(s.paid_ratio * 100)}%</Badge>
                          </TableCell>
                          <TableCell className="text-right font-mono text-sm">{termAt(terms, s.transaction_date)?.profit_share_pct ?? inv.profit_share_pct}%</TableCell>
                          <TableCell className="text-right font-mono text-sm">{formatCurrency(s.investor_share)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="money" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Money In and Out</CardTitle>
              <CardDescription>Capital, top-ups, profit payouts and withdrawals. Sales and tags are tracked automatically.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="border rounded-lg overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                      <TableHead>Notes</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {ledger.map((e) => (
                      <TableRow key={e.id}>
                        <TableCell className="text-sm">{formatDate(e.entry_date)}</TableCell>
                        <TableCell>
                          {ENTRY_LABELS[e.entry_type]}
                          {e.entry_type === 'payout' && e.payout_from && (
                            <span className="text-xs text-muted-foreground"> · from {e.payout_from === 'owed' ? 'profit owed' : 'available'}</span>
                          )}
                        </TableCell>
                        <TableCell className={`text-right font-mono text-sm ${e.entry_type === 'payout' || e.entry_type === 'withdrawal' ? 'text-red-600' : ''}`}>
                          {e.entry_type === 'payout' || e.entry_type === 'withdrawal' ? '−' : ''}{formatCurrency(e.amount)}
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">{e.notes ?? ''}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={entryOpen} onOpenChange={setEntryOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Record Money</DialogTitle>
            <DialogDescription>
              Profit payouts come out of what&apos;s owed to the investor, or out of the available amount (reinvested profit). Withdrawals take capital out of the available amount.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-2">
            <div className="space-y-1.5">
              <Label>Type</Label>
              <Select value={entry.entry_type} onValueChange={(v) => setEntry({
                ...entry,
                entry_type: v as LedgerEntryType,
                // Default source: what's owed when there is any, else the available amount.
                payout_from: f && f.owed_to_investor > 0.005 ? 'owed' : 'available',
              })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="top_up">Top-up (more capital)</SelectItem>
                  <SelectItem value="payout">Profit payout</SelectItem>
                  <SelectItem value="withdrawal">Capital withdrawal</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {isPayout && f && (
              <div className="space-y-1.5">
                <Label>Pay out from</Label>
                <Select value={payoutFrom} onValueChange={(v) => setEntry({ ...entry, payout_from: v as PayoutFrom })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="owed">Profit owed to investor ({formatCurrency(f.owed_to_investor)})</SelectItem>
                    <SelectItem value="available">Available amount — reinvested profit ({formatCurrency(f.available)})</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="e-amount">Amount (₱)</Label>
                <Input id="e-amount" type="number" inputMode="decimal" min={0} value={entry.amount}
                  onChange={(e) => setEntry({ ...entry, amount: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="e-date">Date</Label>
                <Input id="e-date" type="date" value={entry.entry_date} onChange={(e) => setEntry({ ...entry, entry_date: e.target.value })} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="e-notes">Notes (optional)</Label>
              <Textarea id="e-notes" rows={2} value={entry.notes} onChange={(e) => setEntry({ ...entry, notes: e.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEntryOpen(false)}>Cancel</Button>
            <Button onClick={handleAddEntry} disabled={addEntry.isPending}>
              {addEntry.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Record
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!untagShare} onOpenChange={(o) => !o && setUntagShare(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Untag Stock</DialogTitle>
            <DialogDescription>
              {untagShare?.lot?.product?.name}: up to {formatNumber(untagShare?.qty_remaining ?? 0, 4)} unsold unit(s) can go back to the store.
              Their cost is added back to the available amount.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5 py-2">
            <Label htmlFor="untag-qty">Units to untag</Label>
            <Input id="untag-qty" type="number" inputMode="decimal" min={0} value={untagQty} onChange={(e) => setUntagQty(e.target.value)} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setUntagShare(null)}>Cancel</Button>
            <Button onClick={handleUntag} disabled={untag.isPending}>
              {untag.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Untag
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={termsOpen} onOpenChange={setTermsOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Change terms</DialogTitle>
            <DialogDescription>
              Now: {termLabel(inv)}. The new terms apply to sales from the start date on; earlier sales keep the terms they were made under.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="t-pct">Investor&apos;s share of profit (%)</Label>
              <Input id="t-pct" type="number" inputMode="decimal" min={0} max={100} value={termsForm.pct}
                onChange={(e) => setTermsForm({ ...termsForm, pct: e.target.value })} />
            </div>
            <div className="flex items-start justify-between gap-3 rounded-md border p-3">
              <div>
                <Label htmlFor="t-reinvest">Reinvest profit automatically</Label>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {termsForm.reinvest
                    ? 'On: new profit is added to the amount available to tag to more stock.'
                    : 'Off: new profit is held as "owed to investor" until you record a payout.'}
                </p>
              </div>
              <Switch id="t-reinvest" checked={termsForm.reinvest} onCheckedChange={(v) => setTermsForm({ ...termsForm, reinvest: v })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="t-date">Starts on</Label>
              <Input id="t-date" type="date" max={today()} value={termsForm.date}
                min={lastChange ? new Date(lastChange.effective_from).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' }) : undefined}
                onChange={(e) => setTermsForm({ ...termsForm, date: e.target.value })} />
              <p className="text-xs text-muted-foreground">
                {termsForm.date === today()
                  ? 'Starting now — only sales from now on use the new terms.'
                  : salesAffected.length
                    ? `${salesAffected.length} sale line${salesAffected.length === 1 ? '' : 's'} since ${formatDate(termsFrom)} will be recalculated with the new terms.`
                    : `No sales since ${formatDate(termsFrom)} yet.`}
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="t-notes">Note (optional)</Label>
              <Textarea id="t-notes" rows={2} placeholder="e.g. Agreed with the investor on Dec 11" value={termsForm.notes}
                onChange={(e) => setTermsForm({ ...termsForm, notes: e.target.value })} />
            </div>
            {f && !termsForm.reinvest && inv.reinvest_profit && reinvestedInAvailable(f) > 0.005 && (
              <p className="text-xs text-muted-foreground">
                {formatCurrency(reinvestedInAvailable(f))} profit already reinvested stays in Available to tag — only profit from sales after the start date goes to Owed.
                To give the investor some of it, record a Profit payout from &quot;Available&quot;.
              </p>
            )}
            {f && f.owed_to_investor > 0.005 && termsForm.reinvest && !inv.reinvest_profit && (
              <p className="text-xs text-amber-700">{formatCurrency(f.owed_to_investor)} already owed stays owed — pay it out, or it stays on record as owed.</p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTermsOpen(false)}>Cancel</Button>
            <Button onClick={handleChangeTerms} disabled={changeTerms.isPending}>
              {changeTerms.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save new terms
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function Figure({ label, value, hint, negative }: { label: string; value: string; hint?: string; negative?: boolean }) {
  return (
    <Card>
      <CardContent className="pt-4 pb-3">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className={`text-lg sm:text-xl font-bold ${negative ? 'text-red-600' : ''}`}>{value}</p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </CardContent>
    </Card>
  )
}
