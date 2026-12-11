// Texting past customers (Marketing → Text customers). Groups come from
// winback_candidates() (migration 00125): how often each customer buys,
// when they last bought, what they buy. Texts go out from the store phone,
// a few at a time, always with "Reply STOP". Plain data — client and server.

import { STORE_CALL_NUMBER } from '@/lib/marketing/brand'

export interface WinbackCandidate {
  customer_id: string
  name: string
  phone: string
  orders: number
  revenue: number
  first_at: string
  last_at: string
  usual_gap_days: number | null
  days_since: number
  outstanding: number
  can_text: boolean
  last_texted_at: string | null
  categories: string[]
}

export type WinbackSegment = 'slipping' | 'regular' | 'new_buyer' | 'lapsed' | 'roofing'

export const WINBACK_SEGMENTS: Record<WinbackSegment, { label: string; who: string; brief: string }> = {
  slipping: {
    label: 'Overdue regulars',
    who: 'Bought 2+ times, but it’s been much longer than their usual gap (up to 6 months).',
    brief: 'A contractor or regular who usually orders every few weeks has gone quiet. Check in warmly about their project, remind them we can deliver, invite them to text their next list.',
  },
  regular: {
    label: 'Active regulars',
    who: 'Bought 3+ times and still buying on their usual rhythm.',
    brief: 'A loyal regular. Thank them sincerely; let them know they can text their list anytime for a quick quote and delivery.',
  },
  new_buyer: {
    label: 'New buyers (last 30 days)',
    who: 'First purchase in the last 30 days.',
    brief: 'A first-time buyer. Thank them, invite them to save this number and text their materials list next time.',
  },
  lapsed: {
    label: 'Lapsed (6+ months)',
    who: 'No purchase in more than 6 months.',
    brief: 'Someone who hasn’t bought in a long time. Friendly "kumusta" — we have complete materials and delivery; text the list for a quote.',
  },
  roofing: {
    label: 'Roofing buyers (rainy season)',
    who: 'Bought roofing, G.I. sheets, gutters or sealant before.',
    brief: 'Before the rainy season: suggest checking their roof for rust, loose screws and leaks; we have sealant, screws and G.I. sheets; text a photo of the problem for advice.',
  },
}

const ROOFING = /roof|bubong|g\.?\s?i\.?\b|sheet|gutter|sealant|waterproof|purlin|yero/i

export function segmentsOf(c: WinbackCandidate): WinbackSegment[] {
  const out: WinbackSegment[] = []
  const gap = c.usual_gap_days ?? null
  if (c.orders >= 2 && gap && c.days_since > Math.max(1.5 * gap, gap + 7) && c.days_since <= 180) out.push('slipping')
  if (c.orders >= 3 && c.days_since <= Math.max(1.5 * (gap ?? 14), 21)) out.push('regular')
  if (c.orders === 1 && c.days_since <= 30) out.push('new_buyer')
  if (c.days_since > 180) out.push('lapsed')
  if (c.categories.some((k) => ROOFING.test(k))) out.push('roofing')
  return out
}

/** Days between promo texts to the same customer. */
export const TEXT_COOLDOWN_DAYS = 14
/** Promo texts per day from the store SIM (keeps the SIM from being flagged as spam). */
export const DAILY_TEXT_LIMIT = 40
/** Seconds between texts in a batch. */
export const TEXT_SPACING_SECONDS = 30

/** Why a customer is skipped (null = OK to text). */
export function skipReason(c: WinbackCandidate, now = Date.now()): string | null {
  if (!c.can_text) return 'Replied STOP'
  if (c.outstanding > 0) return 'Has an unpaid balance'
  if (c.last_texted_at && now - Date.parse(c.last_texted_at) < TEXT_COOLDOWN_DAYS * 86_400_000) return `Texted in the last ${TEXT_COOLDOWN_DAYS} days`
  return null
}

const firstName = (name: string) => name.trim().split(/\s+/)[0].replace(/[^\p{L}.'-]/gu, '')

export const STOP_FOOTER = `- SYD Construction Supplies ${STORE_CALL_NUMBER.replace('+63 ', '0')}. Reply STOP para hindi na makatanggap.`

/** The text for one customer: {name} filled in, STOP footer always last. */
export function personalize(template: string, c: Pick<WinbackCandidate, 'name'>): string {
  const body = template.replace(/\{name\}/gi, firstName(c.name) || 'po').replace(/\s*-?\s*SYD Construction Supplies[^\n]*STOP[^\n]*$/i, '').trim()
  return `${body}\n${STOP_FOOTER}`
}

/** Ready texts when Gemini isn't available. */
export const FALLBACK_TEXTS: Record<WinbackSegment, string> = {
  slipping: 'Hi {name}! Kumusta po ang project? Kung may kailangan pa kayong materyales, i-text lang ang listahan (o picture) at ipe-presyo namin agad. May delivery po.',
  regular: 'Hi {name}! Salamat po sa tiwala sa SYD. Pag may kailangan kayo, i-text lang ang listahan dito at ihahanda namin ang quote at delivery.',
  new_buyer: 'Hi {name}! Salamat po sa pagbili sa SYD. I-save po ang number na ito — next time, i-text lang ang listahan ninyo at ipe-presyo namin.',
  lapsed: 'Hi {name}! Kumusta po? Kumpleto po ang materyales namin at may delivery. May gagawin ba kayo? I-text lang ang listahan para sa quote.',
  roofing: 'Hi {name}! Paparating na ang tag-ulan. Silipin po ang bubong — kalawang, maluwag na turnilyo, tulo? I-text ang picture at tutulungan namin kayo. May sealant at G.I. sheet po kami.',
}
