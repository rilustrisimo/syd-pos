'use client'

// Phones: stops accidental taps on list links while scrolling.
//
// On a touch screen, the tap that stops a moving list (or a finger that
// lands on a product name to start a swipe) is delivered as a click on
// whatever link is under it — so scrolling a product / inventory / supplier
// list kept opening a product. This guard cancels a click inside a table
// (links, buttons, clickable rows) or on any link when that touch:
//   - started while the page or a list was still scrolling (< 350 ms ago),
//   - moved more than a few pixels (it was a swipe), or
//   - was held long (> 600 ms, a press-and-hold, not a tap).
// A clean, deliberate tap still opens the link. Mouse clicks are untouched.

import { useEffect } from 'react'

const MOVE_PX = 10
const SCROLL_SETTLE_MS = 350
const LONG_PRESS_MS = 600

export function ScrollTapGuard() {
  useEffect(() => {
    let lastScroll = 0
    let start: { x: number; y: number; t: number; scrolling: boolean } | null = null
    let moved = false
    let blockUntil = 0

    const onScroll = () => { lastScroll = performance.now() }
    const onTouchStart = (e: TouchEvent) => {
      const t = e.touches[0]
      if (!t || e.touches.length > 1) { start = null; return }
      const now = performance.now()
      start = { x: t.clientX, y: t.clientY, t: now, scrolling: now - lastScroll < SCROLL_SETTLE_MS }
      moved = false
    }
    const onTouchMove = (e: TouchEvent) => {
      const t = e.touches[0]
      if (start && t && (Math.abs(t.clientX - start.x) > MOVE_PX || Math.abs(t.clientY - start.y) > MOVE_PX)) moved = true
    }
    const onTouchEnd = () => {
      if (!start) return
      const long = performance.now() - start.t > LONG_PRESS_MS
      // The click (if any) follows touchend within a few hundred ms.
      blockUntil = start.scrolling || moved || long ? performance.now() + 700 : 0
      start = null
    }
    const onClick = (e: MouseEvent) => {
      if (performance.now() > blockUntil) return
      const el = e.target as Element | null
      if (!el?.closest) return
      if (el.closest('input, textarea, select, label, [contenteditable="true"]')) return
      if (!el.closest('table, a[href]')) return
      e.preventDefault()
      e.stopPropagation()
      blockUntil = 0
    }

    const opts = { capture: true, passive: true } as const
    document.addEventListener('scroll', onScroll, opts)
    document.addEventListener('touchstart', onTouchStart, opts)
    document.addEventListener('touchmove', onTouchMove, opts)
    document.addEventListener('touchend', onTouchEnd, opts)
    document.addEventListener('click', onClick, true)
    return () => {
      document.removeEventListener('scroll', onScroll, opts)
      document.removeEventListener('touchstart', onTouchStart, opts)
      document.removeEventListener('touchmove', onTouchMove, opts)
      document.removeEventListener('touchend', onTouchEnd, opts)
      document.removeEventListener('click', onClick, true)
    }
  }, [])
  return null
}
