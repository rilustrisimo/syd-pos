// The in-app post design: Gemini's design spec (the same one that writes the
// Canva prompt) turned into an editable design that the designer previews
// in the browser and the server renders to 1080x1350 PNGs with next/og.
// Text is always real text drawn from here — never pixels from an image
// model — so wording, Taglish and the CTA come out exactly as written.
// Plain data + pure helpers: safe for the client and server routes.

import {
  BRAND_PALETTE,
  TEXT_ROLES,
  isLayoutPattern,
  type BrandColor,
  type CanvaSlide,
  type LayoutPattern,
  type TextRole,
} from '@/lib/marketing/canva-prompt'
import { isDesignIcon, type DesignIconKey } from '@/lib/marketing/design-icons'
import type { SavedDesignSpec } from '@/lib/marketing/design-spec'

/** 4:5 portrait — the tallest feed image Facebook and Instagram both show uncropped. */
export const DESIGN_SIZE = { width: 1080, height: 1350 } as const

export interface DesignImage {
  url: string
  thumb?: string
  source: 'product' | 'library' | 'pexels' | 'pixabay' | 'unsplash' | 'ai'
  credit?: string | null
  /** Unsplash: "register a download" URL, called when the design is rendered. */
  downloadLocation?: string
}

export interface DesignText {
  role: TextRole
  /** Words in *asterisks* are the key words the layout makes pop. */
  text: string
  size: number
  color: BrandColor
  highlight: BrandColor | 'none'
}

export interface DesignSlide {
  purpose: string
  bg: BrandColor
  imageKind: CanvaSlide['image_kind']
  photoSearch: string
  /** For AI photos: what the picture shows (Gemini's image prompt, editable). */
  aiPrompt?: string
  images: DesignImage[]
  texts: DesignText[]
  icons: { key: DesignIconKey; color: BrandColor }[]
}

export interface PostDesign {
  version: 1
  pattern: LayoutPattern
  format: 'image' | 'carousel'
  slides: DesignSlide[]
  /** created_at of the design_spec it came from (a newer spec = redesigned). */
  specAt?: string
}

export const MAX_LINES: Record<TextRole, number> = { headline: 4, subheadline: 3, body: 4, label: 2, number: 1, badge: 1 }
export const LINE_HEIGHT: Record<TextRole, number> = { headline: 1.04, subheadline: 1.12, body: 1.32, label: 1.15, number: 0.95, badge: 1.1 }

/** Smallest size the auto-fit may shrink a role to (60% of the brand minimum). */
export const minSize = (role: TextRole) => Math.round((TEXT_ROLES[role] ?? TEXT_ROLES.body).min * 0.6)
export const maxSize = (role: TextRole) => (TEXT_ROLES[role] ?? TEXT_ROLES.body).max

const isColor = (v: unknown): v is BrandColor => typeof v === 'string' && v in BRAND_PALETTE
const isRole = (v: unknown): v is TextRole => typeof v === 'string' && v in TEXT_ROLES
const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(Math.round(n) || lo, lo), hi)

/** How many photos a slide of this layout shows. */
export function photosWanted(pattern: LayoutPattern, slide: Pick<DesignSlide, 'imageKind'>, format: 'image' | 'carousel'): number {
  if (pattern === 'grid_2x2') return 4
  if (pattern === 'before_after_split') return format === 'image' ? 2 : slide.imageKind === 'none' ? 0 : 1
  if (pattern === 'photo_overlay' || pattern === 'split_panel') return 1
  return slide.imageKind === 'none' ? 0 : 1
}

/** Layouts that look broken without a photo. */
export const needsPhoto = (pattern: LayoutPattern) => pattern === 'photo_overlay' || pattern === 'split_panel' || pattern === 'grid_2x2' || pattern === 'before_after_split'

/** A fresh in-app design from the saved Gemini spec (photos are filled in separately). */
export function designFromSpec(saved: SavedDesignSpec): PostDesign {
  return {
    version: 1,
    pattern: saved.pattern,
    format: saved.format,
    specAt: saved.created_at,
    slides: saved.spec.slides.map((s) => ({
      purpose: s.purpose || '',
      bg: isColor(s.background_color) ? s.background_color : 'slate',
      imageKind: s.image_kind ?? 'none',
      photoSearch: (s.photo_search || '').trim() || (s.image_kind === 'stock_photo' ? s.image_description.slice(0, 40) : ''),
      ...(s.image_kind === 'ai_image' && s.image_description?.trim() ? { aiPrompt: s.image_description.trim().slice(0, 600) } : {}),
      images: [],
      texts: (s.texts ?? []).filter((t) => t.text?.trim()).slice(0, 7).map((t) => {
        const role = isRole(t.role) ? t.role : 'body'
        return {
          role,
          text: t.text.trim(),
          size: clamp(t.size_px, TEXT_ROLES[role].min, TEXT_ROLES[role].max),
          color: isColor(t.color) ? t.color : 'white',
          highlight: isColor(t.highlight) ? t.highlight : 'none',
        }
      }),
      icons: (s.icons ?? []).filter((i) => isDesignIcon(i.key)).slice(0, 4).map((i) => ({ key: i.key as DesignIconKey, color: isColor(i.color) ? i.color : 'yellow' })),
    })),
  }
}

/** Validates a design sent by the client (keeps only known fields and values). */
export function sanitizeDesign(raw: unknown): PostDesign | null {
  const d = raw as PostDesign
  if (!d || !isLayoutPattern(d.pattern) || !Array.isArray(d.slides) || !d.slides.length) return null
  const format = d.format === 'carousel' ? 'carousel' : 'image'
  const slides = d.slides.slice(0, format === 'carousel' ? 6 : 1).map((s): DesignSlide => ({
    purpose: String(s.purpose ?? '').slice(0, 80),
    bg: isColor(s.bg) ? s.bg : 'slate',
    imageKind: (['product_photo', 'ai_image', 'stock_photo', 'none'] as const).includes(s.imageKind) ? s.imageKind : 'none',
    photoSearch: String(s.photoSearch ?? '').slice(0, 80),
    ...(typeof s.aiPrompt === 'string' && s.aiPrompt.trim() ? { aiPrompt: s.aiPrompt.slice(0, 600) } : {}),
    images: (Array.isArray(s.images) ? s.images : []).filter((i) => typeof i?.url === 'string' && /^https:\/\//.test(i.url)).slice(0, 4).map((i) => ({
      url: i.url,
      thumb: typeof i.thumb === 'string' ? i.thumb : undefined,
      source: (['product', 'library', 'pexels', 'pixabay', 'unsplash', 'ai'] as const).includes(i.source) ? i.source : 'library',
      credit: typeof i.credit === 'string' ? i.credit.slice(0, 120) : null,
      downloadLocation: typeof i.downloadLocation === 'string' && /^https:\/\/api\.unsplash\.com\//.test(i.downloadLocation) ? i.downloadLocation : undefined,
    })),
    texts: (Array.isArray(s.texts) ? s.texts : []).filter((t) => isRole(t?.role) && typeof t.text === 'string').slice(0, 8).map((t) => ({
      role: t.role,
      text: t.text.slice(0, 220),
      size: clamp(t.size, minSize(t.role), maxSize(t.role)),
      color: isColor(t.color) ? t.color : 'white',
      highlight: isColor(t.highlight) ? t.highlight : 'none',
    })),
    icons: (Array.isArray(s.icons) ? s.icons : []).filter((i) => isDesignIcon(i?.key)).slice(0, 4).map((i) => ({ key: i.key, color: isColor(i.color) ? i.color : 'yellow' })),
  }))
  return { version: 1, pattern: d.pattern, format, slides, specAt: typeof d.specAt === 'string' ? d.specAt : undefined }
}

/** Credits for the stock photos used (for the caption or the post's notes). */
export function photoCredits(design: PostDesign): string[] {
  return [...new Set(design.slides.flatMap((s) => s.images).map((i) => i.credit).filter((c): c is string => !!c && !/^SYD/.test(c)))]
}
