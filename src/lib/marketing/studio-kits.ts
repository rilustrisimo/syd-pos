// "Studio 3D" explainer reels: one realistic 3D model built up part by part
// in a dark studio ("Ang 5 layers ng bubong na hindi tumutulo"), with spec
// cards, a LAYER n / 5 pill and word-by-word captions. Each KIT is a model
// the engine (public/reel-templates/_studio3d.js) knows how to build — keep
// the kit ids, part order and count in sync with it.
//
// The script names the parts in this order, the storyboard maps every spoken
// line to a step: 0 = the problem (hook), 1..5 = the parts, 6 = the recap/CTA.
// Plain module (type-only imports) so reel-styles.ts can use it without a cycle.

import type { StudioBeatV2 } from '@/lib/marketing/studio-design'

export type StudioKitId = 'roof' | 'slab' | 'chb_wall' | 'tile_floor' | 'paint_wall' | 'plumbing'

export interface StudioPart { id: string; label: string; fact: string }
export interface StudioKit {
  label: string
  /** The series title idea, e.g. "the 5 layers of a roof that doesn't leak". */
  subject: string
  unit: 'LAYER' | 'STEP'
  problem: string
  parts: StudioPart[]
  /** Product / topic words that point to this kit. */
  match: RegExp
}

export const STUDIO_KITS: Record<StudioKitId, StudioKit> = {
  roof: {
    label: 'Roof that doesn\'t leak', subject: 'the 5 layers of a roof that doesn\'t leak', unit: 'LAYER',
    problem: 'an old rusty roof patched with plastic, leaking in the rain',
    match: /roof|bubong|yero|g\.?i\.? ?sheet|purlin|leak|tulo|gutter|sealant|screw|turnilyo/i,
    parts: [
      { id: 'purlin', label: 'C-purlin frame', fact: 'Galvanized C-purlins are the frame the sheets are screwed to; they don\'t rot or get termites like wood.' },
      { id: 'sheet', label: 'Pre-painted G.I. sheet', fact: 'Pre-painted G.I. sheet resists rust; a lower gauge number means a thicker sheet.' },
      { id: 'overlap', label: 'Proper overlap', fact: 'Each sheet laps over the next by at least one corrugation, in the direction away from the wind and rain.' },
      { id: 'screw', label: 'Roofing screws with rubber washer', fact: 'Roofing screws go through the crest (top of the wave), never the valley where water flows; the rubber washer seals the hole.' },
      { id: 'sealant', label: 'Sealant on the laps', fact: 'Sealant along laps, flashing and around penetrations stops wind-driven rain.' },
    ],
  },
  slab: {
    label: 'Strong concrete slab', subject: 'the 5 steps to a concrete slab that doesn\'t crack', unit: 'STEP',
    problem: 'a cracked slab with rusting rebar showing',
    match: /slab|buhos|concrete|kongkreto|semento|cement|rebar|bakal|gravel|graba|sand|buhangin|formwork|plywood|mixer/i,
    parts: [
      { id: 'formwork', label: 'Formwork and shoring', fact: 'Plywood forms on enough shoring posts hold the wet concrete level and in shape.' },
      { id: 'rebar', label: 'Rebar grid', fact: 'Rebar tied in a grid with tie wire carries the tension concrete can\'t.' },
      { id: 'spacer', label: 'Spacers (concrete cover)', fact: 'Spacers lift the rebar off the form so concrete fully covers it and it doesn\'t rust.' },
      { id: 'pour', label: 'Proper concrete pour', fact: 'Pour in one go with the right cement-sand-gravel mix and not too much water — extra water weakens concrete.' },
      { id: 'curing', label: 'Curing (keep it wet)', fact: 'Keep the new slab wet for about 7 days so it hardens slowly and doesn\'t crack.' },
    ],
  },
  chb_wall: {
    label: 'Hollow-block wall', subject: 'the 5 layers of a hollow-block wall that doesn\'t crack', unit: 'LAYER',
    problem: 'a cracked wall with a crack running across the blocks',
    match: /hollow ?block|chb|wall|pader|mortar|plaster|palitada|extension|kwarto|room|fence wall/i,
    parts: [
      { id: 'footing', label: 'Footing', fact: 'A concrete footing spreads the wall\'s weight so it doesn\'t settle and crack.' },
      { id: 'vbar', label: 'Vertical rebar', fact: 'Vertical bars from the footing run up through the block cores at regular spacing.' },
      { id: 'blocks', label: 'Hollow blocks (CHB)', fact: 'Blocks laid in staggered courses with mortar; horizontal bars every few courses tie the wall together.' },
      { id: 'plaster', label: 'Plaster', fact: 'Cement plaster on both faces protects the blocks and makes the wall straight.' },
      { id: 'finish', label: 'Skim coat and paint', fact: 'Skim coat makes the plaster smooth; paint seals it against moisture.' },
    ],
  },
  tile_floor: {
    label: 'Tiles that don\'t pop', subject: 'the 5 layers of a tiled floor that won\'t crack or pop up', unit: 'LAYER',
    problem: 'loose, hollow-sounding tiles popping up from the floor',
    match: /tile|tiles|baldosa|grout|adhesive|bathroom|banyo|cr\b|kitchen|kusina|floor|sahig/i,
    parts: [
      { id: 'base', label: 'Level base (screed)', fact: 'A clean, level concrete base so every tile sits flat.' },
      { id: 'waterproof', label: 'Waterproofing', fact: 'In wet areas like the CR, a waterproofing coat stops water from soaking into the slab.' },
      { id: 'adhesive', label: 'Tile adhesive', fact: 'Tile adhesive spread with a notched trowel gives full contact — no hollow spots that make tiles pop.' },
      { id: 'tiles', label: 'Tiles', fact: 'Tiles pressed in with even gaps (use spacers), leaving room to expand.' },
      { id: 'grout', label: 'Grout', fact: 'Grout fills the joints, keeps water out and locks the tiles together.' },
    ],
  },
  paint_wall: {
    label: 'Paint that lasts', subject: 'the 5 layers of a paint job that won\'t peel', unit: 'LAYER',
    problem: 'a damp wall with peeling, flaking paint',
    match: /paint|pintura|primer|skim ?coat|putty|elastomeric|latex|enamel|repaint|peel|roller/i,
    parts: [
      { id: 'repair', label: 'Patch the cracks', fact: 'Scrape loose paint and patch cracks first; paint won\'t hold on a weak surface.' },
      { id: 'skim', label: 'Skim coat', fact: 'Skim coat fills pores and small holes for a smooth wall.' },
      { id: 'primer', label: 'Primer', fact: 'Primer seals the surface so the topcoat sticks and the colour stays even.' },
      { id: 'coat1', label: 'First topcoat', fact: 'Roll the first topcoat thin and even; let it dry fully.' },
      { id: 'coat2', label: 'Second topcoat', fact: 'A second coat gives full colour and lasting protection.' },
    ],
  },
  plumbing: {
    label: 'Leak-free plumbing', subject: 'the 5 steps to plumbing joints that don\'t leak', unit: 'STEP',
    problem: 'a leaking pipe joint dripping under the sink',
    match: /pvc|ppr|pipe|tubo|plumbing|faucet|gripo|teflon|solvent|leak.*(pipe|tubo)|drain|baradong|elbow|tee/i,
    parts: [
      { id: 'pipe', label: 'The right pipe', fact: 'Use pressure-rated pipe for water lines and the right size for drains.' },
      { id: 'fittings', label: 'Fittings', fact: 'Elbows and tees change direction; dry-fit everything first before gluing.' },
      { id: 'solvent', label: 'Solvent cement', fact: 'Solvent cement on both pipe and fitting, push in fully and hold a few seconds.' },
      { id: 'teflon', label: 'Teflon tape', fact: 'Wrap teflon tape clockwise on threads (3–5 wraps) before screwing on.' },
      { id: 'faucet', label: 'Faucet', fact: 'Tighten the faucet by hand then a gentle turn more — over-tightening cracks fittings.' },
    ],
  },
}

export const STUDIO_KIT_IDS = Object.keys(STUDIO_KITS) as StudioKitId[]
export const isStudioKit = (v: unknown): v is StudioKitId => typeof v === 'string' && v in STUDIO_KITS
/** Steps: 0 = problem, 1..5 = parts, 6 = recap / CTA. */
export const STUDIO_RECAP_STEP = 6

export interface StudioCard { label: string; value: string; note?: string; tone: 'neutral' | 'warn' | 'ok'; meter?: number }
/** Beat per spoken line; AI-designed reels add camera, cast and prop fields (studio-design.ts). */
export type StudioBeat = StudioBeatV2

/** The kit that best fits a product or topic text (roof when nothing matches). */
export function kitForText(text: string | null | undefined): StudioKitId {
  const t = text ?? ''
  let best: StudioKitId = 'roof', score = 0
  for (const id of STUDIO_KIT_IDS) {
    const n = (t.match(new RegExp(STUDIO_KITS[id].match.source, 'gi')) ?? []).length
    if (n > score) { best = id; score = n }
  }
  return best
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

export function sanitizeStudioBeat(raw: unknown): StudioBeat | null {
  const r = raw as Record<string, unknown> | null
  if (!r || typeof r !== 'object') return null
  const step = Math.round(Number(r.step))
  if (!Number.isFinite(step)) return null
  const c = r.card as Record<string, unknown> | undefined
  const card: StudioCard | undefined = c && str(c.value, 28)
    ? {
        label: str(c.label, 22).toUpperCase() || 'NOTE',
        value: str(c.value, 28),
        ...(str(c.note, 40) ? { note: str(c.note, 40) } : {}),
        tone: c.tone === 'warn' || c.tone === 'ok' ? c.tone : 'neutral',
        ...(Number.isFinite(Number(c.meter)) && Number(c.meter) > 0 ? { meter: Math.min(100, Math.round(Number(c.meter))) } : {}),
      }
    : undefined
  return {
    // Up to 6 designed steps, so the recap can be step 7.
    step: Math.min(7, Math.max(0, step)),
    ...(str(r.key, 30) ? { key: str(r.key, 30) } : {}),
    ...(card ? { card } : {}),
  }
}

/** Kit list for prompts: subject, problem and the parts in order with their facts. */
export function studioKitsBrief(only?: StudioKitId): string {
  return (only ? [only] : STUDIO_KIT_IDS).map((id) => {
    const k = STUDIO_KITS[id]
    return `- ${id}: ${k.subject} (${k.unit}S). Problem shown first: ${k.problem}.\n${k.parts.map((p, i) => `    ${k.unit} ${i + 1} ${p.label} — ${p.fact}`).join('\n')}`
  }).join('\n')
}
