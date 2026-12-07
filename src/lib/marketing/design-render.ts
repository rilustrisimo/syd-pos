// Server side of the in-app post designer: picks photos for a new design,
// and renders a design's slides to images (next/og, same markup as the
// browser preview — post-slide.tsx).

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ImageResponse } from 'next/og'
import { AwsClient } from 'aws4fetch'
import { DESIGN_FONTS, renderSlide } from '@/lib/marketing/post-slide'
import { DESIGN_SIZE, photosWanted, type DesignImage, type PostDesign } from '@/lib/marketing/post-design'
import { searchPexels, searchPixabay, searchUnsplash, type StockSearchResult } from '@/lib/marketing/stock-providers'
import { aiImagesConfigured, generateAiImage } from '@/lib/marketing/ai-image'

/** AI photos one new design may make on its own (the rest of the daily cap stays for the picker). */
const AUTO_AI_PER_DESIGN = 3

// ── Photos for a new design ──────────────────────────────────────

const fromStock = (r: StockSearchResult): DesignImage => ({
  url: r.fullUrl,
  thumb: r.thumbnailUrl,
  source: r.source,
  credit: r.attribution,
  downloadLocation: r.downloadLocation,
})

/**
 * Fills each slide with the photos its layout shows: SYD's own product
 * photos for product slides, an AI photo (Cloudflare FLUX, free daily cap)
 * for slides designed around one, else free stock photos (Pexels, then
 * Unsplash, then Pixabay) for the slide's search words — no photo used twice.
 */
export async function fillDesignPhotos(db: any, design: PostDesign, productId: string | null, userId: string | null = null): Promise<PostDesign> {
  let aiLeft = aiImagesConfigured() ? AUTO_AI_PER_DESIGN : 0
  let productPhotos: DesignImage[] = []
  if (productId) {
    const { data } = await db.from('product_images').select('url, is_primary, sort_order').eq('product_id', productId)
    const { data: product } = await db.from('products').select('name').eq('id', productId).maybeSingle()
    productPhotos = ((data ?? []) as { url: string; is_primary: boolean; sort_order: number }[])
      .sort((a, b) => Number(b.is_primary) - Number(a.is_primary) || a.sort_order - b.sort_order)
      .map((p) => ({ url: p.url, thumb: p.url, source: 'product' as const, credit: `SYD photo${product?.name ? ` — ${product.name}` : ''}` }))
  }

  const searches = new Map<string, Promise<StockSearchResult[]>>()
  const search = (q: string) => {
    if (!searches.has(q)) {
      searches.set(q, (async () => {
        for (const provider of [searchPexels, searchUnsplash, searchPixabay]) {
          const found = (await provider(q, 'image')).filter((r) => r.type === 'image')
          if (found.length) return found
        }
        return []
      })())
    }
    return searches.get(q)!
  }

  const used = new Set<string>()
  let productIdx = 0
  const slides = await Promise.all(design.slides.map(async (slide) => {
    const want = photosWanted(design.pattern, slide, design.format)
    const images: DesignImage[] = []
    if (want && slide.imageKind === 'product_photo' && productPhotos.length) {
      images.push(productPhotos[productIdx++ % productPhotos.length])
    }
    if (want && images.length < want && slide.imageKind === 'ai_image' && slide.aiPrompt && aiLeft > 0) {
      aiLeft--
      try {
        const { url } = await generateAiImage(db, slide.aiPrompt, userId, 'post-design-auto')
        images.push({ url, thumb: url, source: 'ai', credit: null })
      } catch (e) {
        console.warn('[post-design] AI photo skipped:', e instanceof Error ? e.message : e)
      }
    }
    const query = slide.photoSearch.trim()
    if (images.length < want && query) {
      const results = await search(query)
      // Portrait-ish photos suit the tall layouts better.
      const ranked = [...results].sort((a, b) => Math.abs(a.width / a.height - 0.9) - Math.abs(b.width / b.height - 0.9))
      for (const r of ranked) {
        if (images.length >= want) break
        if (used.has(r.fullUrl)) continue
        used.add(r.fullUrl)
        images.push(fromStock(r))
      }
    }
    return { ...slide, images }
  }))
  return { ...design, slides }
}

// ── Rendering ────────────────────────────────────────────────────

type Font = { name: string; data: ArrayBuffer | Buffer; weight: 600 | 700 | 800 | 900; style: 'normal' }
let fontsPromise: Promise<Font[]> | null = null
let logoPromise: Promise<string> | null = null

async function publicFile(file: string, origin: string): Promise<Buffer> {
  try {
    return await readFile(join(process.cwd(), 'public', file))
  } catch {
    // Standalone builds may not ship public/ next to the server — fetch it from the site.
    const res = await fetch(`${origin}/${file}`)
    if (!res.ok) throw new Error(`Could not load ${file} (HTTP ${res.status})`)
    return Buffer.from(await res.arrayBuffer())
  }
}

function loadFonts(origin: string) {
  fontsPromise ??= Promise.all(DESIGN_FONTS.map(async (f) => ({
    name: f.family, data: await publicFile(`fonts/design/${f.file}`, origin), weight: f.weight, style: 'normal' as const,
  }))).catch((e) => { fontsPromise = null; throw e })
  return fontsPromise
}

function loadLogo(origin: string) {
  logoPromise ??= publicFile('syd-logo-mark.png', origin)
    .then((b) => `data:image/png;base64,${b.toString('base64')}`)
    .catch((e) => { logoPromise = null; throw e })
  return logoPromise
}

async function sharpOrNull() {
  try { return (await import('sharp')).default } catch { return null }
}

/** Hosts the renderer may download photos from (the design JSON comes from the browser). */
function allowedHost(url: string): boolean {
  let host: string
  try { host = new URL(url).hostname } catch { return false }
  const r2 = process.env.NEXT_PUBLIC_CLOUDFLARE_R2_PUBLIC_URL
  const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL
  const own = [r2, supabase].filter(Boolean).map((u) => { try { return new URL(u!).hostname } catch { return '' } })
  return own.includes(host)
    || ['images.pexels.com', 'images.unsplash.com', 'plus.unsplash.com', 'cdn.pixabay.com', 'pixabay.com'].includes(host)
}

/** Downloads every photo once, sized for the slide (JPEG data URIs keep Satori fast). */
async function resolvePhotos(design: PostDesign): Promise<Map<string, string>> {
  const sharp = await sharpOrNull()
  const urls = [...new Set(design.slides.flatMap((s) => s.images.map((i) => i.url)))]
  const out = new Map<string, string>()
  await Promise.all(urls.map(async (url) => {
    if (!allowedHost(url)) throw new Error('A photo comes from a site the designer does not use — pick it again from the photo picker.')
    const res = await fetch(url)
    if (!res.ok) throw new Error(`Could not download a photo (HTTP ${res.status}) — pick another one.`)
    let buf: Buffer = Buffer.from(await res.arrayBuffer())
    let type = res.headers.get('content-type') || 'image/jpeg'
    if (sharp) {
      buf = await sharp(buf).rotate().resize(1400, 1400, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 86 }).toBuffer()
      type = 'image/jpeg'
    }
    out.set(url, `data:${type};base64,${buf.toString('base64')}`)
  }))
  // Unsplash's API guidelines: register a download for every photo actually used.
  const key = process.env.UNSPLASH_ACCESS_KEY
  const unsplash = [...new Set(design.slides.flatMap((s) => s.images).map((i) => i.downloadLocation).filter(Boolean))] as string[]
  if (key) await Promise.all(unsplash.map((u) => fetch(`${u}${u.includes('?') ? '&' : '?'}client_id=${key}`).catch(() => null)))
  return out
}

export interface RenderedSlide { body: Buffer; contentType: string; ext: string }

/** Renders every slide (JPEG when sharp is available — smaller, and what Facebook/Instagram re-encode to anyway). */
export async function renderDesign(design: PostDesign, origin: string): Promise<RenderedSlide[]> {
  const [fonts, logoSrc, photos, sharp] = await Promise.all([loadFonts(origin), loadLogo(origin), resolvePhotos(design), sharpOrNull()])
  const resolveImage = (url: string) => photos.get(url) ?? null
  return Promise.all(design.slides.map(async (_, index) => {
    const res = new ImageResponse(renderSlide({ design, index, logoSrc, resolveImage }), { ...DESIGN_SIZE, fonts })
    const png = Buffer.from(await res.arrayBuffer())
    if (!sharp) return { body: png, contentType: 'image/png', ext: 'png' }
    const jpg = await sharp(png).jpeg({ quality: 92, chromaSubsampling: '4:4:4', mozjpeg: true }).toBuffer()
    return { body: jpg, contentType: 'image/jpeg', ext: 'jpg' }
  }))
}

/** Uploads one file to the media bucket (R2) under the given key. */
export async function uploadToR2(key: string, body: Buffer, contentType: string): Promise<void> {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID
  const accessKeyId = process.env.CLOUDFLARE_R2_ACCESS_KEY_ID
  const secretAccessKey = process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY
  const bucket = process.env.CLOUDFLARE_R2_BUCKET
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) throw new Error('R2 is not configured on the server (missing CLOUDFLARE_* env vars)')
  const r2 = new AwsClient({ accessKeyId, secretAccessKey, service: 's3', region: 'auto' })
  const res = await r2.fetch(`https://${accountId}.r2.cloudflarestorage.com/${bucket}/${key}`, {
    method: 'PUT',
    // Explicit Content-Length — R2 rejects PUTs without it.
    headers: { 'Content-Type': contentType, 'Content-Length': String(body.byteLength) },
    body: new Uint8Array(body),
  })
  if (!res.ok) throw new Error(`Upload to storage failed (HTTP ${res.status})`)
}
