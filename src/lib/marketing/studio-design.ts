// Studio 3D explainers designed per reel: instead of premade models, Gemini
// designs the 3D model the script explains as a BLUEPRINT — real-world
// shapes (sheets, purlins, blocks, bars, bags, cans…) with sizes in metres,
// materials, and which build step each part appears in — plus the "problem"
// version shown first and up to three product props for hero shots. The
// engine (public/reel-templates/_studio3d.js) builds it live, so the preview
// and the Mac render match whatever the storyboard says. Keep the shape,
// material, effect and action names in sync with the engine.
//
// Two Gemini calls (each fits a 60 s route): DESIGN (the blueprints and the
// step names) then BEATS (per spoken line: step, camera, cast, card, caption).

import { CAST_IDS, castBrief, type CastId } from '@/lib/marketing/cast'

export const SHAPES = {
  box: 'size [w,h,d] centred on at',
  rounded_box: 'box with soft edges, size [w,h,d]',
  cylinder: 'upright cylinder, size [diameter, height, 0]; use rot to lay it down',
  bar: 'round bar between "from" and "to" (rebar, pipe, post, round beam); size[0] = diameter',
  sphere: 'size [diameter,0,0]',
  cone: 'size [diameter, height, 0]',
  torus: 'ring, size [diameter, tube thickness, 0], lying flat (rot to stand it up)',
  wave_sheet: 'corrugated roof sheet lying flat, size [width (x), wave height, length (z)]',
  c_channel: 'C-purlin / steel channel along x, size [length, height, width]',
  screw: 'roofing screw with rubber washer standing at "at"; size[0] = scale (1 = real size)',
  bag: 'filled sack (cement, sand), size [w,h,d]',
  can: 'paint can / bucket with rim, size [diameter, height, 0]',
  block: 'concrete hollow block (CHB) with core holes, size [w,h,d] (real CHB: 0.4, 0.2, 0.1–0.15)',
  tile: 'glossy floor/wall tile, size [w, thickness, d]',
  bulb: 'light bulb; size[0] = scale',
  faucet: 'chrome faucet facing +z; size[0] = scale',
  bead: 'sealant / caulk line between "from" and "to"; size[0] = diameter',
  board: 'flat board/panel (plywood, fiber cement, ceiling board), size [w, thickness, d]',
} as const
export type Shape = keyof typeof SHAPES
export const SHAPE_IDS = Object.keys(SHAPES) as Shape[]

export const MATERIALS = [
  'concrete', 'wet_concrete', 'old_concrete', 'galvanized', 'steel', 'rebar', 'rust', 'painted_metal', 'chrome', 'copper',
  'wood', 'plywood', 'fiber_cement', 'plastic', 'pvc', 'rubber', 'glass', 'water', 'tile', 'grout',
  'paint', 'plaster', 'putty', 'membrane', 'soil', 'sand', 'gravel', 'fabric', 'paper',
] as const
export type Material = (typeof MATERIALS)[number]
export const ENTERS = ['drop', 'rise', 'slide', 'pop', 'grow', 'coat'] as const
export const STATES = ['none', 'rusty', 'cracked', 'loose', 'leaking', 'peeling', 'wet'] as const
export const STUDIO_EFFECTS = ['rain', 'drip', 'sparkle', 'dust', 'spotlight'] as const
export const STUDIO_ACTIONS = ['stand', 'talk', 'point', 'wave', 'thumbs_up', 'nod', 'shake_head', 'think', 'worried', 'celebrate', 'walk_in', 'shrug', 'measure', 'calculate', 'write'] as const

/**
 * Explain layer (engine: "Explain layer" in _studio3d.js): what a line SHOWS
 * so every number said is seen. Coordinates are model metres (blueprint space).
 */
export const SHOW_TYPES = {
  measure: 'dimension line from → to with a label (e.g. "2.8 m", "40 cm")',
  area: 'translucent rectangle on the front face: region {x, y, w, h} with a label (e.g. "1 m²", "5.6 m²")',
  count: 'pieces of a part inside a region light up one by one while a counter counts to value (e.g. "12.5")',
  equation: 'big equation, terms one by one, e.g. ["2.8 m", "×", "2 m", "=", "5.6 m²"]',
  highlight: 'one part glows, the rest fades (to point at a part while talking about it)',
  add_extra: 'extra pieces of a part drop in beside the model with a label (allowance / waste, e.g. percent 5 → "+5%")',
  cutaway: 'cut a part open along an axis to show inside (cores of a block, layers)',
  teardown: 'every layer of the model flies apart with its name tag, then they snap back together (for "what\'s inside", "the layers of…", or a recap of all the parts; needs no other fields)',
} as const
export type ShowType = keyof typeof SHOW_TYPES
export const SHOW_TYPE_IDS = Object.keys(SHOW_TYPES) as ShowType[]
export interface ShowItem {
  type: ShowType
  label?: string
  from?: V3
  to?: V3
  region?: { x: number; y: number; w: number; h: number }
  part?: string
  value?: string
  terms?: string[]
  percent?: number
  axis?: 'x' | 'y' | 'z'
}
export const EXPLAINERS = ['build', 'calculate', 'compare', 'guide'] as const
export type Explainer = (typeof EXPLAINERS)[number]
export const STUDIO_SIZES = ['wide', 'medium', 'close'] as const
export const STUDIO_MOVES = ['static', 'orbit_left', 'orbit_right', 'push_in', 'pull_out', 'crane_up', 'crane_down', 'top_down'] as const

type Of<T extends readonly string[]> = T[number]
type V3 = [number, number, number]
export interface BlueprintPart {
  name: string
  shape: Shape
  size: V3
  at: V3
  rot?: V3
  from?: V3
  to?: V3
  material: Material
  color?: string
  /** Copies: count along step (and a second direction for grids). */
  repeat?: { count: number; step: V3 }
  repeat2?: { count: number; step: V3 }
  /** Build step it appears in (1..steps); problem parts: 0. */
  step: number
  enter: Of<typeof ENTERS>
  state?: Of<typeof STATES>
  /** A label pinned above the part once it's built ("10 mm"), with an optional second line ("Stirrups · Slabs"). */
  tag?: string
  tagNote?: string
}
export interface Blueprint { label: string; parts: BlueprintPart[] }
export interface StudioDesign {
  title: string
  /** build: the model is built step by step; calculate: a quantity is worked out on the real object; compare: two versions side by side; guide: one station per size/type showing where it's used. */
  explainer?: Explainer
  unit: 'LAYER' | 'STEP'
  steps: string[]
  explode: 'up' | 'out'
  model: Blueprint
  problem: Blueprint | null
  props: (Blueprint & { id: string })[]
}

export interface StudioCast { cast: CastId; action: Of<typeof STUDIO_ACTIONS>; side: 'left' | 'right' }
export interface StudioBeatV2 {
  step: number
  key?: string
  card?: { label: string; value: string; note?: string; tone: 'neutral' | 'warn' | 'ok'; meter?: number }
  focus?: string
  size?: Of<typeof STUDIO_SIZES>
  move?: Of<typeof STUDIO_MOVES>
  effects?: Of<typeof STUDIO_EFFECTS>[]
  cast?: StudioCast[]
  prop?: string
  /** Up to 3 things shown on this line (measurements, counts, equations…). */
  show?: ShowItem[]
  /** Hide the step counter on this line (calculation intro lines). */
  noPill?: boolean
}

// ── Sanitizing (Gemini or browser → safe for the engine) ───────────────────
const num = (v: unknown, lo: number, hi: number, d: number) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d }
const v3 = (v: unknown, lo: number, hi: number, d: number): V3 => { const a = Array.isArray(v) ? v : []; return [num(a[0], lo, hi, d), num(a[1], lo, hi, d), num(a[2], lo, hi, d)] }
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const oneOf = <T extends readonly string[]>(list: T, v: unknown, d: T[number]): T[number] => ((list as readonly string[]).includes(String(v)) ? (v as T[number]) : d)
const MAX_INSTANCES = 500

function cleanBlueprint(raw: unknown, steps: number, problem: boolean): Blueprint | null {
  const r = raw as Record<string, unknown> | null
  if (!r || !Array.isArray(r.parts)) return null
  let instances = 0
  const parts: BlueprintPart[] = []
  for (const p of r.parts.slice(0, 48) as Record<string, unknown>[]) {
    if (!p || !(SHAPE_IDS as string[]).includes(String(p.shape))) continue
    const rep = (x: unknown) => { const o = x as Record<string, unknown> | undefined; const c = Math.round(num(o?.count, 1, 40, 1)); return o && c > 1 ? { count: c, step: v3(o.step, -3, 3, 0) } : undefined }
    const repeat = rep(p.repeat), repeat2 = rep(p.repeat2)
    const copies = (repeat?.count ?? 1) * (repeat2?.count ?? 1)
    if (instances + copies > MAX_INSTANCES) continue
    instances += copies
    const shape = p.shape as Shape
    const part: BlueprintPart = {
      name: str(p.name, 28) || shape,
      shape,
      size: v3(p.size, 0, 8, 0.2),
      at: v3(p.at, -6, 6, 0),
      material: oneOf(MATERIALS, p.material, 'concrete'),
      step: problem ? 0 : Math.round(num(p.step, 1, steps, 1)),
      enter: oneOf(ENTERS, p.enter, 'drop'),
    }
    if (Array.isArray(p.rot)) part.rot = v3(p.rot, -360, 360, 0)
    if (Array.isArray(p.from) && Array.isArray(p.to)) { part.from = v3(p.from, -6, 6, 0); part.to = v3(p.to, -6, 6, 0) }
    // A bar/bead without end points stands upright at "at" (size[1] = length), never a zero-size box.
    else if (shape === 'bar' || shape === 'bead') {
      const len = part.size[1] > 0.05 ? part.size[1] : 1
      part.from = [part.at[0], part.at[1] - len / 2, part.at[2]]; part.to = [part.at[0], part.at[1] + len / 2, part.at[2]]
    }
    if (str(p.tag, 16)) part.tag = str(p.tag, 16)
    if (str(p.tagNote, 34)) part.tagNote = str(p.tagNote, 34)
    if (typeof p.color === 'string' && /^#[0-9a-f]{6}$/i.test(p.color)) part.color = p.color
    if (repeat) part.repeat = repeat
    if (repeat2) part.repeat2 = repeat2
    const state = oneOf(STATES, p.state, 'none'); if (state !== 'none') part.state = state
    parts.push(part)
  }
  return parts.length ? { label: str(r.label, 40) || 'Model', parts } : null
}

/** Pieces in a blueprint, counting repeats (a quick "is this a real build?" check). */
export const blueprintPieces = (b: Blueprint) => b.parts.reduce((n, p) => n + (p.repeat?.count ?? 1) * (p.repeat2?.count ?? 1), 0)

export function sanitizeStudioDesign(raw: unknown): StudioDesign | null {
  const r = raw as Record<string, unknown> | null
  if (!r || typeof r !== 'object') return null
  const steps = (Array.isArray(r.steps) ? r.steps : []).map((s) => str(s, 32)).filter(Boolean).slice(0, 6)
  if (steps.length < 2) return null
  const model = cleanBlueprint(r.model, steps.length, false)
  if (!model) return null
  const problem = cleanBlueprint(r.problem, steps.length, true)
  const props = (Array.isArray(r.props) ? r.props : []).slice(0, 3).map((p, i) => {
    const b = cleanBlueprint(p, 1, false)
    const id = str((p as Record<string, unknown>)?.id, 24).toLowerCase().replace(/[^a-z0-9_]/g, '_') || `prop${i + 1}`
    return b ? { ...b, id } : null
  }).filter((p): p is Blueprint & { id: string } => !!p)
  return {
    title: str(r.title, 80),
    explainer: oneOf(EXPLAINERS, r.explainer, 'build'),
    unit: r.unit === 'STEP' ? 'STEP' : 'LAYER',
    steps,
    explode: r.explode === 'out' ? 'out' : 'up',
    model,
    problem,
    props,
  }
}

/** Show items from Gemini or the editor, clipped to what the engine can draw. */
export function sanitizeShowItems(raw: unknown): ShowItem[] {
  const out: ShowItem[] = []
  for (const r of (Array.isArray(raw) ? raw : []).slice(0, 3) as Record<string, unknown>[]) {
    if (!r || !(SHOW_TYPE_IDS as string[]).includes(String(r.type))) continue
    const it: ShowItem = { type: r.type as ShowType }
    if (str(r.label, 24)) it.label = str(r.label, 24)
    const pt = (v: unknown): V3 | null => { const a = Array.isArray(v) ? v : null; return a && a.length >= 2 && a.slice(0, 2).every((x) => Number.isFinite(Number(x))) ? [num(a[0], -8, 8, 0), num(a[1], -8, 8, 0), a[2] == null ? NaN : num(a[2], -8, 8, 0)].filter((x) => !Number.isNaN(x)) as V3 : null }
    const reg = r.region as Record<string, unknown> | undefined
    if (reg && ['x', 'y', 'w', 'h'].every((k) => Number.isFinite(Number(reg[k])))) it.region = { x: num(reg.x, -8, 8, 0), y: num(reg.y, -8, 8, 0), w: num(reg.w, 0.05, 10, 1), h: num(reg.h, 0.05, 10, 1) }
    if (str(r.part, 28)) it.part = str(r.part, 28)
    switch (it.type) {
      case 'measure': { const a = pt(r.from), b = pt(r.to); if (!a || !b) continue; it.from = a; it.to = b; break }
      case 'area': if (!it.region) continue; break
      case 'count': { const v = str(r.value, 12) || (typeof r.to === 'string' ? str(r.to, 12) : ''); if (v) it.value = v; if (!it.region && !it.part) continue; break }
      case 'equation': { const t = (Array.isArray(r.terms) ? r.terms : []).map((x) => str(x, 16)).filter(Boolean).slice(0, 7); if (t.length < 3) continue; it.terms = t; break }
      case 'highlight': case 'cutaway': if (!it.part) continue; if (it.type === 'cutaway') it.axis = oneOf(['x', 'y', 'z'] as const, r.axis, 'y'); break
      case 'add_extra': if (!it.part) continue; it.percent = num(r.percent, 1, 100, 5); break
    }
    out.push(it)
  }
  return out
}

/** The extra beat fields (camera, cast, prop…) on top of step/key/card. */
export function sanitizeBeatExtras(raw: Record<string, unknown>): Partial<StudioBeatV2> {
  const out: Partial<StudioBeatV2> = {}
  if (str(raw.focus, 40)) out.focus = str(raw.focus, 40)
  if ((STUDIO_SIZES as readonly string[]).includes(String(raw.size))) out.size = raw.size as StudioBeatV2['size']
  if ((STUDIO_MOVES as readonly string[]).includes(String(raw.move))) out.move = raw.move as StudioBeatV2['move']
  const effects = (Array.isArray(raw.effects) ? raw.effects : []).filter((e) => (STUDIO_EFFECTS as readonly string[]).includes(String(e))).slice(0, 3)
  if (effects.length) out.effects = [...new Set(effects)] as StudioBeatV2['effects']
  const cast = (Array.isArray(raw.cast) ? raw.cast : []).filter((c) => (CAST_IDS as string[]).includes((c as Record<string, unknown>)?.cast as string)).slice(0, 2)
    .map((c) => { const o = c as Record<string, unknown>; return { cast: o.cast as CastId, action: oneOf(STUDIO_ACTIONS, o.action, 'stand'), side: o.side === 'right' ? 'right' as const : 'left' as const } })
  if (cast.length) out.cast = cast
  if (str(raw.prop, 24)) out.prop = str(raw.prop, 24)
  const show = sanitizeShowItems(raw.show)
  if (show.length) out.show = show
  if (raw.noPill === true) out.noPill = true
  return out
}

/** Model-space bounds of a blueprint (repeats included) — told to the BEATS call so show items line up. */
export function blueprintBounds(b: Blueprint): { min: V3; max: V3 } {
  const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity]
  const add = (p: V3) => { for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], p[i]); max[i] = Math.max(max[i], p[i]) } }
  for (const p of b.parts) {
    const n1 = p.repeat?.count ?? 1, n2 = p.repeat2?.count ?? 1, s1 = p.repeat?.step ?? [0, 0, 0], s2 = p.repeat2?.step ?? [0, 0, 0]
    for (const [i, j] of [[0, 0], [n1 - 1, 0], [0, n2 - 1], [n1 - 1, n2 - 1]]) {
      const c: V3 = [p.at[0] + s1[0] * i + s2[0] * j, p.at[1] + s1[1] * i + s2[1] * j, p.at[2] + s1[2] * i + s2[2] * j]
      if (p.from && p.to) { add(p.from); add(p.to); continue }
      const h: V3 = [p.size[0] / 2, (p.shape === 'cylinder' || p.shape === 'cone' ? p.size[1] : p.size[1]) / 2, (p.shape === 'cylinder' || p.shape === 'cone' || p.shape === 'sphere' ? p.size[0] : p.size[2]) / 2]
      add([c[0] - h[0], c[1] - h[1], c[2] - h[2]]); add([c[0] + h[0], c[1] + h[1], c[2] + h[2]])
    }
  }
  const r2 = (x: number) => Math.round(x * 100) / 100
  return { min: min.map(r2) as V3, max: max.map(r2) as V3 }
}

// ── Gemini: DESIGN ─────────────────────────────────────────────────────────
const n3 = { type: 'ARRAY', items: { type: 'NUMBER' } }
const PART_SCHEMA = {
  type: 'OBJECT',
  properties: {
    name: { type: 'STRING' },
    shape: { type: 'STRING', enum: SHAPE_IDS },
    size: n3, at: n3, rot: n3, from: n3, to: n3,
    material: { type: 'STRING', enum: [...MATERIALS] },
    color: { type: 'STRING', description: '#rrggbb for painted/plastic/pvc/paint/tile/fabric, else empty' },
    repeat: { type: 'OBJECT', properties: { count: { type: 'INTEGER' }, step: n3 } },
    repeat2: { type: 'OBJECT', properties: { count: { type: 'INTEGER' }, step: n3 } },
    step: { type: 'INTEGER' },
    enter: { type: 'STRING', enum: [...ENTERS] },
    state: { type: 'STRING', enum: [...STATES] },
    tag: { type: 'STRING', description: 'Optional label pinned above the part (guide stations: the size, e.g. "10 mm")' },
    tagNote: { type: 'STRING', description: 'Optional second tag line: its uses in 2-3 words' },
  },
  required: ['name', 'shape', 'size', 'at', 'material', 'step', 'enter'],
}
const BLUEPRINT_SCHEMA = { type: 'OBJECT', properties: { label: { type: 'STRING' }, parts: { type: 'ARRAY', items: PART_SCHEMA } }, required: ['label', 'parts'] }

export const STUDIO_DESIGN_SCHEMA = {
  type: 'OBJECT',
  properties: {
    title: { type: 'STRING' },
    explainer: { type: 'STRING', enum: [...EXPLAINERS] },
    unit: { type: 'STRING', enum: ['LAYER', 'STEP'] },
    steps: { type: 'ARRAY', items: { type: 'STRING' }, description: 'Name of each build step, in order (2–6).' },
    explode: { type: 'STRING', enum: ['up', 'out'] },
    model: BLUEPRINT_SCHEMA,
    problem: BLUEPRINT_SCHEMA,
    props: { type: 'ARRAY', items: { type: 'OBJECT', properties: { id: { type: 'STRING' }, ...BLUEPRINT_SCHEMA.properties }, required: ['id', 'label', 'parts'] } },
  },
  required: ['title', 'explainer', 'unit', 'steps', 'explode', 'model', 'problem', 'props'],
}

/** A calculation explainer: the real wall laid out from (0,0), blocks on a 0.4 × 0.2 grid (so 1 m² = 12.5 blocks). */
const EXAMPLE_CALC = JSON.stringify({
  title: 'Ilang CHB ang kailangan?', explainer: 'calculate', unit: 'STEP', explode: 'out',
  steps: ['Sukatin', 'Laki ng CHB', 'Kwenta per m²', 'Allowance'],
  model: { label: 'CHB wall 2.8 × 2 m', parts: [
    { name: 'Footing', shape: 'box', size: [3.0, 0.15, 0.3], at: [1.4, -0.075, 0], material: 'concrete', step: 1, enter: 'rise' },
    { name: 'CHB', shape: 'block', size: [0.39, 0.19, 0.1], at: [0.2, 0.1, 0], material: 'concrete', repeat: { count: 7, step: [0.4, 0, 0] }, repeat2: { count: 5, step: [0, 0.4, 0] }, step: 1, enter: 'drop' },
    { name: 'CHB', shape: 'block', size: [0.39, 0.19, 0.1], at: [0.4, 0.3, 0], material: 'concrete', repeat: { count: 6, step: [0.4, 0, 0] }, repeat2: { count: 5, step: [0, 0.4, 0] }, step: 1, enter: 'drop' },
    { name: 'CHB half', shape: 'box', size: [0.19, 0.19, 0.1], at: [0.1, 0.3, 0], material: 'concrete', repeat: { count: 5, step: [0, 0.4, 0] }, step: 1, enter: 'drop' },
    { name: 'CHB half', shape: 'box', size: [0.19, 0.19, 0.1], at: [2.7, 0.3, 0], material: 'concrete', repeat: { count: 5, step: [0, 0.4, 0] }, step: 1, enter: 'drop' },
  ] },
  problem: { label: 'none', parts: [] },
  props: [{ id: 'chb', label: 'Hollow block 4"', parts: [{ name: 'CHB', shape: 'block', size: [0.4, 0.2, 0.1], at: [0, 0.1, 0], material: 'concrete', step: 1, enter: 'pop' }] }],
})

/** A compact worked example (a roof) so the scale and style are clear. */
const EXAMPLE = JSON.stringify({
  title: 'Ang 5 layers ng bubong na hindi tumutulo', unit: 'LAYER', explode: 'up',
  steps: ['C-purlin frame', 'Pre-painted G.I. sheet', 'Overlap', 'Roofing screws', 'Sealant'],
  model: { label: 'Leak-proof roof section', parts: [
    { name: 'C-purlins', shape: 'c_channel', size: [3.2, 0.15, 0.05], at: [0, 1.0, -1.1], material: 'galvanized', repeat: { count: 3, step: [0, 0, 1.1] }, step: 1, enter: 'rise' },
    { name: 'G.I. sheet', shape: 'wave_sheet', size: [1.4, 0.06, 3.2], at: [-0.6, 1.15, 0], material: 'painted_metal', color: '#b3261e', step: 2, enter: 'drop' },
    { name: 'Lapping sheet', shape: 'wave_sheet', size: [1.4, 0.06, 3.2], at: [0.62, 1.17, 0], material: 'painted_metal', color: '#9c2019', step: 3, enter: 'slide' },
    { name: 'Roofing screws', shape: 'screw', size: [1, 0, 0], at: [-1.0, 1.2, -1.1], material: 'steel', repeat: { count: 5, step: [0.45, 0, 0] }, repeat2: { count: 3, step: [0, 0, 1.1] }, step: 4, enter: 'drop' },
    { name: 'Sealant bead', shape: 'bead', size: [0.04, 0, 0], at: [0, 0, 0], from: [-0.05, 1.2, -1.6], to: [-0.05, 1.2, 1.6], material: 'plastic', color: '#eceff1', step: 5, enter: 'grow' },
  ] },
  problem: { label: 'Old patched roof', parts: [
    { name: 'Rusty yero', shape: 'wave_sheet', size: [2.6, 0.06, 3.2], at: [0, 1.15, 0], material: 'rust', step: 0, enter: 'drop', state: 'leaking' },
    { name: 'Plastic patch', shape: 'board', size: [1.2, 0.01, 1.0], at: [0.3, 1.22, 0.2], material: 'plastic', color: '#8d97a3', step: 0, enter: 'drop' },
  ] },
  props: [{ id: 'sealant_tube', label: 'Sealant', parts: [{ name: 'Tube', shape: 'cylinder', size: [0.06, 0.3, 0], at: [0, 0.15, 0], material: 'plastic', color: '#e9e2d0', step: 1, enter: 'pop' }] }],
})

export const STUDIO_DESIGN_SYSTEM = `You are the 3D designer of a premium explainer reel for SYD Construction
Supplies (a hardware store in Talakag, Bukidnon, Philippines). Read the
script and design the ONE 3D model it explains, in a dark studio, as a
BLUEPRINT of real-world shapes. A 3D engine builds exactly what you write,
so be precise.

FIRST decide the explainer type:
- "build": the script explains layers/steps of how something is built or
  fixed (the model builds up step by step).
- "calculate": the script works out a QUANTITY (how many blocks, bags,
  sheets, liters; area; allowance). The model is the REAL OBJECT being
  measured, at the real size the script uses (or a typical one, e.g. a
  2.8 m × 2 m wall), fully built in step 1 (all parts step 1; later steps
  have no new parts — the steps are the calculation steps). Lay it out
  from x = 0 (left) and y = 0 (floor) to its length and height, front face
  toward +z, so measurements are easy. Tile pieces on their real nominal
  grid (CHB 0.4 × 0.2 incl. mortar: size 0.39 × 0.19, step 0.4 / 0.2; odd
  courses offset 0.2 with half blocks at both ends) so that counts are
  exact (1 m² = 12.5 blocks). problem: no parts. Props: the single piece
  (one CHB, one bag…) for its close-up.
- "compare": good vs bad side by side (problem = the bad version).
- "guide": the script compares SIZES or TYPES of one product and when to
  use each (10 vs 12 vs 16 mm rebar, 4" vs 6" CHB, gauge 26 vs 24 sheets).
  One step per option, each its own station side by side along x (about
  1.5 m apart): the option shown WHERE it's used (e.g. 10 mm as stirrups
  around a tie beam cage, 16 mm as the main bars of a heavy column), at real
  size. Electrical wire: name sizes "THHN #12" with mm² in tagNote
  ("3.5 mm² · Outlets"). Give each station's main part tag = the option ("10 mm") and
  tagNote = its uses in 2–3 words. problem = a display of all options
  side by side, each tagged (no defects).

Coordinates: metres, y is up, the floor is y = 0, the model is centred on
x = 0, z = 0 and fits in about 3 m × 3 m × 3 m; the front faces +z (the
camera). "at" is the centre of a part. rot is degrees [x, y, z].
Real proportions matter: hollow block 0.4 × 0.2 × 0.15, cement bag
0.6 × 0.15 × 0.4, tile 0.6 × 0.01 × 0.6, rebar 0.012 diameter, PVC pipe 0.05,
2×2 lumber 0.05, G.I. sheet ~0.8–1.4 wide, wall plaster 0.02 thick, paint
coat 0.004 thick (put coats just in front of the wall, each a bit further).
Use repeat / repeat2 for rows and grids (blocks in a course, rebar grids,
tiles, screws) instead of listing copies. Stagger courses with two parts
(odd rows offset by half a block). Parts must touch what they rest on — no
floating pieces unless the real thing floats (a roof on purlins may sit on
short posts).

STEPS: name each build step in the order the script explains them (2–6
steps; match the script's "Layer/Step N"). Every model part has the step it
appears in. enter = how it arrives: drop (from above), rise (from below),
slide (from the side), pop (scales in), grow (bars/beads/pipes drawing
along their length), coat (a layer painted/poured on: plaster, paint,
waterproofing, concrete pour). explode: "up" for things stacked vertically
(roofs, slabs, floors), "out" for wall-like layers (they separate toward the
camera).

PROBLEM: the bad / old / failed version shown on the first line (step 0,
same footprint): use state rusty, cracked, loose, leaking, peeling or wet on
the parts where the problem is.

PROPS: up to 3 products from the script for hero shots on a turntable (e.g.
a cement bag, a paint can, a sealant tube), each centred at x = z = 0 on the
floor, under 0.8 m. Keep ids short (snake_case).

COMPLETE and believable: build the whole thing, not a token sample — a
wall is courses of blocks across its full width and height (repeat +
repeat2), a roof has several sheets side by side on its purlins and posts, a
slab has a full rebar grid, a floor is fully tiled. At least 8 parts and
40+ pieces counting repeats; at most 40 parts.

Colours: SYD sells real products — realistic, not cartoonish. No brand
names or logos. Keep numbers short (2 decimals).

EXAMPLE build (style and scale only — design for THIS script):
${EXAMPLE}

EXAMPLE calculate (style and scale only):
${EXAMPLE_CALC}`

export function studioDesignPrompt(opts: { lines: string[]; productName: string | null; idea: { title?: string } | null; reference: string | null }): string {
  return [
    `SHAPES:\n${SHAPE_IDS.map((s) => `- ${s}: ${SHAPES[s]}`).join('\n')}`,
    `MATERIALS: ${MATERIALS.join(', ')}.`,
    opts.reference ? `REFERENCE (true facts and the usual parts for this kind of build):\n${opts.reference}` : '',
    opts.idea?.title ? `POST IDEA: ${opts.idea.title}` : '',
    opts.productName ? `FEATURED PRODUCT: ${opts.productName}` : '',
    '', 'SCRIPT:', ...opts.lines.map((l, i) => `${i + 1}. ${l}`),
  ].filter(Boolean).join('\n')
}

// ── Gemini: BEATS ──────────────────────────────────────────────────────────
export const STUDIO_BEATS_SYSTEM = `You direct a premium 3D explainer reel: one realistic model builds up
step by step in a dark studio, the camera glides around it, and the cast
(studio-styled figures) can stand beside it, point, react and talk. For
EVERY spoken line decide:
- step: 0 = the problem model, 1..N = that build step is being added (it
  stays afterwards), N+1 = recap (all parts exploded apart) and the call to
  action. Never go backwards. First line 0, last line N+1. A line that names
  a step gets that step; a "why it matters" line keeps it.
- focus: "model", "step" (the part being added), "prop:<id>" (a product on
  its turntable — use for the line that names that product) or
  "cast:<id>" (a character talking or reacting).
- size wide / medium / close and move (static, orbit_left, orbit_right,
  push_in, pull_out, crane_up, crane_down, top_down). Vary them: never the
  same size and move twice in a row; wide for the problem and the recap,
  close for small parts (screws, sealant).
- effects (0–2, only when they mean something): rain (leaks, roofs),
  drip, sparkle (the fix done right), dust (construction), spotlight.
- cast: 0–2 people in the shot with an action (stand, talk, point, wave,
  thumbs_up, nod, shake_head, think, worried, celebrate, walk_in, shrug) and
  a side (left / right of the model). When a cast member SPEAKS the line
  they must be there with "talk" (or point). Keep the same people through
  the reel; a character can introduce the topic, react to the problem, and
  give the thumbs-up at the end. Boss J (id "lyn") is SYD staff; never
  gender Boss J.
- key: 1–3 words copied EXACTLY from the caption, boxed on screen.
- card (on about 2 of every 3 lines, never identical): label in CAPS (1–3
  words), value (1–4 words), short true note or empty; tone warn on the
  problem (with meter 85–95), ok on the recap (meter 5–10), neutral otherwise.
  Never repeat the step number ("STEP 2" — the step counter shows it). On
  the last line the card invites a call or text, never "get a quote".
- caption: the line as subtitles show it — the same words, but spelled
  correctly for reading. The narration may be spelled phonetically for the
  voice (e.g. "dyi-ay sheet" → "G.I. sheet", "pi-bi-si" → "PVC"); fix only
  spelling, abbreviations, numbers and punctuation, never the meaning.
- headline: 1–4 words for the line.
- show: 0–3 things that make the line VISIBLE (most important for numbers):
${Object.entries(SHOW_TYPES).map(([k, v]) => `  ${k}: ${v}`).join('\n')}
  RULES: every number or measurement SAID in a line (lengths, areas,
  counts, percentages, results) must appear in that line's show — as a
  measure label, area label, count value or equation term — with EXACTLY the
  same value and unit. Equations must be correct arithmetic. Coordinates are
  model metres within the MODEL BOUNDS below (measure lines a little outside
  the edge they measure: e.g. above the top edge or left of the wall; z
  defaults to the front face). part = a part name from the model.
  Use focus "show" on lines whose show matters most (the camera frames
  them). Cast actions for working it out: measure (tape), calculate
  (calculator), write (notepad).
  Example (CHB calculation, wall x 0–2.8, y 0–2):
  "Sukatin ang haba at taas" → show [{type:"measure",from:[0,2.18],to:[2.8,2.18],label:"2.8 m"},{type:"measure",from:[-0.18,0],to:[-0.18,2],label:"2 m"}], cast ben measure
  "I-multiply ang haba at taas" → show [{type:"area",region:{x:0,y:0,w:2.8,h:2},label:"5.6 m²"},{type:"equation",terms:["2.8 m","×","2 m","=","5.6 m²"]}]
  "kasya ang 12.5 piraso bawat square meter" → show [{type:"count",part:"CHB",region:{x:0,y:0,w:1,h:1},value:"12.5",label:"CHB per m²"}], focus "show"
  "Magdagdag ng 5% allowance" → show [{type:"add_extra",part:"CHB",percent:5,label:"+5%"},{type:"equation",terms:["70","+","5%","=","74 pcs"]}]
  "Ito ang limang layer ng matibay na bubong" → show [{type:"teardown",label:"5 layers"}] (at most once or twice a reel, on a line that names the layers or what's inside)`

const CARD_SCHEMA = {
  type: 'OBJECT',
  properties: { label: { type: 'STRING' }, value: { type: 'STRING' }, note: { type: 'STRING' }, tone: { type: 'STRING', enum: ['neutral', 'warn', 'ok'] }, meter: { type: 'INTEGER' } },
}
export const STUDIO_BEATS_SCHEMA = {
  type: 'OBJECT',
  properties: {
    scenes: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          step: { type: 'INTEGER' },
          focus: { type: 'STRING' },
          size: { type: 'STRING', enum: [...STUDIO_SIZES] },
          move: { type: 'STRING', enum: [...STUDIO_MOVES] },
          effects: { type: 'ARRAY', items: { type: 'STRING', enum: [...STUDIO_EFFECTS] } },
          cast: { type: 'ARRAY', items: { type: 'OBJECT', properties: { cast: { type: 'STRING', enum: [...CAST_IDS] }, action: { type: 'STRING', enum: [...STUDIO_ACTIONS] }, side: { type: 'STRING', enum: ['left', 'right'] } }, required: ['cast', 'action', 'side'] } },
          key: { type: 'STRING' },
          card: CARD_SCHEMA,
          caption: { type: 'STRING' },
          headline: { type: 'STRING' },
          show: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                type: { type: 'STRING', enum: SHOW_TYPE_IDS },
                label: { type: 'STRING' },
                from: { type: 'ARRAY', items: { type: 'NUMBER' } },
                to: { type: 'ARRAY', items: { type: 'NUMBER' } },
                region: { type: 'OBJECT', properties: { x: { type: 'NUMBER' }, y: { type: 'NUMBER' }, w: { type: 'NUMBER' }, h: { type: 'NUMBER' } } },
                part: { type: 'STRING' },
                value: { type: 'STRING' },
                terms: { type: 'ARRAY', items: { type: 'STRING' } },
                percent: { type: 'NUMBER' },
                axis: { type: 'STRING', enum: ['x', 'y', 'z'] },
              },
              required: ['type', 'label'],
            },
          },
        },
        required: ['step', 'focus', 'size', 'move', 'key', 'caption', 'headline'],
      },
    },
  },
  required: ['scenes'],
}

export function studioBeatsPrompt(opts: { lines: { text: string; speaker?: string }[]; design: StudioDesign; language: string }): string {
  const d = opts.design
  return [
    'CAST (ids):', castBrief(), '',
    `MODEL: ${d.model.label}. ${d.steps.length} steps (${d.unit}S): ${d.steps.map((s, i) => `${i + 1} = ${s}`).join(', ')}. Recap step = ${d.steps.length + 1}.`,
    d.explainer === 'calculate' ? 'EXPLAINER: calculate — the whole object is built on the first lines; the steps are calculation steps. Show every measurement, count and result with show items.'
      : d.explainer === 'guide' ? 'EXPLAINER: guide — each step is one option\'s station; lines about an option focus "step". Each station already shows its size and uses as a tag, so cards there add a different, true tip (or none) — never repeat the size or the step number. Lines before step 1 show the display of all options (step 0).'
      : `EXPLAINER: ${d.explainer ?? 'build'}.`,
    (() => { const b = blueprintBounds(d.model); return `MODEL BOUNDS (metres): x ${b.min[0]}…${b.max[0]}, y ${b.min[1]}…${b.max[1]}, z ${b.min[2]}…${b.max[2]} (front face z ${b.max[2]}). PARTS: ${[...new Set(d.model.parts.map((p) => p.name))].join(', ')}.` })(),
    d.problem ? `PROBLEM model (step 0): ${d.problem.label}.` : 'No separate problem model (step 0 shows the empty studio with the first part).',
    d.props.length ? `PROPS: ${d.props.map((p) => `prop:${p.id} (${p.label})`).join(', ')}.` : 'No props.',
    `Card and caption language: ${opts.language} (card labels may stay in English caps).`,
    '', `SPOKEN LINES (return exactly ${opts.lines.length} scenes, in order):`,
    ...opts.lines.map((l, i) => `${i + 1}. ${l.speaker ? `${l.speaker} says` : 'Narrator'}: ${l.text}`),
  ].join('\n')
}

/** What the precision guard needs to add a 1 m² count: the model's lower-left corner and its most repeated part. */
export function countTarget(d: StudioDesign): { minX: number; minY: number; part: string | null } {
  const b = blueprintBounds(d.model)
  const top = [...d.model.parts].filter((p) => p.repeat).sort((a, b2) => (b2.repeat!.count * (b2.repeat2?.count ?? 1)) - (a.repeat!.count * (a.repeat2?.count ?? 1)))[0]
  return { minX: Math.max(b.min[0], 0), minY: Math.max(b.min[1], 0), part: top?.name ?? null }
}
