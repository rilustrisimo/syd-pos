'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { NumericInput } from '@/components/ui/numeric-input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Label } from '@/components/ui/label'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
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
import { Textarea } from '@/components/ui/textarea'
import { Switch } from '@/components/ui/switch'
import { User, Building, Bell, Lock, Loader2, Percent, Plus, Trash2, Pencil, Check, X, Phone, QrCode, Landmark, EyeOff } from 'lucide-react'
import { toast } from 'sonner'
import { StorePhoneCard } from '@/components/leads/store-phone-card'
import { useDiscountRules, useCreateDiscountRule, useUpdateDiscountRule, useDeleteDiscountRule } from '@/hooks/useDiscountRules'
import type { DiscountRule } from '@/lib/supabase/queries/discount-rules'
import { useStoreContactInfo, useUpdateStoreContactInfo, useHidePrices, useUpdateHidePrices } from '@/hooks/useShopSettings'
import { useShopQrCodes, useCreateShopQrCode, useUpdateShopQrCode, useDeleteShopQrCode } from '@/hooks/useShopQrCodes'
import type { ShopQrCode } from '@/lib/supabase/queries/shop-qr-codes'
import { useShopBankAccounts, useCreateShopBankAccount, useUpdateShopBankAccount, useDeleteShopBankAccount } from '@/hooks/useShopBankAccounts'
import type { ShopBankAccount } from '@/lib/supabase/queries/shop-bank-accounts'
import { uploadShopQrImage, deleteShopQrImage, validateQrImageType, compressQrImageToLimit } from '@/lib/supabase/storage/shop-qr-images'

function StoreContactCard() {
  const { data: info, isLoading } = useStoreContactInfo()
  const updateInfo = useUpdateStoreContactInfo()

  const [address, setAddress] = useState('')
  const [phone, setPhone] = useState('')

  // Populate the form once the settings load — a plain effect, not a
  // controlled-by-query field, since the admin needs to be able to edit
  // freely without every keystroke racing the query cache.
  useEffect(() => {
    if (info) {
      setAddress(info.store_address)
      setPhone(info.store_phone)
    }
  }, [info])

  const handleSave = async () => {
    if (!info?.id) {
      toast.error('Store settings not loaded yet')
      return
    }
    try {
      await updateInfo.mutateAsync({ id: info.id, store_address: address, store_phone: phone })
      toast.success('Store contact info updated')
    } catch (e: any) {
      toast.error(e.message || 'Failed to update store contact info')
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <Phone className="h-5 w-5" />
          <div>
            <CardTitle>Store Contact & Address</CardTitle>
            <CardDescription className="mt-1">
              Printed on the delivery slip, pickup slip, and other internal documents — and shared
              live with the online shop (syd-shop), so it only needs to be set in one place.
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <>
            <div className="space-y-1.5">
              <Label>Store Address</Label>
              <Textarea
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                rows={2}
                placeholder="e.g. Sitio Landing, Talakag, Bukidnon"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Contact Number</Label>
              <Input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="e.g. 09458013640"
              />
              <p className="text-xs text-muted-foreground">
                A single number — this replaces the two numbers previously printed side by side.
              </p>
            </div>
            <Button onClick={handleSave} disabled={updateInfo.isPending}>
              {updateInfo.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
              Save
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  )
}

function RequestQuoteModeCard() {
  const { data: setting, isLoading } = useHidePrices()
  const updateHidePrices = useUpdateHidePrices()

  const handleToggle = async (checked: boolean) => {
    if (!setting?.id) {
      toast.error('Shop settings not loaded yet')
      return
    }
    try {
      await updateHidePrices.mutateAsync({ id: setting.id, hide_prices: checked })
      toast.success(checked ? 'Prices are now hidden on the online shop' : 'Prices are now shown on the online shop')
    } catch (e: any) {
      toast.error(e.message || 'Failed to update setting')
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <EyeOff className="h-5 w-5" />
          <div>
            <CardTitle>Request a Quote Mode</CardTitle>
            <CardDescription className="mt-1">
              Hides every price and total on the online shop (syd-shop) — customers submit a request
              with quantities only, and staff call back with pricing. Out-of-stock items show the
              same as in-stock items while this is on. Takes effect immediately, no redeploy needed.
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="flex items-center justify-center py-4">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <div className="flex items-center gap-3">
            <Switch
              checked={setting?.hide_prices ?? false}
              onCheckedChange={handleToggle}
              disabled={updateHidePrices.isPending}
            />
            <span className="text-sm font-medium">
              {setting?.hide_prices ? 'Prices are hidden' : 'Prices are shown'}
            </span>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function DiscountRulesCard() {
  const { data: rules = [], isLoading } = useDiscountRules()
  const createRule = useCreateDiscountRule()
  const updateRule = useUpdateDiscountRule()
  const deleteRule = useDeleteDiscountRule()

  const [editingId, setEditingId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [showAddForm, setShowAddForm] = useState(false)

  const blankForm = { name: '', markup_min: '', markup_max: '', discount_percentage: '', sort_order: '' }
  const [form, setForm] = useState(blankForm)
  const [editForm, setEditForm] = useState<Record<string, string>>({})

  const handleAdd = async () => {
    if (!form.name || form.markup_min === '' || form.discount_percentage === '') {
      toast.error('Name, minimum markup, and discount % are required')
      return
    }
    try {
      await createRule.mutateAsync({
        name: form.name,
        markup_min: parseFloat(form.markup_min),
        markup_max: form.markup_max !== '' ? parseFloat(form.markup_max) : null,
        discount_percentage: parseFloat(form.discount_percentage),
        sort_order: form.sort_order !== '' ? parseInt(form.sort_order) : 0,
      })
      toast.success('Discount rule added')
      setForm(blankForm)
      setShowAddForm(false)
    } catch (e: any) {
      toast.error(e.message || 'Failed to add rule')
    }
  }

  const handleEditSave = async (id: string) => {
    try {
      await updateRule.mutateAsync({
        id,
        updates: {
          name: editForm.name,
          markup_min: parseFloat(editForm.markup_min),
          markup_max: editForm.markup_max !== '' ? parseFloat(editForm.markup_max) : null,
          discount_percentage: parseFloat(editForm.discount_percentage),
          sort_order: editForm.sort_order !== '' ? parseInt(editForm.sort_order) : 0,
        },
      })
      toast.success('Rule updated')
      setEditingId(null)
    } catch (e: any) {
      toast.error(e.message || 'Failed to update rule')
    }
  }

  const handleDelete = async () => {
    if (!deletingId) return
    try {
      await deleteRule.mutateAsync(deletingId)
      toast.success('Rule deleted')
    } catch (e: any) {
      toast.error(e.message || 'Failed to delete rule')
    } finally {
      setDeletingId(null)
    }
  }

  const startEdit = (rule: DiscountRule) => {
    setEditingId(rule.id)
    setEditForm({
      name: rule.name,
      markup_min: String(rule.markup_min),
      markup_max: rule.markup_max !== null ? String(rule.markup_max) : '',
      discount_percentage: String(rule.discount_percentage),
      sort_order: String(rule.sort_order),
    })
  }

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Percent className="h-5 w-5" />
              <div>
                <CardTitle>Standard Discount Rules</CardTitle>
                <CardDescription className="mt-1">
                  Define automatic discounts applied per item based on product markup range.
                  Used when staff selects "Standard" discount at checkout.
                </CardDescription>
              </div>
            </div>
            <Button size="sm" onClick={() => setShowAddForm((v) => !v)}>
              <Plus className="mr-2 h-4 w-4" />
              Add Rule
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {showAddForm && (
            <div className="border rounded-lg p-4 bg-muted/30 space-y-3">
              <p className="text-sm font-medium">New Rule</p>
              <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
                <div className="col-span-2 md:col-span-1 space-y-1">
                  <Label className="text-xs">Name</Label>
                  <Input placeholder="e.g. Low Markup" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Markup Min (%)</Label>
                  <NumericInput min="0" placeholder="0" value={form.markup_min} onChange={(e) => setForm({ ...form, markup_min: e.target.value })} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Markup Max (% or blank = ∞)</Label>
                  <NumericInput min="0" placeholder="∞" value={form.markup_max} onChange={(e) => setForm({ ...form, markup_max: e.target.value })} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Discount (%)</Label>
                  <NumericInput min="0" max="100" step="0.01" placeholder="e.g. 2" value={form.discount_percentage} onChange={(e) => setForm({ ...form, discount_percentage: e.target.value })} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Sort Order</Label>
                  <NumericInput min="0" placeholder="0" value={form.sort_order} onChange={(e) => setForm({ ...form, sort_order: e.target.value })} />
                </div>
              </div>
              <div className="flex gap-2 justify-end">
                <Button variant="outline" size="sm" onClick={() => { setShowAddForm(false); setForm(blankForm) }}>Cancel</Button>
                <Button size="sm" onClick={handleAdd} disabled={createRule.isPending}>
                  {createRule.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save Rule'}
                </Button>
              </div>
            </div>
          )}

          {isLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : rules.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">No discount rules yet. Add one above.</p>
          ) : (
            <div className="border rounded-lg">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead className="text-right">Markup Min</TableHead>
                    <TableHead className="text-right">Markup Max</TableHead>
                    <TableHead className="text-right">Discount %</TableHead>
                    <TableHead className="text-right">Sort</TableHead>
                    <TableHead className="w-[100px]"></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rules.map((rule) =>
                    editingId === rule.id ? (
                      <TableRow key={rule.id}>
                        <TableCell><Input value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} className="h-8" /></TableCell>
                        <TableCell><NumericInput value={editForm.markup_min} onChange={(e) => setEditForm({ ...editForm, markup_min: e.target.value })} className="h-8 w-20 ml-auto" /></TableCell>
                        <TableCell><NumericInput value={editForm.markup_max} placeholder="∞" onChange={(e) => setEditForm({ ...editForm, markup_max: e.target.value })} className="h-8 w-20 ml-auto" /></TableCell>
                        <TableCell><NumericInput value={editForm.discount_percentage} onChange={(e) => setEditForm({ ...editForm, discount_percentage: e.target.value })} className="h-8 w-20 ml-auto" /></TableCell>
                        <TableCell><NumericInput value={editForm.sort_order} onChange={(e) => setEditForm({ ...editForm, sort_order: e.target.value })} className="h-8 w-16 ml-auto" /></TableCell>
                        <TableCell>
                          <div className="flex gap-1 justify-end">
                            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => handleEditSave(rule.id)} disabled={updateRule.isPending}>
                              <Check className="h-4 w-4 text-green-600" />
                            </Button>
                            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setEditingId(null)}>
                              <X className="h-4 w-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ) : (
                      <TableRow key={rule.id}>
                        <TableCell className="font-medium">{rule.name}</TableCell>
                        <TableCell className="text-right font-mono">{rule.markup_min}%</TableCell>
                        <TableCell className="text-right font-mono">{rule.markup_max !== null ? `${rule.markup_max}%` : '∞'}</TableCell>
                        <TableCell className="text-right font-mono text-green-700 font-semibold">{rule.discount_percentage}%</TableCell>
                        <TableCell className="text-right text-muted-foreground">{rule.sort_order}</TableCell>
                        <TableCell>
                          <div className="flex gap-1 justify-end">
                            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => startEdit(rule)}>
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setDeletingId(rule.id)}>
                              <Trash2 className="h-3.5 w-3.5 text-destructive" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  )}
                </TableBody>
              </Table>
            </div>
          )}

          <p className="text-xs text-muted-foreground">
            Rules are matched top-to-bottom by sort order. The first matching rule applies. Markup Max blank = no upper limit.
          </p>
        </CardContent>
      </Card>

      <AlertDialog open={!!deletingId} onOpenChange={(open) => !open && setDeletingId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete discount rule?</AlertDialogTitle>
            <AlertDialogDescription>
              This rule will no longer be applied to standard discounts at checkout.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              {deleteRule.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Delete'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

function PaymentQrCodesCard() {
  const { data: qrCodes = [], isLoading } = useShopQrCodes()
  const createQrCode = useCreateShopQrCode()
  const updateQrCode = useUpdateShopQrCode()
  const deleteQrCode = useDeleteShopQrCode()

  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [showAddForm, setShowAddForm] = useState(false)
  const [newLabel, setNewLabel] = useState('')
  const [newFile, setNewFile] = useState<File | null>(null)
  const [uploading, setUploading] = useState(false)

  const [editingId, setEditingId] = useState<string | null>(null)
  const [editLabel, setEditLabel] = useState('')

  const [logoUploadTargetId, setLogoUploadTargetId] = useState<string | null>(null)
  const [uploadingLogoId, setUploadingLogoId] = useState<string | null>(null)
  const logoInputRef = useRef<HTMLInputElement>(null)

  const handleLogoFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    const targetId = logoUploadTargetId
    e.target.value = ''
    if (!file || !targetId) return

    const typeError = validateQrImageType(file)
    if (typeError) {
      toast.error(typeError)
      return
    }
    setUploadingLogoId(targetId)
    try {
      // Logos are small brand marks, not the QR itself — a tighter cap
      // keeps them crisp without the 5MB bucket ceiling being necessary.
      const compressed = await compressQrImageToLimit(file, 500 * 1024)
      const logoUrl = await uploadShopQrImage(compressed)
      await updateQrCode.mutateAsync({ id: targetId, updates: { logo_url: logoUrl } })
      toast.success('Logo updated')
    } catch (e: any) {
      toast.error(e.message || 'Failed to upload logo')
    } finally {
      setUploadingLogoId(null)
    }
  }

  const handleAdd = async () => {
    if (!newLabel || !newFile) {
      toast.error('Label and QR image are required')
      return
    }
    const typeError = validateQrImageType(newFile)
    if (typeError) {
      toast.error(typeError)
      return
    }
    setUploading(true)
    try {
      const compressed = await compressQrImageToLimit(newFile)
      const imageUrl = await uploadShopQrImage(compressed)
      await createQrCode.mutateAsync({
        label: newLabel,
        image_url: imageUrl,
        sort_order: qrCodes.length,
      })
      toast.success('QR code added')
      setNewLabel('')
      setNewFile(null)
      setShowAddForm(false)
    } catch (e: any) {
      toast.error(e.message || 'Failed to add QR code')
    } finally {
      setUploading(false)
    }
  }

  const handleEditSave = async (qr: ShopQrCode) => {
    if (!editLabel) {
      toast.error('Label is required')
      return
    }
    try {
      await updateQrCode.mutateAsync({ id: qr.id, updates: { label: editLabel } })
      toast.success('QR code updated')
      setEditingId(null)
    } catch (e: any) {
      toast.error(e.message || 'Failed to update QR code')
    }
  }

  const handleToggleActive = async (qr: ShopQrCode) => {
    try {
      await updateQrCode.mutateAsync({ id: qr.id, updates: { is_active: !qr.is_active } })
    } catch (e: any) {
      toast.error(e.message || 'Failed to update QR code')
    }
  }

  const handleDelete = async () => {
    if (!deletingId) return
    const qr = qrCodes.find((q) => q.id === deletingId)
    try {
      await deleteQrCode.mutateAsync(deletingId)
      if (qr) await deleteShopQrImage(qr.image_url).catch(() => {})
      toast.success('QR code deleted')
    } catch (e: any) {
      toast.error(e.message || 'Failed to delete QR code')
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <QrCode className="h-5 w-5" />
              <div>
                <CardTitle>Payment QR Codes</CardTitle>
                <CardDescription className="mt-1">
                  QR codes shown at checkout on the online shop (e.g. GCash, BDO, BPI, GoTyme).
                  Only active codes are shown to customers.
                </CardDescription>
              </div>
            </div>
            <Button size="sm" onClick={() => setShowAddForm((v) => !v)}>
              <Plus className="mr-2 h-4 w-4" />
              Add QR Code
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {showAddForm && (
            <div className="border rounded-lg p-4 bg-muted/30 space-y-3">
              <p className="text-sm font-medium">New QR Code</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Label</Label>
                  <Input placeholder="e.g. GCash" value={newLabel} onChange={(e) => setNewLabel(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">QR Image</Label>
                  <Input type="file" accept="image/jpeg,image/jpg,image/png,image/webp" onChange={(e) => setNewFile(e.target.files?.[0] || null)} />
                </div>
              </div>
              <div className="flex gap-2 justify-end">
                <Button variant="outline" size="sm" onClick={() => { setShowAddForm(false); setNewLabel(''); setNewFile(null) }}>Cancel</Button>
                <Button size="sm" onClick={handleAdd} disabled={uploading}>
                  {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save QR Code'}
                </Button>
              </div>
            </div>
          )}

          <input
            ref={logoInputRef}
            type="file"
            accept="image/jpeg,image/jpg,image/png,image/webp"
            className="hidden"
            onChange={handleLogoFileSelected}
          />

          {isLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : qrCodes.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">No QR codes yet. Add one above.</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {qrCodes.map((qr) => (
                <div key={qr.id} className="border rounded-lg p-3 space-y-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={qr.image_url} alt={qr.label} className="w-full aspect-square object-contain rounded bg-white border" />
                  {editingId === qr.id ? (
                    <div className="space-y-2">
                      <Input value={editLabel} onChange={(e) => setEditLabel(e.target.value)} className="h-8" />
                      <div className="flex gap-1 justify-end">
                        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => handleEditSave(qr)} disabled={updateQrCode.isPending}>
                          <Check className="h-4 w-4 text-green-600" />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setEditingId(null)}>
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <p className="text-sm font-medium truncate">{qr.label}</p>
                      <div className="flex items-center gap-1.5">
                        {qr.logo_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={qr.logo_url} alt="" className="w-5 h-5 rounded-full object-contain bg-white border flex-shrink-0" />
                        ) : (
                          <div className="w-5 h-5 rounded-full border border-dashed flex-shrink-0" />
                        )}
                        <button
                          type="button"
                          className="text-xs text-muted-foreground hover:text-foreground underline underline-offset-2 disabled:opacity-50"
                          disabled={uploadingLogoId === qr.id}
                          onClick={() => { setLogoUploadTargetId(qr.id); logoInputRef.current?.click() }}
                        >
                          {uploadingLogoId === qr.id ? 'Uploading…' : qr.logo_url ? 'Change logo' : 'Add logo'}
                        </button>
                      </div>
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <Switch checked={qr.is_active} onCheckedChange={() => handleToggleActive(qr)} className="scale-90" />
                          <span className="text-xs text-muted-foreground">{qr.is_active ? 'Active' : 'Hidden'}</span>
                        </div>
                        <div className="flex gap-1">
                          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => { setEditingId(qr.id); setEditLabel(qr.label) }}>
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setDeletingId(qr.id)}>
                            <Trash2 className="h-3.5 w-3.5 text-destructive" />
                          </Button>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={!!deletingId} onOpenChange={(open) => !open && setDeletingId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete QR code?</AlertDialogTitle>
            <AlertDialogDescription>
              This QR code will no longer be shown at checkout on the online shop.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              {deleteQrCode.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Delete'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

function BankAccountsCard() {
  const { data: accounts = [], isLoading } = useShopBankAccounts()
  const createAccount = useCreateShopBankAccount()
  const updateAccount = useUpdateShopBankAccount()
  const deleteAccount = useDeleteShopBankAccount()

  const [editingId, setEditingId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [showAddForm, setShowAddForm] = useState(false)

  const blankForm = { bank_name: '', account_name: '', account_number: '' }
  const [form, setForm] = useState(blankForm)
  const [editForm, setEditForm] = useState<Record<string, string>>({})

  const handleAdd = async () => {
    if (!form.bank_name || !form.account_name || !form.account_number) {
      toast.error('Bank name, account name, and account number are required')
      return
    }
    try {
      await createAccount.mutateAsync({ ...form, sort_order: accounts.length })
      toast.success('Bank account added')
      setForm(blankForm)
      setShowAddForm(false)
    } catch (e: any) {
      toast.error(e.message || 'Failed to add bank account')
    }
  }

  const handleEditSave = async (id: string) => {
    try {
      await updateAccount.mutateAsync({
        id,
        updates: {
          bank_name: editForm.bank_name,
          account_name: editForm.account_name,
          account_number: editForm.account_number,
        },
      })
      toast.success('Bank account updated')
      setEditingId(null)
    } catch (e: any) {
      toast.error(e.message || 'Failed to update bank account')
    }
  }

  const handleToggleActive = async (account: ShopBankAccount) => {
    try {
      await updateAccount.mutateAsync({ id: account.id, updates: { is_active: !account.is_active } })
    } catch (e: any) {
      toast.error(e.message || 'Failed to update bank account')
    }
  }

  const handleDelete = async () => {
    if (!deletingId) return
    try {
      await deleteAccount.mutateAsync(deletingId)
      toast.success('Bank account deleted')
    } catch (e: any) {
      toast.error(e.message || 'Failed to delete bank account')
    } finally {
      setDeletingId(null)
    }
  }

  const startEdit = (account: ShopBankAccount) => {
    setEditingId(account.id)
    setEditForm({
      bank_name: account.bank_name,
      account_name: account.account_name,
      account_number: account.account_number,
    })
  }

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Landmark className="h-5 w-5" />
              <div>
                <CardTitle>Bank Transfer Accounts</CardTitle>
                <CardDescription className="mt-1">
                  Accounts shown at checkout on the online shop for direct bank transfer.
                  Only active accounts are shown to customers.
                </CardDescription>
              </div>
            </div>
            <Button size="sm" onClick={() => setShowAddForm((v) => !v)}>
              <Plus className="mr-2 h-4 w-4" />
              Add Account
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {showAddForm && (
            <div className="border rounded-lg p-4 bg-muted/30 space-y-3">
              <p className="text-sm font-medium">New Bank Account</p>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                <div className="space-y-1">
                  <Label className="text-xs">Bank Name</Label>
                  <Input placeholder="e.g. BDO" value={form.bank_name} onChange={(e) => setForm({ ...form, bank_name: e.target.value })} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Account Name</Label>
                  <Input placeholder="e.g. Juan Dela Cruz" value={form.account_name} onChange={(e) => setForm({ ...form, account_name: e.target.value })} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Account Number</Label>
                  <Input placeholder="e.g. 006120301223" value={form.account_number} onChange={(e) => setForm({ ...form, account_number: e.target.value })} />
                </div>
              </div>
              <div className="flex gap-2 justify-end">
                <Button variant="outline" size="sm" onClick={() => { setShowAddForm(false); setForm(blankForm) }}>Cancel</Button>
                <Button size="sm" onClick={handleAdd} disabled={createAccount.isPending}>
                  {createAccount.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save Account'}
                </Button>
              </div>
            </div>
          )}

          {isLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : accounts.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">No bank accounts yet. Add one above.</p>
          ) : (
            <div className="border rounded-lg">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Bank</TableHead>
                    <TableHead>Account Name</TableHead>
                    <TableHead>Account Number</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="w-[100px]"></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {accounts.map((account) =>
                    editingId === account.id ? (
                      <TableRow key={account.id}>
                        <TableCell><Input value={editForm.bank_name} onChange={(e) => setEditForm({ ...editForm, bank_name: e.target.value })} className="h-8" /></TableCell>
                        <TableCell><Input value={editForm.account_name} onChange={(e) => setEditForm({ ...editForm, account_name: e.target.value })} className="h-8" /></TableCell>
                        <TableCell><Input value={editForm.account_number} onChange={(e) => setEditForm({ ...editForm, account_number: e.target.value })} className="h-8" /></TableCell>
                        <TableCell className="text-muted-foreground text-xs">{account.is_active ? 'Active' : 'Hidden'}</TableCell>
                        <TableCell>
                          <div className="flex gap-1 justify-end">
                            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => handleEditSave(account.id)} disabled={updateAccount.isPending}>
                              <Check className="h-4 w-4 text-green-600" />
                            </Button>
                            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setEditingId(null)}>
                              <X className="h-4 w-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ) : (
                      <TableRow key={account.id}>
                        <TableCell className="font-medium">{account.bank_name}</TableCell>
                        <TableCell>{account.account_name}</TableCell>
                        <TableCell className="font-mono">{account.account_number}</TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1.5">
                            <Switch checked={account.is_active} onCheckedChange={() => handleToggleActive(account)} className="scale-90" />
                            <span className="text-xs text-muted-foreground">{account.is_active ? 'Active' : 'Hidden'}</span>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex gap-1 justify-end">
                            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => startEdit(account)}>
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setDeletingId(account.id)}>
                              <Trash2 className="h-3.5 w-3.5 text-destructive" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  )}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={!!deletingId} onOpenChange={(open) => !open && setDeletingId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete bank account?</AlertDialogTitle>
            <AlertDialogDescription>
              This account will no longer be shown at checkout on the online shop.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              {deleteAccount.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Delete'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

export default function SettingsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Settings</h1>
        <p className="text-muted-foreground">Manage your account and application settings</p>
      </div>

      {/* Discount Rules — full width */}
      <DiscountRulesCard />

      {/* Store Contact & Address — full width */}
      <StoreContactCard />

      {/* Store phone (MacroDroid): calls/texts → leads, texts from the store number */}
      <StorePhoneCard />

      {/* Request a Quote Mode — full width */}
      <RequestQuoteModeCard />

      {/* Payment QR Codes — full width */}
      <PaymentQrCodesCard />

      {/* Bank Transfer Accounts — full width */}
      <BankAccountsCard />

      <div className="grid gap-6 md:grid-cols-2">

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <User className="h-5 w-5" />
              <CardTitle>Profile Settings</CardTitle>
            </div>
            <CardDescription>
              Manage your profile information and preferences
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" className="w-full">
              Edit Profile
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Lock className="h-5 w-5" />
              <CardTitle>Security</CardTitle>
            </div>
            <CardDescription>
              Update your password and security settings
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" className="w-full">
              Change Password
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Building className="h-5 w-5" />
              <CardTitle>Branch Settings</CardTitle>
            </div>
            <CardDescription>
              Configure your branch information
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" className="w-full" disabled>
              Manage Branch
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Bell className="h-5 w-5" />
              <CardTitle>Notifications</CardTitle>
            </div>
            <CardDescription>
              Configure notification preferences
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" className="w-full" disabled>
              Configure Notifications
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
