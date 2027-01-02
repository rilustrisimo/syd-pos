import { createClient } from '../client'
import { REFERRAL_DISCOUNT_MESSAGE, saleHasDiscount } from '@/lib/referral-rules'

export interface Transaction {
  id: string
  transaction_number: string
  branch_id: string
  customer_id: string
  transaction_date: string
  transaction_type: 'sale' | 'return'
  delivery_type: 'pickup' | 'delivery'
  delivery_address: string | null
  delivery_phone: string | null
  manual_invoice_number: string | null
  subtotal: number
  discount_amount: number
  discount_percentage: number
  tax_amount: number
  total_amount: number
  payment_status: 'unpaid' | 'partial' | 'paid'
  amount_paid: number
  notes: string | null
  created_by: string
  created_at: string
  updated_at: string
  // Government sale fields
  is_government_sale: boolean
  po_number: string | null
  government_agency: string | null
  withholding_rate: number
  withholding_amount: number
  canvas_id: string | null
  // Delivery tracking (government sales)
  is_delivered: boolean
  delivered_at: string | null
  delivered_by: string | null
  // Joined fields
  customer?: {
    id: string
    name: string
    phone: string | null
    customer_type: string
  }
  branch?: {
    id: string
    name: string
  }
  lines?: TransactionLine[]
  payments?: TransactionPayment[]
}

export interface TransactionLine {
  id: string
  transaction_id: string
  line_number: number
  product_id: string
  variant_id: string | null
  quantity: number
  uom_id: string
  unit_price: number
  cogs_per_unit: number
  discount_amount: number
  line_total: number
  line_profit: number
  notes: string | null
  // Joined fields
  product?: {
    id: string
    code: string
    name: string
  }
  variant?: {
    id: string
    name: string
  } | null
  uom?: {
    id: string
    name: string
    code: string
  }
}

export type PaymentMethod = 'cash' | 'gcash' | 'maya' | 'bank_transfer' | 'credit' | 'government_withholding'

export interface TransactionPayment {
  id: string
  transaction_id: string
  payment_method: PaymentMethod
  amount: number
  reference_number: string | null
  payment_date: string
  notes: string | null
  created_by: string
}

export interface CartItem {
  product_id: string
  product_code: string
  product_name: string
  variant_id: string | null
  variant_name: string | null
  quantity: number
  uom_id: string
  uom_name: string
  unit_price: number
  cogs_per_unit: number
  discount_amount: number
  line_total: number
  available_stock: number
}

export interface TransactionInput {
  branch_id: string
  customer_id: string
  transaction_type?: 'sale' | 'return'
  delivery_type: 'pickup' | 'delivery'
  delivery_address?: string | null
  delivery_phone?: string | null
  delivery_fee?: number
  other_fees?: number
  other_fees_notes?: string | null
  discount_amount?: number
  discount_percentage?: number
  tax_amount?: number
  notes?: string | null
  transaction_date?: string | null
  referrer_id?: string | null
  commission_rate?: number | null
  // Government sale fields
  is_government_sale?: boolean
  po_number?: string | null
  government_agency?: string | null
  withholding_rate?: number
  withholding_amount?: number
  canvas_id?: string | null
  delivery_latitude?: number | null
  delivery_longitude?: number | null
  delivery_distance_km?: number | null
  delivery_geocoded_address?: string | null
  manual_invoice_number?: string | null
}

export interface TransactionLineInput {
  product_id: string
  variant_id?: string | null
  quantity: number
  uom_id: string
  unit_price: number
  cogs_per_unit: number
  discount_amount?: number
  notes?: string | null
}

export interface PaymentInput {
  payment_method: PaymentMethod
  amount: number
  reference_number?: string | null
  notes?: string | null
}

export interface TransactionFilters {
  branch_id?: string
  customer_id?: string
  referrer_id?: string
  payment_status?: string
  transaction_type?: string
  date_from?: string
  date_to?: string
  search?: string          // searches transaction_number
  customer_name?: string   // separate customer name search (resolved to IDs)
  untagged_only?: boolean  // exclude transactions already linked to a referrer
  page?: number
  limit?: number
}

// Generate transaction number
export async function generateTransactionNumber(): Promise<string> {
  const supabase = createClient()

  const { data, error } = await supabase.rpc('generate_transaction_number')

  if (error) {
    // Fallback: generate locally if RPC fails
    const today = new Date().toISOString().slice(0, 10).replace(/-/g, '')
    return `TXN-${today}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`
  }

  return data as string
}

// Get transactions with filters
export async function getTransactions(filters: TransactionFilters = {}) {
  const supabase = createClient()
  const { page = 1, limit = 20, ...rest } = filters
  const offset = (page - 1) * limit

  // Resolve customer_name to a list of customer IDs before building the main query
  let customerIdFilter: string[] | null = null
  if (rest.customer_name?.trim()) {
    const { data: customers } = await supabase
      .from('customers')
      .select('id')
      .ilike('name', `%${rest.customer_name.trim()}%`)
    customerIdFilter = (customers || []).map((c: any) => c.id)
    // If no customers match, no transactions can match — return early
    if (customerIdFilter.length === 0) {
      return { transactions: [] as Transaction[], total: 0, page, limit, totalPages: 0 }
    }
  }

  let query = supabase
    .from('transactions')
    .select(`
      *,
      customer:customers!customer_id(id, name, phone, customer_type),
      branch:branches!branch_id(id, name),
      lines:transaction_lines(id, product_id, quantity, discount_amount)
    `, { count: 'exact' })
    .eq('is_deleted', false)  // Explicitly filter out deleted transactions

  // Apply filters
  if (rest.branch_id) {
    query = query.eq('branch_id', rest.branch_id)
  }

  if (rest.customer_id) {
    query = query.eq('customer_id', rest.customer_id)
  }

  if (customerIdFilter) {
    query = query.in('customer_id', customerIdFilter)
  }

  if (rest.referrer_id) {
    query = query.eq('referrer_id', rest.referrer_id)
  }

  if (rest.payment_status) {
    query = query.eq('payment_status', rest.payment_status)
  }

  if (rest.transaction_type) {
    query = query.eq('transaction_type', rest.transaction_type)
  }

  if (rest.date_from) {
    query = query.gte('transaction_date', rest.date_from + 'T00:00:00+08:00')
  }

  if (rest.date_to) {
    query = query.lte('transaction_date', rest.date_to + 'T23:59:59+08:00')
  }

  if (rest.search) {
    query = query.or(`transaction_number.ilike.%${rest.search}%`)
  }

  if (rest.untagged_only) {
    query = query.is('referrer_id', null)
  }

  // Pagination - sort by transaction date (sale date) instead of creation date
  query = query
    .order('transaction_date', { ascending: false })
    .range(offset, offset + limit - 1)

  const { data, error, count } = await query

  if (error) throw error

  return {
    transactions: data as Transaction[],
    total: count || 0,
    page,
    limit,
    totalPages: Math.ceil((count || 0) / limit)
  }
}

// Get a single transaction with full details
export async function getTransaction(id: string) {
  const supabase = createClient()

  const { data: transaction, error: txnError } = await supabase
    .from('transactions')
    .select(`
      *,
      customer:customers!customer_id(id, name, phone, email, address, customer_type),
      branch:branches!branch_id(id, name),
      created_by_user:users!created_by(id, full_name)
    `)
    .eq('id', id)
    .eq('is_deleted', false)
    .single()

  if (txnError) throw txnError

  // Get lines
  const { data: lines, error: linesError } = await supabase
    .from('transaction_lines')
    .select(`
      *,
      product:products!product_id(id, code, name),
      variant:product_variants!variant_id(id, name),
      uom:units_of_measure!uom_id(id, name, code)
    `)
    .eq('transaction_id', id)
    .order('line_number')

  if (linesError) throw linesError

  // Get payments
  const { data: payments, error: paymentsError } = await supabase
    .from('transaction_payments')
    .select('*')
    .eq('transaction_id', id)
    .order('payment_date')

  if (paymentsError) throw paymentsError

  return {
    ...transaction,
    lines: lines || [],
    payments: payments || []
  } as Transaction
}

// Create a new transaction with lines
/**
 * Creates a transaction using atomic RPC with stock validation and row-level locking
 * This prevents race conditions and overselling
 */
export async function createTransaction(
  input: TransactionInput,
  lines: TransactionLineInput[],
  payments: PaymentInput[],
  userId: string
) {
  const supabase = createClient()

  // Referral rule: a discounted sale can't carry a referrer (checked before the sale is saved).
  if (input.referrer_id && saleHasDiscount({ discount_amount: input.discount_amount, discount_percentage: input.discount_percentage, lines })) {
    throw new Error(REFERRAL_DISCOUNT_MESSAGE)
  }

  // Calculate totals
  // subtotal = post-line-discount (line discounts already deducted per line)
  const lineDiscountsTotal = lines.reduce((sum, line) => sum + (line.discount_amount || 0), 0)
  const subtotal = lines.reduce((sum, line) => {
    const lineTotal = line.quantity * line.unit_price - (line.discount_amount || 0)
    return sum + lineTotal
  }, 0)

  const discountAmount = input.discount_amount || 0
  const taxAmount = input.tax_amount || 0
  const deliveryFee = input.delivery_fee || 0
  const otherFees = input.other_fees || 0
  // Only subtract the order-level portion — line discounts are already in subtotal
  const orderDiscountOnly = Math.max(0, discountAmount - lineDiscountsTotal)
  const totalAmount = subtotal - orderDiscountOnly + taxAmount + deliveryFee + otherFees
  const amountPaid = payments.reduce((sum, p) => sum + p.amount, 0)

  // Determine payment status
  let paymentStatus: 'unpaid' | 'partial' | 'paid' = 'unpaid'
  if (amountPaid >= totalAmount) {
    paymentStatus = 'paid'
  } else if (amountPaid > 0) {
    paymentStatus = 'partial'
  }

  // Format lines for RPC
  const rpcLines = lines.map(line => ({
    product_id: line.product_id,
    variant_id: line.variant_id || null,
    quantity: line.quantity,
    uom_id: line.uom_id,
    unit_price: line.unit_price,
    cogs_per_unit: line.cogs_per_unit,
    discount_amount: line.discount_amount || 0
  }))

  // Format payments for RPC
  const rpcPayments = payments.map(payment => ({
    payment_method: payment.payment_method,
    amount: payment.amount,
    reference_number: payment.reference_number || null
  }))

  // Call atomic RPC function
  // This handles: transaction, lines, payments, inventory updates, and movements
  // All in a single database transaction with row-level locking and stock validation
  const { data, error } = await supabase.rpc('create_transaction_atomic', {
    p_branch_id: input.branch_id,
    p_customer_id: input.customer_id,
    p_transaction_type: input.transaction_type || 'sale',
    p_delivery_type: input.delivery_type || null,
    p_delivery_address: input.delivery_address || null,
    p_delivery_phone: input.delivery_phone || null,
    p_notes: input.notes || null,
    p_subtotal: subtotal,
    p_discount_amount: discountAmount,
    p_discount_percentage: input.discount_percentage || 0,
    p_delivery_fee: deliveryFee,
    p_other_fees: otherFees,
    p_other_fees_notes: input.other_fees_notes || null,
    p_transaction_date: input.transaction_date || null,
    p_total_amount: totalAmount,
    p_amount_paid: amountPaid,
    p_payment_status: paymentStatus,
    p_created_by: userId,
    p_lines: rpcLines,
    p_payments: rpcPayments,
    p_is_government_sale: input.is_government_sale || false,
    p_po_number: input.po_number || null,
    p_government_agency: input.government_agency || null,
    p_withholding_rate: input.withholding_rate || 0,
    p_withholding_amount: input.withholding_amount || 0,
    p_canvas_id: input.canvas_id || null,
  })

  if (error) {
    // Check if it's an insufficient stock error
    if (error.code === 'P0001' && error.message.includes('Insufficient stock')) {
      throw new Error(error.message)
    }
    throw error
  }

  // Update customer balance if credit payment
  const creditPayment = payments.find(p => p.payment_method === 'credit')
  if (creditPayment) {
    await updateCustomerBalance(input.customer_id, creditPayment.amount)
  }

  // Persist delivery coordinates + geocoded address if captured from the map
  if (input.delivery_latitude != null || input.delivery_geocoded_address) {
    await supabase
      .from('transactions')
      .update({
        delivery_latitude: input.delivery_latitude ?? null,
        delivery_longitude: input.delivery_longitude ?? null,
        delivery_distance_km: input.delivery_distance_km ?? null,
        delivery_geocoded_address: input.delivery_geocoded_address ?? null,
      } as any)
      .eq('id', data.id)
  }

  // Cross-reference the hand-written paper Invoice/OR number, if staff recorded one.
  // Optional — no inventory/atomicity implications, so a follow-up update is enough.
  const manualInvoiceNumber = input.manual_invoice_number?.trim()
  if (manualInvoiceNumber) {
    await supabase
      .from('transactions')
      .update({ manual_invoice_number: manualInvoiceNumber } as any)
      .eq('id', data.id)
  }

  // Tag referrer if provided
  if (input.referrer_id && input.commission_rate != null) {
    await supabase
      .from('transactions')
      .update({ referrer_id: input.referrer_id, commission_rate: input.commission_rate } as any)
      .eq('id', data.id)

    // Create commission row — if already paid at checkout, mark earned immediately
    const commissionAmount = paymentStatus === 'paid'
      ? totalAmount * input.commission_rate / 100
      : 0
    await supabase
      .from('referrer_commissions')
      .insert({
        referrer_id: input.referrer_id,
        transaction_id: data.id,
        commission_rate: input.commission_rate,
        sale_amount: paymentStatus === 'paid' ? totalAmount : 0,
        commission_amount: commissionAmount,
        status: paymentStatus === 'paid' ? 'earned' : 'pending',
        earned_at: paymentStatus === 'paid' ? new Date().toISOString() : null,
      } as any)
  }

  // Return the created transaction
  return getTransaction(data.id)
}

// Add payment to existing transaction
export async function addPaymentToTransaction(
  transactionId: string,
  payment: PaymentInput,
  userId: string
) {
  const supabase = createClient()

  // Get current transaction
  const { data: transaction, error: txnError } = await supabase
    .from('transactions')
    .select('total_amount, amount_paid, customer_id')
    .eq('id', transactionId)
    .eq('is_deleted', false)
    .single()

  if (txnError) throw txnError

  const txn = transaction as any
  const newAmountPaid = txn.amount_paid + payment.amount

  // Create payment record
  const { error: paymentError } = await supabase
    .from('transaction_payments')
    .insert({
      transaction_id: transactionId,
      payment_method: payment.payment_method,
      amount: payment.amount,
      reference_number: payment.reference_number || null,
      notes: payment.notes || null,
      created_by: userId
    } as any)

  if (paymentError) throw paymentError

  // Update transaction payment status
  let paymentStatus: 'unpaid' | 'partial' | 'paid' = 'partial'
  if (newAmountPaid >= txn.total_amount) {
    paymentStatus = 'paid'
  }

  const { error: updateError } = await supabase
    .from('transactions')
    .update({
      amount_paid: newAmountPaid,
      payment_status: paymentStatus
    } as any)
    .eq('id', transactionId)

  if (updateError) throw updateError

  // Update customer balance if credit payment
  if (payment.payment_method === 'credit') {
    await updateCustomerBalance(txn.customer_id, payment.amount)
  }

  return getTransaction(transactionId)
}

// Record government cheque payment — creates two payment entries:
// 1. net cheque amount (bank_transfer or cash)
// 2. government_withholding for the withheld portion
// Together they sum to the gross total_amount so payment_status becomes 'paid'.
export async function recordGovernmentPayment(
  transactionId: string,
  netChequeAmount: number,
  chequeMethod: 'bank_transfer' | 'cash' = 'bank_transfer',
  referenceNumber: string | null,
  userId: string
) {
  const supabase = createClient()

  const { data: txn, error: txnError } = await supabase
    .from('transactions')
    .select('total_amount, amount_paid, withholding_amount, customer_id')
    .eq('id', transactionId)
    .eq('is_deleted', false)
    .single()

  if (txnError) throw txnError

  const t = txn as any
  const withholdingAmount = Number(t.withholding_amount) || 0
  const newAmountPaid = Number(t.amount_paid) + netChequeAmount + withholdingAmount

  // Insert cheque payment
  const { error: e1 } = await supabase.from('transaction_payments').insert({
    transaction_id: transactionId,
    payment_method: chequeMethod,
    amount: netChequeAmount,
    reference_number: referenceNumber || null,
    created_by: userId,
  } as any)
  if (e1) throw e1

  // Insert withholding payment (records the tax deducted by government)
  if (withholdingAmount > 0) {
    const { error: e2 } = await supabase.from('transaction_payments').insert({
      transaction_id: transactionId,
      payment_method: 'government_withholding',
      amount: withholdingAmount,
      reference_number: null,
      created_by: userId,
    } as any)
    if (e2) throw e2
  }

  const paymentStatus: 'paid' | 'partial' = newAmountPaid >= Number(t.total_amount) ? 'paid' : 'partial'

  const { error: e3 } = await supabase
    .from('transactions')
    .update({ amount_paid: newAmountPaid, payment_status: paymentStatus } as any)
    .eq('id', transactionId)
  if (e3) throw e3

  return getTransaction(transactionId)
}

// Helper: Update inventory after sale
async function updateInventoryForSale(
  branchId: string,
  productId: string,
  variantId: string | null,
  quantity: number,
  transactionId: string,
  userId: string,
  uomId: string
) {
  const supabase = createClient()

  // Get product's unit information for conversion
  const { data: product, error: prodError } = await supabase
    .from('products')
    .select('base_uom_id, selling_uom_id, conversion_factor')
    .eq('id', productId)
    .single()

  if (prodError) throw prodError

  const productData = product as any
  let baseUnitQty = quantity
  let conversionFactor = 1

  // If the UOM used is not the base unit, we need to convert
  if (uomId !== productData.base_uom_id) {
    // First check if it's a selling unit with its own conversion factor
    const { data: sellingUnit, error: suError } = await supabase
      .from('product_selling_units')
      .select('conversion_factor')
      .eq('product_id', productId)
      .eq('uom_id', uomId)
      .eq('is_active', true)
      .single()

    if (suError && suError.code !== 'PGRST116') throw suError

    if (sellingUnit) {
      // Use the selling unit's conversion factor
      conversionFactor = sellingUnit.conversion_factor
    } else if (uomId === productData.selling_uom_id && productData.conversion_factor > 0) {
      // Fall back to product's default conversion factor
      conversionFactor = productData.conversion_factor
    }

    // Convert to base units: quantity sold ÷ conversion factor
    // Example: Selling 20 sacks, where 20 sacks = 1 m³ → deduct 20 ÷ 20 = 1 m³
    baseUnitQty = quantity / conversionFactor
  }

  // Get current inventory
  let invQuery = supabase
    .from('branch_inventory')
    .select('id, quantity_on_hand')
    .eq('branch_id', branchId)
    .eq('product_id', productId)

  if (variantId) {
    invQuery = invQuery.eq('variant_id', variantId)
  } else {
    invQuery = invQuery.is('variant_id', null)
  }

  const { data: inventory, error: invError } = await invQuery.single()

  if (invError && invError.code !== 'PGRST116') throw invError

  const currentQty = (inventory as any)?.quantity_on_hand || 0
  const newQty = currentQty - baseUnitQty

  if (inventory) {
    // Update existing inventory (in base units)
    await supabase
      .from('branch_inventory')
      .update({
        quantity_on_hand: newQty,
        last_movement_at: new Date().toISOString()
      } as any)
      .eq('id', (inventory as any).id)
  } else {
    // Create inventory record with negative (shouldn't happen but handle it)
    await supabase
      .from('branch_inventory')
      .insert({
        branch_id: branchId,
        product_id: productId,
        variant_id: variantId,
        quantity_on_hand: -baseUnitQty,
        last_movement_at: new Date().toISOString()
      } as any)
  }

  // Record movement (in base units, with note if conversion happened)
  const notes =
    conversionFactor !== 1
      ? `Sold ${quantity} selling units (conversion: ${conversionFactor}), deducted ${baseUnitQty.toFixed(4)} base units`
      : null

  await supabase
    .from('inventory_movements')
    .insert({
      branch_id: branchId,
      product_id: productId,
      variant_id: variantId,
      movement_type: 'sale',
      quantity_change: -baseUnitQty,
      quantity_before: currentQty,
      quantity_after: newQty,
      reference_id: transactionId,
      reference_type: 'transaction',
      created_by: userId,
      notes: notes
    } as any)
}

// Helper: Update customer balance
async function updateCustomerBalance(customerId: string, amount: number) {
  const supabase = createClient()

  const { data: customer, error: custError } = await supabase
    .from('customers')
    .select('outstanding_balance')
    .eq('id', customerId)
    .single()

  if (custError) throw custError

  const currentBalance = (customer as any).outstanding_balance || 0
  const newBalance = currentBalance + amount

  await supabase
    .from('customers')
    .update({ outstanding_balance: newBalance } as any)
    .eq('id', customerId)
}

// Get today's transactions summary
export async function getTodaysSummary(branchId?: string) {
  const supabase = createClient()
  // Use Philippine time (UTC+8) so "today" matches what the Sales Report shows
  const nowPH = new Date(Date.now() + 8 * 60 * 60 * 1000)
  const today = nowPH.toISOString().split('T')[0]
  const startTime = new Date(`${today}T00:00:00+08:00`).toISOString()
  const endTime = new Date(`${today}T23:59:59.999+08:00`).toISOString()

  let query = supabase
    .from('transactions')
    .select('total_amount, payment_status, transaction_type')
    .eq('is_deleted', false)
    .gte('transaction_date', startTime)
    .lte('transaction_date', endTime)

  if (branchId) {
    query = query.eq('branch_id', branchId)
  }

  const { data, error } = await query

  if (error) throw error

  const transactions = data as any[] || []
  const sales = transactions.filter(t => t.transaction_type === 'sale')
  const returns = transactions.filter(t => t.transaction_type === 'return')

  return {
    totalTransactions: transactions.length,
    totalSales: sales.reduce((sum, t) => sum + t.total_amount, 0),
    totalReturns: returns.reduce((sum, t) => sum + t.total_amount, 0),
    netSales: sales.reduce((sum, t) => sum + t.total_amount, 0) -
              returns.reduce((sum, t) => sum + t.total_amount, 0),
    paidTransactions: transactions.filter(t => t.payment_status === 'paid').length,
    unpaidTransactions: transactions.filter(t => t.payment_status === 'unpaid').length,
    partialTransactions: transactions.filter(t => t.payment_status === 'partial').length
  }
}

// Search products for POS
export async function searchProductsForPOS(query: string, branchId: string, limit = 20) {
  const supabase = createClient()

  // Get all products with their images
  const { data: products, error: productsError } = await supabase
    .from('products')
    .select(`
      id,
      code,
      name,
      current_selling_price,
      latest_cogs,
      markup_percentage,
      base_uom_id,
      selling_uom_id,
      conversion_factor,
      images:product_images(url, is_primary, sort_order)
    `)
    .eq('is_active', true)
    .or(`code.ilike.%${query}%,name.ilike.%${query}%`)
    .order('name')
    .limit(limit)

  if (productsError) throw productsError

  const uniqueProducts = products || []

  if (!uniqueProducts || uniqueProducts.length === 0) return []

  // Get UOM details for both base and selling UOMs
  const uomIds = [...new Set([
    ...uniqueProducts.map(p => p.base_uom_id),
    ...uniqueProducts.map(p => (p as any).selling_uom_id).filter(Boolean),
  ])]
  const { data: uoms, error: uomsError } = await supabase
    .from('units_of_measure')
    .select('id, name, code')
    .in('id', uomIds)

  if (uomsError) throw uomsError

  const uomMap = new Map((uoms || []).map(u => [u.id, u]))

  // Get inventory for these products
  const productIds = uniqueProducts.map(p => p.id)
  const { data: inventory, error: invError } = await supabase
    .from('branch_inventory')
    .select('product_id, variant_id, quantity_on_hand')
    .eq('branch_id', branchId)
    .in('product_id', productIds)

  if (invError) throw invError

  const inventoryMap = new Map(
    (inventory || []).map(inv => [
      `${inv.product_id}-${inv.variant_id || 'null'}`,
      inv.quantity_on_hand
    ])
  )

  return uniqueProducts.map(product => {
    const p = product as any
    const baseUom = uomMap.get(product.base_uom_id)
    // Use selling UOM for display when it differs from base UOM
    const sellingUomId = p.selling_uom_id && p.selling_uom_id !== product.base_uom_id
      ? p.selling_uom_id
      : product.base_uom_id
    const sellingUom = uomMap.get(sellingUomId) || baseUom
    // Get primary image or first image
    const images = p.images || []
    const primaryImage = images.find((img: any) => img.is_primary)?.url || images[0]?.url || null

    return {
      id: product.id,
      code: product.code,
      name: product.name,
      unit_price: product.current_selling_price,
      cogs: product.latest_cogs,
      markup_percentage: product.markup_percentage ||
        (product.latest_cogs > 0
          ? ((product.current_selling_price / product.latest_cogs - 1) * 100)
          : 0),
      // Base UOM — used for inventory stock display
      uom_id: product.base_uom_id,
      uom_name: baseUom?.name || '',
      uom_abbreviation: baseUom?.code || '',
      // Selling UOM — used for cart/price display (may differ from base)
      selling_uom_id: sellingUomId,
      selling_uom_name: sellingUom?.name || '',
      selling_uom_abbreviation: sellingUom?.code || '',
      conversion_factor: p.conversion_factor || 1,
      available_stock: inventoryMap.get(`${product.id}-null`) || 0,
      image_url: primaryImage
    }
  })
}

// ============================================
// RETURNS & REFUNDS
// ============================================

export interface ReturnInput {
  original_transaction_id: string
  branch_id: string
  customer_id: string
  reason: string
  notes?: string | null
}

export interface ReturnLineInput {
  original_line_id: string
  product_id: string
  variant_id?: string | null
  quantity: number
  uom_id: string
  unit_price: number
  cogs_per_unit: number
  should_restock?: boolean  // Whether to add back to inventory (defaults to true unless damaged)
  return_reason: 'customer_request' | 'wrong_item' | 'defective' | 'damaged' | 'expired' | 'quality_issue' | 'other'
}

export interface RefundInput {
  refund_method: 'cash' | 'gcash' | 'maya' | 'bank_transfer' | 'store_credit'
  amount: number
  reference_number?: string | null
  notes?: string | null
}

export const RETURN_REASON_CODES = {
  customer_request: 'Customer Request',
  wrong_item: 'Wrong Item Delivered',
  defective: 'Defective Product',
  damaged: 'Product Damaged',
  expired: 'Product Expired',
  quality_issue: 'Quality Issue',
  other: 'Other'
} as const

// Create return transaction linked to original sale
export async function createReturnTransaction(
  input: ReturnInput,
  lines: ReturnLineInput[],
  refund: RefundInput,
  userId: string
) {
  const supabase = createClient()

  // Calculate subtotal
  const subtotal = lines.reduce((sum, line) => sum + line.quantity * line.unit_price, 0)

  // Build per-line JSONB array for the atomic RPC
  const rpcLines = lines.map((line) => ({
    product_id: line.product_id,
    variant_id: line.variant_id || null,
    quantity: line.quantity,
    uom_id: line.uom_id,
    unit_price: line.unit_price,
    cogs_per_unit: line.cogs_per_unit ?? 0,
    should_restock: line.should_restock ?? null,
    return_reason: line.return_reason,
  }))

  const { data, error } = await supabase.rpc('create_return_transaction_atomic', {
    p_branch_id: input.branch_id,
    p_customer_id: input.customer_id || null,
    p_original_transaction_id: input.original_transaction_id,
    p_reason: input.reason || null,
    p_notes: input.notes || null,
    p_subtotal: subtotal,
    p_refund_amount: refund.amount,
    p_refund_method: refund.refund_method,
    p_refund_reference: refund.reference_number || null,
    p_created_by: userId,
    p_lines: rpcLines,
  })

  if (error) throw error

  const returnId = (data as any)?.id
  if (!returnId) throw new Error('create_return_transaction_atomic returned no id')

  // Commission reversal: if original sale had an earned commission, create a reversal row
  if (input.original_transaction_id) {
    const { data: origComm } = await supabase
      .from('referrer_commissions')
      .select('referrer_id, commission_rate, status')
      .eq('transaction_id', input.original_transaction_id)
      .maybeSingle()

    if (origComm && (origComm as any).status === 'earned') {
      const c = origComm as any
      const reversalAmount = subtotal * Number(c.commission_rate) / 100
      await supabase
        .from('referrer_commissions')
        .insert({
          referrer_id: c.referrer_id,
          transaction_id: returnId,
          commission_rate: c.commission_rate,
          sale_amount: subtotal,
          commission_amount: reversalAmount,
          status: 'reversed',
          earned_at: new Date().toISOString(),
        } as any)
    }
  }

  return getTransaction(returnId)
}

// Get returns for a specific transaction
export async function getReturnsForTransaction(originalTransactionId: string) {
  const supabase = createClient()

  const { data, error } = await supabase
    .from('transactions')
    .select(`
      *,
      customer:customers!customer_id(id, name, phone),
      lines:transaction_lines(
        *,
        product:products!product_id(id, code, name),
        uom:units_of_measure!uom_id(id, name, code)
      ),
      payments:transaction_payments(*)
    `)
    .eq('transaction_type', 'return')
    .eq('original_transaction_id', originalTransactionId)
    .eq('is_deleted', false)
    .order('created_at', { ascending: false })

  if (error) throw error

  return data as Transaction[]
}

// Get all returns with filters
export async function getReturns(filters: TransactionFilters = {}) {
  return getTransactions({
    ...filters,
    transaction_type: 'return'
  })
}

// ============================================
// UPDATE GOVERNMENT SALE (header + lines, only when not yet delivered)
// ============================================

export interface GovSaleLineInput {
  product_id: string
  variant_id: string | null
  quantity: number
  uom_id: string
  unit_price: number
  cogs_per_unit: number
  discount_amount: number
}

export async function updateGovernmentSale(
  transactionId: string,
  header: {
    government_agency: string
    po_number: string | null
    notes: string | null
    withholding_rate: number
    withholding_amount: number
    subtotal: number
    total_amount: number
    transaction_date: string
  },
  lines: GovSaleLineInput[]
) {
  const supabase = createClient()

  const { error: headerError } = await supabase
    .from('transactions')
    .update({
      government_agency: header.government_agency,
      po_number: header.po_number || null,
      notes: header.notes || null,
      withholding_rate: header.withholding_rate,
      withholding_amount: header.withholding_amount,
      subtotal: header.subtotal,
      total_amount: header.total_amount,
      transaction_date: new Date(header.transaction_date).toISOString(),
    } as any)
    .eq('id', transactionId)
    .eq('is_delivered', false)

  if (headerError) throw new Error(headerError.message)

  const { error: deleteError } = await supabase
    .from('transaction_lines')
    .delete()
    .eq('transaction_id', transactionId)

  if (deleteError) throw new Error(deleteError.message)

  if (lines.length > 0) {
    const { error: insertError } = await supabase
      .from('transaction_lines')
      .insert(
        lines.map((l, i) => ({
          transaction_id: transactionId,
          line_number: i + 1,
          product_id: l.product_id,
          variant_id: l.variant_id,
          quantity: l.quantity,
          uom_id: l.uom_id,
          unit_price: l.unit_price,
          cogs_per_unit: l.cogs_per_unit,
          discount_amount: l.discount_amount,
        }))
      )
    if (insertError) throw new Error(insertError.message)
  }
}

// ============================================
// DELIVER GOVERNMENT SALE
// ============================================

export async function deliverGovernmentSale(transactionId: string, userId: string) {
  const supabase = createClient()
  const { data, error } = await supabase.rpc('deliver_government_sale', {
    p_transaction_id: transactionId,
    p_delivered_by: userId,
  })
  if (error) throw new Error(error.message)
  return data
}

// ============================================
// SOFT DELETE TRANSACTION
// ============================================

export async function softDeleteTransaction(transactionId: string, userId: string) {
  const supabase = createClient()

  // Update transaction to mark as deleted
  const { error } = await supabase
    .from('transactions')
    .update({
      is_deleted: true,
      deleted_at: new Date().toISOString(),
      deleted_by: userId
    } as any)
    .eq('id', transactionId)

  if (error) throw error

  return { success: true }
}

// ============================================
// AR AGING REPORT
// ============================================

export interface ARAgingCustomer {
  customer_id: string
  customer_name: string
  customer_phone: string | null
  customer_type: string
  credit_limit: number
  total_outstanding: number
  current: number      // 0-30 days
  days_31_60: number   // 31-60 days
  days_61_90: number   // 61-90 days
  over_90: number      // 90+ days
  oldest_invoice_date: string | null
  transaction_count: number
}

export interface ARAgingSummary {
  total_outstanding: number
  current: number
  days_31_60: number
  days_61_90: number
  over_90: number
  customer_count: number
}

export interface ARTransaction {
  id: string
  transaction_number: string
  transaction_date: string
  total_amount: number
  amount_paid: number
  balance_due: number
  days_overdue: number
  customer: {
    id: string
    name: string
    phone: string | null
  }
}

// Get AR aging report by customer
export async function getARAgingByCustomer(): Promise<{
  customers: ARAgingCustomer[]
  summary: ARAgingSummary
}> {
  const supabase = createClient()

  // Get all transactions with unpaid/partial credit payments
  const { data: transactions, error } = await supabase
    .from('transactions')
    .select(`
      id,
      transaction_number,
      transaction_date,
      total_amount,
      amount_paid,
      payment_status,
      customer_id,
      customer:customers!customer_id(id, name, phone, customer_type, credit_limit, outstanding_balance),
      payments:transaction_payments(payment_method, amount)
    `)
    .eq('transaction_type', 'sale')
    .eq('is_deleted', false)
    .in('payment_status', ['unpaid', 'partial'])
    .order('transaction_date', { ascending: true })

  if (error) throw error

  // Filter to only transactions that have credit payments
  const creditTransactions = (transactions as any[]).filter(txn => {
    const hasCreditPayment = txn.payments?.some((p: any) => p.payment_method === 'credit')
    const hasBalance = txn.total_amount > txn.amount_paid
    return hasCreditPayment || hasBalance
  })

  const today = new Date()
  const customerMap = new Map<string, ARAgingCustomer>()

  for (const txn of creditTransactions) {
    const txnDate = new Date(txn.transaction_date)
    const daysDiff = Math.floor((today.getTime() - txnDate.getTime()) / (1000 * 60 * 60 * 24))
    const balanceDue = txn.total_amount - txn.amount_paid

    if (balanceDue <= 0) continue

    const customerId = txn.customer_id
    const customer = txn.customer

    if (!customerMap.has(customerId)) {
      customerMap.set(customerId, {
        customer_id: customerId,
        customer_name: customer?.name || 'Unknown',
        customer_phone: customer?.phone || null,
        customer_type: customer?.customer_type || 'cash',
        credit_limit: customer?.credit_limit || 0,
        total_outstanding: 0,
        current: 0,
        days_31_60: 0,
        days_61_90: 0,
        over_90: 0,
        oldest_invoice_date: txn.transaction_date,
        transaction_count: 0
      })
    }

    const entry = customerMap.get(customerId)!
    entry.total_outstanding += balanceDue
    entry.transaction_count++

    // Update oldest invoice date
    if (txn.transaction_date < entry.oldest_invoice_date!) {
      entry.oldest_invoice_date = txn.transaction_date
    }

    // Categorize by age
    if (daysDiff <= 30) {
      entry.current += balanceDue
    } else if (daysDiff <= 60) {
      entry.days_31_60 += balanceDue
    } else if (daysDiff <= 90) {
      entry.days_61_90 += balanceDue
    } else {
      entry.over_90 += balanceDue
    }
  }

  const customers = Array.from(customerMap.values())
    .sort((a, b) => b.total_outstanding - a.total_outstanding)

  const summary: ARAgingSummary = {
    total_outstanding: customers.reduce((sum, c) => sum + c.total_outstanding, 0),
    current: customers.reduce((sum, c) => sum + c.current, 0),
    days_31_60: customers.reduce((sum, c) => sum + c.days_31_60, 0),
    days_61_90: customers.reduce((sum, c) => sum + c.days_61_90, 0),
    over_90: customers.reduce((sum, c) => sum + c.over_90, 0),
    customer_count: customers.length
  }

  return { customers, summary }
}

// Get AR transactions for a specific customer
export async function getARTransactionsForCustomer(customerId: string): Promise<ARTransaction[]> {
  const supabase = createClient()

  const { data, error } = await supabase
    .from('transactions')
    .select(`
      id,
      transaction_number,
      transaction_date,
      total_amount,
      amount_paid,
      customer:customers!customer_id(id, name, phone)
    `)
    .eq('customer_id', customerId)
    .eq('transaction_type', 'sale')
    .eq('is_deleted', false)
    .in('payment_status', ['unpaid', 'partial'])
    .order('transaction_date', { ascending: true })

  if (error) throw error

  const today = new Date()

  return (data as any[]).map(txn => {
    const txnDate = new Date(txn.transaction_date)
    const daysDiff = Math.floor((today.getTime() - txnDate.getTime()) / (1000 * 60 * 60 * 24))

    return {
      id: txn.id,
      transaction_number: txn.transaction_number,
      transaction_date: txn.transaction_date,
      total_amount: txn.total_amount,
      amount_paid: txn.amount_paid,
      balance_due: txn.total_amount - txn.amount_paid,
      days_overdue: daysDiff,
      customer: txn.customer
    }
  }).filter(txn => txn.balance_due > 0)
}

// ============================================
// AR PAYMENT COLLECTION
// ============================================

export interface ARPaymentInput {
  transaction_id: string
  customer_id: string
  payment_method: 'cash' | 'gcash' | 'maya' | 'bank_transfer'
  amount: number
  reference_number?: string | null
  notes?: string | null
}

export async function recordARPayment(input: ARPaymentInput, userId: string) {
  const supabase = createClient()

  // Get current transaction
  const { data: transaction, error: txnError } = await supabase
    .from('transactions')
    .select('id, total_amount, amount_paid, customer_id')
    .eq('id', input.transaction_id)
    .eq('is_deleted', false)
    .single()

  if (txnError) throw txnError

  const txn = transaction as any
  const newAmountPaid = txn.amount_paid + input.amount

  // Determine new payment status
  let paymentStatus: 'unpaid' | 'partial' | 'paid' = 'partial'
  if (newAmountPaid >= txn.total_amount) {
    paymentStatus = 'paid'
  }

  // Create payment record
  const { error: paymentError } = await supabase
    .from('transaction_payments')
    .insert({
      transaction_id: input.transaction_id,
      payment_method: input.payment_method,
      amount: input.amount,
      reference_number: input.reference_number || null,
      notes: input.notes || 'AR Payment',
      created_by: userId
    } as any)

  if (paymentError) throw paymentError

  // Update transaction
  const { error: updateError } = await supabase
    .from('transactions')
    .update({
      amount_paid: newAmountPaid,
      payment_status: paymentStatus
    } as any)
    .eq('id', input.transaction_id)

  if (updateError) throw updateError

  // Reduce customer outstanding balance
  const { data: customer, error: custError } = await supabase
    .from('customers')
    .select('outstanding_balance')
    .eq('id', input.customer_id)
    .single()

  if (custError) throw custError

  const currentBalance = (customer as any).outstanding_balance || 0
  const newBalance = Math.max(0, currentBalance - input.amount)

  await supabase
    .from('customers')
    .update({ outstanding_balance: newBalance } as any)
    .eq('id', input.customer_id)

  return { success: true, newPaymentStatus: paymentStatus }
}

// Get product sales history
export async function getProductSalesHistory(productId: string) {
  const supabase = createClient()

  const { data, error } = await supabase
    .from('transaction_lines')
    .select(`
      id, quantity, unit_price, line_total, cogs_per_unit,
      uom:units_of_measure(id, code, name),
      transaction:transactions!transaction_lines_transaction_id_fkey(
        id, transaction_number, transaction_date, transaction_type, total_amount, is_deleted,
        customer:customers(id, name),
        branch:branches(id, code, name)
      )
    `)
    .eq('product_id', productId)

  if (error) throw error

  // Filter out deleted transactions and sort by transaction date descending
  return (data || [])
    .filter((line: any) => !line.transaction?.is_deleted)
    .sort((a: any, b: any) => {
      const dateA = a.transaction?.transaction_date ?? ''
      const dateB = b.transaction?.transaction_date ?? ''
      return dateB.localeCompare(dateA)
    })
}

// Get product inventory adjustment history
export async function getProductAdjustmentHistory(productId: string) {
  const supabase = createClient()

  const { data, error } = await supabase
    .from('inventory_movements')
    .select(`
      id, quantity_change, quantity_before, quantity_after, 
      movement_type, reference_type, notes, created_at,
      branch:branches(id, code, name),
      created_by_user:users!created_by(id, full_name)
    `)
    .eq('product_id', productId)
    .eq('movement_type', 'adjustment')
    .order('created_at', { ascending: false })

  if (error) throw error

  return data || []
}

// Update transaction delivery type
export async function updateTransactionDeliveryType(
  transactionId: string,
  deliveryType: 'pickup' | 'delivery',
  deliveryAddress?: string | null,
  deliveryPhone?: string | null
) {
  const supabase = createClient()

  const updateData: any = {
    delivery_type: deliveryType,
    updated_at: new Date().toISOString()
  }

  if (deliveryType === 'delivery') {
    updateData.delivery_address = deliveryAddress || null
    updateData.delivery_phone = deliveryPhone || null
  } else {
    // Clear delivery info if switching to pickup
    updateData.delivery_address = null
    updateData.delivery_phone = null
  }

  const { data, error } = await supabase
    .from('transactions')
    .update(updateData)
    .eq('id', transactionId)
    .select()
    .single()

  if (error) throw error

  return data
}

// Get recent unique delivery phones used by a customer (for quick-pick UI)
export async function getCustomerDeliveryPhones(customerId: string): Promise<string[]> {
  const supabase = createClient()

  const { data, error } = await supabase
    .from('transactions')
    .select('delivery_phone')
    .eq('customer_id', customerId)
    .eq('delivery_type', 'delivery')
    .not('delivery_phone', 'is', null)
    .eq('is_deleted', false)
    .order('transaction_date', { ascending: false })
    .limit(20)

  if (error) throw error

  // Deduplicate, keep order (most recent first), return up to 5
  const seen = new Set<string>()
  const result: string[] = []
  for (const row of (data as any[]) || []) {
    const phone = row.delivery_phone?.trim()
    if (phone && !seen.has(phone)) {
      seen.add(phone)
      result.push(phone)
      if (result.length >= 5) break
    }
  }
  return result
}
