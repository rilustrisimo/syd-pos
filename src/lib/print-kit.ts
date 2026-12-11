// Printed QR kit: calling cards, flyers, tarpaulins, truck stickers and
// receipt footers, each with its own QR code (qr_links, migration 00124)
// so the Print kit page shows which printed piece brings inquiries.

export type QrChannel = 'card' | 'flyer' | 'tarp' | 'receipt' | 'truck' | 'sticker' | 'referrer' | 'other'

export const QR_CHANNEL_LABELS: Record<QrChannel, string> = {
  card: 'Calling cards',
  flyer: 'Flyers',
  tarp: 'Tarpaulin',
  receipt: 'Receipts & quotes',
  truck: 'Delivery truck',
  sticker: 'Stickers',
  referrer: 'Foreman / referrer cards',
  other: 'Other',
}

/** Where a QR code opens on the shop. */
export const QR_TARGETS: { value: string; label: string }[] = [
  { value: '/listahan', label: 'Send a photo of your list (best for print)' },
  { value: '/', label: 'Catalog' },
  { value: '/special-request', label: 'Special request' },
]

export type PrintTemplate = 'card' | 'flyer' | 'tarp' | 'truck' | 'sticker'

/** Printable designs and their real page size (the browser prints/saves PDF at this size). */
export const PRINT_TEMPLATES: Record<PrintTemplate, { label: string; page: string; hint: string }> = {
  card: { label: 'Calling cards (10 per A4)', page: 'A4', hint: 'Print on 220–250 gsm card stock, cut along the guides. 3.5 × 2 in each.' },
  flyer: { label: 'Flyer A5 (2 per A4)', page: 'A4', hint: 'Plain or glossy A4; cut in half. For sari-sari stores, barangay halls, deliveries.' },
  tarp: { label: 'Tarpaulin 6 × 3 ft', page: '72in 36in', hint: '“Save as PDF” and send the file to the tarp printer — it stays sharp at full size.' },
  truck: { label: 'Truck sticker 24 × 8 in', page: '24in 8in', hint: 'Vinyl sticker for the truck doors or tailgate. The QR is 6 in — scannable from a few meters.' },
  sticker: { label: 'Small stickers 3 × 3 in (6 per A4)', page: 'A4', hint: 'Sticker paper; put on delivered sacks, receipts, bundles.' },
}

/** Default template for each channel. */
export const CHANNEL_TEMPLATE: Record<QrChannel, PrintTemplate> = {
  card: 'card', referrer: 'card', flyer: 'flyer', tarp: 'tarp', truck: 'truck', sticker: 'sticker', receipt: 'sticker', other: 'flyer',
}

const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'
/** Short, readable code: channel letter + 5 random characters (e.g. "c7k2qa"). */
export function newQrCode(channel: QrChannel): string {
  const bytes = crypto.getRandomValues(new Uint8Array(5))
  return channel[0] + Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('')
}

export const shopBaseUrl = () => (process.env.NEXT_PUBLIC_SHOP_URL ?? 'https://sydconstruct.com').replace(/\/$/, '')
/** What the QR encodes — short, so the code stays easy to scan when printed small. */
export const qrTargetUrl = (code: string) => `${shopBaseUrl()}/r/${code}`
