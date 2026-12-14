// Exact models and step order for Studio 3D explainers, built in code so
// numbers on screen are always true (Gemini's free models sometimes build
// a "wall" from tall panels, or number the steps their own way).
//
// - CHB walls for calculation reels: real blocks on the nominal 40 × 20 cm
//   grid (with mortar), half blocks at the ends of odd courses, so 1 m²
//   holds exactly 12.5 blocks and counting regions line up.
// - Steps follow the script's own "Step N:" / "Layer N:" lines.

import type { BlueprintPart, StudioDesign } from '@/lib/marketing/studio-design'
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
  const text = lines.join(' ')
  if (design.explainer !== 'calculate' || !/\b(chb|hollow ?blocks?)\b/i.test(text) || !/\b(pader|wall|dingding)\b/i.test(text)) return design
  const { L, H } = wallSize(lines)
  const depth = /\b6 ?(inch|inches|"|pulgada)/i.test(text) ? 0.15 : /\b5 ?(inch|inches|"|pulgada)/i.test(text) ? 0.125 : 0.1
  return { ...design, problem: null, model: { label: `CHB wall ${L} × ${H} m`, parts: chbWallParts(L, H, depth) } }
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
  const names = Array.from({ length: N }, (_, i) => heads.find((h) => h?.n === i + 1)?.title || design.steps[i] || `Step ${i + 1}`)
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
