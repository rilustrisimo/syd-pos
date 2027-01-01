'use client'

// Insights → Year in Review: a slide report for one calendar year (charts,
// heat calendar, characters, AI story) that downloads as a PDF. Admin only.
// Investments are left out of every figure.

import { useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, FileDown, Loader2, ShieldAlert, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useAuthStore } from '@/lib/stores/auth'
import { getTodayPH } from '@/lib/utils/datetime'
import { PRINT_FONT_CSS } from '@/components/print/print-design-canvas'
import { SLIDE_H, SLIDE_W, buildSlides, type YearData } from '@/components/year-review/slides'
import type { InsightsBundle } from '@/lib/insights/bundle'
import type { YearStory } from '@/lib/insights/year-review'

interface YearResponse { year: number; bundle: InsightsBundle; expenses: YearData['expenses']; loanPaid?: YearData['loanPaid']; story: YearStory | null; storyAt: string | null }

function ScaledSlide({ children, nodeRef, width }: { children: React.ReactNode; nodeRef: (el: HTMLDivElement | null) => void; width: number }) {
  const scale = width / SLIDE_W
  return (
    <div style={{ width, height: SLIDE_H * scale, overflow: 'hidden', borderRadius: 12, boxShadow: '0 6px 24px rgba(15,23,42,.18)' }}>
      <div style={{ transform: `scale(${scale})`, transformOrigin: 'top left', width: SLIDE_W, height: SLIDE_H }}>
        <div ref={nodeRef}>{children}</div>
      </div>
    </div>
  )
}

export default function YearReviewPage() {
  const isAdmin = useAuthStore((s) => s.user?.role === 'admin')
  const thisYear = Number(getTodayPH().slice(0, 4))
  const [year, setYear] = useState(thisYear - 1 >= 2026 ? thisYear - 1 : thisYear)
  const [lang, setLang] = useState<'english' | 'taglish'>('english')
  const [writing, setWriting] = useState(false)
  const [exporting, setExporting] = useState<string | null>(null)
  const [width, setWidth] = useState(960)
  const nodes = useRef<(HTMLDivElement | null)[]>([])
  const qc = useQueryClient()

  const { data, isLoading, error } = useQuery({
    queryKey: ['insights-year', year],
    enabled: isAdmin,
    queryFn: async () => {
      const res = await fetch(`/api/insights/year?year=${year}`)
      const out = await res.json()
      if (!res.ok) throw new Error(out.error || 'Could not load the year')
      return out as YearResponse
    },
    staleTime: 5 * 60_000,
  })

  const slides = useMemo(() => (data ? buildSlides({ year: data.year, b: data.bundle, expenses: data.expenses, loanPaid: data.loanPaid, story: data.story }) : []), [data])

  const measure = (el: HTMLDivElement | null) => {
    if (!el) return
    const ro = new ResizeObserver(() => setWidth(Math.min(1280, el.clientWidth)))
    ro.observe(el)
  }

  async function writeStory() {
    setWriting(true)
    try {
      const res = await fetch('/api/insights/year', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ year, lang }) })
      const out = await res.json()
      if (!res.ok) throw new Error(out.error || 'AI story failed')
      qc.setQueryData<YearResponse>(['insights-year', year], (d) => (d ? { ...d, story: out.story, storyAt: out.storyAt } : d))
      if (out.warning) toast.warning(out.warning)
      else toast.success('AI story written for every slide')
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setWriting(false)
    }
  }

  async function downloadPdf() {
    setExporting('Preparing…')
    try {
      await document.fonts?.ready
      const [{ toJpeg }, { jsPDF }] = await Promise.all([import('html-to-image'), import('jspdf')])
      const pdf = new jsPDF({ orientation: 'landscape', unit: 'px', format: [SLIDE_W, SLIDE_H], hotfixes: ['px_scaling'] })
      for (let i = 0; i < slides.length; i++) {
        const node = nodes.current[i]
        if (!node) continue
        setExporting(`Slide ${i + 1} of ${slides.length}…`)
        const opts = { width: SLIDE_W, height: SLIDE_H, pixelRatio: 1.6, backgroundColor: '#ffffff', quality: 0.9 }
        if (i === 0) await toJpeg(node, { ...opts, pixelRatio: 0.2 }) // warm up fonts/images
        const img = await toJpeg(node, opts)
        if (i > 0) pdf.addPage([SLIDE_W, SLIDE_H], 'landscape')
        pdf.addImage(img, 'JPEG', 0, 0, SLIDE_W, SLIDE_H, undefined, 'FAST')
      }
      pdf.save(`SYD_${year}_Year_in_Review.pdf`)
      toast.success('PDF saved')
    } catch (e) {
      toast.error(`PDF failed: ${(e as Error).message || 'try again'}`)
    } finally {
      setExporting(null)
    }
  }

  if (!isAdmin) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center text-muted-foreground">
        <ShieldAlert className="h-10 w-10 mb-3" />
        <p>Only admins can view business insights.</p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <style>{PRINT_FONT_CSS}</style>
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant="ghost" size="sm"><Link href="/insights"><ArrowLeft className="h-4 w-4" /></Link></Button>
        <div className="mr-auto">
          <h1 className="text-2xl font-bold tracking-tight">{year} Year in Review</h1>
          <p className="text-sm text-muted-foreground">
            The whole year in charts and pictures — download as PDF slides. Investments are not included.
            {data?.storyAt ? ` AI story written ${new Date(data.storyAt).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' })}.` : data && !data.story ? ' Texts are written from the data until you add the AI story.' : ''}
          </p>
        </div>
        <select className="h-9 rounded-md border bg-background px-2 text-sm" value={year} onChange={(e) => setYear(Number(e.target.value))}>
          {Array.from({ length: Math.max(1, thisYear - 2025) }, (_, i) => 2026 + i).map((y) => <option key={y} value={y}>{y}{y === thisYear ? ' (so far)' : ''}</option>)}
        </select>
        <select className="h-9 rounded-md border bg-background px-2 text-sm" value={lang} onChange={(e) => setLang(e.target.value as 'english' | 'taglish')}>
          <option value="english">English</option>
          <option value="taglish">Taglish</option>
        </select>
        <Button variant="outline" size="sm" onClick={writeStory} disabled={!data || writing} className="gap-1">
          {writing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} {data?.story ? 'Rewrite AI story' : 'Write AI story'}
        </Button>
        <Button size="sm" onClick={downloadPdf} disabled={!slides.length || !!exporting} className="gap-1">
          {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4" />} {exporting ?? 'Download PDF'}
        </Button>
      </div>

      <div ref={measure} className="space-y-6">
        {isLoading && <div className="py-24 text-center text-sm text-muted-foreground"><Loader2 className="inline h-4 w-4 animate-spin mr-2" />Building the year…</div>}
        {error && <div className="py-12 text-center text-sm text-amber-700">{(error as Error).message}</div>}
        {slides.map((s, i) => (
          <div key={s.key} className="space-y-1">
            <p className="text-xs font-medium text-muted-foreground">{i + 1}. {s.title}</p>
            <ScaledSlide width={width} nodeRef={(el) => { nodes.current[i] = el }}>{s.el}</ScaledSlide>
          </div>
        ))}
      </div>
    </div>
  )
}
