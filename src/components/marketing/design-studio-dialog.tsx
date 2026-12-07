'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { ImagePlus, Loader2, Plus, RefreshCw, Search, Trash2, Wand2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { useAiImageUsage, useGenerateAiImage, usePostDesign, useRenderPostDesign, useSavePostDesign, type ContentSuggestion } from '@/hooks/useContentSuggestions'
import { Scene3DPicker } from '@/components/marketing/scene-3d-picker'
import { getContentMediaUrl, useContentMedia, useProductImagesSearch } from '@/hooks/useContentMedia'
import { useSearchStockMedia } from '@/hooks/useStockMedia'
import { BRAND_PALETTE, LAYOUT_PATTERNS, LAYOUT_PATTERN_KEYS, type BrandColor, type LayoutPattern, type TextRole } from '@/lib/marketing/canva-prompt'
import { DESIGN_ICON_KEYS, type DesignIconKey } from '@/lib/marketing/design-icons'
import {
  DESIGN_SIZE, maxSize, minSize, needsPhoto, photoCredits, photosWanted,
  type DesignImage, type DesignSlide, type PostDesign,
} from '@/lib/marketing/post-design'
import { DESIGN_FONTS, Icon, renderSlide } from '@/lib/marketing/post-slide'

const LOGO = '/syd-logo-mark.png'
const COLORS = Object.keys(BRAND_PALETTE) as BrandColor[]
const ROLES: TextRole[] = ['headline', 'subheadline', 'body', 'label', 'number', 'badge']
const ROLE_LABEL: Record<TextRole, string> = { headline: 'Headline', subheadline: 'Subheadline', body: 'Body', label: 'Label', number: 'Number', badge: 'Badge' }

// ── Fonts: the same files the server renders with ─────────────────

let fontsLoading: Promise<void> | null = null
export function useDesignFonts() {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    fontsLoading ??= Promise.all(DESIGN_FONTS.map(async (f) => {
      const face = new FontFace(f.family, `url(/fonts/design/${f.file})`, { weight: String(f.weight) })
      document.fonts.add(await face.load())
    })).then(() => undefined)
    let live = true
    fontsLoading.then(() => live && setReady(true), () => live && setReady(true))
    return () => { live = false }
  }, [])
  return ready
}

// ── Auto-fit: shrink text until nothing overflows ─────────────────

function padding(el: HTMLElement) {
  const cs = getComputedStyle(el)
  return { top: parseFloat(cs.paddingTop) || 0, bottom: parseFloat(cs.paddingBottom) || 0 }
}

/** New sizes for the texts that overflow on this slide (index → size). */
function shrinkMap(root: HTMLElement, slide: DesignSlide): Record<number, number> {
  const out: Record<number, number> = {}
  const shrink = (i: number, f: number) => {
    const t = slide.texts[i]
    if (!t) return
    const cur = out[i] ?? t.size
    const next = Math.max(minSize(t.role), Math.floor(cur * f))
    if (next < cur) out[i] = next
  }
  root.querySelectorAll<HTMLElement>('[data-fit]').forEach((el) => {
    if (el.offsetHeight > Number(el.dataset.maxh) + 1 || el.scrollWidth > el.clientWidth + 2) shrink(Number(el.dataset.fit), 0.94)
  })
  root.querySelectorAll<HTMLElement>('[data-fit-area]').forEach((area) => {
    const kids = Array.from(area.children) as HTMLElement[]
    if (!kids.length) return
    const pad = padding(area)
    const top = Math.min(...kids.map((k) => k.offsetTop))
    const bottom = Math.max(...kids.map((k) => k.offsetTop + k.offsetHeight))
    const right = Math.max(...kids.map((k) => k.offsetLeft + k.offsetWidth))
    // A little slack: the server's line breaks can differ from the browser's by a word.
    const room = (area.clientHeight - pad.bottom) * 0.98
    if (top < pad.top - 1 || bottom > room || right > area.clientWidth + 2) {
      area.querySelectorAll<HTMLElement>('[data-fit]').forEach((el) => shrink(Number(el.dataset.fit), 0.95))
    }
  })
  return out
}

/**
 * After every change, measures the full-size slides in stripRef ([data-slide=i])
 * and shrinks overflowing text a step; repeats until everything fits.
 */
export function useAutoFit(design: PostDesign | null, setDesign: (d: PostDesign) => void, stripRef: React.RefObject<HTMLDivElement | null>, enabled: boolean) {
  useEffect(() => {
    if (!enabled || !design) return
    const id = requestAnimationFrame(() => {
      const strip = stripRef.current
      if (!strip) return
      let changed = false
      const slides = design.slides.map((s, i) => {
        const root = strip.querySelector<HTMLElement>(`[data-slide="${i}"]`)
        if (!root) return s
        const m = shrinkMap(root, s)
        if (!Object.keys(m).length) return s
        changed = true
        return { ...s, texts: s.texts.map((t, j) => (m[j] ? { ...t, size: m[j] } : t)) }
      })
      if (changed) setDesign({ ...design, slides })
    })
    return () => cancelAnimationFrame(id)
  }, [design, enabled, setDesign, stripRef])
}

// ── Slide preview (DOM render of the same markup the server uses) ──

function SlideView({ design, index, width }: { design: PostDesign; index: number; width: number }) {
  const scale = width / DESIGN_SIZE.width
  return (
    <div style={{ width, height: DESIGN_SIZE.height * scale, overflow: 'hidden', position: 'relative' }} className="rounded-md shadow-sm bg-slate-200">
      <div style={{ width: DESIGN_SIZE.width, height: DESIGN_SIZE.height, transform: `scale(${scale})`, transformOrigin: 'top left' }}>
        {renderSlide({ design, index, logoSrc: LOGO })}
      </div>
    </div>
  )
}

// ── Photo picker ──────────────────────────────────────────────────

function PhotoPicker({ open, onOpenChange, initialQuery, initialAiPrompt, productName, onPick }: {
  open: boolean
  onOpenChange: (o: boolean) => void
  initialQuery: string
  initialAiPrompt: string
  productName: string | null
  onPick: (img: DesignImage) => void
}) {
  const [q, setQ] = useState(initialQuery)
  const [productQ, setProductQ] = useState(productName ?? '')
  const stock = useSearchStockMedia()
  const products = useProductImagesSearch(productQ)
  const { data: library = [] } = useContentMedia()
  const [aiPrompt, setAiPrompt] = useState(initialAiPrompt)
  const [aiResults, setAiResults] = useState<string[]>([])
  const aiUsage = useAiImageUsage(open)
  const makeAi = useGenerateAiImage()
  const aiLeft = aiUsage.data ? Math.max(0, aiUsage.data.cap - aiUsage.data.used) : null
  const libraryImages = library.filter((m) => m.media_type === 'image' && !/^design-/.test(m.original_filename)).slice(0, 60)

  useEffect(() => {
    if (!open) return
    setQ(initialQuery)
    setProductQ(productName ?? '')
    setAiPrompt(initialAiPrompt)
    if (initialQuery.trim()) stock.mutate({ q: initialQuery.trim(), kind: 'image' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const pick = (img: DesignImage) => { onPick(img); onOpenChange(false) }
  const grid = 'grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-[55vh] overflow-y-auto pr-1'
  const thumb = 'aspect-square w-full object-cover rounded-md hover:ring-2 hover:ring-blue-500 cursor-pointer bg-slate-100'

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-4xl max-h-[94vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Pick a photo</DialogTitle>
          <DialogDescription>Free stock photos, your own AI photos and 3D scenes, SYD product photos, or your media library.</DialogDescription>
        </DialogHeader>
        <Tabs defaultValue="stock">
          <TabsList>
            <TabsTrigger value="stock">Stock photos</TabsTrigger>
            <TabsTrigger value="ai">AI photo</TabsTrigger>
            <TabsTrigger value="3d">3D scene</TabsTrigger>
            <TabsTrigger value="product">Product photos</TabsTrigger>
            <TabsTrigger value="library">Library</TabsTrigger>
          </TabsList>
          <TabsContent value="stock" className="space-y-2">
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (q.trim()) stock.mutate({ q: q.trim(), kind: 'image' }) }}>
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. cement bags, roof construction" />
              <Button type="submit" variant="outline" disabled={stock.isPending} className="gap-1">
                {stock.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />} Search
              </Button>
            </form>
            <p className="text-[11px] text-slate-500">Plain English words work best. Free for commercial use; credits are listed under the designer.</p>
            <div className={grid}>
              {(stock.data ?? []).filter((r) => r.type === 'image').map((r) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={`${r.source}-${r.id}`} src={r.thumbnailUrl} alt={r.attribution} title={r.attribution} className={thumb}
                  onClick={() => pick({ url: r.fullUrl, thumb: r.thumbnailUrl, source: r.source, credit: r.attribution, downloadLocation: r.downloadLocation })} />
              ))}
              {stock.data && !stock.data.length && <p className="col-span-full text-xs text-slate-500">No photos found — try other words.</p>}
            </div>
          </TabsContent>
          <TabsContent value="ai" className="space-y-2">
            {aiUsage.data && !aiUsage.data.configured ? (
              <p className="text-xs text-amber-700">AI photos need a Cloudflare Workers AI token on the server (CLOUDFLARE_AI_TOKEN).</p>
            ) : (
              <>
                <Textarea value={aiPrompt} onChange={(e) => setAiPrompt(e.target.value)} rows={3} className="text-sm"
                  placeholder="What the photo shows, e.g. a modest concrete house in rural Bukidnon with a new red G.I. roof, morning light" />
                <div className="flex items-center gap-2 flex-wrap">
                  <Button variant="outline" className="gap-1" disabled={makeAi.isPending || !aiPrompt.trim() || aiLeft === 0}
                    onClick={() => makeAi.mutate(aiPrompt, { onSuccess: (r) => setAiResults((list) => [r.url, ...list]), onError: (e) => toast.error(e.message) })}>
                    {makeAi.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />} {makeAi.isPending ? 'Making…' : 'Make AI photo'}
                  </Button>
                  {aiLeft != null && <span className="text-[11px] text-slate-500">{aiLeft} of {aiUsage.data?.cap} free AI photos left today (resets 8 AM PH)</span>}
                </div>
                <p className="text-[11px] text-slate-500">Describe the scene in plain English. Pictures never contain text — the design adds the words. Each photo is saved to your Library.</p>
                <div className={grid}>
                  {aiResults.map((url) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={url} src={url} alt="AI photo" className={thumb} onClick={() => pick({ url, thumb: url, source: 'ai', credit: null })} />
                  ))}
                </div>
              </>
            )}
          </TabsContent>
          <TabsContent value="3d">
            <Scene3DPicker onPick={pick} />
          </TabsContent>
          <TabsContent value="product" className="space-y-2">
            <Input value={productQ} onChange={(e) => setProductQ(e.target.value)} placeholder="Search products by name" />
            <div className={grid}>
              {(products.data ?? []).map((p) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={p.url} src={p.url} alt={p.product_name} title={p.product_name} className={thumb}
                  onClick={() => pick({ url: p.url, thumb: p.url, source: 'product', credit: `SYD photo — ${p.product_name}` })} />
              ))}
              {productQ.trim().length >= 2 && products.data && !products.data.length && <p className="col-span-full text-xs text-slate-500">No product photos match.</p>}
            </div>
          </TabsContent>
          <TabsContent value="library">
            <div className={grid}>
              {libraryImages.map((m) => {
                const url = getContentMediaUrl(m.storage_key)
                return (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={m.id} src={url} alt={m.original_filename} title={m.original_filename} className={thumb}
                    onClick={() => pick({ url, thumb: url, source: 'library', credit: m.attribution })} />
                )
              })}
            </div>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  )
}

// ── Small editors ─────────────────────────────────────────────────

function Swatches({ value, onChange, allowNone }: { value: string; onChange: (c: BrandColor | 'none') => void; allowNone?: boolean }) {
  return (
    <div className="flex items-center gap-1">
      {allowNone && (
        <button type="button" title="None" onClick={() => onChange('none')}
          className={`h-5 w-5 rounded-full border bg-white text-[10px] leading-none text-slate-400 ${value === 'none' ? 'ring-2 ring-blue-500' : ''}`}>∅</button>
      )}
      {COLORS.map((c) => (
        <button key={c} type="button" title={BRAND_PALETTE[c].name} onClick={() => onChange(c)}
          style={{ backgroundColor: BRAND_PALETTE[c].hex }}
          className={`h-5 w-5 rounded-full border border-slate-300 ${value === c ? 'ring-2 ring-blue-500 ring-offset-1' : ''}`} />
      ))}
    </div>
  )
}

// ── The designer ──────────────────────────────────────────────────

export function DesignStudioDialog({ suggestion, open, onOpenChange }: {
  suggestion: ContentSuggestion
  open: boolean
  onOpenChange: (o: boolean) => void
}) {
  const fontsReady = useDesignFonts()
  const load = usePostDesign()
  const render = useRenderPostDesign()
  const save = useSavePostDesign()
  const [design, setDesign] = useState<PostDesign | null>(null)
  const [dirty, setDirty] = useState(false)
  const [current, setCurrent] = useState(0)
  const [layout, setLayout] = useState<LayoutPattern | 'auto'>('auto')
  const [picker, setPicker] = useState<{ slot: number } | null>(null)
  const stripRef = useRef<HTMLDivElement>(null)
  const isCarousel = suggestion.format === 'carousel'

  function loadDesign(redesign = false) {
    load.mutate(
      { suggestion_id: suggestion.id, redesign, pattern: redesign && layout !== 'auto' ? layout : undefined },
      {
        onSuccess: (r) => {
          setDesign(r.design)
          setDirty(false)
          setCurrent(0)
          if (r.redesigned) toast.success('New design ready — the Canva prompt was updated to match')
        },
        onError: (e) => toast.error(e.message),
      },
    )
  }

  useEffect(() => {
    if (open && !design && !load.isPending) loadDesign()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  useAutoFit(design, setDesign, stripRef, fontsReady && open)

  function close(o: boolean) {
    if (!o && design && dirty) save.mutate({ id: suggestion.id, design })
    onOpenChange(o)
  }

  const update = (fn: (d: PostDesign) => PostDesign) => {
    setDesign((d) => (d ? fn(d) : d))
    setDirty(true)
  }
  const updateSlide = (fn: (s: DesignSlide) => DesignSlide) => update((d) => ({ ...d, slides: d.slides.map((s, i) => (i === current ? fn(s) : s)) }))

  const slide = design?.slides[current]
  const wanted = design && slide ? Math.max(photosWanted(design.pattern, slide, design.format), slide.images.length) : 0
  const credits = useMemo(() => (design ? photoCredits(design) : []), [design])
  const missingPhotos = design ? design.slides.some((s) => s.images.length < (needsPhoto(design.pattern) ? photosWanted(design.pattern, s, design.format) : 0)) : false
  const layouts = LAYOUT_PATTERN_KEYS.filter((k) => isCarousel || !LAYOUT_PATTERNS[k].carouselOnly)

  function handleRender() {
    if (!design) return
    render.mutate({ suggestion_id: suggestion.id, design }, {
      onSuccess: (media) => {
        setDirty(false)
        toast.success(media.length > 1 ? `${media.length} carousel slides added to the post` : 'Post image added')
        onOpenChange(false)
      },
      onError: (e) => toast.error(e.message),
    })
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-6xl max-h-[94vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Design this post</DialogTitle>
          <DialogDescription>
            {isCarousel ? 'Carousel' : 'Image post'} · 1080 × 1350 (4:5 — fills the Facebook and Instagram feed). Same design as the Canva prompt; text is exact and on-brand.
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center gap-2 flex-wrap">
          <Select
            value={design?.pattern ?? 'auto'}
            onValueChange={(v) => { if (design) update((d) => ({ ...d, pattern: v as LayoutPattern })); setLayout(v as LayoutPattern) }}
            disabled={!design || load.isPending}
          >
            <SelectTrigger className="h-8 text-xs w-56"><SelectValue placeholder="Layout" /></SelectTrigger>
            <SelectContent>
              {layouts.map((k) => <SelectItem key={k} value={k}>Layout: {LAYOUT_PATTERNS[k].label}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button size="sm" variant="outline" className="h-8 text-xs gap-1" onClick={() => loadDesign(true)} disabled={load.isPending || render.isPending}>
            {load.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            New design (AI)
          </Button>
          <span className="text-[11px] text-slate-500">Changing the layout keeps your text and photos. “New design” writes fresh text and also refreshes the Canva prompt.</span>
        </div>

        {!design ? (
          <div className="flex items-center justify-center gap-2 py-24 text-sm text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin" /> {load.isPending ? 'Designing the post and picking photos…' : 'Loading…'}
          </div>
        ) : (
          <div className="grid gap-5 md:grid-cols-[minmax(0,400px)_1fr]">
            <div className="space-y-3">
              <div className="flex justify-center"><SlideView design={design} index={current} width={380} /></div>
              {design.slides.length > 1 && (
                <div className="flex gap-2 flex-wrap justify-center">
                  {design.slides.map((_, i) => (
                    <button key={i} type="button" onClick={() => setCurrent(i)} className={`rounded-md ${i === current ? 'ring-2 ring-blue-500 ring-offset-1' : 'opacity-80 hover:opacity-100'}`}>
                      <SlideView design={design} index={i} width={58} />
                    </button>
                  ))}
                </div>
              )}
              {!fontsReady && <p className="text-[11px] text-slate-500 text-center">Loading fonts…</p>}
            </div>

            {slide && (
              <div className="space-y-4 text-sm">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <p className="font-medium">{design.slides.length > 1 ? `Slide ${current + 1} of ${design.slides.length}` : 'Design'}{slide.purpose ? ` — ${slide.purpose}` : ''}</p>
                  <div className="flex items-center gap-2 text-xs text-slate-500">Background <Swatches value={slide.bg} onChange={(c) => c !== 'none' && updateSlide((s) => ({ ...s, bg: c }))} /></div>
                </div>

                <section className="space-y-2">
                  <p className="text-xs font-medium text-slate-600">Photos</p>
                  <div className="flex gap-2 flex-wrap">
                    {Array.from({ length: Math.max(wanted, 0) }, (_, k) => slide.images[k]).map((img, k) => (
                      <div key={k} className="relative w-24">
                        {img ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={img.thumb || img.url} alt="" className="h-24 w-24 rounded-md object-cover" />
                        ) : (
                          <div className="h-24 w-24 rounded-md border border-dashed flex items-center justify-center text-[11px] text-slate-400">No photo</div>
                        )}
                        <div className="mt-1 flex gap-1">
                          <Button size="sm" variant="outline" className="h-6 px-2 text-[11px]" onClick={() => setPicker({ slot: k })}>{img ? 'Change' : 'Pick'}</Button>
                          {img && (
                            <Button size="sm" variant="ghost" className="h-6 w-6 p-0" title="Remove photo"
                              onClick={() => updateSlide((s) => ({ ...s, images: s.images.filter((_, j) => j !== k), imageKind: s.images.length <= 1 ? 'none' : s.imageKind }))}>
                              <Trash2 className="w-3 h-3" />
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                    {wanted === 0 && (
                      <Button size="sm" variant="outline" className="h-8 text-xs gap-1" onClick={() => { updateSlide((s) => ({ ...s, imageKind: 'stock_photo' })); setPicker({ slot: 0 }) }}>
                        <ImagePlus className="w-3.5 h-3.5" /> Add a photo
                      </Button>
                    )}
                  </div>
                </section>

                <section className="space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-medium text-slate-600">Text <span className="font-normal text-slate-400">— put *stars* around key words to make them pop</span></p>
                    <Select value="" onValueChange={(role) => updateSlide((s) => ({ ...s, texts: [...s.texts, { role: role as TextRole, text: 'New text', size: maxSize(role as TextRole), color: 'white', highlight: 'none' }] }))}>
                      <SelectTrigger className="h-7 w-32 text-xs"><Plus className="w-3 h-3" /><SelectValue placeholder="Add text" /></SelectTrigger>
                      <SelectContent>{ROLES.map((r) => <SelectItem key={r} value={r}>{ROLE_LABEL[r]}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  {slide.texts.map((t, j) => {
                    const setText = (patch: Partial<typeof t>) => updateSlide((s) => ({ ...s, texts: s.texts.map((x, k) => (k === j ? { ...x, ...patch } : x)) }))
                    return (
                      <div key={j} className="rounded-md border p-2 space-y-1.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 w-24">{ROLE_LABEL[t.role]}</span>
                          <input type="range" min={minSize(t.role)} max={maxSize(t.role)} value={t.size} onChange={(e) => setText({ size: Number(e.target.value) })} className="w-28 accent-blue-600" title="Text size (shrinks automatically if it doesn't fit)" />
                          <span className="text-[11px] text-slate-500 w-10">{t.size}px</span>
                          <Swatches value={t.color} onChange={(c) => c !== 'none' && setText({ color: c })} />
                          <span className="text-[11px] text-slate-400">box</span>
                          <Swatches value={t.highlight} allowNone onChange={(c) => setText({ highlight: c })} />
                          <Button size="sm" variant="ghost" className="h-6 w-6 p-0 ml-auto" title="Remove text" onClick={() => updateSlide((s) => ({ ...s, texts: s.texts.filter((_, k) => k !== j) }))}>
                            <Trash2 className="w-3 h-3" />
                          </Button>
                        </div>
                        <Textarea value={t.text} rows={t.role === 'body' ? 2 : 1} className="text-sm min-h-0"
                          onChange={(e) => setText({ text: e.target.value, size: Math.max(t.size, Math.min(maxSize(t.role), Math.round((maxSize(t.role) + minSize(t.role)) / 2))) })} />
                      </div>
                    )
                  })}
                </section>

                <section className="space-y-2">
                  <p className="text-xs font-medium text-slate-600">Icons</p>
                  <div className="flex items-center gap-2 flex-wrap">
                    {slide.icons.map((ic, k) => (
                      <button key={k} type="button" title="Remove icon" onClick={() => updateSlide((s) => ({ ...s, icons: s.icons.filter((_, j) => j !== k) }))}
                        className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-900 hover:bg-red-700">
                        <Icon k={ic.key} size={20} color={BRAND_PALETTE.yellow.hex} />
                      </button>
                    ))}
                    {slide.icons.length < 4 && (
                      <Select value="" onValueChange={(k) => updateSlide((s) => ({ ...s, icons: [...s.icons, { key: k as DesignIconKey, color: 'yellow' }] }))}>
                        <SelectTrigger className="h-8 w-36 text-xs"><SelectValue placeholder="Add icon" /></SelectTrigger>
                        <SelectContent className="max-h-72">
                          {DESIGN_ICON_KEYS.map((k) => (
                            <SelectItem key={k} value={k}>
                              <span className="flex items-center gap-2"><Icon k={k} size={16} color="#0F172A" /> {k.replace(/_/g, ' ')}</span>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                </section>
              </div>
            )}
          </div>
        )}

        {design && (
          <div className="flex items-center justify-between gap-3 flex-wrap border-t pt-3">
            <div className="text-[11px] text-slate-500 max-w-xl space-y-0.5">
              {missingPhotos && <p className="text-amber-700">Some slides are still missing a photo for this layout.</p>}
              {credits.length > 0 && <p>Photos: {credits.join(' · ')}</p>}
            </div>
            <Button onClick={handleRender} disabled={render.isPending || load.isPending || !fontsReady} className="gap-1.5">
              {render.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
              {render.isPending ? 'Making the images…' : isCarousel ? `Make ${design.slides.length} slides` : 'Make the image'}
            </Button>
          </div>
        )}

        {/* Full-size copies of every slide, off screen: auto-fit measures these. */}
        {design && (
          <div aria-hidden style={{ position: 'absolute', left: 0, top: 0, width: 0, height: 0, overflow: 'hidden', pointerEvents: 'none' }}>
            <div ref={stripRef} style={{ width: DESIGN_SIZE.width }}>
              {design.slides.map((_, i) => (
                <div key={i} data-slide={i} style={{ width: DESIGN_SIZE.width, height: DESIGN_SIZE.height }}>
                  {renderSlide({ design, index: i, logoSrc: LOGO })}
                </div>
              ))}
            </div>
          </div>
        )}

        {design && slide && picker && (
          <PhotoPicker
            open={!!picker}
            onOpenChange={(o) => !o && setPicker(null)}
            initialQuery={slide.photoSearch}
            initialAiPrompt={slide.aiPrompt || slide.photoSearch}
            productName={suggestion.source_product?.name ?? null}
            onPick={(img) => updateSlide((s) => {
              const images = [...s.images]
              images[Math.min(picker.slot, images.length)] = img
              return { ...s, images, imageKind: s.imageKind === 'none' ? (img.source === 'product' ? 'product_photo' : img.source === 'ai' ? 'ai_image' : 'stock_photo') : s.imageKind }
            })}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
