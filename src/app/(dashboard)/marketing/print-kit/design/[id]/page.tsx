'use client'

// Print designer editor: calling cards, tarps, banners, notices, signs,
// flyers and stickers. Live preview at real proportions; AI writes the
// texts (Gemini) and makes a photo (Cloudflare FLUX, free daily cap);
// output = print / PDF at real size, a print-quality image, or a phone-size
// image to send on Messenger.

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter, useSearchParams } from 'next/navigation'
import { ArrowLeft, Download, FileDown, ImageIcon, Loader2, Printer, Save, Share2, Sparkles, Trash2, Upload, Wand2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Switch } from '@/components/ui/switch'
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { PrintDesignCanvas, PRINT_FONT_CSS } from '@/components/print/print-design-canvas'
import { useDeletePrintDesign, usePrintDesign, useSavePrintDesign } from '@/hooks/usePrintDesigns'
import { useQrLinks } from '@/hooks/useQrLinks'
import { getContentMediaUrl, useCreateContentMedia } from '@/hooks/useContentMedia'
import { uploadMediaFile } from '@/lib/marketing/upload'
import { getClient } from '@/lib/supabase/client'
import { STORE_CALL_NUMBER } from '@/lib/marketing/brand'
import { formatPhone } from '@/lib/phone'
import { downloadDesignImage, downloadDesignPdf, shareDesignImage } from '@/lib/print-export'
import {
  FORMAT_GROUPS, LAYOUTS, PRINT_FORMATS, THEMES, blankDesign, formatSize, templateById,
  type Arrow, type LayoutId, type PrintDesignData, type PrintFormatId, type ThemeId,
} from '@/lib/print-design'

const ARROWS: Record<Arrow, string> = { none: 'No arrow', left: '← Left', right: '→ Right', up: '↑ Up / straight ahead', down: '↓ Down / here' }

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium text-slate-600">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-slate-400">{hint}</span>}
    </label>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-3 border-b border-slate-200 pb-4">
      <h3 className="text-sm font-semibold text-slate-800">{title}</h3>
      {children}
    </div>
  )
}

/** Fits the real-size canvas into the preview area. */
function Preview({ format, data, nodeRef }: { format: PrintFormatId; data: PrintDesignData; nodeRef: React.RefObject<HTMLDivElement | null> }) {
  const box = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0.2)
  const { w, h } = formatSize(format, data)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const fit = () => {
      const availW = el.clientWidth - 32
      const availH = Math.max(320, window.innerHeight - 220)
      setScale(Math.min(availW / (w * 96), availH / (h * 96), 2.5))
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [w, h])
  return (
    <div ref={box} className="flex justify-center items-start p-4 bg-slate-200/70 rounded-lg min-h-[340px]">
      <div style={{ width: w * 96 * scale, height: h * 96 * scale, boxShadow: '0 6px 30px rgba(15,23,42,.25)' }}>
        <div style={{ transform: `scale(${scale})`, transformOrigin: 'top left', width: w * 96, height: h * 96 }}>
          <PrintDesignCanvas ref={nodeRef} format={format} data={data} />
        </div>
      </div>
    </div>
  )
}

export default function PrintDesignEditor() {
  const { id: rawId } = useParams<{ id: string }>()
  const search = useSearchParams()
  const router = useRouter()
  const isNew = rawId === 'new'
  const { data: saved, error: loadError } = usePrintDesign(isNew ? null : rawId)
  const save = useSavePrintDesign()
  const del = useDeletePrintDesign()
  const { data: qrLinks = [] } = useQrLinks()
  const createMedia = useCreateContentMedia()

  const [name, setName] = useState('')
  const [format, setFormat] = useState<PrintFormatId>('a4')
  const [data, setData] = useState<PrintDesignData>(blankDesign())
  const [loaded, setLoaded] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [brief, setBrief] = useState('')
  const [busy, setBusy] = useState<null | 'write' | 'photo' | 'upload' | 'export'>(null)
  const nodeRef = useRef<HTMLDivElement | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  // Load: saved design, or a template / blank for a new one (with the store address).
  useEffect(() => {
    if (loaded) return
    if (!isNew) {
      if (!saved) return
      setName(saved.name); setFormat(saved.format); setData(saved.data); setLoaded(true)
      return
    }
    const tpl = templateById(search.get('template'))
    const base = { ...blankDesign(), ...(tpl?.data ?? {}) }
    setName(tpl ? `${tpl.label} ${new Date().toLocaleDateString('en-PH', { month: 'short', year: 'numeric' })}` : 'New design')
    setFormat(tpl?.format ?? 'a4')
    setData(base)
    setLoaded(true)
    ;(getClient() as any).from('shop_settings').select('store_address').limit(1).maybeSingle()
      .then(({ data: s }: { data: { store_address: string | null } | null }) => {
        if (s?.store_address?.trim()) setData((d) => (d.address ? d : { ...d, address: s.store_address!.trim() }))
      })
  }, [isNew, saved, search, loaded])

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    if (!dirty) return
    const h = (e: BeforeUnloadEvent) => { e.preventDefault() }
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [dirty])

  const set = <K extends keyof PrintDesignData>(k: K, v: PrintDesignData[K]) => { setData((d) => ({ ...d, [k]: v })); setDirty(true) }
  const { w, h } = formatSize(format, data)
  const f = PRINT_FORMATS[format]
  const usesPhoto = data.layout === 'photo' || data.layout === 'photo_bg'

  async function doSave(): Promise<string | null> {
    try {
      const d = await save.mutateAsync({ id: isNew ? null : rawId, name, format, data })
      setDirty(false)
      if (isNew) router.replace(`/marketing/print-kit/design/${d.id}`)
      return d.id
    } catch (e) {
      toast.error((e as Error).message)
      return null
    }
  }

  async function handleSave() {
    if (await doSave()) toast.success('Design saved')
  }

  async function handlePrint() {
    // Printing reads the saved copy, so save first.
    const win = window.open('', '_blank')
    const id = dirty || isNew ? await doSave() : rawId
    if (!id) { win?.close(); return }
    if (win) win.location.href = `/print-design/${id}`
    else window.open(`/print-design/${id}`, '_blank')
  }

  async function handleExport(kind: 'share' | 'print' | 'pdf' | 'send') {
    const node = nodeRef.current
    if (!node) return
    setBusy('export')
    try {
      if (kind === 'pdf') {
        const r = await downloadDesignPdf(node, name, w, h)
        toast.success(`PDF saved (${r.dpi} dpi, ${w} × ${h} in)`)
      } else if (kind === 'send') {
        const ok = await shareDesignImage(node, name, w, h)
        if (!ok) { await downloadDesignImage(node, name, w, h, 'share'); toast.success('Image saved — send it from your Downloads') }
      } else {
        const r = await downloadDesignImage(node, name, w, h, kind)
        toast.success(`Image saved: ${r.w} × ${r.h} px${kind === 'print' ? ` (${r.dpi} dpi)` : ''}`)
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') toast.error(`Download failed: ${(e as Error).message || 'try again'}`)
    } finally {
      setBusy(null)
    }
  }

  async function handleWrite() {
    if (!brief.trim()) { toast.error('Describe what this print is for'); return }
    setBusy('write')
    try {
      const res = await fetch('/api/print-kit/write', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brief, format, layout: data.layout }) })
      const out = await res.json()
      if (!res.ok) throw new Error(out.error || 'Writing failed')
      setData((d) => ({
        ...d,
        kicker: out.kicker, headline: out.headline || d.headline, highlight: out.highlight, sub: out.sub, bullets: out.bullets ?? [],
        body: out.body, badge: out.badge, cta: out.cta, footer: out.footer,
        layout: out.layout ?? d.layout, theme: out.theme ?? d.theme,
        photoPrompt: out.photo_prompt || d.photoPrompt,
      }))
      setDirty(true)
      toast.success('Texts written — edit anything below')
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  async function handleAiPhoto() {
    if (!data.photoPrompt.trim()) { toast.error('Describe the photo first'); return }
    setBusy('photo')
    try {
      const res = await fetch('/api/content/ai-image', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: data.photoPrompt }) })
      const out = await res.json()
      if (!res.ok) throw new Error(out.error || 'AI photo failed')
      setData((d) => ({ ...d, photoUrl: out.url, layout: d.layout === 'photo' || d.layout === 'photo_bg' ? d.layout : 'photo' }))
      setDirty(true)
      toast.success(`AI photo ready (${out.used}/${out.cap} today)`)
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  async function handleUpload(file: File) {
    setBusy('upload')
    try {
      const input = await uploadMediaFile(file, file.name)
      const row = await createMedia.mutateAsync(input)
      setData((d) => ({ ...d, photoUrl: getContentMediaUrl(row.storage_key), layout: d.layout === 'photo' || d.layout === 'photo_bg' ? d.layout : 'photo' }))
      setDirty(true)
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  async function handleDelete() {
    if (isNew || !confirm('Delete this design?')) return
    await del.mutateAsync(rawId).catch((e) => toast.error((e as Error).message))
    router.push('/marketing/print-kit')
  }

  if (loadError) return <div className="p-6 text-sm text-amber-700">{(loadError as Error).message}</div>
  if (!loaded) return <div className="p-6 text-sm text-slate-400">Loading…</div>

  return (
    <div className="space-y-4">
      <style>{PRINT_FONT_CSS}</style>
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant="ghost" size="sm"><Link href="/marketing/print-kit"><ArrowLeft className="w-4 h-4" /></Link></Button>
        <Input value={name} onChange={(e) => { setName(e.target.value); setDirty(true) }} className="w-64 font-medium" />
        <div className="flex-1" />
        <Button variant="outline" size="sm" onClick={handleSave} disabled={save.isPending} className="gap-1">
          {save.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} {dirty || isNew ? 'Save' : 'Saved'}
        </Button>
        <Button variant="outline" size="sm" onClick={handlePrint} className="gap-1"><Printer className="w-4 h-4" /> Print / PDF</Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="sm" disabled={busy === 'export'} className="gap-1">
              {busy === 'export' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} Download
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-72">
            <DropdownMenuItem onClick={() => handleExport('send')}><Share2 className="w-4 h-4" /> Send / share image <span className="ml-auto text-[11px] text-slate-400">Messenger, Viber</span></DropdownMenuItem>
            <DropdownMenuItem onClick={() => handleExport('share')}><ImageIcon className="w-4 h-4" /> Image for phone / Facebook <span className="ml-auto text-[11px] text-slate-400">2048 px</span></DropdownMenuItem>
            <DropdownMenuItem onClick={() => handleExport('print')}><ImageIcon className="w-4 h-4" /> Print-quality image <span className="ml-auto text-[11px] text-slate-400">for the print shop</span></DropdownMenuItem>
            <DropdownMenuItem onClick={() => handleExport('pdf')}><FileDown className="w-4 h-4" /> PDF at real size <span className="ml-auto text-[11px] text-slate-400">{w} × {h} in</span></DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="grid gap-4 lg:grid-cols-[380px_1fr]">
        <div className="space-y-4 lg:max-h-[calc(100vh-150px)] lg:overflow-y-auto lg:pr-2">
          <Section title="Write it with AI">
            <Textarea value={brief} onChange={(e) => setBrief(e.target.value)} rows={3} placeholder='e.g. "Tarp: bagong dating WPC panels at PVC ceiling" or "Notice: sarado kami Dec 31–Jan 1"' />
            <Button size="sm" variant="secondary" onClick={handleWrite} disabled={busy === 'write'} className="gap-1 w-full">
              {busy === 'write' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />} Write the texts
            </Button>
            <p className="text-[11px] text-slate-400">The AI never writes prices or the phone number — the store number is added for you.</p>
          </Section>

          <Section title="Size">
            <Select value={format} onValueChange={(v) => { setFormat(v as PrintFormatId); setDirty(true) }}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {FORMAT_GROUPS.map((g) => (
                  <SelectGroup key={g}>
                    <SelectLabel>{g}</SelectLabel>
                    {(Object.keys(PRINT_FORMATS) as PrintFormatId[]).filter((k) => PRINT_FORMATS[k].group === g).map((k) => <SelectItem key={k} value={k}>{PRINT_FORMATS[k].label}</SelectItem>)}
                  </SelectGroup>
                ))}
              </SelectContent>
            </Select>
            {format === 'custom' && (
              <div className="flex gap-2 items-end">
                <Field label="Width (in)"><Input type="number" min={1} max={240} value={data.customW ?? 24} onChange={(e) => set('customW', Number(e.target.value))} /></Field>
                <Field label="Height (in)"><Input type="number" min={1} max={240} value={data.customH ?? 36} onChange={(e) => set('customH', Number(e.target.value))} /></Field>
              </div>
            )}
            <p className="text-[11px] text-slate-500">{f.hint}{format === 'custom' ? ' 1 ft = 12 in.' : ''}</p>
          </Section>

          <Section title="Look">
            <div className="grid grid-cols-3 gap-1.5">
              {(Object.keys(LAYOUTS) as LayoutId[]).map((l) => (
                <button key={l} title={LAYOUTS[l].hint} onClick={() => set('layout', l)} className={`rounded-md border px-2 py-1.5 text-xs ${data.layout === l ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 hover:bg-slate-50'}`}>{LAYOUTS[l].label}</button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(THEMES) as ThemeId[]).map((t) => (
                <button key={t} title={THEMES[t].label} onClick={() => set('theme', t)} className={`h-8 w-8 rounded-full border-2 ${data.theme === t ? 'border-slate-900 ring-2 ring-offset-1 ring-slate-900' : 'border-slate-300'}`} style={{ background: `linear-gradient(135deg, ${THEMES[t].bg} 55%, ${THEMES[t].accent} 55%)` }} />
              ))}
            </div>
            <Field label={`Text size ${Math.round(data.textScale * 100)}%`} hint="Text that doesn't fit shrinks automatically.">
              <input type="range" min={0.6} max={1.4} step={0.05} value={data.textScale} onChange={(e) => set('textScale', Number(e.target.value))} className="w-full" />
            </Field>
            {data.layout === 'sign' && (
              <Field label="Arrow">
                <Select value={data.arrow} onValueChange={(v) => set('arrow', v as Arrow)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{(Object.keys(ARROWS) as Arrow[]).map((a) => <SelectItem key={a} value={a}>{ARROWS[a]}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
            )}
          </Section>

          <Section title="Texts">
            <Field label="Small line on top"><Input value={data.kicker} onChange={(e) => set('kicker', e.target.value)} /></Field>
            <Field label="Headline"><Textarea rows={2} value={data.headline} onChange={(e) => set('headline', e.target.value)} /></Field>
            <Field label="Coloured words" hint="Words from the headline to paint in the accent colour."><Input value={data.highlight} onChange={(e) => set('highlight', e.target.value)} /></Field>
            <Field label="Sub line"><Input value={data.sub} onChange={(e) => set('sub', e.target.value)} /></Field>
            <Field label="Points (one per line)"><Textarea rows={4} value={data.bullets.join('\n')} onChange={(e) => set('bullets', e.target.value.split('\n'))} /></Field>
            <Field label="Paragraph (notices)"><Textarea rows={3} value={data.body} onChange={(e) => set('body', e.target.value)} /></Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Badge"><Input value={data.badge} onChange={(e) => set('badge', e.target.value)} placeholder="BAGO!" /></Field>
              <Field label="Sign-off / footer"><Input value={data.footer} onChange={(e) => set('footer', e.target.value)} /></Field>
            </div>
          </Section>

          <Section title="Contact & QR">
            <div className="flex items-center justify-between"><span className="text-sm">Logo</span><Switch checked={data.showLogo} onCheckedChange={(v) => set('showLogo', v)} /></div>
            <div className="flex items-center justify-between"><span className="text-sm">Phone number</span><Switch checked={data.showPhone} onCheckedChange={(v) => set('showPhone', v)} /></div>
            {data.showPhone && (
              <div className="grid grid-cols-2 gap-2">
                <Field label="Label"><Input value={data.cta} onChange={(e) => set('cta', e.target.value)} /></Field>
                <Field label="Number"><Input value={data.phone} onChange={(e) => set('phone', e.target.value)} placeholder={formatPhone(STORE_CALL_NUMBER)} /></Field>
              </div>
            )}
            <div className="flex items-center justify-between"><span className="text-sm">Address</span><Switch checked={data.showAddress} onCheckedChange={(v) => set('showAddress', v)} /></div>
            {data.showAddress && <Input value={data.address} onChange={(e) => set('address', e.target.value)} placeholder="Store address" />}
            <div className="flex items-center justify-between"><span className="text-sm">Website</span><Switch checked={data.showWebsite} onCheckedChange={(v) => set('showWebsite', v)} /></div>
            {data.showWebsite && <Input value={data.website} onChange={(e) => set('website', e.target.value)} />}
            <Field label="QR code" hint="A tracked QR counts scans, leads and orders on the Print kit page.">
              <Select value={data.qr || 'none'} onValueChange={(v) => set('qr', v === 'none' ? '' : v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No QR code</SelectItem>
                  <SelectItem value="site">Website (not tracked)</SelectItem>
                  {qrLinks.filter((q) => q.is_active || q.code === data.qr).map((q) => <SelectItem key={q.code} value={q.code}>Tracked: {q.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
          </Section>

          <Section title="Photo">
            <Field label="Describe the photo (for AI)"><Textarea rows={2} value={data.photoPrompt} onChange={(e) => set('photoPrompt', e.target.value)} placeholder="e.g. hollow blocks stacked at a rural construction site" /></Field>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={handleAiPhoto} disabled={!!busy} className="gap-1">{busy === 'photo' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />} AI photo</Button>
              <Button size="sm" variant="outline" onClick={() => fileRef.current?.click()} disabled={!!busy} className="gap-1">{busy === 'upload' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />} Upload</Button>
              {data.photoUrl && <Button size="sm" variant="ghost" onClick={() => set('photoUrl', '')} className="gap-1 text-slate-500"><Trash2 className="w-4 h-4" /> Remove</Button>}
              <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { const file = e.target.files?.[0]; if (file) handleUpload(file); e.target.value = '' }} />
            </div>
            {!usesPhoto && data.photoUrl && <p className="text-[11px] text-amber-700">Pick the “Photo + text” or “Full photo” look to show the photo.</p>}
          </Section>

          {!isNew && (
            <Button variant="ghost" size="sm" onClick={handleDelete} className="text-red-600 gap-1"><Trash2 className="w-4 h-4" /> Delete design</Button>
          )}
        </div>

        <div className="space-y-2">
          <Preview format={format} data={data} nodeRef={nodeRef} />
          <p className="text-xs text-slate-500 text-center">{f.label}{format === 'custom' ? ` (${w} × ${h} in)` : ''} · drawn at real size{f.sheet ? ` · prints ${f.sheet.cols * f.sheet.rows} per ${f.sheet.page.replace(' landscape', '')} sheet with cut guides` : ''}</p>
        </div>
      </div>
    </div>
  )
}
