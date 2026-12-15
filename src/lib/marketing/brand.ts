// Shared context for every Gemini marketing prompt (post drafts, ad
// concepts, daily plans, insight analysis), so they all describe SYD, its
// rules and its customer types the same way. Plain constants — safe to
// import from server routes.

import type { ContentAudience } from '@/hooks/useContentIdeas'

// The number shown on creatives (Canva CTA strip, reel end card) — the
// only phone number a creative may carry, so it's fixed here, never AI-written.
export const STORE_CALL_NUMBER = '+63 945 801 3640'
// Calling or texting comes first in every call to action: customers here
// aren't used to the online quote yet, so the website is the second option.
export const CALL_HEADLINE = `Call or text: ${STORE_CALL_NUMBER}`
export const SITE_LINE = 'or browse products at sydconstruct.com'
// How the AI may refer to the number in text it writes (ideas, captions,
// voiceovers) — pointing to it, never typing it, so it can't come out wrong.
export const CALL_MENTION = 'call or text us (number below)'

// Electrical wire sizes as sold in the Philippines: the AWG number staff and
// electricians ask for, with its metric size (mm²) for knowledge. A smaller
// number is a THICKER wire.
export const WIRE_SIZES: { awg: number; mm2: string; use?: string }[] = [
  { awg: 14, mm2: '2.0', use: 'lighting circuits' },
  { awg: 12, mm2: '3.5', use: 'convenience outlets' },
  { awg: 10, mm2: '5.5', use: 'aircon and heavy appliances' },
  { awg: 8, mm2: '8.0', use: 'heavy appliances, sub-feeders' },
  { awg: 6, mm2: '14' },
  { awg: 4, mm2: '22' },
  { awg: 2, mm2: '30' },
]
const SAY_NUM: Record<number, string> = { 2: 'two', 4: 'four', 6: 'six', 8: 'eight', 10: 'ten', 12: 'twelve', 14: 'fourteen' }
export const WIRE_NAMING = `Electrical wire (THHN / THW): name a size by its NUMBER first, then
its mm² for knowledge — written "THHN #12 (3.5 mm²)", never the mm² alone.
In a voiceover "say" line: "THHN number twelve, o three point five millimeter squared"
(the number in words, "number" not "#"). Smaller number = thicker wire. Sizes:
${WIRE_SIZES.map((w) => `#${w.awg} = ${w.mm2} mm²${w.use ? ` (${w.use})` : ''}`).join(', ')}.
Spoken: ${WIRE_SIZES.slice(0, 4).map((w) => `#${w.awg} "number ${SAY_NUM[w.awg]}"`).join(', ')}.`

export const BUSINESS_CONTEXT = `SYD Construction Supplies Trading is a hardware / construction supplies
store in Talakag, Bukidnon, Philippines. Customers order on sydconstruct.com
by adding items and quantities and submitting a quote request — prices are
NOT shown online; SYD's team messages back the final price and delivery
fee. Cash on delivery within 5km of the store. Top products by profit:
sand and gravel (per cubic meter), hollow blocks, UNION and HOLCIM cement,
rebar (RSB / kabelya), coco lumber, G.I. tubes, GI corrugated sheets,
HardiFlex, phenolic board, tie wire, skim coat.`

export const CONTENT_RULES = `Rules: never state or invent prices, stock levels, discounts, delivery
times, or technical/engineering claims. Captions may be taglish (natural
English + Filipino). Reel voiceover scripts are casual Taglish (no Bisaya —
the text-to-speech voice mispronounces it). Brand colors: dark slate #0F172A,
yellow #FFC107, white. Every call to action puts CALLING OR TEXTING THE
STORE FIRST — local customers trust a phone call and aren't used to online
quotes yet. Ask them to call or text their materials list (or a photo of
it) and SYD's team replies with the price and delivery. sydconstruct.com is
only the second option ("or browse the products on sydconstruct.com") —
never ask people to request a quote on the website. Never write the phone number or a street address
yourself — say "${CALL_MENTION}" in captions and "the number's on screen"
in voiceovers; the store's real number is added to every caption and
creative automatically.
${WIRE_NAMING}`

export const AUDIENCE_BRIEFS: Record<ContentAudience, string> = {
  contractor:
    'Contractors and foremen: buy in bulk and repeatedly, care about getting one quick quote for a whole materials list, reliable supply, and delivery to the site.',
  business_farm:
    'Small businesses and farms in Bukidnon: sari-sari stores and carinderias fixing up or expanding, rental units (paupahan) and boarding houses, store fronts, warehouses, as well as piggery and poultry houses. Care about durable materials, getting everything from one supplier, and delivery to the site.',
  family_build:
    'Families building or renovating a house, often funded by an OFW relative abroad and managed by family at home. Care about trust, clear quotes with no surprises, and knowing exactly what materials a project needs.',
  general: 'General local audience in and around Talakag, Bukidnon.',
}
