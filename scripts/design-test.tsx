// Local check of the post designer layouts: renders every layout pattern
// with sample texts through next/og (the same renderer the server uses).
//   npx tsx scripts/design-test.tsx <out-dir> [photo-url-or-path ...]
import fs from 'node:fs'
import path from 'node:path'
import { ImageResponse } from 'next/og'
import { renderSlide, DESIGN_FONTS } from '@/lib/marketing/post-slide'
import { LAYOUT_PATTERN_KEYS } from '@/lib/marketing/canva-prompt'
import type { PostDesign, DesignSlide } from '@/lib/marketing/post-design'

const out = process.argv[2]
const photos = process.argv.slice(3).map((p) => /^https?:/.test(p) ? p : `data:image/jpeg;base64,${fs.readFileSync(p).toString('base64')}`)
const fonts = DESIGN_FONTS.map((f) => ({ name: f.family, data: fs.readFileSync(path.join('public/fonts/design', f.file)), weight: f.weight, style: 'normal' as const }))
const logo = `data:image/png;base64,${fs.readFileSync('public/syd-logo-mark.png').toString('base64')}`

const slide = (over: Partial<DesignSlide>): DesignSlide => ({
  purpose: 'Hook', bg: 'slate', imageKind: 'stock_photo', photoSearch: '', images: photos.map((url) => ({ url, source: 'pexels' })),
  texts: [
    { role: 'badge', text: 'SYD tip', size: 30, color: 'slate', highlight: 'none' },
    { role: 'headline', text: 'Bakit *nagbibitak* ang pader mo?', size: 104, color: 'white', highlight: 'none' },
    { role: 'body', text: 'Kulang sa curing ang semento — basain nang 7 araw para tumibay.', size: 36, color: 'light_gray', highlight: 'none' },
    { role: 'label', text: '40kg Portland', size: 30, color: 'yellow', highlight: 'none' },
    { role: 'label', text: 'Tama ang halo', size: 30, color: 'yellow', highlight: 'none' },
  ],
  icons: [{ key: 'droplets', color: 'yellow' }, { key: 'timer', color: 'yellow' }, { key: 'shield', color: 'yellow' }],
  ...over,
})

async function main() {
for (const pattern of LAYOUT_PATTERN_KEYS) {
  const carousel = pattern === 'numbered_cards' || pattern === 'connected_swipe'
  const design: PostDesign = {
    version: 1, pattern, format: carousel ? 'carousel' : 'image',
    slides: carousel
      ? [slide({}), slide({ texts: [{ role: 'number', text: '02', size: 150, color: 'yellow', highlight: 'none' }, { role: 'headline', text: 'Basain ang *semento*', size: 96, color: 'slate', highlight: 'none' }, { role: 'body', text: 'Dalawang beses sa isang araw, isang linggo.', size: 36, color: 'steel', highlight: 'none' }] }), slide({})]
      : [slide({})],
  }
  for (let i = 0; i < Math.min(2, design.slides.length); i++) {
    const t0 = Date.now()
    const res = new ImageResponse(renderSlide({ design, index: i, logoSrc: logo }), { width: 1080, height: 1350, fonts })
    const buf = Buffer.from(await res.arrayBuffer())
    fs.writeFileSync(path.join(out, `${pattern}-${i + 1}.png`), buf)
    console.log(pattern, i + 1, `${Math.round(buf.length / 1024)} KB`, `${Date.now() - t0} ms`)
  }
}
}
main().catch((e) => { console.error(e); process.exit(1) })
