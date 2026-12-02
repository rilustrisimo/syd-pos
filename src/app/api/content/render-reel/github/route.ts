/**
 * POST /api/content/render-reel/github  { job_id }
 *
 * Fallback: a job queued for the local worker that hasn't been picked up
 * (computer asleep or off) is sent to GitHub Actions instead. Only while the
 * job is still queued; whichever renderer claims it first renders it.
 */

import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { requireMarketingStaff } from '@/lib/marketing/staff-auth'
import { dispatchGithubRender } from '@/lib/marketing/reel-dispatch'

export async function POST(request: Request) {
  try {
    const supabase = await createClient()
    const auth = await requireMarketingStaff(supabase)
    if (auth.error) return auth.error
    const db = supabase as any
    const { job_id } = await request.json() as { job_id?: string }
    if (!job_id) return NextResponse.json({ error: 'job_id is required' }, { status: 400 })
    const { data: job } = await db.from('reel_render_jobs').select('id, status').eq('id', job_id).single()
    if (!job) return NextResponse.json({ error: 'Render not found' }, { status: 404 })
    if (job.status !== 'queued') return NextResponse.json({ error: `This render is already ${job.status}.` }, { status: 409 })
    const err = await dispatchGithubRender(job_id)
    if (err) return NextResponse.json({ error: err }, { status: 502 })
    return NextResponse.json({ ok: true })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed to start GitHub render' }, { status: 500 })
  }
}
