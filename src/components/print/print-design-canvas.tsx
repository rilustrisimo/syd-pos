'use client'

// Draws a print design at its REAL size (CSS inches). Every size inside is
// in container units (cqmin), so one layout works from a 3.5 × 2 in calling
// card to a 10 × 5 ft tarp. Text that doesn't fit shrinks automatically
// (--fit). The editor shows it scaled down; the print page prints it 1:1;
// downloads capture this same element with html-to-image.

import { forwardRef, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import QRCode from 'qrcode'
import { STORE_CALL_NUMBER } from '@/lib/marketing/brand'
import { formatPhone } from '@/lib/phone'
import { qrTargetUrl } from '@/lib/print-kit'
import { DEFAULT_SITE, THEMES, designImageSrc, formatSize, type PrintDesignData, type PrintFormatId, type PrintTheme } from '@/lib/print-design'

const S = '#0F172A'
const Y = '#FFC107'

/** Font size in container units, scaled by the auto-fit and the manual text size. */
const fs = (n: number) => `calc(var(--fit) * var(--ts) * var(--base) * ${n}cqmin)`
/** Phone numbers fit on their own (--pfit), so a long number doesn't shrink the headline. */
const fp = (n: number) => `calc(var(--pfit) * var(--ts) * var(--base) * ${n}cqmin)`
const u = (n: number) => `${n}cqmin`

export const PRINT_FONT_CSS = `
  @font-face { font-family: 'SYD Print'; font-weight: 700; src: url(/fonts/design/Montserrat-700.ttf); }
  @font-face { font-family: 'SYD Print'; font-weight: 800; src: url(/fonts/design/Montserrat-800.ttf); }
  @font-face { font-family: 'SYD Print'; font-weight: 900; src: url(/fonts/design/Montserrat-900.ttf); }
  @font-face { font-family: 'SYD Body'; font-weight: 600; src: url(/fonts/design/OpenSans-600.ttf); }
  @font-face { font-family: 'SYD Body'; font-weight: 700; src: url(/fonts/design/OpenSans-700.ttf); }
  .pd-qr svg { width: 100%; height: 100%; display: block; }
`

export function qrUrlFor(d: Pick<PrintDesignData, 'qr' | 'website'>): string | null {
  if (!d.qr) return null
  if (d.qr === 'site') return `https://${(d.website || DEFAULT_SITE).replace(/^https?:\/\//, '')}`
  return qrTargetUrl(d.qr)
}

function useQrSvg(url: string | null, dark: string) {
  const [made, setMade] = useState<{ key: string; svg: string }>({ key: '', svg: '' })
  const key = url ? `${url}|${dark}` : ''
  useEffect(() => {
    if (!url) return
    let live = true
    QRCode.toString(url, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark, light: '#FFFFFF' } }).then((svg) => { if (live) setMade({ key: `${url}|${dark}`, svg }) })
    return () => { live = false }
  }, [url, dark])
  return key && made.key === key ? made.svg : ''
}

function Headline({ text, highlight, theme, style }: { text: string; highlight: string; theme: PrintTheme; style: CSSProperties }) {
  let content: ReactNode = text
  const h = highlight.trim()
  const at = h ? text.toLowerCase().indexOf(h.toLowerCase()) : -1
  if (at >= 0) {
    const markStyle: CSSProperties = { color: theme.mark.color, background: theme.mark.background, padding: theme.mark.background ? '0 0.15em' : undefined, boxDecorationBreak: 'clone', WebkitBoxDecorationBreak: 'clone' }
    content = <>{text.slice(0, at)}<span style={markStyle}>{text.slice(at, at + h.length)}</span>{text.slice(at + h.length)}</>
  }
  return <div style={{ fontFamily: 'SYD Print', fontWeight: 900, lineHeight: 1.03, letterSpacing: '-0.01em', whiteSpace: 'pre-line', ...style }}>{content}</div>
}

function Logo({ size, onDark }: { size: string; onDark: boolean }) {
  // eslint-disable-next-line @next/next/no-img-element
  const img = <img src="/syd-logo-mark.png" alt="SYD" style={{ height: size, width: 'auto', display: 'block' }} />
  return onDark ? <div style={{ background: '#fff', borderRadius: `calc(${size} * 0.18)`, padding: `calc(${size} * 0.12) calc(${size} * 0.22)`, display: 'inline-flex' }}>{img}</div> : img
}

function Bullets({ items, color, accent, size }: { items: string[]; color: string; accent: string; size: number }) {
  const list = items.map((b) => b.trim()).filter(Boolean)
  if (!list.length) return null
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: `calc(${fs(size)} * 0.35)` }}>
      {list.map((b, i) => (
        <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: `calc(${fs(size)} * 0.5)`, fontFamily: 'SYD Body', fontWeight: 700, fontSize: fs(size), lineHeight: 1.25, color }}>
          <span style={{ flexShrink: 0, width: `calc(${fs(size)} * 0.55)`, height: `calc(${fs(size)} * 0.55)`, marginTop: `calc(${fs(size)} * 0.33)`, background: accent, borderRadius: '15%' }} />
          <span>{b}</span>
        </div>
      ))}
    </div>
  )
}

function Qr({ svg, size, caption, captionColor }: { svg: string; size: string; caption?: string; captionColor: string }) {
  if (!svg) return null
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: `calc(${size} * 0.05)`, flexShrink: 0 }}>
      <div style={{ background: '#fff', padding: `calc(${size} * 0.07)`, borderRadius: `calc(${size} * 0.06)` }}>
        <div className="pd-qr" style={{ width: size, height: size }} dangerouslySetInnerHTML={{ __html: svg }} />
      </div>
      {caption && <div style={{ fontFamily: 'SYD Print', fontWeight: 800, fontSize: `calc(${size} * 0.1)`, color: captionColor, textAlign: 'center' }}>{caption}</div>}
    </div>
  )
}

function Badge({ text, theme }: { text: string; theme: PrintTheme }) {
  if (!text.trim()) return null
  const bg = theme.bg === Y ? S : Y
  const fg = theme.bg === Y ? Y : S
  return (
    <div style={{ position: 'absolute', top: u(5), right: u(5), width: u(24), height: u(24), borderRadius: '50%', background: bg, color: fg, display: 'flex', alignItems: 'center', justifyContent: 'center', transform: 'rotate(-10deg)', boxShadow: `0 0 0 ${u(1)} ${theme.bg}, 0 0 0 ${u(1.8)} ${bg}`, zIndex: 2 }}>
      <div style={{ fontFamily: 'SYD Print', fontWeight: 900, fontSize: u(text.length > 6 ? 4.2 : 6), textAlign: 'center', lineHeight: 1, padding: u(2) }}>{text}</div>
    </div>
  )
}

function Arrow({ dir, size, color }: { dir: PrintDesignData['arrow']; size: string; color: string }) {
  if (dir === 'none') return null
  const rot = { right: 0, down: 90, left: 180, up: 270 }[dir]
  return (
    <svg viewBox="0 0 100 100" style={{ width: size, height: size, flexShrink: 0, transform: `rotate(${rot}deg)` }}>
      <path d="M8 38 H55 V14 L94 50 L55 86 V62 H8 Z" fill={color} />
    </svg>
  )
}

interface Ctx {
  d: PrintDesignData
  t: PrintTheme
  phone: string
  qrSvg: string
  landscape: boolean
  portrait: boolean
  ratio: number
}

/** Call/text strip: label + big number, then address / website. */
function Contact({ c, compact = false }: { c: Ctx; compact?: boolean }) {
  const { d, t } = c
  const extra = [d.showAddress && d.address.trim(), d.showWebsite && d.website.trim()].filter(Boolean) as string[]
  if (!d.showPhone && !extra.length) return null
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: u(1.2), minWidth: 0 }}>
      {d.showPhone && (
        <div data-fit-phone style={{ overflow: 'hidden', background: t.band.bg, color: t.band.fg, borderRadius: u(2), padding: compact ? `${u(1.2)} ${u(2.5)}` : `${u(1.8)} ${u(3.5)}`, alignSelf: 'flex-start', maxWidth: '100%' }}>
          {d.cta.trim() && <div style={{ fontFamily: 'SYD Print', fontWeight: 800, fontSize: fs(compact ? 3.4 : 3.8), lineHeight: 1.1 }}>{d.cta}</div>}
          <div style={{ fontFamily: 'SYD Print', fontWeight: 900, fontSize: fp(compact ? 8 : 10.5), lineHeight: 1.05, whiteSpace: 'nowrap', letterSpacing: '0.01em' }}>{c.phone}</div>
        </div>
      )}
      {extra.length > 0 && <div style={{ fontFamily: 'SYD Body', fontWeight: 700, fontSize: fs(3.2), color: t.muted, lineHeight: 1.3 }}>{extra.join('  ·  ')}</div>}
    </div>
  )
}

function Kicker({ c, color }: { c: Ctx; color?: string }) {
  if (!c.d.kicker.trim()) return null
  return <div style={{ fontFamily: 'SYD Print', fontWeight: 800, fontSize: fs(4.2), color: color ?? c.t.accent, textTransform: 'uppercase', letterSpacing: '0.04em', lineHeight: 1.15 }}>{c.d.kicker}</div>
}

/** The text block that shrinks to fit (data-fit-area). */
function MainText({ c, headline = 12, align = 'left' }: { c: Ctx; headline?: number; align?: 'left' | 'center' }) {
  const { d, t } = c
  return (
    <div data-fit-area style={{ flex: 1, minHeight: 0, minWidth: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: u(2.4), textAlign: align, alignItems: align === 'center' ? 'center' : 'stretch' }}>
      <Kicker c={c} />
      <Headline text={d.headline} highlight={d.highlight} theme={t} style={{ fontSize: fs(headline), color: t.fg }} />
      {d.sub.trim() && <div style={{ fontFamily: 'SYD Body', fontWeight: 700, fontSize: fs(4.6), color: t.muted, lineHeight: 1.3 }}>{d.sub}</div>}
      <Bullets items={d.bullets} color={t.fg} accent={t.accent} size={4.4} />
      {d.body.trim() && <div style={{ fontFamily: 'SYD Body', fontWeight: 600, fontSize: fs(3.8), color: t.muted, lineHeight: 1.4, whiteSpace: 'pre-line' }}>{d.body}</div>}
      {d.footer.trim() && <div style={{ fontFamily: 'SYD Body', fontWeight: 600, fontSize: fs(3.2), color: t.muted }}>{d.footer}</div>}
    </div>
  )
}

function Stripe({ t }: { t: PrintTheme }) {
  return <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: u(2.2), backgroundImage: `repeating-linear-gradient(45deg, ${t.accent} 0 ${u(2.5)}, transparent ${u(2.5)} ${u(5)})` }} />
}

function BoldLayout({ c }: { c: Ctx }) {
  const { d, t } = c
  const onDark = t.bg !== '#FFFFFF'
  const qrSize = c.landscape ? `min(${u(52)}, 28cqw)` : `min(26cqw, 20cqh)`
  return (
    <div style={{ position: 'absolute', inset: 0, background: t.bg, color: t.fg, padding: u(6), paddingBottom: u(7.5), display: 'flex', flexDirection: c.landscape ? 'row' : 'column', gap: u(5) }}>
      <Badge text={d.badge} theme={t} />
      <div style={{ flex: 1, minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column', gap: u(3) }}>
        {d.showLogo && <div style={{ flexShrink: 0 }}><Logo size={u(c.landscape ? 13 : 11)} onDark={onDark} /></div>}
        <MainText c={c} headline={c.landscape ? 13 : 11} />
        {c.landscape || !c.qrSvg ? <Contact c={c} /> : (
          <div style={{ display: 'flex', flexDirection: c.ratio < 0.6 ? 'column-reverse' : 'row', alignItems: c.ratio < 0.6 ? 'stretch' : 'flex-end', justifyContent: 'space-between', gap: u(4), flexShrink: 0 }}>
            <Contact c={c} />
            <div style={{ alignSelf: 'flex-end' }}><Qr svg={c.qrSvg} size={qrSize} caption="I-scan" captionColor={t.fg} /></div>
          </div>
        )}
      </div>
      {c.landscape && c.qrSvg && (
        <div style={{ display: 'flex', alignItems: 'center', flexShrink: 0 }}>
          <Qr svg={c.qrSvg} size={qrSize} caption="I-scan dito" captionColor={t.fg} />
        </div>
      )}
      <Stripe t={t} />
    </div>
  )
}

function Photo({ url, style }: { url: string; style: CSSProperties }) {
  if (!url) {
    return <div style={{ ...style, background: 'repeating-linear-gradient(45deg, #e2e8f0 0 12px, #f1f5f9 12px 24px)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#64748b', fontFamily: 'SYD Body', fontWeight: 700, fontSize: u(4) }}>Add a photo</div>
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={designImageSrc(url)} alt="" crossOrigin="anonymous" style={{ ...style, objectFit: 'cover', display: 'block' }} />
}

function PhotoLayout({ c }: { c: Ctx }) {
  const { d, t } = c
  return (
    <div style={{ position: 'absolute', inset: 0, background: t.bg, color: t.fg, display: 'flex', flexDirection: c.landscape ? 'row' : 'column' }}>
      <div style={{ position: 'relative', flexShrink: 0, ...(c.landscape ? { width: '44%', height: '100%' } : { width: '100%', height: '36%' }) }}>
        <Photo url={d.photoUrl} style={{ width: '100%', height: '100%' }} />
        {d.showLogo && <div style={{ position: 'absolute', top: u(4), left: u(4) }}><Logo size={u(10)} onDark /></div>}
      </div>
      <div style={{ flex: 1, minWidth: 0, minHeight: 0, position: 'relative', padding: u(6), paddingBottom: u(7.5), display: 'flex', flexDirection: 'column', gap: u(3) }}>
        <Badge text={d.badge} theme={t} />
        <MainText c={c} headline={11} />
        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: u(3), flexShrink: 0 }}>
          <Contact c={c} compact={!c.landscape} />
          <Qr svg={c.qrSvg} size={c.landscape ? 'min(26cqh, 16cqw)' : 'min(22cqw, 16cqh)'} caption="I-scan" captionColor={t.fg} />
        </div>
        <Stripe t={t} />
      </div>
    </div>
  )
}

function PhotoBgLayout({ c }: { c: Ctx }) {
  const { d, t } = c
  const fade = c.landscape
    ? `linear-gradient(90deg, ${t.bg} 0%, ${t.bg}F0 38%, ${t.bg}00 72%)`
    : `linear-gradient(0deg, ${t.bg} 0%, ${t.bg}F0 45%, ${t.bg}00 75%)`
  return (
    <div style={{ position: 'absolute', inset: 0, background: t.bg, color: t.fg }}>
      <Photo url={d.photoUrl} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />
      <div style={{ position: 'absolute', inset: 0, background: fade }} />
      <Badge text={d.badge} theme={t} />
      {d.showLogo && <div style={{ position: 'absolute', top: u(5), left: u(5) }}><Logo size={u(11)} onDark /></div>}
      <div style={{ position: 'absolute', padding: u(6), paddingBottom: u(7.5), display: 'flex', flexDirection: 'column', gap: u(3), ...(c.landscape ? { left: 0, top: u(16), bottom: 0, width: '58%' } : { left: 0, right: 0, bottom: 0, height: '56%' }) }}>
        <MainText c={c} headline={12} />
        <div style={{ display: 'flex', flexDirection: c.ratio < 0.6 ? 'column-reverse' : 'row', alignItems: c.ratio < 0.6 ? 'stretch' : 'flex-end', justifyContent: 'space-between', gap: u(3), flexShrink: 0 }}>
          <Contact c={c} />
          <div style={{ alignSelf: 'flex-end' }}><Qr svg={c.qrSvg} size={c.landscape ? 'min(24cqh, 14cqw)' : 'min(22cqw, 13cqh)'} caption="I-scan" captionColor={t.fg} /></div>
        </div>
      </div>
      <Stripe t={t} />
    </div>
  )
}

function NoticeLayout({ c }: { c: Ctx }) {
  const { d, t } = c
  const white = t.bg === '#FFFFFF'
  const headBg = white ? S : t.bg
  const headFg = white ? Y : t.fg
  const markTheme: PrintTheme = { ...t, mark: white || t.bg === Y ? { color: S, background: Y } : { color: '#fff', background: t.bg } }
  const extra = [d.showPhone && `${d.cta.trim() || 'Tawag / Text:'} ${c.phone}`, d.showAddress && d.address.trim(), d.showWebsite && d.website.trim()].filter(Boolean) as string[]
  return (
    <div style={{ position: 'absolute', inset: 0, background: '#fff', color: S, border: `${u(1.6)} solid ${headBg}`, display: 'flex', flexDirection: 'column' }}>
      <div style={{ background: headBg, color: headFg, padding: `${u(3)} ${u(5)}`, display: 'flex', alignItems: 'center', gap: u(3), flexShrink: 0 }}>
        {d.showLogo && <Logo size={u(9)} onDark />}
        <div style={{ fontFamily: 'SYD Print', fontWeight: 900, fontSize: fs(7), letterSpacing: '0.06em', lineHeight: 1.05, flex: 1, textAlign: d.showLogo ? 'left' : 'center' }}>{d.kicker || 'PAALALA'}</div>
      </div>
      <div data-fit-area style={{ flex: 1, minHeight: 0, overflow: 'hidden', padding: `${u(5)} ${u(7)}`, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', gap: u(3), textAlign: 'center' }}>
        <Headline text={d.headline} highlight={d.highlight} theme={markTheme} style={{ fontSize: fs(11), color: S }} />
        {d.sub.trim() && <div style={{ fontFamily: 'SYD Print', fontWeight: 800, fontSize: fs(6), color: '#B91C1C', lineHeight: 1.2 }}>{d.sub}</div>}
        {d.bullets.some((b) => b.trim()) && <div style={{ textAlign: 'left' }}><Bullets items={d.bullets} color={S} accent={white ? Y : headBg} size={4.6} /></div>}
        {d.body.trim() && <div style={{ fontFamily: 'SYD Body', fontWeight: 600, fontSize: fs(4.2), color: '#334155', lineHeight: 1.45, whiteSpace: 'pre-line', maxWidth: '92%' }}>{d.body}</div>}
        {d.footer.trim() && <div style={{ fontFamily: 'SYD Body', fontWeight: 700, fontStyle: 'italic', fontSize: fs(3.8), color: '#475569', marginTop: u(1) }}>{d.footer}</div>}
      </div>
      {(extra.length > 0 || c.qrSvg) && (
        <div style={{ borderTop: `${u(0.4)} solid #e2e8f0`, padding: `${u(2.5)} ${u(5)}`, display: 'flex', alignItems: 'center', gap: u(3), flexShrink: 0 }}>
          <div style={{ flex: 1, fontFamily: 'SYD Print', fontWeight: 800, fontSize: fs(3.8), color: S, lineHeight: 1.35 }}>{extra.join('  ·  ')}</div>
          <Qr svg={c.qrSvg} size={u(13)} captionColor={S} />
        </div>
      )}
    </div>
  )
}

function CardLayout({ c }: { c: Ctx }) {
  const { d, t } = c
  const onDark = t.bg !== '#FFFFFF'
  if (!c.landscape) {
    // Square / portrait (stickers, small cards): centred stack
    return (
      <div style={{ position: 'absolute', inset: 0, background: t.bg, color: t.fg, padding: u(6), display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'space-between', gap: u(2.5), textAlign: 'center' }}>
        {d.showLogo && <Logo size={u(12)} onDark={onDark} />}
        <div data-fit-area style={{ flex: 1, minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: u(2) }}>
          <Kicker c={c} />
          <Headline text={d.headline} highlight={d.highlight} theme={t} style={{ fontSize: fs(8.5), color: t.fg }} />
          {c.qrSvg && <Qr svg={c.qrSvg} size={u(40)} captionColor={t.fg} />}
          {d.sub.trim() && <div style={{ fontFamily: 'SYD Print', fontWeight: 800, fontSize: fs(4.6), color: t.fg }}>{d.sub}</div>}
        </div>
        {d.showPhone && <div data-fit-phone style={{ overflow: 'hidden', maxWidth: '100%', fontFamily: 'SYD Print', fontWeight: 900, fontSize: fp(8), background: t.band.bg, color: t.band.fg, padding: `0 ${u(2.5)}`, borderRadius: u(1.5), whiteSpace: 'nowrap' }}>{c.phone}</div>}
      </div>
    )
  }
  const extra = [d.showAddress && d.address.trim(), d.showWebsite && d.website.trim()].filter(Boolean) as string[]
  return (
    <div style={{ position: 'absolute', inset: 0, background: t.bg, color: t.fg, display: 'flex' }}>
      <div style={{ width: u(5), background: t.bg === Y ? S : Y, flexShrink: 0 }} />
      <div style={{ flex: 1, minWidth: 0, padding: `${u(6)} ${u(4)} ${u(5)} ${u(6)}`, display: 'flex', flexDirection: 'column', gap: u(2) }}>
        {d.showLogo && <div style={{ flexShrink: 0 }}><Logo size={u(15)} onDark={onDark} /></div>}
        <div data-fit-area style={{ flex: 1, minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: u(1.2) }}>
          {d.kicker.trim() && <div style={{ fontFamily: 'SYD Print', fontWeight: 800, fontSize: fs(4.4), color: t.accent }}>{d.kicker}</div>}
          <Headline text={d.headline} highlight={d.highlight} theme={t} style={{ fontSize: fs(8.8), color: t.fg }} />
          {d.sub.trim() && <div style={{ fontFamily: 'SYD Print', fontWeight: 700, fontSize: fs(5), color: t.muted, lineHeight: 1.2 }}>{d.sub}</div>}
          {d.bullets.filter((b) => b.trim()).map((b, i) => <div key={i} style={{ fontFamily: 'SYD Body', fontWeight: 600, fontSize: fs(3.7), color: t.muted, lineHeight: 1.3 }}>{b}</div>)}
        </div>
        {d.showPhone && (
          <div data-fit-phone style={{ flexShrink: 0, overflow: 'hidden' }}>
            {d.cta.trim() && <div style={{ fontFamily: 'SYD Body', fontWeight: 700, fontSize: fs(3.8), color: t.muted }}>{d.cta}</div>}
            <div style={{ fontFamily: 'SYD Print', fontWeight: 900, fontSize: fp(9.5), color: t.fg, whiteSpace: 'nowrap', lineHeight: 1.1 }}>{c.phone}</div>
          </div>
        )}
        {extra.length > 0 && <div style={{ fontFamily: 'SYD Body', fontWeight: 600, fontSize: fs(3.4), color: t.muted, lineHeight: 1.3, flexShrink: 0 }}>{extra.join(' · ')}</div>}
      </div>
      {c.qrSvg && (
        <div style={{ padding: `${u(6)} ${u(5)} ${u(5)} 0`, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: u(1.5) }}>
          <Qr svg={c.qrSvg} size={u(44)} captionColor={t.fg} />
          <div style={{ fontFamily: 'SYD Print', fontWeight: 800, fontSize: fs(3.4), color: t.fg, textAlign: 'center', maxWidth: u(48), lineHeight: 1.2 }}>I-scan: ipadala ang listahan mo</div>
        </div>
      )}
    </div>
  )
}

function SignLayout({ c }: { c: Ctx }) {
  const { d, t } = c
  const onDark = t.bg !== '#FFFFFF'
  const vertical = d.arrow === 'up' || d.arrow === 'down'
  const arrow = <Arrow dir={d.arrow} size={u(vertical ? 30 : 34)} color={t.accent} />
  const extra = [d.showPhone && c.phone, d.showWebsite && d.website.trim()].filter(Boolean) as string[]
  return (
    <div style={{ position: 'absolute', inset: 0, background: t.bg, color: t.fg, padding: u(6), display: 'flex', flexDirection: 'column', alignItems: 'center', gap: u(3), textAlign: 'center', border: `${u(2)} solid ${t.accent}` }}>
      <div data-fit-area style={{ flex: 1, minHeight: 0, width: '100%', overflow: 'hidden', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: u(3) }}>
        <Kicker c={c} />
        {d.arrow === 'up' && arrow}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: u(4), maxWidth: '100%' }}>
          {d.arrow === 'left' && arrow}
          <Headline text={d.headline} highlight={d.highlight} theme={t} style={{ fontSize: fs(c.ratio > 2 ? 30 : 24), color: t.fg, lineHeight: 0.98 }} />
          {d.arrow === 'right' && arrow}
        </div>
        {d.sub.trim() && <div style={{ fontFamily: 'SYD Print', fontWeight: 800, fontSize: fs(7), color: t.muted, lineHeight: 1.15 }}>{d.sub}</div>}
        {d.arrow === 'down' && arrow}
      </div>
      {(d.showLogo || extra.length > 0) && (
        <div style={{ display: 'flex', alignItems: 'center', gap: u(3), flexShrink: 0 }}>
          {d.showLogo && <Logo size={u(9)} onDark={onDark} />}
          {extra.length > 0 && <div style={{ fontFamily: 'SYD Print', fontWeight: 900, fontSize: fs(extra.join('').length > 24 ? 4.6 : 6), lineHeight: 1.2 }}>{extra.join('  ·  ')}</div>}
        </div>
      )}
    </div>
  )
}

export interface PrintDesignCanvasProps {
  format: PrintFormatId
  data: PrintDesignData
  /** Outline the edge (editor / cut guide) */
  guide?: boolean
}

/** One design at real size. The ref is the element to capture for downloads. */
export const PrintDesignCanvas = forwardRef<HTMLDivElement, PrintDesignCanvasProps>(function PrintDesignCanvas({ format, data, guide }, ref) {
  const { w, h } = formatSize(format, data)
  const t = THEMES[data.theme] ?? THEMES.syd
  const ratio = w / h
  const qrSvg = useQrSvg(qrUrlFor(data), S)
  const inner = useRef<HTMLDivElement | null>(null)
  const ctx: Ctx = {
    d: data, t, ratio, qrSvg,
    phone: data.phone.trim() || formatPhone(STORE_CALL_NUMBER),
    landscape: ratio >= 1.2,
    portrait: ratio <= 0.83,
  }

  // Auto-fit: shrink --fit until no text area overflows. Re-run when fonts finish loading.
  const [fontsTick, setFontsTick] = useState(0)
  useEffect(() => { document.fonts?.ready.then(() => setFontsTick((n) => n + 1)) }, [])
  useLayoutEffect(() => {
    const root = inner.current
    if (!root) return
    const over = (sel: string) => Array.from(root.querySelectorAll<HTMLElement>(sel)).some((a) => a.scrollHeight > a.clientHeight + 1 || a.scrollWidth > a.clientWidth + 1)
    const shrink = (prop: string, sel: string) => {
      let v = 1
      root.style.setProperty(prop, '1')
      for (let i = 0; i < 30 && over(sel); i++) { v *= 0.93; root.style.setProperty(prop, v.toFixed(3)) }
    }
    root.style.setProperty('--fit', '1')
    shrink('--pfit', '[data-fit-phone]')
    shrink('--fit', '[data-fit-area]')
  }, [data, format, qrSvg, fontsTick])

  const Layout = { bold: BoldLayout, photo: PhotoLayout, photo_bg: PhotoBgLayout, notice: NoticeLayout, card: CardLayout, sign: SignLayout }[data.layout] ?? BoldLayout

  return (
    <div
      ref={(el) => { inner.current = el; if (typeof ref === 'function') ref(el); else if (ref) ref.current = el }}
      style={{
        width: `${w}in`, height: `${h}in`, position: 'relative', overflow: 'hidden', containerType: 'size', boxSizing: 'border-box',
        ['--fit' as string]: 1, ['--pfit' as string]: 1, ['--base' as string]: ratio < 1 ? Math.min(1.5, Math.max(1, 0.75 / ratio)) : 1, ['--ts' as string]: Math.min(1.4, Math.max(0.6, Number(data.textScale) || 1)),
        outline: guide ? '1px dashed #94a3b8' : undefined, background: '#fff',
        WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact',
      } as CSSProperties}
    >
      <Layout c={ctx} />
    </div>
  )
})
