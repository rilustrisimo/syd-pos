'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ShoppingBag, RefreshCw, Search, Trash2, UserPlus, BellRing } from 'lucide-react'
import { NewLeadDialog } from '@/components/leads/new-lead-dialog'
import { LEAD_SOURCE_LABELS, type LeadSource } from '@/hooks/usePhoneBridge'
import { useOnlineOrders, useSoftDeleteOnlineOrder, type OnlineOrderStatus } from '@/hooks/useOnlineOrders'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { toast } from 'sonner'

const STATUS_LABELS: Record<OnlineOrderStatus, string> = {
  lead: 'Lead',
  pending: 'Pending',
  confirmed: 'Confirmed',
  preparing: 'Preparing',
  out_for_delivery: 'Out for Delivery',
  delivered: 'Delivered',
  picked_up: 'Picked Up',
  cancelled: 'Cancelled',
}

const STATUS_COLORS: Record<OnlineOrderStatus, string> = {
  // Contact left on the shop's welcome form, no list submitted yet.
  lead: 'bg-sky-100 text-sky-800 border-sky-200',
  pending: 'bg-yellow-100 text-yellow-800 border-yellow-200',
  confirmed: 'bg-blue-100 text-blue-800 border-blue-200',
  preparing: 'bg-purple-100 text-purple-800 border-purple-200',
  out_for_delivery: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  delivered: 'bg-green-100 text-green-800 border-green-200',
  picked_up: 'bg-green-100 text-green-800 border-green-200',
  cancelled: 'bg-gray-100 text-gray-500 border-gray-200',
}

const PAYMENT_STATUS_COLORS: Record<string, string> = {
  unpaid: 'bg-gray-100 text-gray-600',
  submitted: 'bg-orange-100 text-orange-700',
  verified: 'bg-green-100 text-green-700',
  refunded: 'bg-red-100 text-red-600',
}

function formatPrice(amount: number) {
  return '₱' + Number(amount).toLocaleString('en-PH', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleString('en-PH', {
    month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
  })
}

export default function OnlineOrdersPage() {
  const [statusFilter, setStatusFilter] = useState<OnlineOrderStatus | 'all' | 'follow_up'>('all')
  const [showNewLead, setShowNewLead] = useState(false)
  const [search, setSearch] = useState('')

  const { data: orders = [], isLoading, refetch, isRefetching } = useOnlineOrders(
    statusFilter === 'all' ? undefined : statusFilter === 'follow_up' ? 'lead' : statusFilter
  )
  const endOfToday = new Date(); endOfToday.setHours(23, 59, 59, 999)
  const isDue = (o: { status: string; next_follow_up_at?: string | null }) => o.status === 'lead' && !!o.next_follow_up_at && new Date(o.next_follow_up_at) <= endOfToday
  const softDelete = useSoftDeleteOnlineOrder()
  const [deletingId, setDeletingId] = useState<string | null>(null)

  function handleDelete() {
    if (!deletingId) return
    softDelete.mutate(deletingId, {
      onSuccess: () => toast.success('Order deleted'),
      onError: (e) => toast.error(e.message),
      onSettled: () => setDeletingId(null),
    })
  }

  const filtered = orders.filter(o => statusFilter !== 'follow_up' || isDue(o)).filter(o =>
    !search ||
    o.order_number.toLowerCase().includes(search.toLowerCase()) ||
    o.customer_name.toLowerCase().includes(search.toLowerCase()) ||
    o.customer_phone.includes(search)
  )

  const pendingCount = orders.filter(o => o.status === 'pending').length

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <ShoppingBag className="w-6 h-6" />
            Online Orders
            {pendingCount > 0 && (
              <Badge className="bg-red-500 text-white ml-1">{pendingCount} new</Badge>
            )}
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">Orders and leads from the shop, the store phone, walk-ins and Facebook</p>
        </div>
        <div className="flex items-center gap-2">
        <Button size="sm" onClick={() => setShowNewLead(true)}>
          <UserPlus className="w-4 h-4 mr-1" /> New lead
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => refetch()}
          disabled={isRefetching}
        >
          <RefreshCw className={`w-4 h-4 mr-1 ${isRefetching ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
        </div>
      </div>
      <NewLeadDialog open={showNewLead} onOpenChange={setShowNewLead} />

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <Input
                placeholder="Search by order number, name, phone..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>
            <Select value={statusFilter} onValueChange={v => setStatusFilter(v as any)}>
              <SelectTrigger className="w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                <SelectItem value="follow_up">Leads to follow up today</SelectItem>
                {(Object.keys(STATUS_LABELS) as OnlineOrderStatus[]).map(s => (
                  <SelectItem key={s} value={s}>{STATUS_LABELS[s]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="flex items-center justify-center py-16 text-slate-400 text-sm">
              Loading orders...
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-slate-400 gap-2">
              <ShoppingBag className="w-10 h-10 opacity-30" />
              <p className="text-sm">No orders found</p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Order</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead>Fulfillment</TableHead>
                  <TableHead>Payment</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map(order => (
                  <TableRow
                    key={order.id}
                    className={order.status === 'pending' ? 'bg-yellow-50 hover:bg-yellow-100' : ''}
                  >
                    <TableCell>
                      <Link
                        href={`/orders/online/${order.id}`}
                        className="font-mono font-bold text-blue-600 hover:underline text-sm"
                      >
                        {order.order_number}
                      </Link>
                      {(order.special_lines?.length ?? 0) > 0 && (
                        <span className="block mt-0.5 w-fit rounded-full bg-blue-100 text-blue-800 border border-blue-200 px-2 py-0.5 text-[10px] font-semibold">
                          {order.special_lines!.length} special request{order.special_lines!.length > 1 ? 's' : ''}
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <div>
                        <p className="font-medium text-sm">{order.customer_name}</p>
                        <p className="text-xs text-slate-400">{order.customer_phone}</p>
                        {order.source && order.source !== 'website' && (
                          <span className="text-[10px] text-slate-500">via {LEAD_SOURCE_LABELS[order.source as LeadSource] ?? order.source}</span>
                        )}
                        {isDue(order) && (
                          <span className="ml-1 inline-flex items-center gap-0.5 rounded-full bg-amber-100 text-amber-800 px-1.5 text-[10px] font-semibold"><BellRing className="w-2.5 h-2.5" /> follow up</span>
                        )}
                      </div>
                    </TableCell>
                    {order.status === 'lead' ? (
                      // Nothing chosen yet: the lead only left a name and number.
                      <TableCell colSpan={2} className="text-xs text-slate-400 italic">
                        {order.lead_notes ? <span className="not-italic text-slate-600 line-clamp-2">{order.lead_notes}</span> : 'No list yet — call to follow up'}
                      </TableCell>
                    ) : (
                    <>
                    <TableCell>
                      <span className="text-sm capitalize">{order.fulfillment}</span>
                      {order.distance_km && (
                        <span className="text-xs text-slate-400 ml-1">({order.distance_km} km)</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="space-y-0.5">
                        <p className="text-xs capitalize">
                          {order.payment_method ? order.payment_method.replace('_', ' ') : <span className="text-slate-400 italic normal-case">Not selected yet</span>}
                          {order.payment_method === 'qr' && order.payment_qr_label && ` (${order.payment_qr_label})`}
                        </p>
                        <Badge
                          variant="outline"
                          className={`text-xs ${PAYMENT_STATUS_COLORS[order.payment_status]}`}
                        >
                          {order.payment_status}
                        </Badge>
                      </div>
                    </TableCell>
                    </>
                    )}
                    <TableCell className="text-right font-semibold text-sm">
                      {order.status === 'lead' ? <span className="text-slate-300">—</span> : formatPrice(order.total_amount)}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={`text-xs ${STATUS_COLORS[order.status]}`}
                      >
                        {STATUS_LABELS[order.status]}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-slate-400">
                      {formatDate(order.created_at)}
                    </TableCell>
                    <TableCell>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 w-7 p-0 text-slate-400 hover:text-red-600"
                        onClick={() => setDeletingId(order.id)}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={!!deletingId} onOpenChange={(open) => !open && setDeletingId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this order?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes it from the list, but the order stays in the database and can be restored from its detail page.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-red-600 hover:bg-red-700">
              {softDelete.isPending ? 'Deleting...' : 'Delete'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
