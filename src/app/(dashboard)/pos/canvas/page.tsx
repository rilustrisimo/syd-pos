'use client'

import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { useCanvasStore } from '@/lib/stores/canvasStore'
import { usePOSStore } from '@/lib/stores/posStore'
import { useAuthStore } from '@/lib/stores/auth'
import { usePOSProductSearch } from '@/hooks/useTransactions'
import { useAllActiveCustomers, useCreateCustomer } from '@/hooks/useCustomers'
import { useBranches } from '@/hooks/useInventory'
import { useDiscountRules } from '@/hooks/useDiscountRules'
import { useCanvases, useCreateCanvas, useDeleteCanvas } from '@/hooks/useCanvases'
import { useProductSellingUnits } from '@/hooks/useProductSellingUnits'
import { getProductSellingUnits } from '@/lib/supabase/queries/product-selling-units'
import { getStandardDiscountForMarkup } from '@/lib/supabase/queries/discount-rules'
import { getTodayPH, createTimestampPH } from '@/lib/utils/datetime'
import { printElement } from '@/lib/utils/print'
import { CanvasTemplate } from '@/components/print/canvas-template'
import { SendQuoteButton, shopUrl } from '@/components/leads/send-quote-button'
import type { CanvasTemplateData } from '@/components/print/canvas-template'
import { toast } from 'sonner'
import {
  Search,
  ShoppingCart,
  User,
  Trash2,
  Plus,
  Minus,
  X,
  Loader2,
  ClipboardList,
  Save,
  Tag,
  UserPlus,
  ChevronRight,
  FileText,
  Eye,
  Printer,
  AlertTriangle,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'
import {
  Sheet,
  SheetContent,
  SheetTitle,
} from '@/components/ui/sheet'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-PH', {
    style: 'currency',
    currency: 'PHP',
    minimumFractionDigits: 2,
  }).format(amount)
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-PH', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

const WALK_IN_CUSTOMER = {
  id: '446961e1-fcce-40bb-9f5a-3ea10cf976ea',
  name: 'Walk-in Customer',
  phone: null,
  customer_type: 'cash' as const,
  credit_limit: 0,
  outstanding_balance: 0,
}

export default function CanvasPage() {
  const router = useRouter()
  const { user } = useAuthStore()

  // ── Canvas store ─────────────────────────────────────────────────────────
  const {
    items,
    customer,
    branchId,
    deliveryFee,
    otherFees,
    otherFeesNotes,
    discountAmount,
    discountPercentage,
    discountType,
    notes,
    title,
    addItem,
    updateItemQuantity,
    updateItemDiscount,
    removeItem,
    clearCanvas,
    setCustomer,
    setBranchId,
    setDeliveryFee,
    setOtherFees,
    setOtherFeesNotes,
    setDiscountType,
    setDiscountAmount,
    setDiscountPercentage,
    setNotes,
    setTitle,
    resetAll,
    getSubtotal,
    getTotalDiscount,
    getTotal,
    getItemCount,
  } = useCanvasStore()

  // For "Convert to Sale" — load into POS store
  const posStore = usePOSStore()

  // ── Local UI state ────────────────────────────────────────────────────────
  const [productSearch, setProductSearch] = useState('')
  const [customerSearch, setCustomerSearch] = useState('')
  const [isCustomerOpen, setIsCustomerOpen] = useState(false)
  const [isSaveOpen, setIsSaveOpen] = useState(false)
  const [isCartOpen, setIsCartOpen] = useState(false)
  const [isNewCustomerOpen, setIsNewCustomerOpen] = useState(false)
  const [newCustomerName, setNewCustomerName] = useState('')
  const [newCustomerPhone, setNewCustomerPhone] = useState('')
  const [newCustomerType, setNewCustomerType] = useState<'cash' | 'credit'>('cash')
  const [canvasDate, setCanvasDate] = useState('')
  const [isMounted, setIsMounted] = useState(false)
  const [discountInput, setDiscountInput] = useState('')
  const [isUnitSelectorOpen, setIsUnitSelectorOpen] = useState(false)
  const [selectedProduct, setSelectedProduct] = useState<any>(null)
  const [selectedUnitId, setSelectedUnitId] = useState<string>('')
  const [listPage, setListPage] = useState(1)
  const [viewCanvas, setViewCanvas] = useState<any>(null)
  const [convertCanvas, setConvertCanvas] = useState<any>(null)

  // Local string state for fee inputs — allows intermediate typing like "1." or "150.5"
  const [deliveryFeeStr, setDeliveryFeeStr] = useState('')
  const [otherFeesStr, setOtherFeesStr] = useState('')

  // Ref for the print template rendered inside the view dialog
  const canvasTemplateRef = useRef<HTMLDivElement>(null)

  // Absolute logo URL — needed so the blank print window can resolve the image
  const logoUrl = typeof window !== 'undefined' ? `${window.location.origin}/syd-logo.svg` : undefined

  // ── Queries ───────────────────────────────────────────────────────────────
  const { data: branches } = useBranches()
  const { data: discountRules = [] } = useDiscountRules()
  const { data: allCustomers = [] } = useAllActiveCustomers()
  const { data: searchedProducts, isLoading: isSearchingProducts } = usePOSProductSearch(
    productSearch,
    branchId || ''
  )
  const { data: canvasesPage, isLoading: isLoadingCanvases } = useCanvases(listPage, 10)
  const createCanvas = useCreateCanvas()
  const deleteCanvas = useDeleteCanvas()
  const createCustomer = useCreateCustomer()

  // Selling units for selected product (for multi-unit dialog)
  const { data: sellingUnits = [], isLoading: isLoadingUnits } = useProductSellingUnits(selectedProduct?.id)

  // Auto-select primary unit when selling units are loaded
  useEffect(() => {
    if (sellingUnits.length > 0 && !selectedUnitId && selectedProduct) {
      const primaryUnit = sellingUnits.find((su: any) => su.is_primary && su.is_active)
      if (primaryUnit) {
        setSelectedUnitId(primaryUnit.uom_id)
      } else {
        const hasProductPrimaryOption =
          selectedProduct.selling_uom_id &&
          !sellingUnits.some((su: any) => su.uom_id === selectedProduct.selling_uom_id && su.is_active)
        if (hasProductPrimaryOption) {
          setSelectedUnitId(selectedProduct.selling_uom_id)
        } else {
          const firstActive = sellingUnits.find((su: any) => su.is_active)
          if (firstActive) setSelectedUnitId(firstActive.uom_id)
        }
      }
    }
  }, [sellingUnits, selectedUnitId, selectedProduct])

  // ── Init ──────────────────────────────────────────────────────────────────
  useEffect(() => {
    setIsMounted(true)
    setCanvasDate(getTodayPH())
  }, [])

  useEffect(() => {
    const branchesList = (branches as any[]) || []
    if (branchesList.length > 0 && !branchId) {
      setBranchId(branchesList[0].id)
    }
  }, [branches, branchId, setBranchId])

  useEffect(() => {
    if (!customer) setCustomer(WALK_IN_CUSTOMER)
  }, [customer, setCustomer])

  // Sync fee string inputs when the store value changes externally (e.g., after save/reset)
  useEffect(() => {
    setDeliveryFeeStr(deliveryFee > 0 ? String(deliveryFee) : '')
  }, [deliveryFee])

  useEffect(() => {
    setOtherFeesStr(otherFees > 0 ? String(otherFees) : '')
  }, [otherFees])

  // ── Computed ──────────────────────────────────────────────────────────────
  const subtotal = getSubtotal()
  const totalDiscount = getTotalDiscount()
  const total = getTotal()

  const filteredCustomers = useMemo(() => {
    if (!customerSearch.trim()) return allCustomers
    const q = customerSearch.toLowerCase()
    return allCustomers.filter(
      (c) => c.name.toLowerCase().includes(q) || (c.phone && c.phone.includes(q))
    )
  }, [allCustomers, customerSearch])

  const currentBranch = useMemo(() => {
    const list = (branches as any[]) || []
    return list.find((b: any) => b.id === branchId) || null
  }, [branches, branchId])

  // ── Helpers ───────────────────────────────────────────────────────────────
  const getItemMarkup = useCallback(
    (item: { cogs_per_unit: number; unit_price: number; markup_percentage: number }) =>
      item.cogs_per_unit > 0
        ? (item.unit_price / item.cogs_per_unit - 1) * 100
        : (item.markup_percentage ?? 0),
    []
  )

  // ── Handlers: products ────────────────────────────────────────────────────
  const handleAddProduct = useCallback(
    async (product: any) => {
      try {
        const units = await getProductSellingUnits(product.id)
        const activeUnits = units.filter((u) => u.is_active)

        // Show unit selector when there are multiple options OR when the single
        // active unit differs from the product's primary selling UOM (both are valid).
        const hasMultipleOptions =
          activeUnits.length > 1 ||
          (activeUnits.length === 1 && activeUnits[0].uom_id !== product.selling_uom_id)

        if (!hasMultipleOptions) {
          const unit = activeUnits[0]
          if (!unit) {
            addItem({
              product_id: product.id,
              product_code: product.code,
              product_name: product.name,
              variant_id: null,
              variant_name: null,
              quantity: 1,
              uom_id: product.selling_uom_id || product.uom_id,
              uom_name:
                product.selling_uom_abbreviation || product.uom_abbreviation || product.uom_name,
              unit_price: product.unit_price,
              cogs_per_unit: product.cogs,
              markup_percentage: product.markup_percentage ?? 0,
              discount_amount: 0,
              available_stock: product.available_stock ?? 0,
            })
          } else {
            const unitIsStaleBaseEntry =
              unit.uom_id === product.uom_id &&
              product.selling_uom_id &&
              product.selling_uom_id !== product.uom_id
            const cogsCost = unitIsStaleBaseEntry
              ? product.cogs
              : unit.uom_id !== product.uom_id && unit.conversion_factor && unit.conversion_factor !== 1
                ? product.cogs / unit.conversion_factor
                : product.cogs
            addItem({
              product_id: product.id,
              product_code: product.code,
              product_name: product.name,
              variant_id: null,
              variant_name: null,
              quantity: 1,
              uom_id: unitIsStaleBaseEntry ? product.selling_uom_id : unit.uom_id,
              uom_name: unitIsStaleBaseEntry
                ? product.selling_uom_abbreviation || product.selling_uom_name || product.uom_abbreviation || ''
                : unit.uom?.code || unit.uom?.name || product.selling_uom_abbreviation || product.uom_abbreviation || '',
              unit_price: unitIsStaleBaseEntry ? product.unit_price : unit.selling_price,
              cogs_per_unit: cogsCost,
              markup_percentage: unitIsStaleBaseEntry
                ? (product.markup_percentage ?? 0)
                : unit.markup_percentage,
              discount_amount: 0,
              available_stock: product.available_stock ?? 0,
            })
          }
          setProductSearch('')
          toast.success(`Added ${product.name}`)
        } else {
          setSelectedProduct(product)
          setIsUnitSelectorOpen(true)
        }
      } catch {
        addItem({
          product_id: product.id,
          product_code: product.code,
          product_name: product.name,
          variant_id: null,
          variant_name: null,
          quantity: 1,
          uom_id: product.selling_uom_id || product.uom_id,
          uom_name: product.selling_uom_abbreviation || product.uom_abbreviation || '',
          unit_price: product.unit_price,
          cogs_per_unit: product.cogs,
          markup_percentage: product.markup_percentage ?? 0,
          discount_amount: 0,
          available_stock: product.available_stock ?? 0,
        })
        setProductSearch('')
        toast.success(`Added ${product.name}`)
      }
    },
    [addItem]
  )

  const handleAddWithUnit = useCallback(() => {
    if (!selectedProduct || !selectedUnitId) return

    const su = sellingUnits.find((u: any) => u.uom_id === selectedUnitId)

    if (!su) {
      // User picked the product's primary selling unit (not stored in product_selling_units)
      if (selectedUnitId === selectedProduct.selling_uom_id) {
        addItem({
          product_id: selectedProduct.id,
          product_code: selectedProduct.code,
          product_name: selectedProduct.name,
          variant_id: null,
          variant_name: null,
          quantity: 1,
          uom_id: selectedProduct.selling_uom_id || selectedProduct.uom_id,
          uom_name:
            selectedProduct.selling_uom_abbreviation ||
            selectedProduct.uom_abbreviation ||
            selectedProduct.uom_name,
          unit_price: selectedProduct.unit_price,
          cogs_per_unit: selectedProduct.cogs,
          markup_percentage: selectedProduct.markup_percentage ?? 0,
          discount_amount: 0,
          available_stock: selectedProduct.available_stock ?? 0,
        })
        setProductSearch('')
        setIsUnitSelectorOpen(false)
        setSelectedProduct(null)
        setSelectedUnitId('')
        toast.success(`Added ${selectedProduct.name}`)
      } else {
        toast.error('Please select a valid unit')
      }
      return
    }

    // Only divide COGS by conversion_factor when the unit is genuinely larger than
    // the base unit (avoids incorrectly halving COGS when factor = 1 or same UOM).
    const cogsCost =
      su.uom_id !== selectedProduct.uom_id && su.conversion_factor && su.conversion_factor !== 1
        ? selectedProduct.cogs / su.conversion_factor
        : selectedProduct.cogs

    addItem({
      product_id: selectedProduct.id,
      product_code: selectedProduct.code,
      product_name: selectedProduct.name,
      variant_id: null,
      variant_name: null,
      quantity: 1,
      uom_id: su.uom_id,
      uom_name: su.uom?.code || su.uom?.name || '',
      unit_price: su.selling_price,
      cogs_per_unit: cogsCost,
      markup_percentage: su.markup_percentage,
      discount_amount: 0,
      available_stock: selectedProduct.available_stock ?? 0,
    })
    setProductSearch('')
    setIsUnitSelectorOpen(false)
    setSelectedProduct(null)
    setSelectedUnitId('')
    toast.success(`Added ${selectedProduct.name}`)
  }, [selectedProduct, selectedUnitId, sellingUnits, addItem])

  // ── Handlers: discount ────────────────────────────────────────────────────
  const handleDiscountTypeChange = useCallback(
    (type: typeof discountType) => {
      setDiscountAmount(0)
      setDiscountPercentage(0)
      items.forEach((item) => updateItemDiscount(item.id, 0))
      setDiscountInput('')
      setDiscountType(type)

      if (type === 'standard') {
        items.forEach((item) => {
          const markup = getItemMarkup(item)
          const pct = getStandardDiscountForMarkup(discountRules, markup)
          updateItemDiscount(item.id, (item.quantity * item.unit_price * pct) / 100)
        })
      }
      if (type === 'cost') {
        items.forEach((item) => {
          updateItemDiscount(item.id, item.quantity * Math.max(0, item.unit_price - item.cogs_per_unit))
        })
      }
    },
    [discountRules, items, getItemMarkup, setDiscountAmount, setDiscountPercentage, setDiscountType, updateItemDiscount]
  )

  const handleApplyOrderDiscount = useCallback(
    (value: string) => {
      setDiscountInput(value)
      const num = parseFloat(value) || 0
      if (discountType === 'fixed') setDiscountAmount(num)
      if (discountType === 'percentage') setDiscountPercentage(Math.min(100, num))
    },
    [discountType, setDiscountAmount, setDiscountPercentage]
  )

  // ── Handlers: customer ────────────────────────────────────────────────────
  const handleSelectCustomer = useCallback(
    (cust: any) => {
      setCustomer({
        id: cust.id,
        name: cust.name,
        phone: cust.phone,
        customer_type: cust.customer_type,
        credit_limit: cust.credit_limit || 0,
        outstanding_balance: cust.outstanding_balance || 0,
      })
      setIsCustomerOpen(false)
      setCustomerSearch('')
    },
    [setCustomer]
  )

  const handleCreateCustomer = useCallback(async () => {
    if (!newCustomerName.trim()) { toast.error('Customer name is required'); return }
    try {
      const result = await createCustomer.mutateAsync({
        name: newCustomerName.trim(),
        phone: newCustomerPhone.trim() || null,
        customer_type: newCustomerType,
      })
      setCustomer({
        id: (result as any).id,
        name: (result as any).name,
        phone: (result as any).phone,
        customer_type: (result as any).customer_type,
        credit_limit: (result as any).credit_limit || 0,
        outstanding_balance: (result as any).outstanding_balance || 0,
      })
      toast.success(`Customer "${newCustomerName.trim()}" created`)
      setIsNewCustomerOpen(false)
      setIsCustomerOpen(false)
      setNewCustomerName('')
      setNewCustomerPhone('')
      setNewCustomerType('cash')
    } catch (err: any) {
      toast.error(err.message || 'Failed to create customer')
    }
  }, [newCustomerName, newCustomerPhone, newCustomerType, createCustomer, setCustomer])

  // ── Handlers: save canvas ─────────────────────────────────────────────────
  const handleSaveCanvas = async () => {
    if (!branchId) { toast.error('No branch selected'); return }
    if (items.length === 0) { toast.error('Canvas is empty'); return }
    if (!user?.id) { toast.error('Authentication error. Please login again.'); return }

    try {
      await createCanvas.mutateAsync({
        input: {
          branch_id:          branchId,
          customer_id:        customer?.id === WALK_IN_CUSTOMER.id ? null : (customer?.id ?? null),
          title:              title || null,
          notes:              notes || null,
          subtotal,
          discount_amount:    totalDiscount,
          discount_percentage: discountPercentage,
          delivery_fee:       deliveryFee,
          other_fees:         otherFees,
          other_fees_notes:   otherFeesNotes || null,
          total_amount:       total,
          canvas_date:        isMounted ? createTimestampPH(canvasDate) : new Date().toISOString(),
        },
        lines: items.map((item) => ({
          product_id:      item.product_id,
          quantity:        item.quantity,
          uom_id:          item.uom_id,
          unit_price:      item.unit_price,
          cogs_per_unit:   item.cogs_per_unit,
          discount_amount: item.discount_amount,
        })),
        userId: user.id,
      })

      toast.success('Canvas saved!')
      setIsSaveOpen(false)
      resetAll()
      setCanvasDate(getTodayPH())
      setCustomer(WALK_IN_CUSTOMER)
      setDiscountInput('')
      setDeliveryFeeStr('')
      setOtherFeesStr('')
    } catch (err: any) {
      toast.error(err.message || 'Failed to save canvas')
    }
  }

  // ── Handlers: convert to sale ─────────────────────────────────────────────
  const handleConvertToSale = useCallback(
    (canvas: any) => {
      posStore.resetAll()
      if (canvas.customer) {
        posStore.setCustomer({
          id: canvas.customer.id,
          name: canvas.customer.name,
          phone: canvas.customer.phone,
          customer_type: canvas.customer.customer_type || 'cash',
          credit_limit: canvas.customer.credit_limit || 0,
          outstanding_balance: canvas.customer.outstanding_balance || 0,
        })
      }
      if (branchId) posStore.setBranchId(branchId)

      canvas.lines?.forEach((line: any) => {
        posStore.addItem({
          product_id:        line.product_id,
          product_code:      line.product?.code || '',
          product_name:      line.product?.name || line.product_id,
          variant_id:        null,
          variant_name:      null,
          quantity:          line.quantity,
          uom_id:            line.uom_id,
          uom_name:          line.uom?.code || line.uom?.name || 'pc',
          unit_price:        line.unit_price,
          cogs_per_unit:     line.cogs_per_unit,
          markup_percentage: line.cogs_per_unit > 0
            ? ((line.unit_price / line.cogs_per_unit - 1) * 100)
            : 0,
          discount_amount:   line.discount_amount,
          available_stock:   9999,
        })
      })

      if (canvas.delivery_fee > 0) posStore.setDeliveryFee(canvas.delivery_fee)
      if (canvas.other_fees > 0) {
        posStore.setOtherFees(canvas.other_fees)
        if (canvas.other_fees_notes) posStore.setOtherFeesNotes(canvas.other_fees_notes)
      }
      if (canvas.notes) posStore.setNotes(canvas.notes)

      // Restore order-level discount from canvas.
      // canvas.discount_percentage > 0 means a percentage order discount was set.
      // Otherwise, the order-level fixed portion = canvas.discount_amount minus the sum of line discounts.
      if (canvas.discount_percentage > 0) {
        posStore.setDiscountType('percentage')
        posStore.setDiscountPercentage(canvas.discount_percentage)
      } else {
        const lineDiscTotal = (canvas.lines || []).reduce((s: number, l: any) => s + (l.discount_amount || 0), 0)
        const orderFixed = Math.max(0, (canvas.discount_amount || 0) - lineDiscTotal)
        if (orderFixed > 0) {
          posStore.setDiscountType('fixed')
          posStore.setDiscountAmount(orderFixed)
        }
      }

      toast.success('Canvas loaded — complete the sale!')
      router.push('/pos')
    },
    [posStore, branchId, router]
  )

  // ── Handlers: print canvas ────────────────────────────────────────────────
  const handlePrintCanvas = useCallback(() => {
    if (!canvasTemplateRef.current) {
      toast.error('Nothing to print — open the canvas detail first')
      return
    }
    printElement(canvasTemplateRef.current, {
      title: `Price Quotation ${viewCanvas?.canvas_number || ''}`,
      paperSize: 'a4',
    })
  }, [viewCanvas])

  // ── Build CanvasTemplateData from a canvas record ─────────────────────────
  const buildTemplateData = useCallback(
    (canvas: any): CanvasTemplateData => {
      const branchInfo = (canvas.branch as any) || currentBranch as any || {}
      return {
        canvas_number: canvas.canvas_number,
        share_url:     canvas.share_token ? `${shopUrl()}/q/${canvas.share_token}` : null,
        date:          canvas.canvas_date,
        prepared_by:   user?.fullName || user?.email || 'Staff',
        branch: {
          name:    branchInfo?.name    || 'Main Branch',
          address: branchInfo?.address || null,
          phone:   branchInfo?.phone   || null,
        },
        customer: canvas.customer
          ? { name: canvas.customer.name, phone: canvas.customer.phone ?? null }
          : null,
        title:           canvas.title    || null,
        notes:           canvas.notes    || null,
        other_fees_notes: canvas.other_fees_notes || null,
        items: (canvas.lines || []).map((line: any) => ({
          line_number: line.line_number,
          code:        line.product?.code  || '—',
          name:        line.product?.name  || line.product_id,
          quantity:    line.quantity,
          uom:         line.uom?.code || line.uom?.name || 'pc',
          unit_price:  line.unit_price,
          discount:    line.discount_amount || 0,
          line_total:  line.line_total ?? (line.quantity * line.unit_price - (line.discount_amount || 0)),
        })),
        subtotal:        canvas.subtotal        || 0,
        discount_amount: canvas.discount_amount || 0,
        delivery_fee:    canvas.delivery_fee    || 0,
        other_fees:      canvas.other_fees      || 0,
        total_amount:    canvas.total_amount    || 0,
      }
    },
    [user, currentBranch]
  )

  // ── renderCart — a render function, NOT a component ───────────────────────
  // Called as {renderCart()} so React reconciles its output as part of the
  // parent fiber tree. This prevents Select/Popover/Input from losing state
  // or focus on every re-render (which happened when it was `<CartContent />`).
  // Fits any screen: the item list takes the spare height (at least ~3 rows);
  // when even that doesn't fit, the whole cart scrolls, so the totals and
  // Save button are never cut off.
  const renderCart = () => (
    <div className="flex flex-col h-full min-h-0 overflow-y-auto overflow-x-hidden">
      {/* Customer */}
      <div className="p-3 border-b shrink-0">
        <Popover open={isCustomerOpen} onOpenChange={setIsCustomerOpen}>
          <PopoverTrigger asChild>
            <Button variant="outline" className="w-full justify-start gap-2 h-9">
              <User className="h-4 w-4 text-muted-foreground" />
              <span className="truncate text-sm">{customer?.name || 'Walk-in Customer'}</span>
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-72 p-0" align="start">
            <Command shouldFilter={false}>
              <CommandInput
                placeholder="Search customers..."
                value={customerSearch}
                onValueChange={setCustomerSearch}
              />
              <CommandList>
                <CommandEmpty>No customers found</CommandEmpty>
                <CommandGroup>
                  <CommandItem
                    onSelect={() => handleSelectCustomer(WALK_IN_CUSTOMER)}
                    className="cursor-pointer"
                  >
                    <User className="h-4 w-4 mr-2 text-muted-foreground" />
                    <span>Walk-in Customer</span>
                  </CommandItem>
                  {filteredCustomers.slice(0, 30).map((c) => (
                    <CommandItem
                      key={c.id}
                      onSelect={() => handleSelectCustomer(c)}
                      className="cursor-pointer"
                    >
                      <User className="h-4 w-4 mr-2 text-muted-foreground" />
                      <div className="flex flex-col">
                        <span className="text-sm">{c.name}</span>
                        {c.phone && (
                          <span className="text-xs text-muted-foreground">{c.phone}</span>
                        )}
                      </div>
                    </CommandItem>
                  ))}
                </CommandGroup>
                <CommandGroup>
                  <CommandItem
                    onSelect={() => { setIsCustomerOpen(false); setIsNewCustomerOpen(true) }}
                    className="cursor-pointer text-blue-600"
                  >
                    <UserPlus className="h-4 w-4 mr-2" />
                    Add New Customer
                  </CommandItem>
                </CommandGroup>
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
      </div>

      {/* Items — a plain scroll box: Radix ScrollArea's inner table grows to
          its widest row, which pushed totals and buttons out of view. Each
          row wraps instead, so names, prices and totals always show in full. */}
      <div className="flex-1 min-h-[9rem] overflow-y-auto overflow-x-hidden">
        {items.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
            <ClipboardList className="h-10 w-10 mb-2 opacity-30" />
            <p className="text-sm">Canvas is empty</p>
            <p className="text-xs mt-1">Search and add products</p>
          </div>
        ) : (
          <div className="divide-y">
            {items.map((item) => (
              <div key={item.id} className="p-3 space-y-1.5">
                <div className="flex items-start gap-2">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium leading-snug break-words">{item.product_name}</p>
                    <p className="text-xs text-muted-foreground break-words">
                      {formatCurrency(item.unit_price)} / {item.uom_name}
                    </p>
                    {item.discount_amount > 0 && (
                      <p className="text-xs text-green-600">
                        Disc: -{formatCurrency(item.discount_amount)}
                      </p>
                    )}
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 shrink-0 text-destructive"
                    onClick={() => removeItem(item.id)}
                    aria-label={`Remove ${item.product_name}`}
                  >
                    <X className="h-3 w-3" />
                  </Button>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <div className="flex items-center gap-1">
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-7 w-7 shrink-0"
                      onClick={() => updateItemQuantity(item.id, item.quantity - 1)}
                      disabled={item.quantity <= 0.01}
                      aria-label="Less"
                    >
                      <Minus className="h-3 w-3" />
                    </Button>
                    <Input
                      type="number"
                      value={item.quantity}
                      onChange={(e) =>
                        updateItemQuantity(item.id, parseFloat(e.target.value) || 0.01)
                      }
                      className="w-20 h-7 text-center text-sm p-1"
                      min="0.01"
                      step="any"
                    />
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-7 w-7 shrink-0"
                      onClick={() => updateItemQuantity(item.id, item.quantity + 1)}
                      aria-label="More"
                    >
                      <Plus className="h-3 w-3" />
                    </Button>
                  </div>
                  <span className="text-sm font-semibold whitespace-nowrap ml-auto">
                    {formatCurrency(item.quantity * item.unit_price - item.discount_amount)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Discount + Fees */}
      {items.length > 0 && (
        <div className="p-3 border-t space-y-2 shrink-0">
          <div className="flex items-center gap-2">
            <Tag className="h-4 w-4 text-muted-foreground" />
            <Select value={discountType} onValueChange={handleDiscountTypeChange as any}>
              <SelectTrigger className="h-8 flex-1">
                <SelectValue placeholder="Discount" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No Discount</SelectItem>
                <SelectItem value="fixed">Fixed Amount</SelectItem>
                <SelectItem value="percentage">Percentage</SelectItem>
                <SelectItem value="standard">Standard</SelectItem>
                <SelectItem value="cost">At Cost</SelectItem>
              </SelectContent>
            </Select>
            {(discountType === 'fixed' || discountType === 'percentage') && (
              <Input
                type="number"
                step="0.01"
                className="h-8 w-24"
                placeholder={discountType === 'percentage' ? '%' : '₱'}
                value={discountInput}
                onChange={(e) => handleApplyOrderDiscount(e.target.value)}
              />
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label className="text-xs text-muted-foreground">Delivery Fee</Label>
              <Input
                type="number"
                step="0.01"
                className="h-8"
                placeholder="0.00"
                value={deliveryFeeStr}
                onChange={(e) => {
                  setDeliveryFeeStr(e.target.value)
                  const num = parseFloat(e.target.value)
                  if (!isNaN(num) && e.target.value !== '') setDeliveryFee(Math.max(0, num))
                  else if (e.target.value === '') setDeliveryFee(0)
                }}
              />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground">Other Fees</Label>
              <Input
                type="number"
                step="0.01"
                className="h-8"
                placeholder="0.00"
                value={otherFeesStr}
                onChange={(e) => {
                  setOtherFeesStr(e.target.value)
                  const num = parseFloat(e.target.value)
                  if (!isNaN(num) && e.target.value !== '') setOtherFees(Math.max(0, num))
                  else if (e.target.value === '') setOtherFees(0)
                }}
              />
            </div>
          </div>
          {otherFees > 0 && (
            <Input
              className="h-8 text-xs"
              placeholder="Other fees description..."
              value={otherFeesNotes}
              onChange={(e) => setOtherFeesNotes(e.target.value)}
            />
          )}
        </div>
      )}

      {/* Totals */}
      {items.length > 0 && (
        <div className="p-3 border-t space-y-1 bg-slate-50 shrink-0">
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Subtotal</span>
            <span>{formatCurrency(subtotal)}</span>
          </div>
          {totalDiscount > 0 && (
            <div className="flex justify-between text-sm text-green-600">
              <span>Discount</span>
              <span>-{formatCurrency(totalDiscount)}</span>
            </div>
          )}
          {deliveryFee > 0 && (
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Delivery Fee</span>
              <span>{formatCurrency(deliveryFee)}</span>
            </div>
          )}
          {otherFees > 0 && (
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Other Fees</span>
              <span>{formatCurrency(otherFees)}</span>
            </div>
          )}
          <Separator />
          <div className="flex justify-between gap-2 font-bold text-base">
            <span>Total</span>
            <span className="text-blue-600 whitespace-nowrap">{formatCurrency(total)}</span>
          </div>
        </div>
      )}

      {/* Actions */}
      <div className="p-3 border-t flex gap-2 shrink-0">
        <Button
          variant="outline"
          size="sm"
          className="flex-1"
          onClick={() => {
            clearCanvas()
            setDiscountType('none')
            setDiscountAmount(0)
            setDiscountPercentage(0)
            setDeliveryFee(0)
            setOtherFees(0)
            setOtherFeesNotes('')
            setDiscountInput('')
            setDeliveryFeeStr('')
            setOtherFeesStr('')
          }}
          disabled={items.length === 0}
        >
          <Trash2 className="h-4 w-4 mr-1" />
          Clear
        </Button>
        <Button
          size="sm"
          className="flex-1 bg-blue-600 hover:bg-blue-700"
          onClick={() => setIsSaveOpen(true)}
          disabled={items.length === 0}
        >
          <Save className="h-4 w-4 mr-1" />
          Save Canvas
        </Button>
      </div>
    </div>
  )

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="flex h-[calc(100vh-5rem)] gap-4 overflow-hidden">
      {/* ── Left: product search ─────────────────────────────────────────── */}
      <div className="flex flex-1 flex-col gap-3 overflow-hidden">
        {/* Header */}
        <div className="flex items-center gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              type="text"
              placeholder="Search products by name or code..."
              className="pl-9"
              value={productSearch}
              onChange={(e) => setProductSearch(e.target.value)}
            />
          </div>
          {/* Mobile cart toggle */}
          <Button
            variant="outline"
            className="lg:hidden relative"
            onClick={() => setIsCartOpen(true)}
          >
            <ShoppingCart className="h-5 w-5" />
            {items.length > 0 && (
              <Badge className="absolute -top-2 -right-2 h-5 w-5 rounded-full p-0 flex items-center justify-center text-xs bg-blue-600">
                {items.length}
              </Badge>
            )}
          </Button>
        </div>

        {/* Product grid */}
        <ScrollArea className="flex-1">
          {productSearch.length < 2 ? (
            <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
              <Search className="h-12 w-12 mb-3 opacity-20" />
              <p className="text-sm">Type at least 2 characters to search</p>
            </div>
          ) : isSearchingProducts ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : !searchedProducts || searchedProducts.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
              <ProductIcon className="h-12 w-12 mb-3 opacity-20" />
              <p className="text-sm">No products found</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3 p-1">
              {(searchedProducts as any[]).map((product) => (
                <Card
                  key={product.id}
                  className="cursor-pointer hover:border-blue-500 hover:shadow-md transition-all"
                  onClick={() => handleAddProduct(product)}
                >
                  <CardContent className="p-3">
                    <p className="text-xs text-muted-foreground font-mono">{product.code}</p>
                    <p className="text-sm font-medium leading-tight mt-0.5 line-clamp-2">
                      {product.name}
                    </p>
                    <div className="mt-2 flex items-center justify-between">
                      <span className="text-sm font-bold text-blue-600">
                        {formatCurrency(product.unit_price)}
                      </span>
                      {product.available_stock !== undefined && (
                        <Badge
                          variant={product.available_stock > 0 ? 'secondary' : 'destructive'}
                          className="text-xs"
                        >
                          {product.available_stock > 0
                            ? `${product.available_stock} ${product.selling_uom_abbreviation || ''}`
                            : 'Out of stock'}
                        </Badge>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </ScrollArea>

        {/* ── Saved canvases list ───────────────────────────────────────── */}
        <div className="border rounded-lg overflow-hidden">
          <div className="flex items-center justify-between px-4 py-2 bg-slate-50 border-b">
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <FileText className="h-4 w-4" />
              Saved Canvases
            </h3>
            {canvasesPage && canvasesPage.total > 10 && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 px-2 text-xs"
                  onClick={() => setListPage((p) => Math.max(1, p - 1))}
                  disabled={listPage === 1}
                >
                  Prev
                </Button>
                <span>
                  {listPage} / {Math.ceil(canvasesPage.total / 10)}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 px-2 text-xs"
                  onClick={() => setListPage((p) => p + 1)}
                  disabled={listPage >= Math.ceil(canvasesPage.total / 10)}
                >
                  Next
                </Button>
              </div>
            )}
          </div>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="text-xs">
                  <TableHead className="w-36">Canvas #</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead className="text-center">Items</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="w-48">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoadingCanvases ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-6">
                      <Loader2 className="h-4 w-4 animate-spin mx-auto" />
                    </TableCell>
                  </TableRow>
                ) : !canvasesPage?.data.length ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-6 text-muted-foreground text-sm">
                      No saved canvases yet
                    </TableCell>
                  </TableRow>
                ) : (
                  canvasesPage.data.map((canvas) => (
                    <TableRow key={canvas.id} className="text-sm">
                      <TableCell className="font-mono text-xs">{canvas.canvas_number}</TableCell>
                      <TableCell className="text-xs">{formatDate(canvas.canvas_date)}</TableCell>
                      <TableCell className="text-xs">
                        {canvas.title
                          ? <span className="text-blue-700 font-medium">{canvas.title}</span>
                          : canvas.customer?.name || 'Walk-in'}
                      </TableCell>
                      <TableCell className="text-center text-xs">
                        {canvas.lines?.length ?? 0}
                      </TableCell>
                      <TableCell className="text-right font-medium">
                        {formatCurrency(canvas.total_amount)}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1">
                          <Button
                            variant="outline"
                            size="icon"
                            className="h-7 w-7 text-slate-600 hover:bg-slate-50"
                            title="View details"
                            onClick={() => setViewCanvas(canvas)}
                          >
                            <Eye className="h-3 w-3" />
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-7 text-xs px-2 text-blue-600 border-blue-200 hover:bg-blue-50"
                            onClick={() => setConvertCanvas(canvas)}
                          >
                            <ChevronRight className="h-3 w-3 mr-1" />
                            Convert
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-destructive hover:bg-red-50"
                            onClick={async () => {
                              if (!confirm('Delete this canvas?')) return
                              try {
                                await deleteCanvas.mutateAsync(canvas.id)
                                toast.success('Canvas deleted')
                              } catch {
                                toast.error('Failed to delete')
                              }
                            }}
                          >
                            <Trash2 className="h-3 w-3" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </div>
      </div>

      {/* ── Right: cart panel (desktop) ──────────────────────────────────── */}
      <Card className="hidden lg:flex w-80 xl:w-96 flex-col overflow-hidden">
        <CardHeader className="py-3 px-4 border-b">
          <CardTitle className="text-base flex items-center gap-2">
            <ClipboardList className="h-5 w-5" />
            Canvas Cart
            {items.length > 0 && (
              <Badge variant="secondary" className="ml-auto">
                {getItemCount()} items
              </Badge>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0 flex-1 overflow-hidden flex flex-col">
          {renderCart()}
        </CardContent>
      </Card>

      {/* ── Mobile cart sheet ────────────────────────────────────────────── */}
      <Sheet open={isCartOpen} onOpenChange={setIsCartOpen}>
        <SheetContent side="right" className="w-80 p-0 flex flex-col">
          <div className="flex items-center justify-between p-4 border-b">
            <SheetTitle className="flex items-center gap-2">
              <ClipboardList className="h-5 w-5" />
              Canvas Cart
            </SheetTitle>
          </div>
          <div className="flex-1 overflow-hidden flex flex-col">
            {renderCart()}
          </div>
        </SheetContent>
      </Sheet>

      {/* ── Unit selector dialog ─────────────────────────────────────────── */}
      <Dialog open={isUnitSelectorOpen} onOpenChange={setIsUnitSelectorOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Select Unit</DialogTitle>
            <DialogDescription>
              {selectedProduct?.name} can be added in multiple units. Choose one:
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            {isLoadingUnits ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            ) : (
              <div className="grid gap-2">
                {/* Product's primary selling unit — shown when not already in sellingUnits */}
                {selectedProduct &&
                  !sellingUnits.some(
                    (su: any) => su.uom_id === selectedProduct.selling_uom_id && su.is_active
                  ) && (
                    <Button
                      key="primary"
                      type="button"
                      variant={selectedUnitId === selectedProduct.selling_uom_id ? 'default' : 'outline'}
                      className="w-full justify-start h-auto py-3"
                      onClick={() => setSelectedUnitId(selectedProduct.selling_uom_id)}
                    >
                      <div className="flex flex-col items-start w-full">
                        <div className="flex items-center justify-between w-full">
                          <span className="font-medium">
                            {selectedProduct.selling_uom_name || selectedProduct.uom_name}{' '}
                            ({selectedProduct.selling_uom_abbreviation || selectedProduct.uom_abbreviation})
                            <Badge variant="secondary" className="ml-2">Primary</Badge>
                          </span>
                          <span className="font-bold">
                            {formatCurrency(selectedProduct.unit_price)}
                          </span>
                        </div>
                        <div className="text-xs text-muted-foreground mt-1">
                          Product default selling unit
                        </div>
                      </div>
                    </Button>
                  )}

                {/* Additional selling units from product_selling_units */}
                {sellingUnits
                  .filter((u: any) => u.is_active)
                  .map((unit: any) => (
                    <Button
                      key={unit.uom_id}
                      type="button"
                      variant={selectedUnitId === unit.uom_id ? 'default' : 'outline'}
                      className="w-full justify-start h-auto py-3"
                      onClick={() => setSelectedUnitId(unit.uom_id)}
                    >
                      <div className="flex flex-col items-start w-full">
                        <div className="flex items-center justify-between w-full">
                          <span className="font-medium">
                            {unit.uom?.name} ({unit.uom?.code})
                            {unit.is_primary && (
                              <Badge variant="secondary" className="ml-2">Primary</Badge>
                            )}
                          </span>
                          <span className="font-bold">
                            {formatCurrency(unit.selling_price)}
                          </span>
                        </div>
                        <div className="text-xs text-muted-foreground mt-1">
                          {unit.conversion_factor} {unit.uom?.code} per base unit
                        </div>
                      </div>
                    </Button>
                  ))}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setIsUnitSelectorOpen(false)
                setSelectedProduct(null)
                setSelectedUnitId('')
              }}
            >
              Cancel
            </Button>
            <Button onClick={handleAddWithUnit} disabled={!selectedUnitId || isLoadingUnits}>
              Add to Canvas
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Save canvas dialog ───────────────────────────────────────────── */}
      <Dialog open={isSaveOpen} onOpenChange={setIsSaveOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Save Canvas</DialogTitle>
            <DialogDescription>
              Add an optional title and date, then save the price quotation.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="canvas-title">Title (optional)</Label>
              <Input
                id="canvas-title"
                placeholder="e.g. Juan – roofing materials"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="canvas-date">Canvas Date</Label>
              <Input
                id="canvas-date"
                type="date"
                value={canvasDate}
                max={isMounted ? getTodayPH() : ''}
                onChange={(e) => setCanvasDate(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="canvas-notes">Notes (optional)</Label>
              <Textarea
                id="canvas-notes"
                placeholder="Any notes for this quotation..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
              />
            </div>

            {/* Summary */}
            <div className="rounded-lg bg-slate-50 p-3 space-y-1 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Customer</span>
                <span>{customer?.id === WALK_IN_CUSTOMER.id ? 'Walk-in' : customer?.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Items</span>
                <span>{items.length}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Subtotal</span>
                <span>{formatCurrency(subtotal)}</span>
              </div>
              {totalDiscount > 0 && (
                <div className="flex justify-between text-green-600">
                  <span>Discount</span>
                  <span>-{formatCurrency(totalDiscount)}</span>
                </div>
              )}
              {deliveryFee > 0 && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Delivery Fee</span>
                  <span>{formatCurrency(deliveryFee)}</span>
                </div>
              )}
              {otherFees > 0 && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Other Fees</span>
                  <span>{formatCurrency(otherFees)}</span>
                </div>
              )}
              <Separator />
              <div className="flex justify-between font-bold text-base">
                <span>Total</span>
                <span className="text-blue-600">{formatCurrency(total)}</span>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsSaveOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleSaveCanvas}
              disabled={createCanvas.isPending}
              className="bg-blue-600 hover:bg-blue-700"
            >
              {createCanvas.isPending ? (
                <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Saving...</>
              ) : (
                <><Save className="h-4 w-4 mr-2" />Save Canvas</>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── New customer dialog ──────────────────────────────────────────── */}
      <Dialog open={isNewCustomerOpen} onOpenChange={setIsNewCustomerOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>New Customer</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Name *</Label>
              <Input
                value={newCustomerName}
                onChange={(e) => setNewCustomerName(e.target.value)}
                placeholder="Customer name"
              />
            </div>
            <div>
              <Label>Phone</Label>
              <Input
                value={newCustomerPhone}
                onChange={(e) => setNewCustomerPhone(e.target.value)}
                placeholder="09xx-xxx-xxxx"
              />
            </div>
            <div>
              <Label>Type</Label>
              <Select value={newCustomerType} onValueChange={(v) => setNewCustomerType(v as any)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="cash">Cash</SelectItem>
                  <SelectItem value="credit">Credit</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsNewCustomerOpen(false)}>Cancel</Button>
            <Button onClick={handleCreateCustomer} disabled={createCustomer.isPending}>
              {createCustomer.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Create'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Convert to Sale confirmation dialog ─────────────────────────── */}
      <Dialog open={!!convertCanvas} onOpenChange={(open) => { if (!open) setConvertCanvas(null) }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-amber-600">
              <AlertTriangle className="h-5 w-5" />
              Convert to Sale
            </DialogTitle>
            <DialogDescription asChild>
              <div className="space-y-1">
                <p>
                  Please review the quantities and units below before proceeding.
                  Converting will load these items into the sale screen — verify that everything is correct.
                </p>
                <p className="font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded px-3 py-2 text-xs">
                  Caution: Once converted, this will overwrite any items currently in the sale cart.
                </p>
              </div>
            </DialogDescription>
          </DialogHeader>

          {convertCanvas && (
            <div className="border rounded-md overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow className="bg-slate-50 text-xs">
                    <TableHead className="py-2">Product</TableHead>
                    <TableHead className="py-2 text-center w-24">Qty</TableHead>
                    <TableHead className="py-2 w-20">Unit</TableHead>
                    <TableHead className="py-2 text-right w-28">Price</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(convertCanvas.lines || []).map((line: any, idx: number) => (
                    <TableRow key={idx} className="text-sm">
                      <TableCell className="py-2 font-medium leading-tight">
                        {line.product?.name || line.product_id}
                      </TableCell>
                      <TableCell className="py-2 text-center font-mono font-semibold">
                        {line.quantity}
                      </TableCell>
                      <TableCell className="py-2 text-muted-foreground text-xs">
                        {line.uom?.code || line.uom?.name || 'pc'}
                      </TableCell>
                      <TableCell className="py-2 text-right">
                        {formatCurrency(line.unit_price)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setConvertCanvas(null)}>
              Cancel
            </Button>
            <Button
              className="bg-blue-600 hover:bg-blue-700"
              onClick={() => {
                if (convertCanvas) {
                  handleConvertToSale(convertCanvas)
                  setConvertCanvas(null)
                  setViewCanvas(null)
                }
              }}
            >
              <ChevronRight className="h-4 w-4 mr-1" />
              Yes, Convert to Sale
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── View canvas detail dialog ────────────────────────────────────── */}
      <Dialog open={!!viewCanvas} onOpenChange={(open) => { if (!open) setViewCanvas(null) }}>
        <DialogContent className="max-w-5xl max-h-[92vh] flex flex-col p-0 gap-0">
          {/* Dialog header — outside the printable area */}
          <div className="flex items-center justify-between px-6 py-3 border-b bg-slate-50 rounded-t-lg shrink-0">
            <div className="flex items-center gap-3">
              <FileText className="h-5 w-5 text-amber-500" />
              <div>
                <p className="font-semibold text-sm">{viewCanvas?.canvas_number}</p>
                <p className="text-xs text-muted-foreground">
                  {viewCanvas ? formatDate(viewCanvas.canvas_date) : ''}
                  {viewCanvas?.title ? ` · ${viewCanvas.title}` : ''}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {viewCanvas && <SendQuoteButton canvas={viewCanvas} onShared={(token) => setViewCanvas((v: any) => (v ? { ...v, share_token: token } : v))} />}
              <Button
                size="sm"
                className="gap-2 bg-amber-500 hover:bg-amber-600 text-white"
                onClick={handlePrintCanvas}
              >
                <Printer className="h-4 w-4" />
                Print A4
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="gap-2 text-blue-600 border-blue-200 hover:bg-blue-50"
                onClick={() => { if (viewCanvas) setConvertCanvas(viewCanvas) }}
              >
                <ChevronRight className="h-4 w-4" />
                Convert to Sale
              </Button>
            </div>
          </div>

          {/* Scrollable preview area */}
          <div className="flex-1 overflow-y-auto bg-slate-200 p-6">
            {viewCanvas && (
              <div className="mx-auto shadow-xl">
                <CanvasTemplate
                  ref={canvasTemplateRef}
                  data={buildTemplateData(viewCanvas)}
                  logoUrl={logoUrl}
                />
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function ProductIcon({ className }: { className?: string }) {
  return (
    <svg className={className} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="m7.5 4.27 9 5.15M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/>
      <path d="m3.3 7 8.7 5 8.7-5M12 22V12"/>
    </svg>
  )
}
