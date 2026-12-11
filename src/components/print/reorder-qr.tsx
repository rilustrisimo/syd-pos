'use client'

import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { qrTargetUrl } from '@/lib/print-kit'

/** The QR code printed on receipts and packing slips (qr_links code "resibo", migration 00124). */
export const RECEIPT_QR_URL = () => qrTargetUrl('resibo')

/**
 * A small QR code + line of text for printed documents (receipts, packing
 * slips, quotes): "next order? text your list or scan". Inline styles only,
 * so it survives printElement's copy into the print window.
 */
export function PrintQr({ url, title, caption, size = '22mm' }: { url: string; title: string; caption: string; size?: string }) {
  const [svg, setSvg] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    QRCode.toString(url, { type: 'svg', margin: 0, errorCorrectionLevel: 'M' }).then((s) => live && setSvg(s.replace('<svg ', `<svg width="100%" height="100%" `)))
    return () => { live = false }
  }, [url])
  if (!svg) return null
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4mm', margin: '3mm 0 2mm' }}>
      <div style={{ width: size, height: size, flexShrink: 0 }} dangerouslySetInnerHTML={{ __html: svg }} />
      <div style={{ textAlign: 'left', maxWidth: '95mm' }}>
        <div style={{ fontSize: '11px', fontWeight: 700, color: '#111827' }}>{title}</div>
        <div style={{ fontSize: '9px', color: '#4b5563', marginTop: '1px' }}>{caption}</div>
      </div>
    </div>
  )
}
