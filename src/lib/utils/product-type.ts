/**
 * Product "type" = the product name without its brand, so the same item from
 * different brands can be grouped (e.g. "BOSTIK Tile Adhesive 25kg" and
 * "HOLCIM Tile Adhesive 25kg" → "Tile Adhesive 25kg").
 *
 * Store convention: brands are written in CAPITALS at the start of the name.
 * Leading all-caps words are dropped, except common material/spec acronyms
 * that describe the item itself (PVC, THHN, PDX, G.I., …). Sizes and colours
 * stay, so "Skim Coat 20kg" and "Skim Coat 5kg" remain separate types.
 * Names without a leading brand return null (nothing to group by).
 */
const KEEP = new Set([
  'PVC', 'GI', 'G.I.', 'THHN', 'PDX', 'PE', 'CHB', 'WPC', 'EMT', 'UPVC', 'LED', 'HDPE', 'PPR',
  'RSB', 'AC', 'DC', 'UV', 'MDF', 'PPE', 'TV', 'AA', 'AAA',
])

export function productTypeOf(name: string): { key: string; label: string } | null {
  const words = name.trim().split(/\s+/)
  let i = 0
  while (
    i < words.length - 1 &&
    /^[A-Z][A-Z&'.\-]*$/.test(words[i]) &&
    words[i].replace(/\./g, '').length >= 2 &&
    !KEEP.has(words[i])
  ) {
    i++
  }
  if (i === 0) return null
  const label = words.slice(i).join(' ')
  return { key: label.toLowerCase(), label }
}

/** The brand part of the name (the words productTypeOf dropped). */
export function brandOf(name: string): string {
  const t = productTypeOf(name)
  if (!t) return name.trim()
  const words = name.trim().split(/\s+/)
  return words.slice(0, words.length - t.label.split(' ').length).join(' ')
}
