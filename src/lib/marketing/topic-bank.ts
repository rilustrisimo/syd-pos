// Topics for the reels that aren't problem → fix stories: educational
// explainers, history of the materials we sell, and "did you know" / myth vs
// fact posts. Like the problem bank, each topic carries the facts the script
// must stay within (so Gemini doesn't invent history or numbers) and points at
// products the store carries. Add topics here as staff think of them, and
// double-check any new fact before adding it.

import type { ContentAudience } from '@/hooks/useContentIdeas'
import type { CastId } from '@/lib/marketing/cast'

export type TopicKind = 'educational' | 'historical' | 'informative'

/** Reel type picked in the planner: the problem → fix story, one of the topic kinds, or a rotation. */
export type ReelKind = 'problem_fix' | TopicKind
export type ReelKindChoice = ReelKind | 'mix'
export const REEL_KINDS: Record<ReelKind, { label: string; style: 'story' | 'explainer' | 'history' | 'did_you_know' }> = {
  problem_fix: { label: 'Problem → fix', style: 'story' },
  educational: { label: 'Educational', style: 'explainer' },
  historical: { label: 'Historical', style: 'history' },
  informative: { label: 'Did you know', style: 'did_you_know' },
}
export const isReelKindChoice = (v: unknown): v is ReelKindChoice => v === 'mix' || (typeof v === 'string' && v in REEL_KINDS)

export interface Topic {
  id: string
  kind: TopicKind
  title: string
  audience: ContentAudience
  /** Who presents it on screen. */
  host: CastId
  /** The facts the script is built on — the only facts it may state. */
  facts: string
  product_keywords: string[]
}

export const TOPIC_BANK: Topic[] = [
  // ── Educational: how things work, how much to buy, how to choose ──
  { id: 'edu-concrete-mix', kind: 'educational', title: 'Gaano karaming semento, buhangin at graba sa 1 cubic meter', audience: 'contractor', host: 'joy',
    facts: 'Common Class A mix is 1:2:4 (cement:sand:gravel). For 1 cubic meter of Class A concrete, the usual estimate is about 9 bags of 40kg cement, 0.5 cubic meter of sand and 1 cubic meter of gravel. Too much water makes it weaker. Always follow the engineer\'s plan.', product_keywords: ['cement', 'sand', 'gravel'] },
  { id: 'edu-chb-per-sqm', kind: 'educational', title: 'Ilang hollow blocks sa isang square meter ng pader', audience: 'family_build', host: 'ben',
    facts: 'Standard hollow blocks are about 40cm x 20cm, so a square meter of wall needs about 12.5 blocks. Add a few extra (about 5%) for breakage and cuts. Measure wall length x height, minus doors and windows.', product_keywords: ['hollow block', 'cement', 'sand'] },
  { id: 'edu-gi-gauge', kind: 'educational', title: 'Paano pumili ng kapal ng yero (gauge)', audience: 'family_build', host: 'lyn',
    facts: 'For G.I. sheets, a LOWER gauge number means a THICKER sheet (gauge 24 is thicker than gauge 26). Thicker sheets resist dents and wind better and last longer. Pre-painted sheets add a paint layer over the zinc coating.', product_keywords: ['G.I. sheet', 'pre-painted', 'roofing'] },
  { id: 'edu-wire-sizes', kind: 'educational', title: 'Tamang laki ng wire sa bahay', audience: 'family_build', host: 'lyn',
    facts: 'Wire is named by its number (gauge), with its mm² size: common house practice is THHN #14 (2.0 mm²) for lighting circuits, THHN #12 (3.5 mm²) for convenience outlets, and THHN #10 (5.5 mm²) or bigger (#8 = 8.0 mm²) for aircon and heavy appliances. A smaller number means a thicker wire. Thin wire on a heavy load heats up. Have a licensed electrician plan and install the wiring.', product_keywords: ['THHN', 'electrical wire', 'breaker'] },
  { id: 'edu-curing', kind: 'educational', title: 'Bakit kailangang basain ang bagong buhos (curing)', audience: 'contractor', host: 'joy',
    facts: 'Cement hardens through a chemical reaction with water (hydration), not by drying. Keeping new concrete moist for about 7 days lets it reach its strength and prevents surface cracks. Concrete reaches its design strength at about 28 days.', product_keywords: ['cement', 'sand', 'gravel'] },
  { id: 'edu-plywood-types', kind: 'educational', title: 'Ordinary vs marine plywood: alin ang para saan', audience: 'family_build', host: 'ben',
    facts: 'Ordinary plywood is for dry, indoor uses like cabinets and dividers. Marine plywood uses water-resistant glue, so it suits wet areas like kitchens, bathrooms and formwork. Fiber cement board is another option for walls and ceilings in wet areas.', product_keywords: ['marine plywood', 'plywood', 'fiber cement'] },
  { id: 'edu-pvc-colors', kind: 'educational', title: 'Bakit may asul at orange na PVC pipe', audience: 'family_build', host: 'lyn',
    facts: 'In the Philippines, blue PVC pipes are commonly the pressure pipes for water supply, while orange PVC pipes are for sanitary and drainage lines. Use the right pipe and the matching solvent cement and fittings.', product_keywords: ['PVC pipe', 'fittings', 'solvent cement'] },
  { id: 'edu-rebar-basics', kind: 'educational', title: 'Rebar basics: ano ang 10mm, 12mm at 16mm', audience: 'contractor', host: 'joy',
    facts: 'Deformed bars are sized by diameter in millimeters (10mm, 12mm, 16mm and up). The ridges grip the concrete. Bigger loads need bigger bars and closer spacing, as set in the structural plan. Tie wire holds the bars in place while pouring.', product_keywords: ['deformed bar', 'rebar', 'tie wire'] },

  // ── Historical: where our materials and building ways come from ──
  { id: 'his-portland-cement', kind: 'historical', title: 'Ang pinagmulan ng Portland cement', audience: 'general', host: 'lyn',
    facts: 'Portland cement was patented in England by Joseph Aspdin in 1824. He named it after Portland stone, a building stone it resembled when set. Today it is the most common cement in the world, including the bags we sell.', product_keywords: ['cement'] },
  { id: 'his-roman-concrete', kind: 'historical', title: 'Ang 1,900 taong gulang na concrete dome', audience: 'contractor', host: 'joy',
    facts: 'The Romans built with concrete made from lime and volcanic ash. The Pantheon in Rome, finished around 126 AD, has an unreinforced concrete dome that still stands today. Modern concrete adds steel bars to carry tension.', product_keywords: ['cement', 'rebar'] },
  { id: 'his-reinforced-concrete', kind: 'historical', title: 'Ang hardinero na nag-imbento ng reinforced concrete', audience: 'contractor', host: 'joy',
    facts: 'Joseph Monier, a French gardener, patented concrete flower pots reinforced with iron mesh in 1867, because plain clay and concrete pots cracked. The same idea — steel inside concrete — is what makes our columns and slabs strong today.', product_keywords: ['rebar', 'deformed bar', 'cement'] },
  { id: 'his-yero-word', kind: 'historical', title: 'Bakit "yero" ang tawag natin sa G.I. sheet', audience: 'general', host: 'ben',
    facts: '"Yero" comes from the Spanish word "hierro", meaning iron. Corrugated iron sheets were patented in Britain in 1829 by Henry Robinson Palmer; the waves make a thin sheet stiff. Galvanizing — coating iron with zinc against rust — is why we call it G.I. (galvanized iron).', product_keywords: ['G.I. sheet', 'roofing'] },
  { id: 'his-bahay-kubo-bato', kind: 'historical', title: 'Mula bahay kubo hanggang bahay na bato', audience: 'family_build', host: 'ben',
    facts: 'The bahay kubo was raised on stilts for air flow and floods, made of bamboo and nipa. In the Spanish era, the bahay na bato kept that idea: a stone lower floor and a wooden upper floor with wide windows. Today\'s houses use hollow blocks, concrete and G.I. roofing — but raised floors, ventilation and wide eaves are still smart in our climate.', product_keywords: ['hollow block', 'G.I. sheet', 'lumber'] },
  { id: 'his-galvanizing', kind: 'historical', title: 'Paano naimbento ang galvanizing laban sa kalawang', audience: 'general', host: 'lyn',
    facts: 'Hot-dip galvanizing — dipping iron in melted zinc — was patented in France in 1837 by Stanislas Sorel. The zinc rusts first and protects the steel underneath. It is used on our G.I. sheets, G.I. pipes and tie wire.', product_keywords: ['G.I. sheet', 'G.I. pipe', 'tie wire'] },

  // ── Informative: did you know / myth vs fact ──
  { id: 'info-more-water-weaker', kind: 'informative', title: 'Myth: mas maraming tubig, mas madaling ibuhos = okay lang', audience: 'contractor', host: 'joy',
    facts: 'Myth vs fact: extra water makes concrete easier to pour but weaker and more prone to cracks. Strength depends on the right water-to-cement ratio and proper curing, not just on adding more cement.', product_keywords: ['cement', 'sand', 'gravel'] },
  { id: 'info-concrete-keeps-hardening', kind: 'informative', title: 'Alam mo ba? Patuloy na tumitibay ang concrete', audience: 'general', host: 'joy',
    facts: 'Did you know: concrete keeps getting stronger long after it is poured. Engineers design for its strength at 28 days, but it continues to harden slowly for years if moisture remains.', product_keywords: ['cement'] },
  { id: 'info-roofing-washer', kind: 'informative', title: 'Bakit may goma ang roofing screw', audience: 'family_build', host: 'lyn',
    facts: 'Did you know: the rubber washer on a roofing screw seals the hole so rainwater can\'t get in, and the screw grips better than a plain nail in wind. Screws go on the top of the wave (the crest), not the valley where water flows.', product_keywords: ['roofing screw', 'G.I. sheet'] },
  { id: 'info-led-savings', kind: 'informative', title: 'Alam mo ba? Gaano katipid ang LED', audience: 'family_build', host: 'ben',
    facts: 'Did you know: an LED bulb uses roughly 75–80% less electricity than an old incandescent bulb for the same light, and lasts many times longer. It also gives off much less heat.', product_keywords: ['LED bulb', 'bulb'] },
  { id: 'info-rust-on-rebar', kind: 'informative', title: 'Myth: lahat ng may kalawang na bakal, sira na', audience: 'contractor', host: 'joy',
    facts: 'Myth vs fact: a light, even surface rust on rebar is common and usually fine once cleaned of loose bits. Flaky, scaling rust that reduces the bar\'s size is not. Store bars off the ground and covered to avoid it.', product_keywords: ['rebar', 'deformed bar'] },
  { id: 'info-cement-shelf-life', kind: 'informative', title: 'Alam mo ba? May "expiry" din ang semento', audience: 'contractor', host: 'lyn',
    facts: 'Did you know: cement absorbs moisture from the air and slowly loses strength in storage, especially in the rainy season. Lumps that don\'t crumble between the fingers mean it has started to set. Store bags off the floor, covered, and buy only what you need.', product_keywords: ['cement'] },
  { id: 'info-bamboo-strength', kind: 'informative', title: 'Alam mo ba? Ang tibay ng kawayan', audience: 'business_farm', host: 'ramon',
    facts: 'Did you know: bamboo is very strong in tension for its weight, which is why it has long been used for farm structures. But it rots and gets insects when it touches wet ground — on farms, posts last much longer as G.I. pipe or concrete, with bamboo above ground.', product_keywords: ['G.I. pipe', 'cement', 'lumber'] },
]

const KIND_RULE: Record<TopicKind, string> = {
  educational: 'an EDUCATIONAL explainer: hook question → 2–4 clear steps or facts (numbers on screen) → how SYD helps (product/quote) → call to action',
  historical: 'a HISTORICAL story: hook ("Alam mo ba kung saan galing…") → the history in 2–3 beats (who, when, why) → how it connects to what we build with today at SYD → call to action',
  informative: 'a DID YOU KNOW / MYTH vs FACT reel: hook with the surprising fact or the myth → the explanation in 2–3 beats → the practical takeaway with SYD products → call to action',
}

export function topicKindRule(kind: TopicKind) { return KIND_RULE[kind] }

const shuffle = <T,>(a: T[]) => a.map((x) => ({ x, r: Math.random() })).sort((p, q) => p.r - q.r).map((p) => p.x)

/** How well a topic matches free text (owner's note): shared words. */
function topicScore(t: Topic, text: string): number {
  const hay = `${t.id.replace(/-/g, ' ')} ${t.title} ${t.facts} ${t.product_keywords.join(' ')}`.toLowerCase()
  return (text.toLowerCase().match(/[a-z0-9.]{4,}/g) ?? []).reduce((n, w) => n + (hay.includes(w) ? 1 : 0), 0)
}

/** Picks a topic of this kind, skipping recently used ones, preferring the note. */
export function pickTopic(kind: TopicKind, opts: { recent?: Set<string>; used?: Set<string>; note?: string } = {}): Topic | null {
  const all = TOPIC_BANK.filter((t) => t.kind === kind && !opts.used?.has(t.id))
  const fresh = all.filter((t) => !opts.recent?.has(t.id))
  const pool = fresh.length ? fresh : all
  if (!pool.length) return null
  const note = opts.note?.trim()
  if (note) {
    const best = pool.map((t) => ({ t, s: topicScore(t, note) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s)[0]
    if (best) return best.t
  }
  return shuffle(pool)[0]
}

/** The order reel kinds rotate in for "mix". */
export const MIX_ORDER: ReelKind[] = ['problem_fix', 'educational', 'informative', 'historical']
