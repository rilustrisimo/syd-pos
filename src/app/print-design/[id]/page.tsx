'use client'

// Print / "Save as PDF" for a saved print design (Marketing → Print kit →
// Designs). Opens without the POS chrome. Small pieces (calling cards,
// stickers, A6, A5) are tiled on an A4 sheet with cut guides; everything
// else prints on a page of its real size, so the PDF stays sharp at full
// tarp size.

import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import { PrintDesignCanvas, PRINT_FONT_CSS } from '@/components/print/print-design-canvas'
import { usePrintDesign } from '@/hooks/usePrintDesigns'
import { PRINT_FORMATS, formatSize } from '@/lib/print-design'

export default function PrintDesignPage() {
  const { id } = useParams<{ id: string }>()
  const { data: design, error } = usePrintDesign(id)
  const [single, setSingle] = useState(false)
  const [ready, setReady] = useState(false)

  useEffect(() => { document.fonts?.ready.then(() => setReady(true)) }, [])

  if (error) return <p style={{ padding: 24, fontFamily: 'system-ui' }}>{(error as Error).message}</p>
  if (!design) return <p style={{ padding: 24, fontFamily: 'system-ui' }}>Loading…</p>

  const f = PRINT_FORMATS[design.format] ?? PRINT_FORMATS.a4
  const { w, h } = formatSize(design.format, design.data)
  const sheet = !single ? f.sheet : undefined
  const pageW = sheet ? sheet.pw : w
  const pageH = sheet ? sheet.ph : h
  const zoom = Math.min(1, 1000 / (pageW * 96))
  const count = sheet ? sheet.cols * sheet.rows : 1

  return (
    <>
      <style>{`
        ${PRINT_FONT_CSS}
        @page { size: ${sheet ? sheet.page : `${w}in ${h}in`}; margin: 0; }
        html, body { margin: 0; background: #e2e8f0; }
        .toolbar { font-family: system-ui, sans-serif; padding: 12px 16px; display: flex; gap: 12px; align-items: center; flex-wrap: wrap; background: #fff; border-bottom: 1px solid #cbd5e1; position: sticky; top: 0; z-index: 1; }
        .preview { padding: 24px; overflow: auto; }
        .page { background: #fff; margin: 0 auto; width: ${pageW}in; height: ${pageH}in; box-shadow: 0 4px 24px rgba(0,0,0,.15); zoom: ${zoom}; display: flex; align-items: center; justify-content: center; overflow: hidden; }
        @media print { .toolbar { display: none; } .preview { padding: 0; } .page { box-shadow: none; zoom: 1; } html, body { background: #fff; } }
      `}</style>
      <div className="toolbar">
        <strong>{design.name}</strong>
        <span style={{ color: '#475569', fontSize: 13 }}>{f.label}{design.format === 'custom' ? ` (${w} × ${h} in)` : ''}</span>
        <button disabled={!ready} onClick={() => window.print()} style={{ background: '#0F172A', color: '#fff', border: 0, borderRadius: 6, padding: '8px 14px', fontWeight: 600, cursor: 'pointer' }}>{ready ? 'Print / Save as PDF' : 'Loading fonts…'}</button>
        {f.sheet && (
          <label style={{ fontSize: 13, display: 'flex', gap: 6, alignItems: 'center' }}>
            <input type="checkbox" checked={single} onChange={(e) => setSingle(e.target.checked)} /> One piece per page (for the print shop)
          </label>
        )}
        <span style={{ color: '#475569', fontSize: 12 }}>{f.hint} In the print dialog: margins “None”, scale 100%, background graphics on.</span>
      </div>
      <div className="preview">
        <div className="page">
          {sheet ? (
            <div style={{ display: 'grid', gridTemplateColumns: `repeat(${sheet.cols}, ${w}in)`, gridAutoRows: `${h}in` }}>
              {Array.from({ length: count }, (_, i) => <PrintDesignCanvas key={i} format={design.format} data={design.data} guide />)}
            </div>
          ) : (
            <PrintDesignCanvas format={design.format} data={design.data} />
          )}
        </div>
      </div>
    </>
  )
}
