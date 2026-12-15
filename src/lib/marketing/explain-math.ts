// Precision guard for Studio 3D explainers: the numbers on screen must be
// the numbers said. Equations are recomputed in code (never trusted from
// the model), and every quantity spoken in a line (a number with a unit:
// m, cm, m², pcs, %, bags…) must appear in that line's show items, or the
// storyboard editor warns about it. Plain functions — client and server.

import type { ShowItem } from '@/lib/marketing/studio-design'

// ── Numbers in Tagalog / English words ─────────────────────────────────────
const ONES: Record<string, number> = {
  isa: 1, isang: 1, dalawa: 2, dalawang: 2, tatlo: 3, tatlong: 3, apat: 4, lima: 5, limang: 5, anim: 6, pito: 7, pitong: 7,
  walo: 8, walong: 8, siyam: 9, sampu: 10, sampung: 10,
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
}
const TENS: Record<string, number> = {
  dalawampu: 20, tatlumpu: 30, apatnapu: 40, limampu: 50, animnapu: 60, pitumpu: 70, walumpu: 80, siyamnapu: 90,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
}

/** Words → number for one spelled-out amount ("labindalawa't kalahati" → 12.5), or null. */
export function wordsToNumber(phrase: string): number | null {
  let s = phrase.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/['’]t\b/g, ' at').replace(/-/g, ' ').replace(/[^a-z\s]/g, ' ').trim()
  s = s.replace(/\b(apat|anim|siyam)\s+na\s?pu/g, '$1napu').replace(/\blabin(g)?\s+/g, 'labin')
  const base = (w: string) => (ONES[w] != null || TENS[w] != null ? w : w.replace(/n?g$/, ''))
  let total = 0, cur = 0, any = false, half = false
  for (const raw of s.split(/\s+/).filter(Boolean)) {
    const w = base(raw)
    if (/^labin/.test(raw)) { const o = ONES[base(raw.replace(/^labing?/, ''))] ?? ONES[base(raw.slice(5))]; if (o != null && o < 10) { cur += 10 + o; any = true; continue } }
    if (TENS[w] != null) { cur += TENS[w]; any = true; continue }
    if (ONES[w] != null) { cur += ONES[w]; any = true; continue }
    if (/^(isang)?daan$|^sandaan$|^hundred$/.test(raw)) { cur = (cur || 1) * 100; any = true; continue }
    if (/^libo$|^thousand$/.test(raw)) { total += (cur || 1) * 1000; cur = 0; any = true; continue }
    if (/^kalahati(ng)?$|^half$/.test(raw)) { half = true; any = true; continue }
    if (/^(at|and|na|ang|y|a)$/.test(raw)) continue
    if (any) break
    cur = 0
  }
  if (!any) return null
  return total + cur + (half ? 0.5 : 0)
}

const UNIT = /^(m|m²|m2|sqm|square|metro|meter|meters|metros|cm|sentimetro|centimeters?|mm|millimeters?|millimetre|milimetro|ft|feet|inches|inch|pulgada|pcs|piraso|pieces?|bloke|blocks?|chb|%|porsyento|percent|bags?|sako|kilos?|kg|liters?|litro|gallons?|galon|sheets?)$/i

export interface Quantity { value: number; unit: string }

/** Quantities in a line with their unit, in order: numbers (digits or words) right before a unit. */
export function quantitiesWithUnits(text: string): Quantity[] {
  const out: (Quantity & { at: number })[] = []
  const t = text.replace(/,(?=\d{3})/g, '')
  for (const m of t.matchAll(/(\d+(?:\.\d+)?)\s*(%|m²|[a-zA-Z²]+)/g)) if (UNIT.test(m[2])) out.push({ value: Number(m[1]), unit: m[2], at: m.index ?? 0 })
  // Spelled-out amounts: up to 5 words before a unit word.
  const words = t.split(/\s+/)
  let pos = 0
  for (let i = 0; i < words.length; i++) {
    const at = t.indexOf(words[i], pos); pos = at + words[i].length
    const unit = words[i].replace(/[^\p{L}%²]/gu, '')
    if (!UNIT.test(unit) || /\d/.test(words[i - 1] ?? '')) continue
    // The longest run of number words right before the unit ("at sixteen millimeter" → 16, not an earlier number).
    const numWord = (w: string) => wordsToNumber(w) != null || /^(at|and|y|na|napu|napung|pu|pung)$/i.test(w.replace(/[^\p{L}]/gu, ''))
    let k = i
    while (k > Math.max(0, i - 5) && numWord(words[k - 1]) && !/[,.;:!?]$/.test(k - 1 < i - 1 ? words[k - 1] : '')) k--
    while (k < i && wordsToNumber(words[k]) == null) k++
    if (k < i) { const v = wordsToNumber(words.slice(k, i).join(' ')); if (v != null) out.push({ value: v, unit, at }) }
  }
  const seen = new Set<number>()
  return out.sort((a, b) => a.at - b.at).filter((q) => (seen.has(q.value) ? false : (seen.add(q.value), true))).map(({ value, unit }) => ({ value, unit }))
}

/** Quantities in a line: numbers (digits or words) right before a unit. */
export const quantitiesIn = (text: string): number[] => quantitiesWithUnits(text).map((q) => q.value)

const LENGTH_UNIT: Record<string, string> = { m: 'm', metro: 'm', meter: 'm', meters: 'm', metros: 'm', cm: 'cm', sentimetro: 'cm', centimeter: 'cm', centimeters: 'cm', mm: 'mm', millimeter: 'mm', millimeters: 'mm', millimetre: 'mm', milimetro: 'mm', ft: 'ft', feet: 'ft', inch: 'in', inches: 'in', pulgada: 'in' }

const numIn = (s: string) => { const m = s.replace(/,/g, '').match(/-?\d+(?:\.\d+)?/); return m ? Number(m[0]) : null }

/** All numbers a set of show items puts on screen. */
export function numbersShown(items: ShowItem[]): number[] {
  const out: number[] = []
  for (const it of items) {
    for (const s of [it.label, it.value, ...(it.terms ?? [])]) { const n = s ? numIn(s) : null; if (n != null) out.push(n) }
    if (it.percent != null) out.push(it.percent)
  }
  return out
}

const close = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.011, Math.abs(b) * 0.005)
const fmt = (v: number) => (Math.round(v * 100) / 100).toString()

/**
 * The equation with its result recomputed: "a × b = c", "a + p% = c",
 * "a ÷ b = c" (more terms are evaluated left to right). Pieces/counts are
 * rounded up when the result carries "pcs"/"piraso"/"bags"/"sako".
 */
export function fixEquation(terms: string[]): { terms: string[]; changed: boolean } {
  const eq = terms.indexOf('=')
  if (eq < 2 || eq !== terms.length - 2) return { terms, changed: false }
  let acc = numIn(terms[0])
  if (acc == null) return { terms, changed: false }
  for (let i = 1; i < eq; i += 2) {
    const op = terms[i], raw = terms[i + 1] ?? '', v = numIn(raw)
    if (v == null) return { terms, changed: false }
    const pct = /%/.test(raw)
    if (/^[×x*]$/i.test(op)) acc = pct ? acc * v / 100 : acc * v
    else if (op === '+') acc = pct ? acc * (1 + v / 100) : acc + v
    else if (op === '-' || op === '−') acc = pct ? acc * (1 - v / 100) : acc - v
    else if (op === '÷' || op === '/') { if (!v) return { terms, changed: false }; acc = pct ? acc / (v / 100) : acc / v }
    else return { terms, changed: false }
  }
  const res = terms[eq + 1]
  const whole = /\b(pcs|piraso|pieces?|bags?|sako|sheets?|blocks?)\b/i.test(res)
  const value = whole ? Math.ceil(acc - 1e-9) : acc
  const shown = numIn(res)
  if (shown != null && close(shown, value)) return { terms, changed: false }
  const fixedRes = shown != null ? res.replace(/-?[\d,]*\.?\d+/, fmt(value)) : `${fmt(value)} ${res}`.trim()
  return { terms: [...terms.slice(0, eq + 1), fixedRes], changed: true }
}

export interface ShowWarning { line: number; message: string }

/**
 * Deterministic repairs before checking (Gemini sometimes leaves gaps):
 * unlabelled measure lines get the lengths said in the line, in order; a
 * "per square meter" count that's said but not shown becomes a 1 m² count
 * on the model (`model` = bounds + the most repeated part).
 */
export function repairShowItems(text: string, show: ShowItem[], model?: { minX: number; minY: number; part: string | null }): ShowItem[] {
  const items = show.map((x) => ({ ...x }))
  const said = quantitiesWithUnits(text)
  const shownNow = () => numbersShown(items)
  const lengths = said.filter((q) => LENGTH_UNIT[q.unit.toLowerCase()] && !shownNow().some((n) => close(n, q.value)))
  for (const it of items) {
    if (it.type === 'measure' && !it.label?.trim()) { const q = lengths.shift(); if (q) it.label = `${fmt(q.value)} ${LENGTH_UNIT[q.unit.toLowerCase()]}` }
  }
  // A "measurement" whose label isn't a length (e.g. "79 pcs") is a total: count the pieces instead.
  items.forEach((it, k) => {
    if (it.type !== 'measure' || !it.label || /\d\s*(m|cm|mm|ft|in|inches|"|meters?|metro)\b/i.test(it.label)) return
    const n = numIn(it.label)
    if (n == null || !model?.part) return
    items[k] = { type: 'count', part: model.part, value: fmt(n), label: it.label.replace(/^[\d.,\s]+/, '').trim() || 'pcs' }
  })
  if (model?.part && /square ?met(er|re)|sqm|m²|metro kwadrado|kada metro/i.test(text) && !items.some((x) => x.type === 'count') && items.length < 3) {
    const per = said.find((q) => /^(pcs|piraso|pieces?|bloke|blocks?|chb)$/i.test(q.unit) && !shownNow().some((n) => close(n, q.value)))
    if (per) items.push({ type: 'count', part: model.part, region: { x: model.minX, y: model.minY, w: 1, h: 1 }, value: fmt(per.value), label: 'pcs per m²' })
  }
  return items
}

/** Fixes equation results and lists quantities said but not shown, per line. */
export function checkShowItems(lines: { text: string; show?: ShowItem[] }[], model?: { minX: number; minY: number; part: string | null }, repair = true): { lines: { show?: ShowItem[] }[]; warnings: ShowWarning[] } {
  const warnings: ShowWarning[] = []
  const fixed = lines.map((l, i) => {
    const show = (repair ? repairShowItems(l.text, l.show ?? [], model) : l.show ?? []).map((it) => {
      if (it.type !== 'equation' || !it.terms) return it
      const f = fixEquation(it.terms)
      if (f.changed) warnings.push({ line: i + 1, message: `Equation fixed: ${it.terms.join(' ')} → ${f.terms.join(' ')}` })
      return f.changed ? { ...it, terms: f.terms } : it
    })
    const shown = numbersShown(show)
    for (const q of quantitiesIn(l.text)) {
      if (!shown.some((s) => close(s, q))) warnings.push({ line: i + 1, message: `“${fmt(q)}” is said but not shown on screen` })
    }
    return { show }
  })
  return { lines: fixed, warnings }
}
