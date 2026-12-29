// Print designer: the design model, print sizes, colour themes and ready-made
// templates for calling cards, tarps, banners, notices, signs, flyers and
// stickers. A design is drawn at its REAL size (CSS inches) by
// components/print/print-design-canvas.tsx, so the same drawing is used for
// the editor preview, printing / "Save as PDF", and image downloads.

export type PrintFormatId =
  | 'card' | 'sticker3' | 'a6' | 'a5' | 'a5l' | 'a4' | 'a4l' | 'a3'
  | 'sign12x18' | 'sign18x12' | 'truck'
  | 'tarp3x2' | 'tarp4x3' | 'tarp6x3' | 'tarp8x4' | 'tarp10x5'
  | 'banner2x5' | 'banner3x6' | 'custom'

export interface PrintFormat {
  label: string
  group: 'Small prints' | 'Paper' | 'Signs' | 'Tarpaulin & banners'
  /** Real size in inches */
  w: number
  h: number
  /** Small pieces are tiled on a sheet with cut guides: page size + grid. */
  sheet?: { page: string; pw: number; ph: number; cols: number; rows: number }
  hint: string
}

const A4 = { page: 'A4', pw: 8.27, ph: 11.69 }
const A4L = { page: 'A4 landscape', pw: 11.69, ph: 8.27 }

export const PRINT_FORMATS: Record<PrintFormatId, PrintFormat> = {
  card: { label: 'Calling card 3.5 × 2 in', group: 'Small prints', w: 3.5, h: 2, sheet: { ...A4, cols: 2, rows: 5 }, hint: '10 per A4. Print on 220–250 gsm card stock and cut along the guides.' },
  sticker3: { label: 'Sticker 3 × 3 in', group: 'Small prints', w: 3, h: 3, sheet: { ...A4, cols: 2, rows: 3 }, hint: '6 per A4 sticker paper. For sacks, bundles and receipts.' },
  a6: { label: 'A6 card / shelf sign', group: 'Small prints', w: 4.13, h: 5.83, sheet: { ...A4, cols: 2, rows: 2 }, hint: '4 per A4. Shelf signs, counter cards, small flyers.' },
  a5: { label: 'Flyer A5 (portrait)', group: 'Paper', w: 5.83, h: 8.27, sheet: { ...A4L, cols: 2, rows: 1 }, hint: '2 per A4; cut in half.' },
  a5l: { label: 'Flyer A5 (landscape)', group: 'Paper', w: 8.27, h: 5.83, sheet: { ...A4, cols: 1, rows: 2 }, hint: '2 per A4; cut in half.' },
  a4: { label: 'A4 notice / poster', group: 'Paper', w: 8.27, h: 11.69, hint: 'Any office printer. Notices, posters, price lists.' },
  a4l: { label: 'A4 landscape', group: 'Paper', w: 11.69, h: 8.27, hint: 'Any office printer.' },
  a3: { label: 'A3 poster', group: 'Paper', w: 11.69, h: 16.54, hint: 'Print shop or A3 printer.' },
  sign12x18: { label: 'Sign 12 × 18 in (portrait)', group: 'Signs', w: 12, h: 18, hint: 'Sintra board or sticker on board. Send the PDF to the print shop.' },
  sign18x12: { label: 'Sign 18 × 12 in (landscape)', group: 'Signs', w: 18, h: 12, hint: 'Sintra board or sticker on board. Send the PDF to the print shop.' },
  truck: { label: 'Truck sticker 24 × 8 in', group: 'Signs', w: 24, h: 8, hint: 'Vinyl sticker for truck doors or tailgate.' },
  tarp3x2: { label: 'Tarpaulin 3 × 2 ft', group: 'Tarpaulin & banners', w: 36, h: 24, hint: 'Send the PDF (or the print-quality JPG) to the tarp printer.' },
  tarp4x3: { label: 'Tarpaulin 4 × 3 ft', group: 'Tarpaulin & banners', w: 48, h: 36, hint: 'Send the PDF (or the print-quality JPG) to the tarp printer.' },
  tarp6x3: { label: 'Tarpaulin 6 × 3 ft', group: 'Tarpaulin & banners', w: 72, h: 36, hint: 'Send the PDF (or the print-quality JPG) to the tarp printer.' },
  tarp8x4: { label: 'Tarpaulin 8 × 4 ft', group: 'Tarpaulin & banners', w: 96, h: 48, hint: 'Send the PDF (or the print-quality JPG) to the tarp printer.' },
  tarp10x5: { label: 'Tarpaulin 10 × 5 ft', group: 'Tarpaulin & banners', w: 120, h: 60, hint: 'Send the PDF (or the print-quality JPG) to the tarp printer.' },
  banner2x5: { label: 'Standee banner 2 × 5 ft', group: 'Tarpaulin & banners', w: 24, h: 60, hint: 'Roll-up / X-stand banner. Send the PDF to the printer.' },
  banner3x6: { label: 'Vertical banner 3 × 6 ft', group: 'Tarpaulin & banners', w: 36, h: 72, hint: 'Hanging vertical tarp. Send the PDF to the printer.' },
  custom: { label: 'Custom size', group: 'Tarpaulin & banners', w: 24, h: 36, hint: 'Your own size. Send the PDF to the printer.' },
}

export const FORMAT_GROUPS: PrintFormat['group'][] = ['Small prints', 'Paper', 'Signs', 'Tarpaulin & banners']

export type LayoutId = 'bold' | 'photo' | 'photo_bg' | 'notice' | 'card' | 'sign'

export const LAYOUTS: Record<LayoutId, { label: string; hint: string }> = {
  bold: { label: 'Bold', hint: 'Big headline on colour, phone strip and QR' },
  photo: { label: 'Photo + text', hint: 'Photo on one side, text on the other' },
  photo_bg: { label: 'Full photo', hint: 'Photo fills the design, text on top' },
  notice: { label: 'Notice', hint: 'Formal announcement with a header bar' },
  card: { label: 'Calling card', hint: 'Name, role, contact and QR' },
  sign: { label: 'Sign', hint: 'One huge message, readable from far' },
}

export type ThemeId = 'syd' | 'yellow' | 'white' | 'red' | 'green' | 'blue' | 'black'

export interface PrintTheme {
  label: string
  bg: string
  fg: string
  muted: string
  accent: string
  /** How the highlighted words look */
  mark: { color: string; background?: string }
  /** Contact strip */
  band: { bg: string; fg: string }
}

const Y = '#FFC107'
const S = '#0F172A'

export const THEMES: Record<ThemeId, PrintTheme> = {
  syd: { label: 'SYD dark', bg: S, fg: '#FFFFFF', muted: '#CBD5E1', accent: Y, mark: { color: Y }, band: { bg: Y, fg: S } },
  yellow: { label: 'SYD yellow', bg: Y, fg: S, muted: '#422006', accent: S, mark: { color: Y, background: S }, band: { bg: S, fg: '#FFFFFF' } },
  white: { label: 'Clean white', bg: '#FFFFFF', fg: S, muted: '#475569', accent: '#B45309', mark: { color: S, background: Y }, band: { bg: S, fg: '#FFFFFF' } },
  red: { label: 'Sale red', bg: '#B91C1C', fg: '#FFFFFF', muted: '#FECACA', accent: Y, mark: { color: Y }, band: { bg: Y, fg: '#7F1D1D' } },
  green: { label: 'Green', bg: '#14532D', fg: '#FFFFFF', muted: '#BBF7D0', accent: Y, mark: { color: Y }, band: { bg: Y, fg: '#14532D' } },
  blue: { label: 'Blue', bg: '#1E3A8A', fg: '#FFFFFF', muted: '#BFDBFE', accent: Y, mark: { color: Y }, band: { bg: Y, fg: '#1E3A8A' } },
  black: { label: 'Black & yellow', bg: '#0A0A0A', fg: Y, muted: '#E5E5E5', accent: '#FFFFFF', mark: { color: '#0A0A0A', background: Y }, band: { bg: Y, fg: '#0A0A0A' } },
}

export type Arrow = 'none' | 'left' | 'right' | 'up' | 'down'

export interface PrintDesignData {
  layout: LayoutId
  theme: ThemeId
  kicker: string
  headline: string
  /** Words inside the headline drawn in the accent colour */
  highlight: string
  sub: string
  bullets: string[]
  body: string
  badge: string
  cta: string
  phone: string
  address: string
  website: string
  footer: string
  showLogo: boolean
  showPhone: boolean
  showAddress: boolean
  showWebsite: boolean
  /** '' = no QR, 'site' = plain website QR, otherwise a qr_links code */
  qr: string
  photoUrl: string
  photoPrompt: string
  arrow: Arrow
  /** Manual text size, 0.7–1.4 */
  textScale: number
  /** Custom size in inches (format 'custom') */
  customW?: number
  customH?: number
}

export const DEFAULT_SITE = 'sydconstruct.com'

export function blankDesign(): PrintDesignData {
  return {
    layout: 'bold', theme: 'syd', kicker: '', headline: 'SYD Construction Supplies', highlight: '', sub: '',
    bullets: [], body: '', badge: '', cta: 'Tawag / Text:', phone: '', address: '', website: DEFAULT_SITE, footer: '',
    showLogo: true, showPhone: true, showAddress: false, showWebsite: true, qr: '', photoUrl: '', photoPrompt: '',
    arrow: 'none', textScale: 1,
  }
}

export function formatSize(format: PrintFormatId, d: Pick<PrintDesignData, 'customW' | 'customH'>) {
  const f = PRINT_FORMATS[format] ?? PRINT_FORMATS.a4
  if (format === 'custom') {
    const w = Math.min(240, Math.max(1, Number(d.customW) || f.w))
    const h = Math.min(240, Math.max(1, Number(d.customH) || f.h))
    return { w, h }
  }
  return { w: f.w, h: f.h }
}

export const ITEMS_LINE = 'Semento · Hollow blocks · Bakal · G.I. sheet · Plywood · Pintura · Tubo'

export interface PrintTemplate {
  id: string
  label: string
  group: 'Calling cards' | 'Tarps & banners' | 'Notices' | 'Signs' | 'Flyers & posters' | 'Stickers'
  format: PrintFormatId
  data: Partial<PrintDesignData>
}

export const TEMPLATE_GROUPS: PrintTemplate['group'][] = ['Calling cards', 'Tarps & banners', 'Notices', 'Signs', 'Flyers & posters', 'Stickers']

export const PRINT_TEMPLATES_GALLERY: PrintTemplate[] = [
  // Calling cards
  { id: 'card-store', label: 'Store calling card', group: 'Calling cards', format: 'card', data: { layout: 'card', theme: 'white', headline: 'SYD Construction Supplies', sub: 'Hardware & construction materials', bullets: [ITEMS_LINE], cta: 'Tawag / Text:', showAddress: true, qr: 'site' } },
  { id: 'card-person', label: 'Staff / agent card', group: 'Calling cards', format: 'card', data: { layout: 'card', theme: 'syd', kicker: 'SYD Construction Supplies', headline: 'Juan Dela Cruz', sub: 'Sales & Delivery', bullets: ['Libreng quotation sa listahan mo'], cta: 'Tawag / Text:', showAddress: true, qr: 'site' } },
  { id: 'card-yellow', label: 'Yellow bold card', group: 'Calling cards', format: 'card', data: { layout: 'card', theme: 'yellow', headline: 'SYD Construction Supplies', sub: 'May delivery · Kumpleto sa materyales', bullets: [ITEMS_LINE], cta: 'I-text ang listahan:', qr: 'site' } },

  // Tarps & banners
  { id: 'tarp-store', label: 'Store tarp', group: 'Tarps & banners', format: 'tarp6x3', data: { layout: 'bold', theme: 'syd', kicker: 'Hardware & Construction Supplies', headline: 'SYD Construction Supplies', highlight: 'Supplies', sub: ITEMS_LINE, cta: 'May listahan? Tawag o text:', showAddress: true, qr: 'site' } },
  { id: 'tarp-delivery', label: 'Delivery tarp (photo)', group: 'Tarps & banners', format: 'tarp8x4', data: { layout: 'photo', theme: 'syd', kicker: 'SYD Construction Supplies', headline: 'Hatid namin sa site mo!', highlight: 'site mo!', sub: 'Semento, hollow blocks, bakal, buhangin at graba', bullets: ['I-text ang listahan', 'Ipe-presyo namin agad', 'Ihahatid sa site'], cta: 'Tawag / Text:', photoPrompt: 'small truck loaded with cement bags and hollow blocks parked at a rural house construction site, Bukidnon countryside', qr: 'site' } },
  { id: 'tarp-sale', label: 'Promo / sale tarp', group: 'Tarps & banners', format: 'tarp6x3', data: { layout: 'bold', theme: 'red', kicker: 'SYD Construction Supplies', headline: 'Bagong stock!', highlight: 'stock!', sub: 'WPC panels · PVC ceiling · Polycarbonate · Colored roofing', badge: 'BAGO!', cta: 'Tawag / Text:', qr: 'site' } },
  { id: 'banner-standee', label: 'Standee banner', group: 'Tarps & banners', format: 'banner2x5', data: { layout: 'bold', theme: 'syd', kicker: 'SYD Construction Supplies', headline: 'Kumpleto sa materyales', highlight: 'materyales', bullets: ['Semento & hollow blocks', 'Bakal & G.I. sheets', 'Plywood & coco lumber', 'Pintura & tubo', 'Buhangin & graba'], cta: 'Tawag / Text:', qr: 'site' } },
  { id: 'banner-photo', label: 'Vertical photo banner', group: 'Tarps & banners', format: 'banner3x6', data: { layout: 'photo_bg', theme: 'syd', kicker: 'Magpapatayo ng bahay?', headline: 'Dito na sa SYD', highlight: 'SYD', sub: 'Isang text lang, kumpleto na ang materyales mo', cta: 'Tawag / Text:', photoPrompt: 'filipino family standing in front of their newly built concrete house, warm afternoon light, rural Bukidnon', qr: 'site' } },

  // Notices
  { id: 'notice-closed', label: 'Closed / holiday notice', group: 'Notices', format: 'a4', data: { layout: 'notice', theme: 'white', kicker: 'PAALALA', headline: 'SARADO PO KAMI', highlight: 'SARADO', sub: 'Disyembre 31 – Enero 1', body: 'Babalik po kami sa Enero 2, 8:00 AM. Maaari pa rin kayong mag-text ng inyong listahan at sasagutin namin pagbalik. Salamat po at Manigong Bagong Taon!', footer: '— Pamunuan ng SYD Construction Supplies', showWebsite: false } },
  { id: 'notice-hours', label: 'Store hours', group: 'Notices', format: 'a4', data: { layout: 'notice', theme: 'white', kicker: 'ORAS NG TINDAHAN', headline: 'Bukas Kami', highlight: 'Bukas', bullets: ['Lunes – Sabado: 7:00 AM – 6:00 PM', 'Linggo: 8:00 AM – 12:00 NN'], body: 'Para sa delivery, mag-text ng listahan bago mag-3:00 PM.', footer: 'Salamat po!', showWebsite: false } },
  { id: 'notice-policy', label: 'Store policy notice', group: 'Notices', format: 'a4', data: { layout: 'notice', theme: 'white', kicker: 'PAALALA SA LAHAT', headline: 'Bilangin at suriin bago umalis', highlight: 'suriin', bullets: ['Suriin ang dami at sukat ng items', 'Itago ang resibo para sa palit o balik', 'Walang palit kapag walang resibo'], footer: '— Pamunuan', showPhone: false, showWebsite: false } },
  { id: 'notice-hiring', label: 'Hiring notice', group: 'Notices', format: 'a4', data: { layout: 'notice', theme: 'yellow', kicker: 'WE ARE HIRING', headline: 'Hiring: Helper at Driver', highlight: 'Helper at Driver', bullets: ['Masipag at mapagkakatiwalaan', 'Driver: may professional license', 'Taga-Talakag o malapit'], body: 'Magdala ng resume at valid ID sa tindahan.', footer: '', showWebsite: false } },

  // Signs
  { id: 'sign-arrow', label: 'Direction sign', group: 'Signs', format: 'sign18x12', data: { layout: 'sign', theme: 'yellow', headline: 'BODEGA', sub: 'Loading area', arrow: 'right', showLogo: false, showPhone: false, showWebsite: false } },
  { id: 'sign-cashier', label: 'Cashier sign', group: 'Signs', format: 'sign18x12', data: { layout: 'sign', theme: 'syd', headline: 'CASHIER', sub: 'Magbayad dito', arrow: 'down', showLogo: true, showPhone: false, showWebsite: false } },
  { id: 'sign-road', label: 'Roadside sign', group: 'Signs', format: 'sign12x18', data: { layout: 'sign', theme: 'yellow', kicker: 'SYD Construction Supplies', headline: '200 M', sub: 'Hardware · Construction materials', arrow: 'up', showLogo: true, showPhone: true, showWebsite: false } },
  { id: 'sign-truck', label: 'Truck sticker', group: 'Signs', format: 'truck', data: { layout: 'bold', theme: 'yellow', headline: 'SYD Construction Supplies', sub: 'Order ng materyales? I-text ang listahan:', cta: '', qr: 'site', showWebsite: false } },

  // Flyers & posters
  { id: 'flyer-list', label: '"Send your list" flyer', group: 'Flyers & posters', format: 'a5l', data: { layout: 'bold', theme: 'syd', kicker: 'SYD Construction Supplies', headline: 'May listahan ka ng materyales?', highlight: 'materyales?', bullets: ['Kunan ng litrato ang listahan mo', 'I-text o i-scan ang QR', 'Ipe-presyo namin — tatawagan ka namin'], cta: 'Tawag / Text:', qr: 'site' } },
  { id: 'flyer-product', label: 'Product promo flyer', group: 'Flyers & posters', format: 'a5', data: { layout: 'photo', theme: 'white', kicker: 'Bagong dating', headline: 'WPC Wall Panels', highlight: 'WPC', sub: 'Pang-interior at exterior, hindi inaanay', bullets: ['Maraming kulay', 'Madaling ikabit', 'Matibay sa ulan at araw'], cta: 'Tawag / Text:', photoPrompt: 'modern living room wall finished with wood-look WPC wall panels, warm interior lighting', qr: 'site' } },
  { id: 'poster-price', label: 'Price list board', group: 'Flyers & posters', format: 'a4l', data: { layout: 'notice', theme: 'syd', kicker: 'PRESYO NGAYONG LINGGO', headline: 'Price List', bullets: ['Semento — ₱___ / bag', 'Hollow blocks 4" — ₱___ / pc', 'Bakal 10mm — ₱___ / pc', 'Buhangin — ₱___ / cu.m'], footer: 'Presyo ay maaaring magbago nang walang abiso.', showWebsite: false } },
  { id: 'poster-kits', label: 'Wall & roof kit poster', group: 'Flyers & posters', format: 'a3', data: { layout: 'bold', theme: 'green', kicker: 'Pader o bubong?', headline: 'Isang text, kumpleto na', highlight: 'kumpleto', sub: 'Sabihin ang sukat — kami na ang magbibilang ng materyales.', bullets: ['Wall kit: semento, hollow blocks, bakal, buhangin', 'Roof kit: G.I. sheet, purlins, tornilyo, flashing'], cta: 'Tawag / Text:', qr: 'site' } },

  // Stickers
  { id: 'sticker-qr', label: 'QR sticker', group: 'Stickers', format: 'sticker3', data: { layout: 'card', theme: 'white', headline: 'SYD Construction Supplies', sub: 'I-scan o i-text ang listahan', cta: '', qr: 'site', showWebsite: false } },
  { id: 'sticker-thanks', label: 'Thank-you sticker', group: 'Stickers', format: 'sticker3', data: { layout: 'sign', theme: 'yellow', kicker: 'Salamat po!', headline: 'SYD', sub: 'Order ulit? I-text kami', showLogo: false } },
]

export function templateById(id: string | null | undefined) {
  return PRINT_TEMPLATES_GALLERY.find((t) => t.id === id) ?? null
}

/**
 * Pixels per inch for downloads. "print" keeps a size a printer accepts
 * (300 dpi small, 150 medium, 100 for tarps) without passing the browser's
 * canvas limit; "share" is a phone-friendly image (longest side 2048 px).
 */
export function exportDpi(w: number, h: number, kind: 'print' | 'share') {
  const longest = Math.max(w, h)
  if (kind === 'share') return 2048 / longest
  const dpi = longest <= 12 ? 300 : longest <= 36 ? 150 : 100
  const maxSide = 12000
  const maxArea = 80_000_000
  return Math.min(dpi, maxSide / longest, Math.sqrt(maxArea / (w * h)))
}

/** Image URL as loaded inside a design: proxied so printing and downloads don't hit CORS. */
export function designImageSrc(url: string) {
  if (!url) return ''
  if (url.startsWith('/') || url.startsWith('data:') || url.startsWith('blob:')) return url
  return `/api/print-kit/image?url=${encodeURIComponent(url)}`
}
