// Animated reel styles: the HTML templates in public/reel-templates/ turn a
// storyboard + narration into an animated 1080x1920 video. The same file
// plays as the live preview in the app and is rendered to MP4 by the
// GitHub Actions worker (reel-renderer/render.mjs). Plain constants and
// helpers — safe for server routes and the client.

import { isCastId, type CastId } from '@/lib/marketing/cast'
import type { Shot } from '@/lib/marketing/shot-list'
import { isStudioKit, sanitizeStudioBeat, type StudioBeat, type StudioKitId } from '@/lib/marketing/studio-kits'
import { sanitizeBeatExtras, sanitizeStudioDesign, type StudioDesign } from '@/lib/marketing/studio-design'

export type ReelStyle =
  | 'flat-poster' | 'pop-comic' | 'chalk-doodle' | 'golden-neon' | 'line-diagram' | 'whiteboard'
  | 'stick-figure' | 'sketchnote' | 'minimal-counter' | 'limited-animation' | 'silent-film'
  | 'paper-cutout' | 'shadow-puppet' | 'woodcut' | 'pixel-art' | 'pixel-grunge' | 'puppet-theatre' | 'cardboard-diorama'
  | 'toon-3d' | 'clay-3d' | 'golden-3d' | 'diorama-3d' | 'studio-3d'

export const REEL_STYLES: Record<ReelStyle, { label: string; description: string }> = {
  'flat-poster': { label: 'Flat Poster', description: 'Bold flat shapes and hazard tape. Promos and product pushes.' },
  'pop-comic': { label: 'Pop Comic', description: 'Halftone dots, speech bubbles, POW stamps. Tips and humor.' },
  'chalk-doodle': { label: 'Chalk Doodle', description: 'Hand-drawn chalk on a dark board. How-tos and explainers.' },
  'golden-neon': { label: 'Golden Neon', description: 'Glowing gold on black. Sale nights and new arrivals.' },
  'line-diagram': { label: 'Line Diagram', description: 'Blueprint lines that draw themselves. Specs and comparisons.' },
  whiteboard: { label: 'Hand-drawn Explainer', description: 'A hand sketches and writes on a whiteboard. Lessons and how-tos.' },
  // Story styles (public/reel-templates/_story.js skins) — made for cast + problem → fix reels.
  'stick-figure': { label: 'Stick Figure Story', description: 'Stick figures on paper; the headline is their speech bubble. Simple stories.' },
  sketchnote: { label: 'Sketchnote', description: 'Notebook dots, highlighter and marker doodles. Tips and checklists.' },
  'minimal-counter': { label: 'Minimal Counter', description: 'Clean type, big scene counter, numbers that count up. Step-by-step and facts.' },
  'limited-animation': { label: 'Limited Animation', description: 'Saturday-cartoon look: flat colours, held poses, choppy motion. Funny stories.' },
  'silent-film': { label: 'Silent Film', description: 'Sepia, film grain, flicker and intertitle cards. Throwback stories.' },
  'paper-cutout': { label: 'Paper Cut-out', description: 'Torn paper scenery and puppet cut-outs moving in steps. Family and farm stories.' },
  'shadow-puppet': { label: 'Shadow Puppetry', description: 'Black puppets on a glowing coloured screen. Dramatic problem → fix.' },
  woodcut: { label: 'Woodcut Print', description: 'Carved ink, hatching and a red second colour. Durability and heritage.' },
  'pixel-art': { label: 'Pixel Art', description: 'Bright 8-bit world with an RPG text box. Playful tips.' },
  'pixel-grunge': { label: 'Dark Pixel Grunge', description: 'Dark pixels, scanlines and glitchy text. Bold night posts.' },
  'puppet-theatre': { label: 'Puppet Theatre', description: 'Curtains, a stage and puppets popping up. Story time.' },
  'cardboard-diorama': { label: 'Cardboard Diorama', description: 'Layered cardboard scenery with parallax. Handmade stories.' },
  // 3D styles (public/reel-templates/_toon3d.js skins): real 3D sets, a moving camera, labelled props.
  'toon-3d': { label: 'Toon 3D', description: 'Cel-shaded 3D world with ink outlines and a moving camera. Stories and explainers.' },
  'clay-3d': { label: 'Clay 3D', description: 'Soft pastel claymation look, no outlines. Friendly tips and family stories.' },
  'golden-3d': { label: 'Golden Hour 3D', description: 'Warm sunset light, long shadows, cinematic bars. History and big moments.' },
  'diorama-3d': { label: 'Diorama 3D', description: 'Each scene is a tiny world on a floating cut-away block, seen from above. Where materials go: houses, rooms, sites.' },
  // Premium explainer (public/reel-templates/_studio3d.js): a realistic model built layer by layer.
  'studio-3d': { label: 'Studio 3D Explainer', description: 'Realistic 3D model built layer by layer in a dark studio, spec cards and step counter. "The 5 layers of…" explainers.' },
}

export const isReelStyle = (s: unknown): s is ReelStyle => typeof s === 'string' && s in REEL_STYLES

/**
 * The styles staff can pick (3D only, since Dec 2026). The 2D templates stay
 * so reels already made in them still preview and re-render.
 */
export const PICKABLE_REEL_STYLES: ReelStyle[] = ['toon-3d', 'diorama-3d', 'clay-3d', 'golden-3d', 'studio-3d']
export const DEFAULT_REEL_STYLE: ReelStyle = 'toon-3d'

export type SceneRole = 'hook' | 'problem' | 'solution' | 'product' | 'proof' | 'cta'
export const SCENE_ROLES: SceneRole[] = ['hook', 'problem', 'solution', 'product', 'proof', 'cta']

// Characters and props drawn by public/reel-templates/_cast.js and _props.js
// (keep the ids in sync). The cast itself is in lib/marketing/cast.ts.
export const POSES = ['stand', 'walk', 'point', 'think', 'worried', 'happy', 'carry', 'shrug', 'thumbs_up', 'phone'] as const
export type Pose = (typeof POSES)[number]
export const MOODS = ['worried', 'happy', 'surprised', 'thinking'] as const
export type Mood = (typeof MOODS)[number]
export const PROP_IDS = [
  'gi_sheet', 'gi_pipe', 'cyclone_wire', 'tie_wire', 'hollow_block', 'cement_bag', 'sand', 'gravel', 'rebar', 'plywood',
  'board', 'lumber', 'wall', 'tiles', 'angle_bar', 'purlin', 'door',
  'paint_can', 'paint_roller', 'sealant', 'pvc_pipe', 'faucet', 'electrical_wire', 'outlet', 'bulb',
  'nails', 'hammer', 'shovel', 'wheelbarrow', 'truck', 'house', 'roof', 'fence',
  'pig', 'chicken', 'rain_cloud', 'sun', 'water_drop', 'crack', 'rust', 'phone',
  'termite', 'rotten_post', 'wet_soil', 'concrete_post', 'formwork', 'shield', 'bucket',
] as const
export type PropId = (typeof PROP_IDS)[number]

export interface SceneCharacter {
  cast: CastId
  pose: Pose
  mood?: Mood
}

/** Product name → the prop that draws it (product scene without a photo). */
const PRODUCT_PROP_RULES: [RegExp, PropId][] = [
  // Most specific first (e.g. "angle bar" before the generic "bar" of rebar).
  [/cyclone|chicken wire|wire mesh/i, 'cyclone_wire'],
  [/tie wire|alambre|g\.?i\.? ?wire/i, 'tie_wire'],
  [/thhn|electrical wire|royal cord|\bpdx\b|\bwire #?\d/i, 'electrical_wire'],
  [/angle ?bar/i, 'angle_bar'],
  [/purlin|c-?channel/i, 'purlin'],
  [/g\.?i\.? ?(tube|pipe)|steel pipe|tubular/i, 'gi_pipe'],
  [/g\.?i\.? ?sheet|roofing|yero|corrugated|pre-?painted/i, 'gi_sheet'],
  [/hollow ?block|chb/i, 'hollow_block'],
  [/tile/i, 'tiles'],
  [/skim ?coat|putty/i, 'wall'],
  [/cement|semento/i, 'cement_bag'],
  [/gravel|graba|aggregate|crushed|escombro/i, 'gravel'],
  [/\bsand\b|buhangin/i, 'sand'],
  [/deformed|rebar|bar\b/i, 'rebar'],
  [/plywood|marine/i, 'plywood'],
  [/hardiflex|fiber ?cement|ficem|gypsum|\bboard\b/i, 'board'],
  [/lumber|kahoy|coco|\b2 ?x ?\d/i, 'lumber'],
  [/\bdoor\b|pinto/i, 'door'],
  [/roller|brush/i, 'paint_roller'],
  [/paint|primer|enamel|elastomeric|latex/i, 'paint_can'],
  [/sealant|silicone|vulcaseal|caulk|epoxy/i, 'sealant'],
  [/faucet|gripo|shower|\btap\b/i, 'faucet'],
  [/bulb|\bled\b|lamp|light/i, 'bulb'],
  [/pvc|ppr|pipe|fitting/i, 'pvc_pipe'],
  [/nail|screw|bolt/i, 'nails'],
  [/hammer/i, 'hammer'],
  [/shovel|pala/i, 'shovel'],
  [/wheelbarrow|kartilya/i, 'wheelbarrow'],
]
export function propForProduct(name: string | null | undefined): PropId | null {
  if (!name) return null
  return PRODUCT_PROP_RULES.find(([re]) => re.test(name))?.[1] ?? null
}

/** One scene per narration sentence. Times are seconds into the narration. */
export interface StoryboardScene {
  role: SceneRole
  /** What the narrator says during this scene (as written for the voice). */
  spoken: string
  /** On-screen text for this line when it should differ from the voice spelling (e.g. "G.I. sheet"). */
  caption?: string
  start: number
  /** 1–4 words, shown big. */
  headline: string
  sub?: string
  /** Short stamp word, e.g. "MATIBAY!" */
  stamp?: string
  /** Up to 3 short cards, e.g. ["By the bag", "Bulk"]. */
  items?: string[]
  /** A cast member acting out this scene. */
  character?: SceneCharacter
  /** Up to 3 objects tied to what's said (drawn in the style). */
  props?: PropId[]
  /** Cast member speaking this line (animated-reel scripts); absent = narrator. */
  speaker?: CastId
  /** The director's shot (3D styles act it out; 2D styles ignore it). */
  shot?: Shot
  /** Studio 3D explainer beat: which step of the model this line shows, its key word and spec card. */
  studio?: StudioBeat
}

/** Soundtrack of the 3D reels (public/reel-templates/_sound.js): music mood and sound effects. */
export const REEL_MUSIC = { auto: 'Auto (by style)', upbeat: 'Upbeat', warm: 'Warm', focus: 'Calm focus', off: 'No music' } as const
export type ReelMusic = keyof typeof REEL_MUSIC
export interface ReelSound { music: ReelMusic; sfx: boolean }
export const DEFAULT_REEL_SOUND: ReelSound = { music: 'auto', sfx: true }

export interface Storyboard {
  version: 1
  /** Music mood and sound effects (default: auto music, effects on). */
  sound?: ReelSound
  scenes: StoryboardScene[]
  productName: string | null
  productImageUrl: string | null
  /** Studio 3D explainer storyboards: the model being explained (premade kit, older storyboards). */
  kit?: StudioKitId
  /** Studio 3D explainer designed for this reel: blueprints the engine builds live. */
  studio?: StudioDesign
}

/** What the templates read as window.REEL. */
export interface ReelData {
  style: ReelStyle
  durationSeconds: number
  /** Narration starts this many seconds into the video. */
  leadSeconds: number
  scenes: (StoryboardScene & { end: number })[]
  product: { name: string | null; imageUrl: string | null; prop: PropId | null }
  cta: { site: string; phone: string | null }
  logoUrl: string
  kit: StudioKitId | null
  studio: StudioDesign | null
  sound: ReelSound
}

export const REEL_LEAD_SECONDS = 0.4
export const REEL_END_HOLD_SECONDS = 1.8
// Animated reels run 45–75 s: one shot per sentence or cast line.
export const MAX_SCENES = 18

/**
 * Groups narration timepoints (caption chunks) into sentences: a chunk that
 * ends with . ! or ? closes a sentence. Merges the shortest neighbours until
 * there are at most MAX_SCENES.
 */
export function timepointsToSentences(timepoints: { text: string; start: number; speaker?: string }[]): { text: string; start: number; speaker?: string }[] {
  const out: { text: string; start: number; speaker?: string }[] = []
  let current: { text: string; start: number; speaker?: string } | null = null
  for (const tp of timepoints) {
    // A change of speaker always starts a new sentence (its own shot).
    if (current && current.speaker !== tp.speaker) { out.push(current); current = null }
    if (!current) current = { text: tp.text.trim(), start: tp.start, ...(tp.speaker ? { speaker: tp.speaker } : {}) }
    else current.text = `${current.text} ${tp.text.trim()}`
    if (/[.!?…]["')\]]*$/.test(tp.text.trim())) {
      out.push(current)
      current = null
    }
  }
  if (current) out.push(current)
  while (out.length > MAX_SCENES) {
    let best = 0
    for (let i = 1; i < out.length - 1; i++) {
      if (out[i].speaker !== out[i + 1].speaker) continue
      if (out[best].speaker !== out[best + 1].speaker || out[i].text.length + out[i + 1].text.length < out[best].text.length + out[best + 1].text.length) best = i
    }
    out.splice(best, 2, { ...out[best], text: `${out[best].text} ${out[best + 1].text}` })
  }
  return out
}

/** Builds window.REEL for the templates from a saved storyboard. */
export function buildReelData(opts: {
  style: ReelStyle
  storyboard: Storyboard
  narrationSeconds: number
  site: string
  phone: string | null
  logoUrl: string
}): ReelData {
  const lead = REEL_LEAD_SECONDS
  const total = Math.round((lead + opts.narrationSeconds + REEL_END_HOLD_SECONDS) * 100) / 100
  const scenes = opts.storyboard.scenes.map((s, i, all) => ({
    ...s,
    // Templates show `spoken` as captions: use the on-screen spelling when staff set one.
    spoken: s.caption?.trim() || s.spoken,
    // First scene starts at 0 so the video doesn't open on an empty frame.
    start: i === 0 ? 0 : Math.round((s.start + lead) * 100) / 100,
    end: i + 1 < all.length ? Math.round((all[i + 1].start + lead) * 100) / 100 : total,
  }))
  return {
    style: opts.style,
    durationSeconds: total,
    leadSeconds: lead,
    scenes,
    product: { name: opts.storyboard.productName, imageUrl: opts.storyboard.productImageUrl, prop: propForProduct(opts.storyboard.productName) },
    cta: { site: opts.site, phone: opts.phone },
    logoUrl: opts.logoUrl,
    kit: opts.storyboard.kit ?? null,
    studio: opts.storyboard.studio ?? null,
    sound: opts.storyboard.sound ?? DEFAULT_REEL_SOUND,
  }
}

/** "+639458013640" / "09458013640" → "+63 945 801 3640"; anything else as typed. */
export function formatPhoneForReel(raw: string | null | undefined): string | null {
  if (!raw?.trim()) return null
  const digits = raw.replace(/\D/g, '')
  const local = digits.startsWith('63') && digits.length === 12 ? digits.slice(2)
    : digits.startsWith('09') && digits.length === 11 ? digits.slice(1)
    : null
  return local ? `+63 ${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}` : raw.trim()
}

/**
 * Cleans a storyboard from Gemini or the browser: known roles, cast, poses,
 * moods and props only; text trimmed to the template limits.
 */
export function sanitizeStoryboard(raw: unknown, cleanShot?: (raw: unknown) => Shot | null): Storyboard | null {
  const r = raw as { scenes?: unknown[]; productName?: unknown; productImageUrl?: unknown; kit?: unknown; studio?: unknown; sound?: { music?: unknown; sfx?: unknown } } | null
  if (!r || !Array.isArray(r.scenes) || r.scenes.length === 0 || r.scenes.length > MAX_SCENES) return null
  const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
  const scenes: StoryboardScene[] = []
  for (const item of r.scenes) {
    const s = item as Record<string, unknown>
    const start = Number(s?.start)
    if (!Number.isFinite(start) || start < 0) return null
    const items = Array.isArray(s.items) ? s.items.map((x) => text(x, 40)).filter(Boolean).slice(0, 3) : []
    const ch = s.character as Record<string, unknown> | undefined
    const character: SceneCharacter | undefined = ch && isCastId(ch.cast)
      ? {
          cast: ch.cast,
          pose: (POSES as readonly string[]).includes(String(ch.pose)) ? (ch.pose as Pose) : 'stand',
          ...((MOODS as readonly string[]).includes(String(ch.mood)) ? { mood: ch.mood as Mood } : {}),
        }
      : undefined
    const props = Array.isArray(s.props)
      ? [...new Set(s.props.filter((p): p is PropId => (PROP_IDS as readonly string[]).includes(String(p))))].slice(0, 3)
      : []
    scenes.push({
      role: (SCENE_ROLES as string[]).includes(String(s.role)) ? (s.role as SceneRole) : 'proof',
      spoken: text(s.spoken, 300),
      ...(text(s.caption, 300) ? { caption: text(s.caption, 300) } : {}),
      start,
      headline: text(s.headline, 60) || ' ',
      ...(text(s.sub, 60) ? { sub: text(s.sub, 60) } : {}),
      ...(text(s.stamp, 20) ? { stamp: text(s.stamp, 20) } : {}),
      ...(items.length ? { items } : {}),
      ...(character ? { character } : {}),
      ...(props.length ? { props } : {}),
      ...(isCastId(s.speaker) ? { speaker: s.speaker } : {}),
      ...(() => { const shot = cleanShot && s.shot ? cleanShot(s.shot) : null; return shot ? { shot } : {} })(),
      ...(() => { const studio = s.studio ? sanitizeStudioBeat(s.studio) : null; return studio ? { studio: { ...studio, ...sanitizeBeatExtras(s.studio as Record<string, unknown>) } } : {} })(),
    })
  }
  scenes.sort((a, b) => a.start - b.start)
  return {
    version: 1,
    scenes,
    productName: text(r.productName, 80) || null,
    productImageUrl: typeof r.productImageUrl === 'string' && /^https:\/\//.test(r.productImageUrl) ? r.productImageUrl : null,
    ...(isStudioKit(r.kit) ? { kit: r.kit } : {}),
    ...(r.sound && typeof r.sound === 'object' ? { sound: { music: String(r.sound.music) in REEL_MUSIC ? r.sound.music as ReelMusic : 'auto', sfx: r.sound.sfx !== false } } : {}),
    ...(() => { const studio = r.studio ? sanitizeStudioDesign(r.studio) : null; return studio ? { studio } : {} })(),
  }
}
