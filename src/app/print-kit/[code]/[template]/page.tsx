'use client'

// Print-ready designs for a QR code (Marketing → Print kit). Opens in its
// own tab without the POS chrome; the browser prints it, or "Save as PDF"
// at the real size (the tarpaulin PDF stays sharp at 6 × 3 ft).

import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import QRCode from 'qrcode'
import { useQrLink } from '@/hooks/useQrLinks'
import { STORE_CALL_NUMBER } from '@/lib/marketing/brand'
import { formatPhone } from '@/lib/phone'
import { PRINT_TEMPLATES, qrTargetUrl, type PrintTemplate } from '@/lib/print-kit'

const YELLOW = '#FFC107'
const SLATE = '#0F172A'
const PHONE = formatPhone(STORE_CALL_NUMBER)
const ITEMS = 'Semento · Hollow blocks · Bakal · G.I. sheet · Plywood · Pintura · Tubo'

function Qr({ svg, size }: { svg: string; size: string }) {
  return <div className="qr" style={{ width: size, height: size }} dangerouslySetInnerHTML={{ __html: svg }} />
}

function Logo({ h }: { h: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/syd-logo-mark.png" alt="SYD" style={{ height: h, width: 'auto', display: 'block' }} />
}

function Card({ svg, referrer }: { svg: string; referrer?: string | null }) {
  return (
    <div style={{ width: '3.5in', height: '2in', boxSizing: 'border-box', border: '0.5pt dashed #cbd5e1', display: 'flex', background: '#fff', overflow: 'hidden' }}>
      <div style={{ width: '0.14in', background: YELLOW }} />
      <div style={{ flex: 1, padding: '0.14in 0.1in 0.12in 0.14in', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
        <div>
          <Logo h="0.34in" />
          <div style={{ fontWeight: 800, fontSize: '10pt', marginTop: '0.05in', color: SLATE }}>SYD Construction Supplies</div>
          <div style={{ fontSize: '6.5pt', color: '#475569', lineHeight: 1.3 }}>{ITEMS}</div>
        </div>
        <div>
          <div style={{ fontSize: '7pt', color: '#475569' }}>Tawag / Text:</div>
          <div style={{ fontWeight: 900, fontSize: '15pt', color: SLATE, letterSpacing: '0.01em' }}>{PHONE}</div>
          {referrer && <div style={{ fontSize: '6.5pt', color: '#475569' }}>Rekomendado ni {referrer}</div>}
        </div>
      </div>
      <div style={{ width: '1.25in', padding: '0.14in 0.12in 0.12in 0', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '0.05in' }}>
        <Qr svg={svg} size="1.1in" />
        <div style={{ fontSize: '6pt', textAlign: 'center', color: SLATE, fontWeight: 700, lineHeight: 1.2 }}>I-scan: ipadala ang litrato ng listahan mo</div>
      </div>
    </div>
  )
}

function Flyer({ svg, referrer }: { svg: string; referrer?: string | null }) {
  return (
    <div style={{ width: '210mm', height: '148mm', boxSizing: 'border-box', borderBottom: '0.5pt dashed #cbd5e1', display: 'flex', flexDirection: 'column', background: '#fff' }}>
      <div style={{ background: SLATE, color: '#fff', padding: '7mm 10mm', display: 'flex', alignItems: 'center', gap: '6mm' }}>
        <div style={{ background: '#fff', borderRadius: '2mm', padding: '1.5mm 3mm' }}><Logo h="12mm" /></div>
        <div>
          <div style={{ fontWeight: 900, fontSize: '22pt', lineHeight: 1.05 }}>May listahan ka ng <span style={{ color: YELLOW }}>materyales?</span></div>
          <div style={{ fontSize: '10pt', color: '#cbd5e1', marginTop: '1.5mm' }}>SYD Construction Supplies · {ITEMS}</div>
        </div>
      </div>
      <div style={{ flex: 1, display: 'flex', padding: '7mm 10mm', gap: '8mm', alignItems: 'center' }}>
        <div style={{ flex: 1, color: SLATE }}>
          {['Kunan ng litrato ang listahan mo', 'I-scan ang QR code (o i-text sa amin)', 'Ipe-presyo namin — tatawagan o ite-text ka'].map((s, i) => (
            <div key={i} style={{ display: 'flex', gap: '4mm', alignItems: 'center', marginBottom: '4mm' }}>
              <div style={{ width: '10mm', height: '10mm', borderRadius: '50%', background: YELLOW, fontWeight: 900, fontSize: '14pt', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{i + 1}</div>
              <div style={{ fontSize: '14pt', fontWeight: 700 }}>{s}</div>
            </div>
          ))}
          <div style={{ marginTop: '5mm', fontSize: '10pt', color: '#475569' }}>Tawag / Text:</div>
          <div style={{ fontWeight: 900, fontSize: '30pt', letterSpacing: '0.01em' }}>{PHONE}</div>
          <div style={{ fontSize: '10pt', color: '#475569' }}>May delivery · sydconstruct.com{referrer ? ` · Rekomendado ni ${referrer}` : ''}</div>
        </div>
        <div style={{ textAlign: 'center' }}>
          <div style={{ border: `2mm solid ${YELLOW}`, borderRadius: '3mm', padding: '3mm', background: '#fff' }}><Qr svg={svg} size="52mm" /></div>
          <div style={{ fontWeight: 800, fontSize: '11pt', marginTop: '2mm', color: SLATE }}>I-scan dito</div>
        </div>
      </div>
    </div>
  )
}

function Tarp({ svg }: { svg: string }) {
  return (
    <div style={{ width: '72in', height: '36in', background: SLATE, color: '#fff', display: 'flex', boxSizing: 'border-box', padding: '2.5in 3in', gap: '3in', alignItems: 'center', position: 'relative', overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: '1.2in', backgroundImage: `repeating-linear-gradient(45deg, ${YELLOW} 0 1in, ${SLATE} 1in 2in)` }} />
      <div style={{ flex: 1 }}>
        <div style={{ background: '#fff', borderRadius: '0.5in', padding: '0.5in 0.9in', display: 'inline-block' }}><Logo h="4in" /></div>
        <div style={{ fontWeight: 900, fontSize: '150pt', lineHeight: 1, marginTop: '1.2in' }}>SYD CONSTRUCTION <span style={{ color: YELLOW }}>SUPPLIES</span></div>
        <div style={{ fontSize: '62pt', fontWeight: 700, color: '#cbd5e1', marginTop: '0.6in' }}>{ITEMS}</div>
        <div style={{ fontSize: '80pt', fontWeight: 700, marginTop: '1.6in' }}>May listahan? I-text o i-scan!</div>
        <div style={{ fontWeight: 900, fontSize: '330pt', color: YELLOW, lineHeight: 1, letterSpacing: '0.01em' }}>{PHONE}</div>
      </div>
      <div style={{ textAlign: 'center' }}>
        <div style={{ background: '#fff', borderRadius: '0.6in', padding: '1in' }}><Qr svg={svg} size="19in" /></div>
        <div style={{ fontSize: '70pt', fontWeight: 800, marginTop: '0.5in' }}>I-scan: ipadala ang listahan</div>
      </div>
    </div>
  )
}

function Truck({ svg }: { svg: string }) {
  return (
    <div style={{ width: '24in', height: '8in', background: YELLOW, color: SLATE, display: 'flex', alignItems: 'center', boxSizing: 'border-box', padding: '0.7in 0.9in', gap: '0.9in' }}>
      <div style={{ flex: 1 }}>
        <div style={{ fontWeight: 900, fontSize: '56pt', lineHeight: 1 }}>SYD Construction Supplies</div>
        <div style={{ fontSize: '30pt', fontWeight: 700, marginTop: '0.25in' }}>Order ng materyales? I-text ang listahan:</div>
        <div style={{ fontWeight: 900, fontSize: '118pt', lineHeight: 1.05, letterSpacing: '0.01em' }}>{PHONE}</div>
      </div>
      <div style={{ background: '#fff', borderRadius: '0.3in', padding: '0.3in' }}><Qr svg={svg} size="5.6in" /></div>
    </div>
  )
}

function Sticker({ svg }: { svg: string }) {
  return (
    <div style={{ width: '3in', height: '3in', boxSizing: 'border-box', border: '0.5pt dashed #cbd5e1', background: '#fff', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '0.06in', padding: '0.15in' }}>
      <div style={{ fontWeight: 900, fontSize: '10pt', color: SLATE }}>SYD Construction Supplies</div>
      <Qr svg={svg} size="1.7in" />
      <div style={{ fontSize: '7pt', fontWeight: 700, color: SLATE, textAlign: 'center' }}>I-scan o i-text ang listahan:</div>
      <div style={{ fontWeight: 900, fontSize: '14pt', color: SLATE, background: YELLOW, padding: '0 0.08in', borderRadius: '0.04in' }}>{PHONE}</div>
    </div>
  )
}

export default function PrintKitSheet() {
  const { code, template } = useParams<{ code: string; template: PrintTemplate }>()
  const { data: link, error } = useQrLink(code)
  const [svg, setSvg] = useState<string | null>(null)
  const t = PRINT_TEMPLATES[template] ? template : 'card'

  useEffect(() => {
    QRCode.toString(qrTargetUrl(code), { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: SLATE, light: '#FFFFFF' } }).then(setSvg)
  }, [code])

  if (error) return <p style={{ padding: 24 }}>QR code not found.</p>
  if (!svg || !link) return <p style={{ padding: 24 }}>Loading…</p>
  const referrer = link.referrer?.name ?? null

  const sheet = t === 'card'
    ? <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 3.5in)', gap: 0, justifyContent: 'center', paddingTop: '0.6in' }}>{Array.from({ length: 10 }, (_, i) => <Card key={i} svg={svg} referrer={referrer} />)}</div>
    : t === 'flyer'
      ? <div>{[0, 1].map((i) => <Flyer key={i} svg={svg} referrer={referrer} />)}</div>
      : t === 'sticker'
        ? <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 3in)', justifyContent: 'center', paddingTop: '0.8in' }}>{Array.from({ length: 6 }, (_, i) => <Sticker key={i} svg={svg} />)}</div>
        : t === 'tarp' ? <Tarp svg={svg} /> : <Truck svg={svg} />

  return (
    <>
      <style>{`
        @font-face { font-family: 'SYD Print'; font-weight: 700; src: url(/fonts/design/Montserrat-700.ttf); }
        @font-face { font-family: 'SYD Print'; font-weight: 800; src: url(/fonts/design/Montserrat-800.ttf); }
        @font-face { font-family: 'SYD Print'; font-weight: 900; src: url(/fonts/design/Montserrat-900.ttf); }
        @page { size: ${PRINT_TEMPLATES[t].page}; margin: 0; }
        html, body { margin: 0; background: #e2e8f0; }
        .sheet { font-family: 'SYD Print', Arial, sans-serif; background: #fff; margin: 0 auto; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        .qr svg { width: 100%; height: 100%; display: block; }
        .toolbar { font-family: system-ui, sans-serif; padding: 12px 16px; display: flex; gap: 12px; align-items: center; flex-wrap: wrap; background: #fff; border-bottom: 1px solid #cbd5e1; position: sticky; top: 0; z-index: 1; }
        .preview { padding: 24px; overflow: auto; }
        .preview .sheet { box-shadow: 0 4px 24px rgba(0,0,0,.15); width: max-content; ${t === 'tarp' ? 'zoom: 0.18;' : t === 'truck' ? 'zoom: 0.5;' : ''} }
        @media print { .toolbar { display: none; } .preview { padding: 0; } .preview .sheet { box-shadow: none; zoom: 1; } html, body { background: #fff; } }
      `}</style>
      <div className="toolbar">
        <strong>{PRINT_TEMPLATES[t].label}</strong>
        <span style={{ color: '#475569', fontSize: 13 }}>{link.label} · {qrTargetUrl(code).replace(/^https?:\/\//, '')}</span>
        <button onClick={() => window.print()} style={{ background: SLATE, color: '#fff', border: 0, borderRadius: 6, padding: '8px 14px', fontWeight: 600, cursor: 'pointer' }}>Print / Save as PDF</button>
        <span style={{ color: '#475569', fontSize: 12 }}>{PRINT_TEMPLATES[t].hint} In the print dialog: margins “None”, scale 100%, background graphics on.</span>
      </div>
      <div className="preview"><div className="sheet">{sheet}</div></div>
    </>
  )
}
