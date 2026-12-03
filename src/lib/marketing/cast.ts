// The recurring cast for story posts and animated reels. Same people every
// time so followers start to recognize them. Drawn as stick-style figures
// in every reel style (public/reel-templates/_cast.js uses the same ids).
// Names are easy to change here — the AI prompts read them from this list.

export type CastId = 'ramon' | 'joy' | 'ben' | 'lyn' | 'nena' | 'mario'

export interface CastMember {
  id: CastId
  name: string
  role: string
  /** What they wear in the drawings (keep in sync with _cast.js accessories). */
  look: string
  /** The kind of stories they're in. */
  stories: string
  /** Which narration voice speaks their lines: female/male, or "other" = whichever differs from the narrator. */
  voice: 'f' | 'm' | 'other'
}

export const CAST: CastMember[] = [
  { id: 'ramon', name: 'Mang Ramon', role: 'farmer (piggery and poultry in Talakag)', look: 'straw hat', stories: 'pig pens, poultry houses, farm fences, farm roofing, rainy-season farm problems', voice: 'm' },
  { id: 'joy', name: 'Engr. Joy', role: 'contractor / site engineer', look: 'hard hat', stories: 'slabs, columns, bulk orders, mixing ratios, project timelines, delivery to site', voice: 'f' },
  { id: 'ben', name: 'Kuya Ben', role: 'homeowner building or repairing his family house', look: 'cap', stories: 'roof leaks, small repairs, first house, budget, DIY fixes', voice: 'm' },
  // Id stays 'lyn' (saved storyboards/ideas use it); shown and written as Boss J.
  { id: 'lyn', name: 'Boss J', role: 'SYD Construction Supplies staff (always call them "Boss J"; never he/she or him/her)', look: 'SYD cap', stories: 'gives the right fix, quotes, delivery, product tips', voice: 'other' },
  { id: 'nena', name: 'Aling Nena', role: 'homeowner and mother who runs a sari-sari store; plans the family budget', look: 'hair bun and apron', stories: 'kitchen and bathroom repairs, tiles, paint, plumbing, renovating on a budget, store extensions', voice: 'f' },
  { id: 'mario', name: 'Mang Mario', role: 'mason and carpenter (karpintero) with years on local sites', look: 'towel on the head', stories: 'masonry and carpentry tips, mixing mortar, tools, workmanship, doing it right the first time', voice: 'm' },
]

export const CAST_IDS = CAST.map((c) => c.id)
export const isCastId = (v: unknown): v is CastId => typeof v === 'string' && (CAST_IDS as string[]).includes(v)

export function castBrief(): string {
  return CAST.map((c) => `- ${c.id} = ${c.name}: ${c.role}; wears a ${c.look}; stories about ${c.stories}.`).join('\n')
}
