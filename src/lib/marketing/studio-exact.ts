// Exact models and step order for Studio 3D explainers, built in code so
// numbers on screen are always true (Gemini's free models sometimes build
// a "wall" from tall panels, or number the steps their own way).
//
// - CHB walls for calculation reels: real blocks on the nominal 40 × 20 cm
//   grid (with mortar), half blocks at the ends of odd courses, so 1 m²
//   holds exactly 12.5 blocks and counting regions line up.
// - Steps follow the script's own "Step N:" / "Layer N:" lines.

import type { BlueprintPart, ShowItem, StudioDesign } from '@/lib/marketing/studio-design'
import { quantitiesWithUnits } from '@/lib/marketing/explain-math'

const r2 = (x: number) => Math.round(x * 1000) / 1000

/** A CHB wall L × H metres, from x = 0 / y = 0, front face toward +z. depth: 0.1 (4"), 0.125 (5"), 0.15 (6"). */
export function chbWallParts(L: number, H: number, depth = 0.1): BlueprintPart[] {
  const parts: BlueprintPart[] = [
    { name: 'Footing', shape: 'box', size: [r2(L + 0.2), 0.15, r2(depth * 3)], at: [r2(L / 2), -0.075, 0], material: 'concrete', step: 1, enter: 'rise' },
  ]
  const courses = Math.max(1, Math.round(H / 0.2))
  const course = (odd: boolean) => {
    // Pieces of one course, left to right: [x of left edge, width].
    const out: [number, number][] = []
    let x = 0
    if (odd) { out.push([0, Math.min(0.2, L)]); x = 0.2 }
    while (x + 0.4 <= L + 1e-6) { out.push([x, 0.4]); x += 0.4 }
    const rest = r2(L - x)
    if (rest > 0.02) out.push([x, rest])
    return out
  }
  for (const odd of [false, true]) {
    const n = odd ? Math.floor(courses / 2) : Math.ceil(courses / 2)
    if (!n) continue
    const pieces = course(odd), full = pieces.filter((p) => p[1] === 0.4), y0 = odd ? 0.3 : 0.1
    const stack = n > 1 ? { repeat2: { count: n, step: [0, 0.4, 0] as [number, number, number] } } : {}
    if (full.length) parts.push({ name: 'CHB', shape: 'block', size: [0.39, 0.19, depth], at: [r2(full[0][0] + 0.2), y0, 0], material: 'concrete', repeat: { count: full.length, step: [0.4, 0, 0] }, ...stack, step: 1, enter: 'drop' })
    for (const [x, w] of pieces.filter((p) => p[1] !== 0.4)) {
      parts.push({ name: w <= 0.2 + 1e-6 ? 'CHB half' : 'CHB cut', shape: 'box', size: [r2(w - 0.01), 0.19, depth], at: [r2(x + w / 2), y0, 0], material: 'concrete', ...(n > 1 ? { repeat: { count: n, step: [0, 0.4, 0] as [number, number, number] } } : {}), step: 1, enter: 'drop' })
    }
  }
  return parts
}

/** Wall size said in the script (the worked example), else a typical 3 m × 2 m. */
function wallSize(lines: string[]): { L: number; H: number } {
  const metres = lines.flatMap((l) => quantitiesWithUnits(l)).filter((q) => /^(m|metro|meter|meters|metros)$/i.test(q.unit)).map((q) => q.value).filter((v) => v >= 0.6 && v <= 8)
  if (metres.length >= 2) return { L: metres[0], H: metres[1] }
  return { L: 3, H: 2 }
}

/**
 * Calculation reels about a CHB wall get an exact, code-built wall (the
 * design's props and steps are kept). Other designs are returned as is.
 */
export function withExactModel(design: StudioDesign, lines: string[]): StudioDesign {
  const guide = rebarGuide(design, lines)
  if (guide) return guide
  const text = lines.join(' ')
  if (design.explainer !== 'calculate' || !/\b(chb|hollow ?blocks?)\b/i.test(text) || !/\b(pader|wall|dingding)\b/i.test(text)) return design
  const { L, H } = wallSize(lines)
  const depth = /\b6 ?(inch|inches|"|pulgada)/i.test(text) ? 0.15 : /\b5 ?(inch|inches|"|pulgada)/i.test(text) ? 0.125 : 0.1
  return { ...design, problem: null, model: { label: `CHB wall ${L} × ${H} m`, parts: chbWallParts(L, H, depth) } }
}

// ── Rebar size guides ("Step 1: 10 mm para sa stirrups…") ─────────────────
// One station per size, side by side, each showing the bar WHERE it's used,
// at real diameter, as deformed bars tied with tie wire: a tie-beam cage
// with stirrups, a column (poste) cage on its footing mat, a slab mat.

type Use = 'beam' | 'column' | 'slab'
const USE_WORDS: [RegExp, string, Use][] = [
  [/\b(stirrups?|estribo)\b/i, 'Stirrups', 'beam'],
  [/\btie ?beams?\b/i, 'Tie beams', 'beam'],
  [/\b(slabs?|sahig)\b/i, 'Slabs', 'slab'],
  [/\b(poste|posts?)\b/i, 'Posts', 'column'],
  [/\b(columns?|haligi)\b/i, 'Columns', 'column'],
  [/(?<!tie ?)\bbeams?\b|\bbiga\b/i, 'Beams', 'beam'],
  [/\b(footings?|pundasyon)\b/i, 'Footings', 'column'],
  [/\bmulti-?stor(e)?y\b|\bpalapag\b/i, 'Multi-storey', 'column'],
]

/** "Ten millimeter rebar para sa stirrups, tie beams…" → { d: 10, note: "Stirrups · Tie beams · Slabs", use: "beam" } */
function rebarOption(line: string): { d: number; note: string; use: Use } | null {
  const q = quantitiesWithUnits(line).find((x) => /^(mm|millimeters?|millimetre|milimetro)$/i.test(x.unit) && x.value >= 6 && x.value <= 40)
  if (!q) return null
  const hits = USE_WORDS.map(([re, label, use]) => ({ at: line.search(re), label, use })).filter((h) => h.at >= 0).sort((a, b) => a.at - b.at)
  const uses = hits.filter((h, i) => hits.findIndex((x) => x.label === h.label) === i)
  return { d: q.value, note: uses.slice(0, 3).map((h) => h.label).join(' · '), use: uses[0]?.use ?? 'column' }
}

const bar = (name: string, d: number, from: V3, to: V3, step: number, extra: Partial<BlueprintPart> = {}): BlueprintPart =>
  ({ name, shape: 'bar', size: [d, 0, 0], at: [0, 0, 0], from, to, material: 'rebar', step, enter: 'grow', ...extra })
const knot = (step: number, at: V3, extra: Partial<BlueprintPart> = {}): BlueprintPart =>
  ({ name: 'Tie wire', shape: 'torus', size: [0.03, 0.006, 0], at, material: 'galvanized', step, enter: 'pop', ...extra })
type V3 = [number, number, number]

/** One station centred on x = cx: the bar of diameter d (mm) where it's used. */
function rebarStation(cx: number, mm: number, use: Use, step: number, tag: string, tagNote: string): BlueprintPart[] {
  const d = mm / 1000, tagged = { tag, tagNote }
  if (use === 'beam') {
    // Tie beam cage lying on two concrete spacers: 4 main bars, stirrups of this size every 15 cm, tied at the corners.
    const L = 1.3, x0 = cx - L / 2, yb = 0.16, yt = 0.38, zf = 0.08, n = 9, sp = (L - 0.1) / (n - 1), sx = x0 + 0.05
    const o = d * 1.1
    return [
      { name: 'Spacer block', shape: 'box', size: [0.14, 0.11, 0.26], at: [cx - 0.42, 0.055, 0], material: 'concrete', step, enter: 'rise', repeat: { count: 2, step: [0.84, 0, 0] } },
      bar(`${mm} mm main bars`, d, [x0, yb, -zf], [x0 + L, yb, -zf], step, { repeat: { count: 2, step: [0, yt - yb, 0] }, repeat2: { count: 2, step: [0, 0, 2 * zf] }, ...tagged }),
      bar(`${mm} mm stirrups`, d, [sx, yb - o, zf + o], [sx, yt + o, zf + o], step, { repeat: { count: n, step: [sp, 0, 0] }, repeat2: { count: 2, step: [0, 0, -2 * (zf + o)] }, enter: 'drop' }),
      bar(`${mm} mm stirrups`, d, [sx, yb - o, -zf - o], [sx, yb - o, zf + o], step, { repeat: { count: n, step: [sp, 0, 0] }, repeat2: { count: 2, step: [0, yt - yb + 2 * o, 0] }, enter: 'drop' }),
      knot(step, [sx, yt, zf], { rot: [0, 0, 90], repeat: { count: n, step: [sp, 0, 0] }, repeat2: { count: 2, step: [0, 0, -2 * zf] } }),
    ]
  }
  if (use === 'slab') {
    // Slab mat: bars both ways every 20 cm on spacers, tied where they cross.
    const S = 1.3, n = 7, sp = S / (n - 1), x0 = cx - S / 2, y = 0.06
    return [
      { name: 'Spacer', shape: 'box', size: [0.05, 0.05, 0.05], at: [x0 + 0.1, 0.025, -S / 2 + 0.1], material: 'concrete', step, enter: 'pop', repeat: { count: 3, step: [0.55, 0, 0] }, repeat2: { count: 3, step: [0, 0, 0.55] } },
      bar(`${mm} mm bars`, d, [x0, y, -S / 2], [x0 + S, y, -S / 2], step, { repeat: { count: n, step: [0, 0, sp] }, ...tagged }),
      bar(`${mm} mm bars`, d, [x0, y + d, -S / 2], [x0, y + d, S / 2], step, { repeat: { count: n, step: [sp, 0, 0] } }),
      knot(step, [x0 + sp, y + d, -S / 2 + sp], { repeat: { count: n - 2, step: [sp, 0, 0] }, repeat2: { count: n - 2, step: [0, 0, sp] } }),
    ]
  }
  // Column (poste) cage on a footing mat: heavier bars → bigger section, more bars, closer ties.
  const heavy = mm >= 16, s = heavy ? 0.34 : 0.24, a = s / 2 - 0.035, H = heavy ? 2.3 : 1.75, tieD = 0.01, sp = heavy ? 0.12 : 0.16
  const m = s + 0.5, nm = Math.round(m / 0.15) + 1, msp = m / (nm - 1), yMat = 0.1
  const yTie0 = 0.32, nt = Math.floor((H - 0.12 - yTie0) / sp) + 1, t = a + d / 2 + tieD / 2
  const parts: BlueprintPart[] = [
    { name: 'Footing base', shape: 'box', size: [m + 0.1, 0.06, m + 0.1], at: [cx, 0.03, 0], material: 'concrete', step, enter: 'rise' },
    bar(`${mm} mm footing mat`, d, [cx - m / 2, yMat, -m / 2], [cx + m / 2, yMat, -m / 2], step, { repeat: { count: nm, step: [0, 0, msp] } }),
    bar(`${mm} mm footing mat`, d, [cx - m / 2, yMat + d, -m / 2], [cx - m / 2, yMat + d, m / 2], step, { repeat: { count: nm, step: [msp, 0, 0] } }),
    bar(`${mm} mm main bars`, d, [cx - a, yMat, -a], [cx - a, H, -a], step, { repeat: { count: 2, step: [2 * a, 0, 0] }, repeat2: { count: 2, step: [0, 0, 2 * a] }, ...tagged }),
  ]
  if (heavy) {
    parts.push(bar(`${mm} mm main bars`, d, [cx, yMat, -a], [cx, H, -a], step, { repeat: { count: 2, step: [0, 0, 2 * a] } }))
    parts.push(bar(`${mm} mm main bars`, d, [cx - a, yMat, 0], [cx - a, H, 0], step, { repeat: { count: 2, step: [2 * a, 0, 0] } }))
  }
  parts.push(
    bar('10 mm ties', tieD, [cx - t, yTie0, t], [cx + t, yTie0, t], step, { repeat: { count: nt, step: [0, sp, 0] }, repeat2: { count: 2, step: [0, 0, -2 * t] }, enter: 'drop' }),
    bar('10 mm ties', tieD, [cx - t, yTie0, -t], [cx - t, yTie0, t], step, { repeat: { count: nt, step: [0, sp, 0] }, repeat2: { count: 2, step: [2 * t, 0, 0] }, enter: 'drop' }),
    knot(step, [cx - a, yTie0, a], { repeat: { count: nt, step: [0, sp, 0] }, repeat2: { count: 2, step: [2 * a, 0, 0] } }),
  )
  return parts
}

/**
 * Rebar size guides get an exact model: one station per "Step N: <size> mm
 * para sa …" line, and a display of all sizes for the lines before step 1.
 */
function rebarGuide(design: StudioDesign, lines: string[]): StudioDesign | null {
  const text = lines.join(' ')
  if (!/\b(rebar|bakal|deformed ?bars?|rsb|kabilya|kabelya)\b/i.test(text)) return null
  const options = lines.filter((l) => stepHeader(l)).map(rebarOption)
  if (options.length < 2 || options.some((o) => !o)) return null
  const opts = options as NonNullable<ReturnType<typeof rebarOption>>[]
  // Real scale, with room between stations for the host to stand.
  const gap = 2.3, x0 = -((opts.length - 1) * gap) / 2
  const parts = opts.flatMap((o, i) => rebarStation(x0 + i * gap, o.d, o.use, i + 1, `${o.d} mm`, o.note))
  // The display: one upright bar per size on a stand, tagged.
  const dx = 0.6, dx0 = -((opts.length - 1) * dx) / 2
  const display: BlueprintPart[] = [
    { name: 'Display stand', shape: 'rounded_box', size: [opts.length * dx + 0.3, 0.07, 0.36], at: [0, 0.035, 0], material: 'wood', step: 0, enter: 'rise' },
    ...opts.map((o, i): BlueprintPart => bar(`${o.d} mm bar`, o.d / 1000, [dx0 + i * dx, 0.07, 0], [dx0 + i * dx, 1.45, 0], 0, { tag: `${o.d} mm` })),
  ]
  return {
    ...design,
    explainer: 'guide',
    unit: 'STEP',
    steps: opts.map((o) => `${o.d} mm rebar`),
    explode: 'up',
    model: { label: `Rebar sizes: ${opts.map((o) => `${o.d} mm`).join(', ')}`, parts },
    problem: { label: 'Rebar sizes side by side', parts: display },
    props: design.props.filter((p) => /tie ?wire|alambre/i.test(p.label + p.id)).slice(0, 1),
  }
}

type GuideScene = { spoken: string; speaker?: string; studio: { step: number; focus?: string; size?: string; cast?: { cast: string; action: string; side: string }[]; show?: ShowItem[]; prop?: string } }

/**
 * Guide reels, directed in code on top of Gemini's beats: each "Step N" line
 * frames its station with the host beside it pointing at it; a line about
 * tie wire lights up every knot. Other lines keep Gemini's direction.
 */
export function directGuide(scenes: GuideScene[], design: StudioDesign): void {
  if (design.explainer !== 'guide') return
  const speakers = scenes.map((s) => s.speaker).filter(Boolean) as string[]
  const host = speakers.sort((a, b) => speakers.filter((x) => x === b).length - speakers.filter((x) => x === a).length)[0]
  const tieWire = design.model.parts.some((p) => /tie wire/i.test(p.name))
  const N = design.steps.length
  scenes.forEach((sc, i) => {
    const st = sc.studio
    if (st.step >= 1 && st.step <= N && stepHeader(sc.spoken)) {
      st.focus = 'step'; delete st.prop
      st.size = i % 2 ? 'medium' : 'wide'
      if (host && !st.cast?.length) st.cast = [{ cast: host, action: 'point', side: st.step % 2 ? 'left' : 'right' }]
    }
    if (tieWire && /tie ?wire|alambre/i.test(sc.spoken) && !st.show?.length) {
      st.show = [{ type: 'highlight', part: 'Tie wire', label: 'Tie wire' }]
      if (!st.prop) st.focus = 'step'
    }
  })
}

const HEADER = /^\s*(?:step|hakbang|layer|patong|baitang)\s*(\d{1,2})\s*[:.\-–]\s*(.*)$/i

/** "Step 2: Ibawas ang sukat…" → { n: 2, title: "Ibawas ang sukat ng mga pintuan" } */
export function stepHeader(line: string): { n: number; title: string } | null {
  const m = HEADER.exec(line.replace(/\[[^\]]*\]\s*/g, ''))
  if (!m) return null
  return { n: Number(m[1]), title: m[2].replace(/[.!?]+$/, '').split(/\s+/).slice(0, 5).join(' ').slice(0, 32) }
}

const EXAMPLE = /^\s*(worked example|halimbawa|example|for example|sample)\b/i

/**
 * Steps per line from the script's own "Step N:" lines: a header sets its
 * step, the lines after it keep it. Before the first header: the problem
 * (build) or step 1 (calculate). In calculation reels the worked example
 * and everything after it is the recap (no step pill). The last line is
 * always the recap. Returns null when the script has no step headers.
 */
export function scriptSteps(lines: string[], design: StudioDesign): { steps: number[]; names: string[]; noPill: boolean[] } | null {
  const heads = lines.map(stepHeader)
  const nums = heads.filter(Boolean).map((h) => h!.n)
  if (nums.length < 2) return null
  const N = Math.min(6, Math.max(...nums))
  // Guides name their steps by option ("10 mm rebar"), not by the header sentence.
  const names = Array.from({ length: N }, (_, i) => (design.explainer === 'guide' && design.steps[i]) || heads.find((h) => h?.n === i + 1)?.title || design.steps[i] || `Step ${i + 1}`)
  const recap = N + 1
  const calc = design.explainer === 'calculate'
  let cur = calc ? 1 : 0, recapMode = false, seenHeader = false
  const noPill: boolean[] = []
  const steps = lines.map((l, i) => {
    if (heads[i]) seenHeader = true
    // Calculation intro lines show the object but no step counter yet.
    noPill[i] = calc && !seenHeader
    const h = heads[i]
    if (i === lines.length - 1) return recap
    if (calc && EXAMPLE.test(l)) recapMode = true
    if (recapMode) return recap
    if (h) cur = Math.min(N, h.n)
    return cur
  })
  return { steps, names, noPill }
}
