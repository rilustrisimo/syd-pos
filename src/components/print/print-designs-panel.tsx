'use client'

// Print kit → Designs: start from a ready-made template (calling cards,
// tarps, banners, notices, signs, flyers, stickers) or reopen a saved design.

import { useState } from 'react'
import Link from 'next/link'
import { Plus, Printer } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { PrintDesignCanvas, PRINT_FONT_CSS } from '@/components/print/print-design-canvas'
import { usePrintDesigns } from '@/hooks/usePrintDesigns'
import { PRINT_FORMATS, PRINT_TEMPLATES_GALLERY, TEMPLATE_GROUPS, blankDesign, formatSize, type PrintDesignData, type PrintFormatId } from '@/lib/print-design'

/** Small scaled-down preview of a design inside a fixed box. */
export function DesignThumb({ format, data, box = 150 }: { format: PrintFormatId; data: PrintDesignData; box?: number }) {
  const { w, h } = formatSize(format, data)
  const scale = Math.min(box / (w * 96), (box * 0.75) / (h * 96))
  return (
    <div className="flex items-center justify-center bg-slate-100 rounded" style={{ height: box * 0.75 + 12 }}>
      <div style={{ width: w * 96 * scale, height: h * 96 * scale, boxShadow: '0 2px 8px rgba(15,23,42,.2)', overflow: 'hidden' }}>
        <div style={{ transform: `scale(${scale})`, transformOrigin: 'top left', width: w * 96, height: h * 96, pointerEvents: 'none' }}>
          <PrintDesignCanvas format={format} data={data} />
        </div>
      </div>
    </div>
  )
}

export function PrintDesignsPanel() {
  const { data: designs = [], error, isLoading } = usePrintDesigns()
  const [group, setGroup] = useState<(typeof TEMPLATE_GROUPS)[number]>('Calling cards')
  const templates = PRINT_TEMPLATES_GALLERY.filter((t) => t.group === group)

  return (
    <Card>
      <style>{PRINT_FONT_CSS}</style>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Designs</CardTitle>
        <CardDescription>Design calling cards, tarps, banners, notices, signs, flyers and stickers. Print them, save a PDF for the print shop, or download an image to send on Messenger.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div>
          <div className="flex flex-wrap gap-1.5 mb-3">
            {TEMPLATE_GROUPS.map((g) => (
              <button key={g} onClick={() => setGroup(g)} className={`rounded-full px-3 py-1 text-xs border ${group === g ? 'bg-slate-900 text-white border-slate-900' : 'border-slate-200 hover:bg-slate-50'}`}>{g}</button>
            ))}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {templates.map((t) => (
              <Link key={t.id} href={`/marketing/print-kit/design/new?template=${t.id}`} className="group rounded-lg border border-slate-200 p-2 hover:border-slate-400 hover:shadow-sm transition">
                <DesignThumb format={t.format} data={{ ...blankDesign(), ...t.data }} />
                <p className="mt-2 text-sm font-medium group-hover:underline">{t.label}</p>
                <p className="text-[11px] text-slate-500">{PRINT_FORMATS[t.format].label}</p>
              </Link>
            ))}
            <Link href="/marketing/print-kit/design/new" className="rounded-lg border border-dashed border-slate-300 p-2 flex flex-col items-center justify-center text-slate-500 hover:bg-slate-50 min-h-[150px]">
              <Plus className="w-6 h-6" />
              <span className="text-sm mt-1">Blank design</span>
            </Link>
          </div>
        </div>

        <div>
          <h3 className="text-sm font-semibold mb-2">Saved designs</h3>
          {error ? (
            <p className="text-sm text-amber-700">{(error as Error).message}</p>
          ) : isLoading ? (
            <p className="text-sm text-slate-400">Loading…</p>
          ) : !designs.length ? (
            <p className="text-sm text-slate-400">None yet — pick a template above.</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              {designs.map((d) => (
                <div key={d.id} className="rounded-lg border border-slate-200 p-2">
                  <Link href={`/marketing/print-kit/design/${d.id}`}><DesignThumb format={d.format} data={d.data} /></Link>
                  <Link href={`/marketing/print-kit/design/${d.id}`} className="mt-2 block text-sm font-medium hover:underline truncate">{d.name}</Link>
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] text-slate-500 truncate">{PRINT_FORMATS[d.format]?.label ?? d.format}</p>
                    <Button variant="ghost" size="sm" className="h-7 px-2" onClick={() => window.open(`/print-design/${d.id}`, '_blank', 'noopener')} title="Print / PDF"><Printer className="w-3.5 h-3.5" /></Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
