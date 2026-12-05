#!/usr/bin/env node
// Local reel render worker: runs on the owner's computer, renders queued
// animated reels with this machine's Chrome + ffmpeg, and uploads them the
// same way the GitHub workflow does (runJob in render.mjs).
//
//   cd reel-renderer && npm run worker          (reads reel-renderer/.env)
//
// It checks in to reel_workers every 15 s. While it's online the app leaves
// new jobs for it and doesn't start GitHub; when this computer is off or
// asleep, the app falls back to GitHub automatically. Jobs are claimed with a
// conditional update, so a job is never rendered twice.
//
// Setup and the launch-at-login agent: see README.md in this folder.

import os from 'node:os'
import { execFileSync } from 'node:child_process'
import { createClient } from '@supabase/supabase-js'
import { runJob } from './render.mjs'

const need = (k) => { const v = process.env[k]; if (!v) { console.error(`Missing ${k} in reel-renderer/.env`); process.exit(1) } return v }
const supabase = createClient(need('SUPABASE_URL'), need('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } })
for (const k of ['R2_PUBLIC_URL', 'CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_R2_ACCESS_KEY_ID', 'CLOUDFLARE_R2_SECRET_ACCESS_KEY', 'CLOUDFLARE_R2_BUCKET']) need(k)

try { execFileSync(process.env.FFMPEG_PATH || 'ffmpeg', ['-version'], { stdio: 'ignore' }) } catch {
  console.error('ffmpeg not found — install it (brew install ffmpeg) or set FFMPEG_PATH in .env'); process.exit(1)
}

const NAME = process.env.REEL_WORKER_NAME || os.hostname().replace(/\.local$/, '')
const POLL_MS = 4000
const HEARTBEAT_MS = 15000
// Jobs older than this were probably meant for GitHub or abandoned — leave them.
const MAX_AGE_MS = 6 * 60 * 60 * 1000
let busy = null
let stopping = false
// Network blips (Wi-Fi drop, sleep/wake) show up as "fetch failed". Log the
// first one and the recovery instead of one line per poll; the loop retries.
let offlineSince = null
function netError(where, msg) {
  if (!/fetch failed|ENOTFOUND|ECONNRESET|ETIMEDOUT|network/i.test(msg)) { console.error(`${where}:`, msg); return }
  if (!offlineSince) { offlineSince = Date.now(); console.error(`[${new Date().toLocaleTimeString()}] can't reach Supabase (${msg}) — retrying until the network is back`) }
}
function netOk() {
  if (offlineSince) { console.log(`[${new Date().toLocaleTimeString()}] back online after ${((Date.now() - offlineSince) / 1000).toFixed(0)}s`); offlineSince = null }
}

async function heartbeat() {
  const { error } = await supabase.from('reel_workers').upsert({ id: NAME, last_seen: new Date().toISOString(), busy_job: busy, info: { version: 1, platform: process.platform } })
  if (error) {
    if (/reel_workers/.test(error.message)) console.error('heartbeat:', error.message, '(run migration 00118)')
    else netError('heartbeat', error.message)
  } else netOk()
}

async function claimNext() {
  const since = new Date(Date.now() - MAX_AGE_MS).toISOString()
  const { data: queued, error } = await supabase.from('reel_render_jobs')
    .select('id').eq('status', 'queued').gte('created_at', since).order('created_at').limit(3)
  if (error) { netError('poll', error.message); return null }
  netOk()
  for (const { id } of queued ?? []) {
    const { data: got } = await supabase.from('reel_render_jobs')
      .update({ status: 'rendering', started_at: new Date().toISOString(), error: null, github_run_url: `local:${NAME}` })
      .eq('id', id).eq('status', 'queued').select('id')
    if (got?.length) return id
  }
  return null
}

async function loop() {
  while (!stopping) {
    if (!busy) {
      const id = await claimNext().catch((e) => { netError('poll', e.message); return null })
      if (id) {
        busy = id
        await heartbeat()
        const t0 = Date.now()
        console.log(`[${new Date().toLocaleTimeString()}] rendering ${id}`)
        try {
          await runJob(id, { claimed: true })
          console.log(`  done in ${((Date.now() - t0) / 1000).toFixed(0)}s`)
        } catch (e) {
          console.error(`  failed: ${e.message}`) // runJob already marked the job failed
        }
        busy = null
        await heartbeat()
        continue
      }
    }
    await new Promise((r) => setTimeout(r, POLL_MS))
  }
}

async function shutdown() {
  stopping = true
  // Mark offline right away so the app uses GitHub for the next job.
  await supabase.from('reel_workers').update({ last_seen: new Date(0).toISOString(), busy_job: null }).eq('id', NAME)
  process.exit(0)
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)

console.log(`Reel worker "${NAME}" online — waiting for jobs (Ctrl+C to stop)`)
await heartbeat()
setInterval(heartbeat, HEARTBEAT_MS)
loop()
