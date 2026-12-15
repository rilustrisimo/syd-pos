// The director's shot list for animated reels: what each shot shows and how
// it's filmed, chosen per shot by Gemini from this vocabulary (the 3D engine,
// public/reel-templates/_toon3d.js, knows every value — keep them in sync).
// 2D styles ignore it and keep using the scene's headline/character/props.

import { CAST_IDS, type CastId } from '@/lib/marketing/cast'
import { PROP_IDS, type PropId } from '@/lib/marketing/reel-styles'

export const LOCATIONS = {
  store_front: 'SYD store front: red roof, big sign, cement bags and hollow blocks outside',
  store_aisle: 'inside the SYD store: shelves of paint, pipes, tools, a counter',
  yard_stockpile: 'SYD yard: stacks of rebar, lumber, G.I. sheets, sand and gravel piles, the delivery truck',
  house_front: 'a modest family house with a small yard and fence',
  house_construction: 'a house being built: hollow-block walls, rebar sticking up, scaffolding',
  roof_top: 'up on a roof: G.I. sheets, the sky, neighbouring roofs below',
  living_room: 'inside a family home (sala): sofa, small table, window, ceiling above (leaks and stains show here)',
  kitchen: 'a home kitchen: counter, tiles, sink and faucet, window',
  bathroom: 'a small bathroom: tiles, faucet, pipes',
  farm_piggery: 'a farm with a pig pen, fence and nipa hut',
  poultry_house: 'a poultry house with chicken wire walls and chickens',
  farm_road: 'a rural road between fields and coconut palms, a habal-habal parked',
  barangay_street: 'a barangay street: houses, a sari-sari store, a basketball ring',
  plaza_church: 'a town plaza with an old church and trees',
  old_times: 'the past, in sepia: old workshop or old town (for history)',
  workshop: 'a carpenter/mason work area: workbench, tools, lumber',
  site_slab: 'a construction site: formwork, a fresh concrete slab, mixer',
} as const
export type Location = keyof typeof LOCATIONS

export const TIMES = ['morning', 'noon', 'afternoon', 'sunset', 'night'] as const
export const WEATHER = ['clear', 'cloudy', 'rain', 'storm'] as const
export const SHOT_SIZES = ['wide', 'medium', 'close_up', 'extreme_close_up', 'over_shoulder', 'low_angle', 'high_angle', 'top_down'] as const
export const CAMERA_MOVES = ['static', 'push_in', 'pull_out', 'orbit_left', 'orbit_right', 'pan_left', 'pan_right', 'crane_up', 'crane_down', 'tracking', 'handheld', 'dolly_zoom'] as const
export const ACTIONS = [
  'stand', 'talk', 'walk_in', 'walk_out', 'point_at', 'carry', 'hammer', 'mix', 'measure', 'look_up', 'shake_head', 'nod',
  'celebrate', 'facepalm', 'run', 'wave', 'think', 'shrug', 'thumbs_up', 'phone', 'worried',
] as const
export const POSITIONS = ['left', 'center', 'right', 'background'] as const
export const PLACEMENTS = ['ground', 'hands', 'pedestal', 'stack', 'falling', 'on_roof', 'on_wall'] as const
export const PROP_ACTIONS = ['none', 'drop_in', 'slide_in', 'spin', 'shake', 'break', 'drip', 'assemble', 'glow'] as const
export const HIGHLIGHTS = ['none', 'warn', 'ok'] as const
export const EFFECTS = [
  'rain', 'drip', 'sparkle', 'dust', 'confetti', 'x_mark', 'check_burst', 'arrows', 'speed_lines', 'lightning',
  'clock', 'coins', 'question_marks', 'hearts', 'heat', 'splash', 'zzz', 'anger', 'smoke',
] as const
export const TEXT_STYLES = ['karaoke', 'title_card', 'lower_third', 'speech_bubble', 'counter', 'myth_fact', 'quote_card', 'none'] as const
export const TRANSITIONS = ['cut', 'whip_left', 'whip_right', 'zoom_through', 'fade_black', 'flash', 'iris', 'slide_up'] as const

type Of<T extends readonly string[]> = T[number]
export interface ShotCast { cast: CastId; action: Of<typeof ACTIONS>; mood?: 'worried' | 'happy' | 'surprised' | 'thinking' | 'neutral'; position: Of<typeof POSITIONS>; target?: string }
export interface ShotProp { id: PropId; placement: Of<typeof PLACEMENTS>; action: Of<typeof PROP_ACTIONS>; highlight: Of<typeof HIGHLIGHTS>; label?: string; holder?: CastId }
export interface Shot {
  location: Location
  time: Of<typeof TIMES>
  weather: Of<typeof WEATHER>
  size: Of<typeof SHOT_SIZES>
  move: Of<typeof CAMERA_MOVES>
  cast: ShotCast[]
  props: ShotProp[]
  effects: Of<typeof EFFECTS>[]
  text: Of<typeof TEXT_STYLES>
  transition: Of<typeof TRANSITIONS>
  /** Lower-third name ("Mang Mario · Mason") or a counter / myth-fact text. */
  textDetail?: string
  /** The director's note for this shot, in plain words (shown to staff). */
  direction: string
}

const oneOf = <T extends readonly string[]>(list: T, v: unknown, fallback: T[number]): T[number] => ((list as readonly string[]).includes(String(v)) ? (v as T[number]) : fallback)
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

/** Cleans a shot from Gemini or the browser; null when it's unusable. */
export function sanitizeShot(raw: unknown): Shot | null {
  const r = raw as Record<string, any> | null
  if (!r || typeof r !== 'object') return null
  const location = oneOf(Object.keys(LOCATIONS) as Location[], r.location, 'store_front') as Location
  const cast: ShotCast[] = (Array.isArray(r.cast) ? r.cast : [])
    .filter((c: any) => (CAST_IDS as string[]).includes(c?.cast))
    .slice(0, 3)
    .map((c: any) => ({
      cast: c.cast,
      action: oneOf(ACTIONS, c.action, 'stand'),
      ...(['worried', 'happy', 'surprised', 'thinking', 'neutral'].includes(c.mood) ? { mood: c.mood } : {}),
      position: oneOf(POSITIONS, c.position, 'center'),
      ...(str(c.target, 30) ? { target: str(c.target, 30) } : {}),
    }))
  const seen = new Set<string>()
  const props: ShotProp[] = (Array.isArray(r.props) ? r.props : [])
    .filter((p: any) => (PROP_IDS as readonly string[]).includes(p?.id) && !seen.has(p.id) && seen.add(p.id))
    .slice(0, 5)
    .map((p: any) => ({
      id: p.id,
      placement: oneOf(PLACEMENTS, p.placement, 'ground'),
      action: oneOf(PROP_ACTIONS, p.action, 'none'),
      highlight: oneOf(HIGHLIGHTS, p.highlight, 'none'),
      ...(str(p.label, 24) ? { label: str(p.label, 24) } : {}),
      ...((CAST_IDS as string[]).includes(p.holder) ? { holder: p.holder } : {}),
    }))
  return {
    location,
    time: oneOf(TIMES, r.time, 'afternoon'),
    weather: oneOf(WEATHER, r.weather, 'clear'),
    size: oneOf(SHOT_SIZES, r.size, 'medium'),
    move: oneOf(CAMERA_MOVES, r.move, 'push_in'),
    cast,
    props,
    effects: [...new Set((Array.isArray(r.effects) ? r.effects : []).filter((e: unknown) => (EFFECTS as readonly string[]).includes(String(e))))].slice(0, 3) as Shot['effects'],
    text: oneOf(TEXT_STYLES, r.text, 'karaoke'),
    transition: oneOf(TRANSITIONS, r.transition, 'cut'),
    ...(str(r.textDetail, 60) ? { textDetail: str(r.textDetail, 60) } : {}),
    direction: str(r.direction, 400),
  }
}

/** Gemini schema for one shot. */
export const SHOT_SCHEMA = {
  type: 'OBJECT',
  properties: {
    direction: { type: 'STRING', description: 'Director\'s note, 1–2 vivid sentences: what we see, who does what, how it feels.' },
    location: { type: 'STRING', enum: Object.keys(LOCATIONS) },
    time: { type: 'STRING', enum: [...TIMES] },
    weather: { type: 'STRING', enum: [...WEATHER] },
    size: { type: 'STRING', enum: [...SHOT_SIZES] },
    move: { type: 'STRING', enum: [...CAMERA_MOVES] },
    cast: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          cast: { type: 'STRING', enum: [...CAST_IDS] },
          action: { type: 'STRING', enum: [...ACTIONS] },
          mood: { type: 'STRING', enum: ['worried', 'happy', 'surprised', 'thinking', 'neutral'] },
          position: { type: 'STRING', enum: [...POSITIONS] },
          target: { type: 'STRING', description: 'For point_at / look: a prop id or cast id in this shot. Else empty.' },
        },
        required: ['cast', 'action', 'position'],
      },
    },
    props: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          id: { type: 'STRING', enum: [...PROP_IDS] },
          placement: { type: 'STRING', enum: [...PLACEMENTS] },
          action: { type: 'STRING', enum: [...PROP_ACTIONS] },
          highlight: { type: 'STRING', enum: [...HIGHLIGHTS] },
          label: { type: 'STRING', description: 'Name tag text (2–3 words) or empty for no tag.' },
          holder: { type: 'STRING', description: 'Cast id holding it when placement is "hands", else empty.' },
        },
        required: ['id', 'placement', 'action', 'highlight'],
      },
    },
    effects: { type: 'ARRAY', items: { type: 'STRING', enum: [...EFFECTS] } },
    text: { type: 'STRING', enum: [...TEXT_STYLES] },
    textDetail: { type: 'STRING', description: 'lower_third: "Name · role"; counter: the number; myth_fact: "MYTH" or "FACT"; quote_card: the quote. Else empty.' },
    transition: { type: 'STRING', enum: [...TRANSITIONS] },
  },
  required: ['direction', 'location', 'time', 'weather', 'size', 'move', 'cast', 'props', 'effects', 'text', 'transition'],
}

/** Vocabulary brief for the prompt. */
export function shotVocabulary(): string {
  return [
    'LOCATIONS:', ...Object.entries(LOCATIONS).map(([k, v]) => `- ${k}: ${v}`),
    `TIMES: ${TIMES.join(', ')}. WEATHER: ${WEATHER.join(', ')}.`,
    `SHOT SIZES: ${SHOT_SIZES.join(', ')}. CAMERA MOVES: ${CAMERA_MOVES.join(', ')}.`,
    `CAST ACTIONS: ${ACTIONS.join(', ')}. POSITIONS: ${POSITIONS.join(', ')}.`,
    `PROP PLACEMENT: ${PLACEMENTS.join(', ')}. PROP ACTIONS: ${PROP_ACTIONS.join(', ')}. HIGHLIGHT: warn (problem, red !), ok (the fix, green check), none.`,
    `EFFECTS: ${EFFECTS.join(', ')}.`,
    `TEXT: ${TEXT_STYLES.join(', ')}. TRANSITIONS: ${TRANSITIONS.join(', ')}.`,
  ].join('\n')
}
