'use client'

// Soft copies of a print design: captures the real-size canvas element
// (components/print/print-design-canvas.tsx) with html-to-image.
//  - "print": high resolution for the printer (300 / 150 / 100 dpi by size)
//  - "share": a 2048 px image for Messenger / Facebook / Viber
//  - PDF: the print-quality image on a page of the real size (jsPDF)

import { toJpeg, toPng } from 'html-to-image'
import { exportDpi } from '@/lib/print-design'

function slug(name: string) {
  return name.trim().replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'design'
}

async function capture(node: HTMLElement, wIn: number, hIn: number, kind: 'print' | 'share', type: 'jpeg' | 'png') {
  await document.fonts?.ready
  const dpi = exportDpi(wIn, hIn, kind)
  const cssW = node.offsetWidth
  const cssH = node.offsetHeight
  const pixelRatio = (wIn * dpi) / cssW
  const opts = { width: cssW, height: cssH, pixelRatio, cacheBust: false, backgroundColor: '#ffffff', style: { outline: 'none' } }
  // First call warms up fonts / images (html-to-image sometimes misses them on the first pass).
  await (type === 'png' ? toPng(node, { ...opts, pixelRatio: 0.1 }) : toJpeg(node, { ...opts, pixelRatio: 0.1 }))
  const url = type === 'png' ? await toPng(node, opts) : await toJpeg(node, { ...opts, quality: 0.92 })
  return { url, px: { w: Math.round(cssW * pixelRatio), h: Math.round(cssH * pixelRatio) }, dpi: Math.round(dpi) }
}

function save(url: string, filename: string) {
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
}

export async function downloadDesignImage(node: HTMLElement, name: string, wIn: number, hIn: number, kind: 'print' | 'share') {
  const png = kind === 'print' && Math.max(wIn, hIn) <= 12
  const { url, px, dpi } = await capture(node, wIn, hIn, kind, png ? 'png' : 'jpeg')
  save(url, `${slug(name)}${kind === 'print' ? `-${dpi}dpi` : ''}.${png ? 'png' : 'jpg'}`)
  return { ...px, dpi }
}

export async function downloadDesignPdf(node: HTMLElement, name: string, wIn: number, hIn: number) {
  const { url, dpi } = await capture(node, wIn, hIn, 'print', 'jpeg')
  const { jsPDF } = await import('jspdf')
  const pdf = new jsPDF({ orientation: wIn >= hIn ? 'landscape' : 'portrait', unit: 'in', format: [wIn, hIn] })
  pdf.addImage(url, 'JPEG', 0, 0, wIn, hIn, undefined, 'FAST')
  pdf.save(`${slug(name)}.pdf`)
  return { dpi }
}

/** Phone: open the share sheet (Messenger, Viber, Gallery). Returns false if not supported. */
export async function shareDesignImage(node: HTMLElement, name: string, wIn: number, hIn: number): Promise<boolean> {
  const { url } = await capture(node, wIn, hIn, 'share', 'jpeg')
  const blob = await (await fetch(url)).blob()
  const file = new File([blob], `${slug(name)}.jpg`, { type: 'image/jpeg' })
  if (typeof navigator !== 'undefined' && navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], title: name })
    return true
  }
  return false
}
