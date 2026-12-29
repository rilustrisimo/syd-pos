/**
 * GET /api/print-kit/image?url=…
 *
 * Same-origin copy of a photo used in a print design, so printing and the
 * image download (html-to-image draws on a canvas) don't fail on CORS.
 * Only signed-in staff, and only our media storage or the stock-photo hosts.
 */

import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

const MAX_BYTES = 15 * 1024 * 1024

function allowedHost(host: string): boolean {
  const r2 = (process.env.NEXT_PUBLIC_CLOUDFLARE_R2_PUBLIC_URL ?? '').replace(/^https?:\/\//, '').split('/')[0]
  if (r2 && host === r2) return true
  return host.endsWith('.supabase.co')
    || host === 'images.pexels.com'
    || host === 'images.unsplash.com'
    || host === 'pixabay.com' || host === 'cdn.pixabay.com'
}

export async function GET(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })

  const raw = new URL(request.url).searchParams.get('url') ?? ''
  let target: URL
  try { target = new URL(raw) } catch { return NextResponse.json({ error: 'Bad url' }, { status: 400 }) }
  if (target.protocol !== 'https:' || !allowedHost(target.hostname)) return NextResponse.json({ error: 'Host not allowed' }, { status: 400 })

  const res = await fetch(target, { signal: AbortSignal.timeout(20_000), redirect: 'error' }).catch(() => null)
  if (!res?.ok) return NextResponse.json({ error: 'Could not load the image' }, { status: 502 })
  const type = res.headers.get('content-type') ?? ''
  if (!type.startsWith('image/')) return NextResponse.json({ error: 'Not an image' }, { status: 400 })
  const body = await res.arrayBuffer()
  if (body.byteLength > MAX_BYTES) return NextResponse.json({ error: 'Image too large' }, { status: 413 })

  return new NextResponse(body, { headers: { 'Content-Type': type, 'Cache-Control': 'private, max-age=86400' } })
}
