/**
 * Draws one slide of an in-app post design (post-design.ts) at 1080x1350.
 *
 * The same markup renders in two places: the designer's live preview
 * (browser DOM, scaled down) and the final PNG (next/og / Satori on the
 * server). So it only uses what Satori supports: flexbox (every element with
 * several children says display:flex), absolute positioning, gradients,
 * transforms, border radius, shadows, <img> and inline <svg>. Later
 * children paint on top (no z-index).
 *
 * Text fitting: text blocks carry data-fit (their index in slide.texts) and
 * data-maxh; content areas carry data-fit-area. The designer measures them
 * in the browser and shrinks sizes until nothing overflows, then the server
 * renders those exact sizes.
 */

import type { CSSProperties, ReactElement, ReactNode } from 'react'
import { BRAND_PALETTE, type BrandColor } from '@/lib/marketing/canva-prompt'
import { CALL_HEADLINE, SITE_LINE } from '@/lib/marketing/brand'
import { DESIGN_ICONS, type DesignIconKey } from '@/lib/marketing/design-icons'
import { DESIGN_SIZE, LINE_HEIGHT, MAX_LINES, type DesignSlide, type DesignText, type PostDesign } from '@/lib/marketing/post-design'

export const FONT_HEAD = 'SYD Montserrat'
export const FONT_BODY = 'SYD Open Sans'
/** Font files shared by the preview (@font-face) and the server render. */
export const DESIGN_FONTS = [
  { family: FONT_HEAD, weight: 700 as const, file: 'Montserrat-700.ttf' },
  { family: FONT_HEAD, weight: 800 as const, file: 'Montserrat-800.ttf' },
  { family: FONT_HEAD, weight: 900 as const, file: 'Montserrat-900.ttf' },
  { family: FONT_BODY, weight: 600 as const, file: 'OpenSans-600.ttf' },
  { family: FONT_BODY, weight: 700 as const, file: 'OpenSans-700.ttf' },
]

const W = DESIGN_SIZE.width
const H = DESIGN_SIZE.height
const M = 64
const CTA_TOP = 1180
const hex = (c: BrandColor) => BRAND_PALETTE[c]?.hex ?? '#FFFFFF'
const SLATE = hex('slate')
const YELLOW = hex('yellow')
const WHITE = '#FFFFFF'
const LIGHT = hex('light_gray')
/** Satori rejects style keys set to undefined. */
const clean = (style: CSSProperties): CSSProperties => Object.fromEntries(Object.entries(style).filter(([, v]) => v !== undefined)) as CSSProperties
const isDark = (c: BrandColor) => c === 'slate' || c === 'steel'
const HAZARD = `repeating-linear-gradient(45deg, ${YELLOW} 0px, ${YELLOW} 28px, ${SLATE} 28px, ${SLATE} 56px)`

export interface SlideRenderInput {
  design: PostDesign
  index: number
  /** The SYD logo (URL in the browser, data URI on the server). */
  logoSrc: string
  /** Maps a photo URL to what <img> should load (data URIs on the server). */
  resolveImage?: (url: string) => string | null
}

interface Ctx {
  slide: DesignSlide
  index: number
  total: number
  carousel: boolean
  last: boolean
  /** Lowest y content may reach (clear of the CTA strip and swipe hint). */
  bottom: number
  img: (i: number) => string | null
}

// ── Text ─────────────────────────────────────────────────────────

type Piece = { text: string; key: boolean }

/** Splits text into words; *starred* parts are key words (a word can mix both, e.g. "*bitak*?"). */
export function wordPieces(text: string): Piece[][] {
  const words: Piece[][] = []
  let word: Piece[] = []
  let key = false
  const push = (ch: string) => {
    const last = word[word.length - 1]
    if (last && last.key === key) last.text += ch
    else word.push({ text: ch, key })
  }
  for (const ch of text) {
    if (ch === '*') { key = !key; continue }
    if (/\s/.test(ch)) { if (word.length) words.push(word); word = []; continue }
    push(ch)
  }
  if (word.length) words.push(word)
  return words
}

const ROLE_FONT: Record<DesignText['role'], { family: string; weight: number; upper?: boolean; spacing?: number }> = {
  headline: { family: FONT_HEAD, weight: 800, spacing: -0.01 },
  number: { family: FONT_HEAD, weight: 900, spacing: -0.02 },
  subheadline: { family: FONT_HEAD, weight: 700 },
  label: { family: FONT_HEAD, weight: 700, upper: true, spacing: 0.04 },
  badge: { family: FONT_HEAD, weight: 800, upper: true, spacing: 0.06 },
  body: { family: FONT_BODY, weight: 600 },
}

/** A color that reads on the given background. */
function readable(c: BrandColor, onDark: boolean): string {
  if (onDark) return c === 'slate' || c === 'steel' ? WHITE : hex(c)
  return c === 'white' || c === 'light_gray' || c === 'yellow' ? SLATE : hex(c)
}

interface TextOpts {
  /** Background behind the text: dark or light. */
  dark: boolean
  /** Key words: colored (default) or on yellow boxes. */
  keyStyle?: 'color' | 'box'
  align?: 'left' | 'center'
  /** Force a color (ignores the spec's). */
  color?: string
  sizeScale?: number
}

function TextBlock({ t, i, o }: { t: DesignText; i: number; o: TextOpts }) {
  const f = ROLE_FONT[t.role] ?? ROLE_FONT.body
  const size = Math.round(t.size * (o.sizeScale ?? 1))
  const lh = LINE_HEIGHT[t.role] ?? 1.2
  const hl = t.highlight !== 'none' ? t.highlight : null
  const onDark = hl ? isDark(hl) : o.dark
  const color = o.color ?? readable(t.color, onDark)
  const keyBox = o.keyStyle === 'box' || (!onDark && !hl)
  const keyColor = onDark ? (color === YELLOW ? WHITE : YELLOW) : SLATE
  const words = wordPieces(f.upper ? t.text.toUpperCase() : t.text)
  const pieceStyle = (p: Piece): CSSProperties => !p.key ? {} : keyBox
    ? { backgroundColor: YELLOW, color: SLATE, padding: `0 ${Math.round(size * 0.1)}px`, borderRadius: 4 }
    : { color: keyColor }
  return (
    <div
      data-fit={i}
      data-maxh={Math.ceil((MAX_LINES[t.role] ?? 3) * size * lh) + (hl ? Math.round(size * 0.3) : 0) + 2}
      style={clean({
        display: 'flex',
        flexWrap: 'wrap',
        alignSelf: o.align === 'center' ? 'center' : 'flex-start',
        justifyContent: o.align === 'center' ? 'center' : 'flex-start',
        columnGap: Math.round(size * 0.26),
        maxWidth: '100%',
        fontFamily: f.family,
        fontWeight: f.weight,
        fontSize: size,
        lineHeight: lh,
        letterSpacing: f.spacing ? `${f.spacing}em` : undefined,
        color,
        ...(hl ? { backgroundColor: hex(hl), padding: `${Math.round(size * 0.08)}px ${Math.round(size * 0.28)}px`, borderRadius: 6 } : {}),
      })}
    >
      {words.map((w, j) => w.length === 1
        ? <div key={j} style={{ display: 'flex', ...pieceStyle(w[0]) }}>{w[0].text}</div>
        : (
          <div key={j} style={{ display: 'flex' }}>
            {w.map((p, k) => <div key={k} style={{ display: 'flex', ...pieceStyle(p) }}>{p.text}</div>)}
          </div>
        ))}
    </div>
  )
}

/** The slide's texts (optionally only some roles), in spec order, keeping their indexes for auto-fit. */
function texts(slide: DesignSlide, roles?: DesignText['role'][], exclude?: DesignText['role'][]) {
  return slide.texts.map((t, i) => ({ t, i })).filter(({ t }) => (!roles || roles.includes(t.role)) && !exclude?.includes(t.role))
}

/** Text blocks as an array (not a fragment — Satori lays a component's fragment out as one row). */
const textEls = (list: { t: DesignText; i: number }[], o: TextOpts) => list.map(({ t, i }) => <TextBlock key={`t${i}`} t={t} i={i} o={o} />)

// ── Pieces ───────────────────────────────────────────────────────

export function Icon({ k, size, color, stroke = 2 }: { k: DesignIconKey; size: number; color: string; stroke?: number }) {
  const node = DESIGN_ICONS[k] ?? DESIGN_ICONS.star
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round">
      {node.map(([tag, attrs], i) => {
        const { key: _key, ...rest } = attrs
        void _key
        const Tag = tag as 'path'
        return <Tag key={i} {...rest} />
      })}
    </svg>
  )
}

function IconRow({ slide, dark, size = 96, max = 4 }: { slide: DesignSlide; dark: boolean; size?: number; max?: number }) {
  if (!slide.icons.length) return null
  return (
    <div style={{ display: 'flex', gap: 22 }}>
      {slide.icons.slice(0, max).map((ic, i) => (
        <div key={i} style={{ display: 'flex', width: size, height: size, borderRadius: size, alignItems: 'center', justifyContent: 'center', backgroundColor: dark ? 'rgba(255,193,7,0.14)' : SLATE }}>
          <Icon k={ic.key} size={Math.round(size * 0.52)} color={YELLOW} />
        </div>
      ))}
    </div>
  )
}

function Photo({ src, w, h, radius = 0, style }: { src: string | null; w: number; h: number; radius?: number; style?: CSSProperties }) {
  if (!src) {
    return (
      <div style={{ display: 'flex', width: w, height: h, borderRadius: radius, alignItems: 'center', justifyContent: 'center', backgroundColor: '#CBD5E1', backgroundImage: 'repeating-linear-gradient(45deg, rgba(255,255,255,0.35) 0px, rgba(255,255,255,0.35) 14px, transparent 14px, transparent 28px)', ...style }}>
        <Icon k="mountain" size={Math.min(140, Math.round(Math.min(w, h) * 0.3))} color="#64748B" stroke={1.5} />
      </div>
    )
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" width={w} height={h} style={{ width: w, height: h, objectFit: 'cover', borderRadius: radius, ...style }} />
}

function Box({ style, children, fit }: { style: CSSProperties; children?: ReactNode; fit?: boolean }) {
  return <div data-fit-area={fit ? '1' : undefined} style={clean({ display: 'flex', position: 'absolute', overflow: fit ? 'hidden' : undefined, ...style })}>{children}</div>
}

function Pill({ text, bg, color, size = 28 }: { text: string; bg: string; color: string; size?: number }) {
  return (
    <div style={{ display: 'flex', alignSelf: 'flex-start', backgroundColor: bg, color, fontFamily: FONT_HEAD, fontWeight: 800, fontSize: size, letterSpacing: '0.06em', padding: `${Math.round(size * 0.35)}px ${Math.round(size * 0.75)}px`, borderRadius: 999 }}>
      {text.toUpperCase()}
    </div>
  )
}

// ── Layouts ──────────────────────────────────────────────────────

function typeLed(c: Ctx): ReactElement[] {
  const bg: BrandColor = c.slide.bg === 'yellow' ? 'yellow' : 'slate'
  const dark = bg === 'slate'
  const photo = c.img(0)
  const top = 200
  return [
    <Box key="bg" style={{ left: 0, top: 0, width: W, height: CTA_TOP, backgroundColor: hex(bg) }} />,
    <Box key="stripe" style={{ left: 640, top: -30, width: 640, height: 64, backgroundImage: HAZARD, transform: 'rotate(32deg)', opacity: dark ? 0.9 : 0.25 }} />,
    <Box key="content" fit style={{ left: M, top, width: W - 2 * M, height: c.bottom - top - (photo ? 430 : 130), flexDirection: 'column', gap: 30 }}>
      {textEls(texts(c.slide), { dark })}
    </Box>,
    photo
      ? <Box key="photo" style={{ right: M, top: c.bottom - 400, width: 400, height: 400, borderRadius: 28, border: `8px solid ${dark ? YELLOW : SLATE}`, overflow: 'hidden' }}><Photo src={photo} w={384} h={384} radius={20} /></Box>
      : <Box key="none" style={{ display: 'none' }} />,
    <Box key="icons" style={{ left: M, top: c.bottom - 110 }}><IconRow slide={c.slide} dark={dark} size={100} max={photo ? 3 : 4} /></Box>,
  ]
}

function splitPanel(c: Ctx): ReactElement[] {
  const left = 520
  const panelDark = c.slide.bg !== 'white' && c.slide.bg !== 'light_gray'
  return [
    <Box key="photo" style={{ left: 0, top: 0, width: left, height: CTA_TOP }}><Photo src={c.img(0)} w={left} h={CTA_TOP} /></Box>,
    <Box key="panel" style={{ left: left + 12, top: 0, width: W - left - 12, height: CTA_TOP, backgroundColor: panelDark ? SLATE : LIGHT }} />,
    <Box key="rule" style={{ left, top: 0, width: 12, height: CTA_TOP, backgroundColor: YELLOW }} />,
    <Box key="content" fit style={{ left: left + 12 + 44, top: 150, width: W - left - 12 - 44 - 48, height: c.bottom - 150, flexDirection: 'column', justifyContent: 'center', gap: 26 }}>
      {textEls(texts(c.slide), { dark: panelDark })}
      <IconRow slide={c.slide} dark={panelDark} size={84} max={3} />
    </Box>,
  ]
}

function heroCutout(c: Ctx): ReactElement[] {
  const bg = c.slide.bg === 'white' ? WHITE : LIGHT
  const photo = c.img(0)
  const top = 190
  const card = 470
  return [
    <Box key="bg" style={{ left: 0, top: 0, width: W, height: CTA_TOP, backgroundColor: bg }} />,
    <Box key="band" style={{ left: -200, top: 640, width: W + 400, height: 170, backgroundImage: HAZARD, transform: 'rotate(-9deg)' }} />,
    <Box key="content" fit style={{ left: M, top, width: W - 2 * M, height: c.bottom - top, flexDirection: 'column', alignItems: 'center', gap: 24 }}>
      {textEls(texts(c.slide, undefined, ['label']), { dark: false, align: 'center' })}
      <div style={{ display: 'flex', width: card, height: card, flexShrink: 0, backgroundColor: WHITE, borderRadius: 36, alignItems: 'center', justifyContent: 'center', boxShadow: '0 24px 60px rgba(15,23,42,0.28)' }}>
        {photo ? <Photo src={photo} w={card - 40} h={card - 40} radius={24} /> : <Icon k={c.slide.icons[0]?.key ?? 'package'} size={260} color={SLATE} stroke={1.5} />}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 16 }}>
        {texts(c.slide, ['label']).map(({ t, i }) => (
          <div key={i} style={{ display: 'flex', backgroundColor: SLATE, borderRadius: 999, padding: '12px 26px' }}>
            <TextBlock t={t} i={i} o={{ dark: true, color: WHITE }} />
          </div>
        ))}
      </div>
    </Box>,
  ]
}

function photoOverlay(c: Ctx): ReactElement[] {
  const top = 470
  return [
    <Box key="photo" style={{ left: 0, top: 0, width: W, height: CTA_TOP }}><Photo src={c.img(0)} w={W} h={CTA_TOP} /></Box>,
    <Box key="shade" style={{ left: 0, top: 0, width: W, height: CTA_TOP, backgroundImage: 'linear-gradient(180deg, rgba(15,23,42,0.05) 0%, rgba(15,23,42,0.12) 30%, rgba(15,23,42,0.86) 64%, rgba(15,23,42,0.96) 100%)' }} />,
    <Box key="content" fit style={{ left: M, top, width: W - 2 * M, height: c.bottom - top, flexDirection: 'column', justifyContent: 'flex-end', gap: 22 }}>
      {texts(c.slide, ['badge']).map(({ t, i }) => <TextBlock key={i} t={{ ...t, highlight: 'yellow' }} i={i} o={{ dark: false, color: SLATE }} />)}
      {textEls(texts(c.slide, undefined, ['badge']), { dark: true })}
      <IconRow slide={c.slide} dark size={80} max={4} />
    </Box>,
  ]
}

function highlightBoxes(c: Ctx): ReactElement[] {
  const bg: BrandColor = c.slide.bg === 'slate' ? 'slate' : c.slide.bg === 'light_gray' ? 'light_gray' : 'white'
  const dark = bg === 'slate'
  const photo = c.img(0)
  const top = 200
  const icon = c.slide.icons[0]
  return [
    <Box key="bg" style={{ left: 0, top: 0, width: W, height: CTA_TOP, backgroundColor: hex(bg) }} />,
    <Box key="rule" style={{ left: M, top: 176, width: 120, height: 10, backgroundColor: YELLOW }} />,
    <Box key="content" fit style={{ left: M, top: top + 20, width: W - 2 * M, height: c.bottom - top - 20 - (photo || icon ? 330 : 0), flexDirection: 'column', gap: 28 }}>
      {textEls(texts(c.slide), { dark, keyStyle: 'box' })}
    </Box>,
    icon ? <Box key="icon" style={{ left: M - 8, top: c.bottom - 170 }}><Icon k={icon.key} size={160} color={dark ? YELLOW : SLATE} stroke={1.25} /></Box> : <Box key="noicon" style={{ display: 'none' }} />,
    photo ? <Box key="photo" style={{ right: M, top: c.bottom - 300 }}><Photo src={photo} w={300} h={300} radius={24} /></Box> : <Box key="nophoto" style={{ display: 'none' }} />,
  ]
}

function numberedCards(c: Ctx): ReactElement[] {
  const top = 176
  const cardH = c.bottom - top
  const inner = 56
  const photo = c.img(0)
  const number = texts(c.slide, ['number'])
  return [
    <Box key="bg" style={{ left: 0, top: 0, width: W, height: CTA_TOP, backgroundColor: SLATE }} />,
    <Box key="card" style={{ left: M, top, width: W - 2 * M, height: cardH, backgroundColor: LIGHT, borderRadius: 36 }} />,
    <Box key="content" fit style={{ left: M + inner, top: top + inner, width: W - 2 * M - 2 * inner, height: cardH - 2 * inner, flexDirection: 'column', gap: 24 }}>
      {number.map(({ t, i }) => (
        <div key={i} style={{ display: 'flex', alignSelf: 'flex-start', backgroundColor: SLATE, borderRadius: 24, padding: '8px 30px 12px' }}>
          <TextBlock t={t} i={i} o={{ dark: true, color: YELLOW }} />
        </div>
      ))}
      {textEls(texts(c.slide, undefined, ['number']), { dark: false })}
      {photo ? <Photo src={photo} w={W - 2 * M - 2 * inner} h={330} radius={22} style={{ flexShrink: 0 }} /> : null}
      <div style={{ display: 'flex', flexGrow: 1 }} />
      {photo ? null : <IconRow slide={c.slide} dark={false} size={96} max={3} />}
    </Box>,
  ]
}

function grid2x2(c: Ctx): ReactElement[] {
  const top = 166
  const band = 270
  const gridTop = top + band
  const gutter = 8
  const n = Math.max(1, Math.min(4, c.slide.images.length || 4))
  const cols = n === 1 ? 1 : 2
  const rows = n > 2 ? 2 : 1
  const cw = (W - gutter * (cols - 1)) / cols
  const ch = (CTA_TOP - gridTop - gutter * rows) / rows
  const labels = texts(c.slide, ['label', 'badge'])
  return [
    <Box key="bg" style={{ left: 0, top: 0, width: W, height: CTA_TOP, backgroundColor: SLATE }} />,
    <Box key="content" fit style={{ left: M, top, width: W - 2 * M, height: band - 24, flexDirection: 'column', justifyContent: 'center', gap: 14 }}>
      {textEls(texts(c.slide, undefined, ['label', 'badge']), { dark: true })}
    </Box>,
    ...Array.from({ length: cols * rows }, (_, k) => {
      const x = (k % cols) * (cw + gutter)
      const y = gridTop + Math.floor(k / cols) * (ch + gutter)
      const label = labels[k]
      return (
        <Box key={`cell${k}`} style={{ left: x, top: y, width: cw, height: ch }}>
          <Photo src={c.img(k)} w={Math.round(cw)} h={Math.round(ch)} />
          {label ? (
            <div style={{ display: 'flex', position: 'absolute', left: 24, bottom: 24, backgroundColor: YELLOW, borderRadius: 10, padding: '8px 18px' }}>
              <TextBlock t={label.t} i={label.i} o={{ dark: false, color: SLATE }} />
            </div>
          ) : null}
        </Box>
      )
    }),
  ]
}

function beforeAfter(c: Ctx): ReactElement[] {
  if (!c.img(1)) return photoOverlay(c)
  const half = CTA_TOP / 2
  const tags = texts(c.slide, ['badge'])
  const tag = (k: number, fallback: string) => tags[k]?.t.text.replace(/\*/g, '') || fallback
  return [
    <Box key="a" style={{ left: 0, top: 0, width: W, height: half }}><Photo src={c.img(0)} w={W} h={half} /></Box>,
    <Box key="b" style={{ left: 0, top: half, width: W, height: half }}><Photo src={c.img(1)} w={W} h={half} /></Box>,
    <Box key="divider" style={{ left: -100, top: half - 34, width: W + 200, height: 68, backgroundColor: YELLOW, transform: 'rotate(-5deg)' }} />,
    <Box key="tagA" style={{ left: M, top: 176 }}><Pill text={tag(0, 'Before')} bg={SLATE} color={WHITE} /></Box>,
    <Box key="tagB" style={{ left: M, top: c.bottom - 70 }}><Pill text={tag(1, 'After')} bg={YELLOW} color={SLATE} /></Box>,
    <Box key="content" fit style={{ left: M + 40, top: half - 170, width: W - 2 * M - 80, height: 340, flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, backgroundColor: SLATE, borderRadius: 24, padding: '26px 40px', boxShadow: '0 18px 50px rgba(0,0,0,0.35)' }}>
        {textEls(texts(c.slide, undefined, ['badge']), { dark: true, align: 'center' })}
      </div>
    </Box>,
  ]
}

function blueprint(c: Ctx): ReactElement[] {
  const photo = c.img(0)
  const labels = texts(c.slide, ['label'])
  const top = 196
  const boxTop = 650
  const box = { x: 190, w: 700, h: c.bottom - boxTop - 40 }
  const line = 'rgba(255,255,255,0.07)'
  return [
    <Box key="bg" style={{ left: 0, top: 0, width: W, height: CTA_TOP, backgroundColor: SLATE }} />,
    <Box key="gridH" style={{ left: 0, top: 0, width: W, height: CTA_TOP, backgroundImage: `repeating-linear-gradient(0deg, ${line} 0px, ${line} 2px, transparent 2px, transparent 54px)` }} />,
    <Box key="gridV" style={{ left: 0, top: 0, width: W, height: CTA_TOP, backgroundImage: `repeating-linear-gradient(90deg, ${line} 0px, ${line} 2px, transparent 2px, transparent 54px)` }} />,
    <Box key="content" fit style={{ left: M, top, width: W - 2 * M, height: boxTop - top - 70, flexDirection: 'column', gap: 22 }}>
      {textEls(texts(c.slide, undefined, ['label']), { dark: true })}
    </Box>,
    <Box key="frame" style={{ left: box.x, top: boxTop, width: box.w, height: box.h, border: '3px solid rgba(255,255,255,0.85)', alignItems: 'center', justifyContent: 'center' }}>
      {photo ? <Photo src={photo} w={box.w - 30} h={box.h - 30} style={{ opacity: 0.92 }} /> : <Icon k={c.slide.icons[0]?.key ?? 'house'} size={Math.min(300, box.h - 60)} color={WHITE} stroke={0.9} />}
    </Box>,
    // Dimension line above the frame, with the first label on it.
    <Box key="dimTop" style={{ left: box.x, top: boxTop - 44, width: box.w, height: 3, backgroundColor: YELLOW }} />,
    <Box key="tickL" style={{ left: box.x, top: boxTop - 58, width: 3, height: 30, backgroundColor: YELLOW }} />,
    <Box key="tickR" style={{ left: box.x + box.w - 3, top: boxTop - 58, width: 3, height: 30, backgroundColor: YELLOW }} />,
    // Dimension line left of the frame.
    <Box key="dimLeft" style={{ left: box.x - 44, top: boxTop, width: 3, height: box.h, backgroundColor: YELLOW }} />,
    <Box key="tickT" style={{ left: box.x - 58, top: boxTop, width: 30, height: 3, backgroundColor: YELLOW }} />,
    <Box key="tickB" style={{ left: box.x - 58, top: boxTop + box.h - 3, width: 30, height: 3, backgroundColor: YELLOW }} />,
    <Box key="labels" style={{ left: box.x, top: boxTop - 66, width: box.w, justifyContent: 'center' }}>
      {labels[0] ? (
        <div style={{ display: 'flex', backgroundColor: SLATE, padding: '4px 16px' }}>
          <TextBlock t={labels[0].t} i={labels[0].i} o={{ dark: true, color: YELLOW }} />
        </div>
      ) : null}
    </Box>,
    <Box key="labels2" style={{ left: box.x + box.w + 24, top: boxTop + 20, width: W - box.x - box.w - 24 - 24, flexDirection: 'column', gap: 18 }}>
      {labels.slice(1, 4).map(({ t, i }) => <TextBlock key={i} t={t} i={i} o={{ dark: true, color: YELLOW, sizeScale: 0.85 }} />)}
    </Box>,
  ]
}

function checklistCard(c: Ctx): ReactElement[] {
  const top = 190
  const head = 290
  const photo = c.img(0)
  const cardTop = top + head
  const rows = texts(c.slide, ['body', 'label'])
  return [
    <Box key="bg" style={{ left: 0, top: 0, width: W, height: CTA_TOP, backgroundColor: c.slide.bg === 'white' ? WHITE : LIGHT }} />,
    <Box key="head" fit style={{ left: M, top, width: W - 2 * M - (photo ? 250 : 0), height: head - 24, flexDirection: 'column', justifyContent: 'flex-end', gap: 16 }}>
      {textEls(texts(c.slide, undefined, ['body', 'label']), { dark: false })}
    </Box>,
    photo ? <Box key="photo" style={{ right: M, top: top + 10 }}><Photo src={photo} w={230} h={230} radius={115} style={{ border: `8px solid ${YELLOW}` }} /></Box> : <Box key="nophoto" style={{ display: 'none' }} />,
    <Box key="card" fit style={{ left: M, top: cardTop, width: W - 2 * M, height: c.bottom - cardTop, backgroundColor: WHITE, borderRadius: 32, boxShadow: '0 20px 50px rgba(15,23,42,0.14)', flexDirection: 'column', justifyContent: 'center', padding: '40px 48px', gap: 26 }}>
      {rows.map(({ t, i }) => (
        <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 26 }}>
          <div style={{ display: 'flex', width: 64, height: 64, flexShrink: 0, borderRadius: 64, backgroundColor: YELLOW, alignItems: 'center', justifyContent: 'center' }}>
            <Icon k="check" size={38} color={SLATE} stroke={3} />
          </div>
          <div style={{ display: 'flex', flex: 1, paddingTop: 6 }}><TextBlock t={t} i={i} o={{ dark: false, color: SLATE }} /></div>
        </div>
      ))}
    </Box>,
  ]
}

function connectedSwipe(c: Ctx): ReactElement[] {
  const dark = c.index % 2 === 0
  const lineY = c.bottom - 120
  const photo = c.img(0)
  const top = 196
  return [
    <Box key="bg" style={{ left: 0, top: 0, width: W, height: CTA_TOP, backgroundColor: dark ? SLATE : LIGHT }} />,
    <Box key="line" style={{ left: c.index === 0 ? M : 0, top: lineY, width: c.last ? W - M - 60 : W, height: 34, backgroundColor: YELLOW }} />,
    !c.last ? <Box key="circR" style={{ left: W - 110, top: lineY - 93, width: 220, height: 220, borderRadius: 220, backgroundColor: YELLOW }} /> : <Box key="end" style={{ left: W - M - 120, top: lineY - 43, width: 120, height: 120, borderRadius: 120, backgroundColor: SLATE, alignItems: 'center', justifyContent: 'center', border: `6px solid ${YELLOW}` }}><Icon k="arrow_right" size={64} color={YELLOW} stroke={3} /></Box>,
    c.index > 0 ? <Box key="circL" style={{ left: -110, top: lineY - 93, width: 220, height: 220, borderRadius: 220, backgroundColor: YELLOW }} /> : <Box key="start" style={{ left: M - 20, top: lineY - 23, width: 80, height: 80, borderRadius: 80, backgroundColor: YELLOW }} />,
    <Box key="content" fit style={{ left: M, top, width: W - 2 * M, height: lineY - top - 130, flexDirection: 'column', gap: 26 }}>
      {textEls(texts(c.slide), { dark })}
      {photo ? <Photo src={photo} w={W - 2 * M} h={300} radius={24} style={{ flexShrink: 0 }} /> : <IconRow slide={c.slide} dark={dark} size={88} max={4} />}
    </Box>,
  ]
}

// ── Announcements: the message is the design ───────────────────

const none = (key: string) => <Box key={key} style={{ display: 'none' }} />
/** A strip of hazard tape (yellow/slate stripes) rotated across the canvas. */
const tape = (key: string, left: number, top: number, width: number, deg: number, height = 64) =>
  <Box key={key} style={{ left, top, width, height, backgroundImage: HAZARD, transform: `rotate(${deg}deg)`, boxShadow: '0 10px 24px rgba(0,0,0,0.25)' }} />

function noticeBoard(c: Ctx): ReactElement[] {
  const dark = c.slide.bg === 'slate' || c.slide.bg === 'steel'
  const top = 196
  const photo = c.img(0)
  return [
    <Box key="bg" style={{ left: 0, top: 0, width: W, height: CTA_TOP, backgroundColor: dark ? SLATE : LIGHT }} />,
    tape('tapeA', 620, 40, 620, 28),
    tape('tapeB', -160, c.bottom - 40, 560, 28, 48),
    <Box key="content" fit style={{ left: M, top, width: W - 2 * M, height: c.bottom - top - 60, flexDirection: 'column', justifyContent: 'center', gap: 30 }}>
      {texts(c.slide, ['badge']).map(({ t, i }) => (
        <div key={i} style={{ display: 'flex', alignSelf: 'flex-start', backgroundColor: dark ? YELLOW : SLATE, borderRadius: 999, padding: '10px 28px' }}>
          <TextBlock t={{ ...t, highlight: 'none' }} i={i} o={{ dark: !dark, color: dark ? SLATE : YELLOW }} />
        </div>
      ))}
      {textEls(texts(c.slide, ['headline']), { dark })}
      {texts(c.slide, ['number']).map(({ t, i }) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 28, backgroundColor: dark ? WHITE : SLATE, borderRadius: 22, padding: '22px 34px' }}>
          <Icon k="calendar" size={84} color={dark ? SLATE : YELLOW} stroke={2.2} />
          <TextBlock t={{ ...t, highlight: 'none' }} i={i} o={{ dark: !dark, color: dark ? SLATE : YELLOW }} />
        </div>
      ))}
      {texts(c.slide, ['subheadline']).map(({ t, i }) => (
        <div key={i} style={{ display: 'flex', alignSelf: 'flex-start', backgroundColor: YELLOW, borderRadius: 16, padding: '12px 26px' }}>
          <TextBlock t={{ ...t, highlight: 'none' }} i={i} o={{ dark: false, color: SLATE }} />
        </div>
      ))}
      {textEls(texts(c.slide, ['body', 'label']), { dark })}
      {photo ? <Photo src={photo} w={W - 2 * M} h={260} radius={22} style={{ flexShrink: 0 }} /> : null}
    </Box>,
  ]
}

// Month names, English and Filipino (Ene, Peb, Abr, Hun, Hul, Ago, Set, Okt, Nob, Dis).
const MONTH = /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|ene|peb|abr|hun|hul|ago|set|okt|nob|dis)/i

/** "Dec 31", "31 Dec", "Dec 31 – Jan 2" → [{ month: 'DEC', day: '31' }, …] (a bare day keeps the month before it). */
export function parseDates(text: string): { month: string; day: string; through?: boolean }[] {
  const out: { month: string; day: string; through?: boolean }[] = []
  let month = '', range = false
  // Keep the separators: a dash / "to" / "hanggang" makes a range.
  for (const part of text.replace(/\*/g, '').split(/(\s*(?:–|—|-|\bto\b|\bhanggang\b|,|&|\bat\b|\band\b)\s*)/i)) {
    if (/^\s*(–|—|-|to|hanggang)\s*$/i.test(part)) { range = true; continue }
    if (/^\s*(,|&|at|and)?\s*$/i.test(part)) { range = false; continue }
    const md = /([A-Za-zñÑ]{3,})\.?\s*(\d{1,2})\b/.exec(part), dm = /(\d{1,2})\s*([A-Za-zñÑ]{3,})/.exec(part)
    const hit = md && MONTH.test(md[1]) ? { m: md[1], d: md[2] } : dm && MONTH.test(dm[2]) ? { m: dm[2], d: dm[1] } : null
    const bare = /^\D*(\d{1,2})\D*$/.exec(part)
    if (!hit && !(bare && month)) { range = false; continue }
    if (hit) month = hit.m.slice(0, 3).toUpperCase()
    const day = hit ? hit.d : bare![1]
    const prev = out[out.length - 1]
    // A short range in one month shows every day; a long one shows its ends joined by an arrow.
    if (range && prev && prev.month === month && +day - +prev.day >= 1 && +day - +prev.day <= 3) {
      for (let k = +prev.day + 1; k <= +day; k++) out.push({ month, day: String(k) })
    } else out.push({ month, day, ...(range && prev ? { through: true } : {}) })
    range = false
  }
  return out.slice(0, 4)
}

function calendarDates(c: Ctx): ReactElement[] {
  // Every number text is a date (or a range); labels say Closed / Open per date, in order.
  const dates = texts(c.slide, ['number']).flatMap(({ t }) => parseDates(t.text))
  if (!dates.length) return noticeBoard(c)
  const labels = texts(c.slide, ['label']).map(({ t }) => t.text.replace(/\*/g, '').trim())
  const isOpen = (k: number) => /open|bukas|back|balik|resume/i.test(labels[k] ?? '') || (!labels[k] && k === dates.length - 1 && dates.length > 1 && labels.some((l) => /closed|sarado/i.test(l)))
  const n = dates.length
  const gap = 24
  const cw = Math.min(n === 1 ? 340 : 290, Math.floor((W - 2 * M - gap * (n - 1)) / n))
  const ch = Math.round(cw * 1.32)
  const head = 300
  const footH = 190
  // The head, the cards and the lines under them, centred in the space between the logo and the CTA.
  const y0 = 180 + Math.max(0, Math.round((c.bottom - 180 - (head + ch + 50 + footH)) / 2))
  const rowTop = y0 + head
  const rowLeft = Math.round((W - (n * cw + (n - 1) * gap)) / 2)
  return [
    <Box key="bg" style={{ left: 0, top: 0, width: W, height: CTA_TOP, backgroundColor: SLATE }} />,
    <Box key="glow" style={{ left: 0, top: rowTop - 120, width: W, height: ch + 240, backgroundImage: 'radial-gradient(ellipse at center, rgba(255,193,7,0.16) 0%, rgba(15,23,42,0) 70%)' }} />,
    <Box key="head" fit style={{ left: M, top: y0, width: W - 2 * M, height: head - 40, flexDirection: 'column', justifyContent: 'flex-end', gap: 18 }}>
      {texts(c.slide, ['badge']).map(({ t, i }) => <TextBlock key={i} t={{ ...t, highlight: 'none' }} i={i} o={{ dark: true, color: YELLOW }} />)}
      {textEls(texts(c.slide, ['headline']), { dark: true })}
    </Box>,
    ...dates.map((d, k) => {
      const open = isOpen(k)
      const stamp = labels[k] || (open ? 'Open' : 'Closed')
      return (
        <Box key={`cal${k}`} style={{ left: rowLeft + k * (cw + gap), top: rowTop, width: cw, height: ch, flexDirection: 'column', backgroundColor: WHITE, borderRadius: 22, overflow: 'hidden', boxShadow: open ? `0 0 0 6px ${YELLOW}, 0 24px 50px rgba(0,0,0,0.45)` : '0 20px 44px rgba(0,0,0,0.4)' }}>
          <div style={{ display: 'flex', height: Math.round(ch * 0.26), alignItems: 'center', justifyContent: 'center', backgroundColor: open ? YELLOW : hex('steel'), color: open ? SLATE : WHITE, fontFamily: FONT_HEAD, fontWeight: 800, fontSize: Math.round(cw * 0.17), letterSpacing: '0.08em' }}>{d.month}</div>
          <div style={{ display: 'flex', flexGrow: 1, alignItems: 'center', justifyContent: 'center', color: SLATE, fontFamily: FONT_HEAD, fontWeight: 900, fontSize: Math.round(cw * 0.46), letterSpacing: '-0.02em' }}>{d.day}</div>
          {/* Closed / Open stamp in its own row under the day */}
          <div style={{ display: 'flex', height: Math.round(ch * 0.25), alignItems: 'flex-start', justifyContent: 'center' }}>
            <div style={{ display: 'flex', transform: 'rotate(-6deg)', border: `4px solid ${open ? SLATE : hex('steel')}`, borderRadius: 10, padding: '3px 14px', backgroundColor: open ? YELLOW : WHITE, color: open ? SLATE : hex('steel'), fontFamily: FONT_HEAD, fontWeight: 900, fontSize: Math.max(20, Math.round(cw * 0.11)), letterSpacing: '0.06em' }}>{stamp.toUpperCase().slice(0, 12)}</div>
          </div>
          {/* Binder rings */}
          <div style={{ display: 'flex', position: 'absolute', left: Math.round(cw * 0.22), top: 14, width: 18, height: 18, borderRadius: 18, backgroundColor: 'rgba(15,23,42,0.55)' }} />
          <div style={{ display: 'flex', position: 'absolute', right: Math.round(cw * 0.22), top: 14, width: 18, height: 18, borderRadius: 18, backgroundColor: 'rgba(15,23,42,0.55)' }} />
        </Box>
      )
    }),
    // "Through" arrows on top of the cards they join.
    ...dates.filter((d) => d.through).map((d) => {
      const k = dates.indexOf(d)
      return <Box key={`thru${k}`} style={{ left: rowLeft + k * (cw + gap) - gap / 2 - 26, top: rowTop + ch / 2 - 26, width: 52, height: 52, borderRadius: 52, backgroundColor: YELLOW, alignItems: 'center', justifyContent: 'center', boxShadow: '0 8px 20px rgba(0,0,0,0.4)' }}><Icon k="arrow_right" size={32} color={SLATE} stroke={3} /></Box>
    }),
    <Box key="foot" fit style={{ left: M, top: rowTop + ch + 50, width: W - 2 * M, height: Math.min(footH + 40, c.bottom - (rowTop + ch + 50)), flexDirection: 'column', alignItems: 'center', gap: 16 }}>
      {textEls(texts(c.slide, ['subheadline', 'body']), { dark: true, align: 'center' })}
    </Box>,
  ]
}

function hazardNotice(c: Ctx): ReactElement[] {
  const plaqueTop = 300
  const plaqueH = c.bottom - plaqueTop - 30
  return [
    <Box key="bg" style={{ left: 0, top: 0, width: W, height: CTA_TOP, backgroundColor: SLATE }} />,
    tape('tapeA', -200, 250, W + 400, -9, 96),
    tape('tapeB', -200, c.bottom - 110, W + 400, 7, 96),
    <Box key="plaque" fit style={{ left: M + 24, top: plaqueTop, width: W - 2 * M - 48, height: plaqueH, backgroundColor: WHITE, borderRadius: 30, border: `6px solid ${SLATE}`, boxShadow: '0 30px 70px rgba(0,0,0,0.5)', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '40px 44px', gap: 22 }}>
      {texts(c.slide, ['badge']).map(({ t, i }) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 14, backgroundColor: SLATE, borderRadius: 999, padding: '10px 26px' }}>
          <Icon k="alert" size={34} color={YELLOW} stroke={2.6} />
          <TextBlock t={{ ...t, highlight: 'none' }} i={i} o={{ dark: true, color: YELLOW }} />
        </div>
      ))}
      {textEls(texts(c.slide, ['headline']), { dark: false, align: 'center' })}
      {texts(c.slide, ['number']).map(({ t, i }) => (
        <div key={i} style={{ display: 'flex', alignSelf: 'center', backgroundColor: YELLOW, borderRadius: 18, padding: '10px 30px' }}>
          <TextBlock t={{ ...t, highlight: 'none' }} i={i} o={{ dark: false, color: SLATE, align: 'center' }} />
        </div>
      ))}
      {textEls(texts(c.slide, ['subheadline', 'body', 'label']), { dark: false, align: 'center' })}
    </Box>,
  ]
}

function ticketStub(c: Ctx): ReactElement[] {
  const photo = c.img(0)
  const top = 200
  const x = M + 10
  const w = W - 2 * M - 20
  const stubH = 300
  const cut = c.bottom - stubH - 20
  const bg = c.slide.bg === 'white' ? WHITE : LIGHT
  const notch = 56
  return [
    <Box key="bg" style={{ left: 0, top: 0, width: W, height: CTA_TOP, backgroundColor: bg, backgroundImage: 'radial-gradient(rgba(15,23,42,0.08) 2px, transparent 2px)', backgroundSize: '28px 28px' }} />,
    <Box key="main" fit style={{ left: x, top, width: w, height: cut - top, backgroundColor: SLATE, borderRadius: '36px 36px 0 0', flexDirection: 'column', justifyContent: 'center', padding: '44px 52px', gap: 22, boxShadow: '0 24px 60px rgba(15,23,42,0.3)' }}>
      {photo ? <Photo src={photo} w={w - 104} h={240} radius={20} style={{ flexShrink: 0 }} /> : null}
      {texts(c.slide, ['badge']).map(({ t, i }) => <TextBlock key={i} t={{ ...t, highlight: 'none' }} i={i} o={{ dark: true, color: YELLOW }} />)}
      {textEls(texts(c.slide, ['headline', 'subheadline', 'body']), { dark: true })}
    </Box>,
    <Box key="stub" fit style={{ left: x, top: cut, width: w, height: c.bottom - cut, backgroundColor: YELLOW, borderRadius: '0 0 36px 36px', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8, padding: '20px 40px' }}>
      {textEls(texts(c.slide, ['number']), { dark: false, color: SLATE, align: 'center' })}
      {textEls(texts(c.slide, ['label']), { dark: false, color: SLATE, align: 'center' })}
    </Box>,
    // Perforation: notches on both edges and a row of holes.
    <Box key="notchL" style={{ left: x - notch / 2, top: cut - notch / 2, width: notch, height: notch, borderRadius: notch, backgroundColor: bg }} />,
    <Box key="notchR" style={{ left: x + w - notch / 2, top: cut - notch / 2, width: notch, height: notch, borderRadius: notch, backgroundColor: bg }} />,
    <Box key="holes" style={{ left: x + notch / 2 + 14, top: cut - 6, width: w - notch - 28, height: 12, justifyContent: 'space-between' }}>
      {Array.from({ length: 20 }, (_, k) => <div key={k} style={{ display: 'flex', width: 12, height: 12, borderRadius: 12, backgroundColor: bg }} />)}
    </Box>,
  ]
}

function greetingCard(c: Ctx): ReactElement[] {
  const photo = c.img(0)
  const frame = 40
  // Fixed confetti (the same every render).
  const dots = [[120, 230, 14, 1], [930, 210, 10, 0], [980, 420, 16, 1], [90, 520, 9, 0], [160, 900, 12, 1], [940, 860, 10, 1], [860, 1060, 14, 0], [210, 1080, 10, 0], [520, 196, 8, 1], [60, 760, 12, 1], [1010, 640, 9, 0], [700, 1090, 8, 1]]
  const top = photo ? 470 : 230
  return [
    <Box key="bg" style={{ left: 0, top: 0, width: W, height: CTA_TOP, backgroundColor: SLATE, backgroundImage: 'radial-gradient(ellipse at 50% 42%, rgba(255,193,7,0.22) 0%, rgba(15,23,42,0) 62%)' }} />,
    <Box key="frame1" style={{ left: frame, top: frame + 120, width: W - 2 * frame, height: CTA_TOP - 2 * frame - 120, border: `3px solid ${YELLOW}`, borderRadius: 26 }} />,
    <Box key="frame2" style={{ left: frame + 14, top: frame + 134, width: W - 2 * frame - 28, height: CTA_TOP - 2 * frame - 148, border: '2px solid rgba(255,193,7,0.45)', borderRadius: 20 }} />,
    ...dots.map(([x, y, r, yel], k) => <Box key={`dot${k}`} style={{ left: x, top: y, width: r, height: r, borderRadius: r, backgroundColor: yel ? YELLOW : WHITE, opacity: 0.85 }} />),
    photo ? <Box key="photo" style={{ left: (W - 250) / 2, top: 205, width: 250, height: 250, borderRadius: 250, border: `8px solid ${YELLOW}`, overflow: 'hidden' }}><Photo src={photo} w={234} h={234} radius={234} /></Box> : none('nophoto'),
    <Box key="content" fit style={{ left: M + 40, top, width: W - 2 * M - 80, height: c.bottom - top - 40, flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 22 }}>
      {texts(c.slide, ['badge']).map(({ t, i }) => <TextBlock key={i} t={{ ...t, highlight: 'none' }} i={i} o={{ dark: true, color: YELLOW, align: 'center' }} />)}
      {textEls(texts(c.slide, ['headline']), { dark: true, align: 'center' })}
      {textEls(texts(c.slide, ['number']), { dark: true, color: YELLOW, align: 'center' })}
      <div style={{ display: 'flex', width: 140, height: 6, borderRadius: 6, backgroundColor: YELLOW }} />
      {textEls(texts(c.slide, ['subheadline', 'body', 'label']), { dark: true, align: 'center' })}
    </Box>,
  ]
}

const LAYOUTS: Record<PostDesign['pattern'], (c: Ctx) => ReactElement[]> = {
  notice_board: noticeBoard,
  calendar_dates: calendarDates,
  hazard_notice: hazardNotice,
  ticket_stub: ticketStub,
  greeting_card: greetingCard,
  type_led: typeLed,
  split_panel: splitPanel,
  hero_cutout: heroCutout,
  photo_overlay: photoOverlay,
  highlight_boxes: highlightBoxes,
  numbered_cards: numberedCards,
  grid_2x2: grid2x2,
  before_after_split: beforeAfter,
  blueprint,
  checklist_card: checklistCard,
  connected_swipe: connectedSwipe,
}

// ── Frame: logo, counter, swipe hint, CTA strip ─────────────────

export function renderSlide({ design, index, logoSrc, resolveImage }: SlideRenderInput): ReactElement {
  const slide = design.slides[index]
  const total = design.slides.length
  const carousel = total > 1
  const last = index === total - 1
  const c: Ctx = {
    slide,
    index,
    total,
    carousel,
    last,
    bottom: carousel && !last ? 1100 : 1140,
    img: (i) => {
      const url = slide.images[i]?.url
      if (!url) return null
      return resolveImage ? resolveImage(url) : url
    },
  }
  const layout = LAYOUTS[design.pattern] ?? typeLed
  return (
    <div style={{ display: 'flex', position: 'relative', width: W, height: H, overflow: 'hidden', backgroundColor: SLATE, fontFamily: FONT_BODY }}>
      {layout(c)}
      <Box style={{ left: 48, top: 44, backgroundColor: WHITE, borderRadius: 16, padding: '10px 16px', boxShadow: '0 6px 18px rgba(15,23,42,0.18)' }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logoSrc} alt="" width={176} height={75} style={{ width: 176, height: 75 }} />
      </Box>
      {carousel ? (
        <Box style={{ right: 48, top: 58, backgroundColor: 'rgba(15,23,42,0.82)', borderRadius: 999, padding: '10px 22px', color: WHITE, fontFamily: FONT_HEAD, fontWeight: 700, fontSize: 26 }}>
          {`${index + 1}/${total}`}
        </Box>
      ) : <Box style={{ display: 'none' }} />}
      {carousel && !last ? (
        <Box style={{ right: 48, top: CTA_TOP - 74, alignItems: 'center', gap: 10, backgroundColor: SLATE, borderRadius: 999, padding: '10px 18px 10px 26px', color: WHITE, fontFamily: FONT_HEAD, fontWeight: 700, fontSize: 26, border: '2px solid rgba(255,255,255,0.25)' }}>
          Swipe
          <Icon k="arrow_right" size={30} color={YELLOW} stroke={3} />
        </Box>
      ) : <Box style={{ display: 'none' }} />}
      <Box style={{ left: 0, top: CTA_TOP - 10, width: W, height: 10, backgroundImage: HAZARD }} />
      <Box style={{ left: 0, top: CTA_TOP, width: W, height: H - CTA_TOP, backgroundColor: YELLOW, flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6, color: SLATE, fontFamily: FONT_HEAD }}>
        <div style={{ display: 'flex', fontWeight: 800, fontSize: 46 }}>{CALL_HEADLINE}</div>
        <div style={{ display: 'flex', fontWeight: 700, fontSize: 28 }}>{SITE_LINE}</div>
      </Box>
    </div>
  )
}
