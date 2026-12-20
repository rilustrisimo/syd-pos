/**
 * Product "type" = the product name without its brand, so the same item from
 * different brands can be grouped (e.g. "BOSTIK Tile Adhesive 25kg" and
 * "HOLCIM Tile Adhesive 25kg" → "Tile Adhesive 25kg").
 *
 * Store convention: brands are written in CAPITALS at the start of the name
 * (letters, or letters with digits like 3M, 2B; or a number brand like 888).
 * Leading brand words are dropped, except words that describe the item
 * itself (PVC, THHN, PDX, G.I., CRUSHED, …). Sizes and colours stay, so
 * "Skim Coat 20kg" and "Skim Coat 5kg" remain separate types.
 *
 * For the grouping key only, supplier model codes like "(JS02085)" are
 * ignored, and case doesn't matter. A name
 * with no brand is its own type, so it groups with branded versions of the
 * same item ("Nylon Rope (Tansi) 1mm" + "2B Nylon Rope (Tansi) 1mm").
 */
const KEEP = new Set([
  'PVC', 'GI', 'G.I.', 'THHN', 'PDX', 'PE', 'CHB', 'WPC', 'EMT', 'UPVC', 'LED', 'HDPE', 'PPR',
  'RSB', 'AC', 'DC', 'UV', 'MDF', 'PPE', 'TV', 'AA', 'AAA', 'CRUSHED', 'WATER',
])

function isBrandWord(w: string): boolean {
  if (KEEP.has(w)) return false
  if (/^\d{3,}$/.test(w)) return true                       // number brands, e.g. 888
  return /^[A-Z0-9][A-Z0-9&'.\-]*$/.test(w) && /[A-Z]/.test(w) && w.replace(/[^A-Z0-9]/g, '').length >= 2
}

function typeKey(label: string): string {
  return label
    .replace(/\((?:[A-Z]{1,4}\d{3,}[A-Z0-9-]*)\)/gi, ' ')     // model codes: (JS02085)
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

export function productTypeOf(name: string): { key: string; label: string; branded: boolean } {
  const words = name.trim().split(/\s+/)
  let i = 0
  while (i < words.length - 1 && isBrandWord(words[i])) i++
  const label = words.slice(i).join(' ')
  return { key: typeKey(label), label, branded: i > 0 }
}

/** The brand part of the name (the words productTypeOf dropped); '—' if none. */
export function brandOf(name: string): string {
  const t = productTypeOf(name)
  if (!t.branded) return 'No brand'
  const words = name.trim().split(/\s+/)
  return words.slice(0, words.length - t.label.split(' ').length).join(' ')
}
