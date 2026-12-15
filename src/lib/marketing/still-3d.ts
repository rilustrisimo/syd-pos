// 3D stills for post images: one held frame from the animated-reel 3D
// engines (cast scenes in toon/clay/golden 3D, or a Studio 3D model). The
// designer's photo picker loads the reel template in an iframe with a
// one-scene ReelData built here, seeks to a moment and copies the WebGL
// canvas (HTML overlays such as the logo and captions are not on it).

import type { CastId } from '@/lib/marketing/cast'
import type { PropId, ReelData, ReelStyle } from '@/lib/marketing/reel-styles'
import type { Shot } from '@/lib/marketing/shot-list'
import { STUDIO_KITS, type StudioKitId } from '@/lib/marketing/studio-kits'

/** Length of the one-scene clip a still is taken from. */
export const STILL_SECONDS = 4
/** The reel canvas is 1080x1920; the post photo is cut from its middle. */
export const STILL_CANVAS = { width: 1080, height: 1920 }

export type StillLook = 'toon-3d' | 'clay-3d' | 'golden-3d' | 'diorama-3d'

export interface CastStillOptions {
  kind: 'cast'
  look: StillLook
  location: Shot['location']
  time: Shot['time']
  weather: Shot['weather']
  size: Shot['size']
  cast: { cast: CastId; action: Shot['cast'][number]['action']; mood: 'worried' | 'happy' | 'surprised' | 'thinking' | 'neutral' }[]
  prop: PropId | null
  effect: Shot['effects'][number] | null
}

export interface StudioStillOptions {
  kind: 'studio'
  kit: StudioKitId
  /** 0 = the problem, 1..N = built up to that part, N+1 = exploded view. */
  step: number
}

export type StillOptions = CastStillOptions | StudioStillOptions

const BASE = {
  durationSeconds: STILL_SECONDS,
  leadSeconds: 0,
  product: { name: null, imageUrl: null, prop: null },
  cta: { site: 'sydconstruct.com', phone: null },
  logoUrl: '../syd-logo.svg',
  kit: null,
  studio: null,
}

/** The template data (window.REEL) for one still. */
export function stillReelData(o: StillOptions): { style: ReelStyle; data: ReelData } {
  if (o.kind === 'studio') {
    const data = {
      ...BASE,
      style: 'studio-3d',
      kit: o.kit,
      scenes: [{ role: 'product', spoken: '', start: 0, end: STILL_SECONDS, headline: '', studio: { step: o.step } }],
    } as unknown as ReelData
    return { style: 'studio-3d', data }
  }
  const positions = o.cast.length > 1 ? ['left', 'right'] as const : ['center'] as const
  const shot: Shot & { props: (Shot['props'][number] & { noLabel: boolean })[] } = {
    location: o.location,
    time: o.time,
    weather: o.weather,
    size: o.size,
    move: 'static',
    cast: o.cast.slice(0, 2).map((c, i) => ({ cast: c.cast, action: c.action, mood: c.mood, position: positions[i] ?? 'center' })),
    props: o.prop ? [{ id: o.prop, placement: o.cast.length ? 'ground' : 'pedestal', action: 'none', highlight: 'none', noLabel: true }] : [],
    effects: o.effect ? [o.effect] : [],
    text: 'none',
    transition: 'cut',
    direction: '',
  }
  const data = { ...BASE, style: o.look, scenes: [{ role: 'hook', spoken: '', start: 0, end: STILL_SECONDS, headline: '', shot }] } as unknown as ReelData
  return { style: o.look, data }
}

/** Studio step choices for a kit: the problem, each part as it's added, the exploded view. */
export function studioSteps(kit: StudioKitId): { step: number; label: string }[] {
  const parts = STUDIO_KITS[kit].parts
  return [
    { step: 0, label: `The problem — ${STUDIO_KITS[kit].problem}` },
    ...parts.map((p, i) => ({ step: i + 1, label: `${STUDIO_KITS[kit].unit === 'LAYER' ? 'Layer' : 'Step'} ${i + 1}: ${p.label}` })),
    { step: parts.length + 1, label: 'Exploded view (all parts)' },
  ]
}
