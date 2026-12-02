// Where an animated reel renders: the owner's computer (reel-renderer/
// worker.mjs) when it's online, else GitHub Actions. Server-only.

/** Name of a local worker that checked in within the last 45 s, or null. */
export async function localWorkerOnline(db: any): Promise<string | null> {
  const since = new Date(Date.now() - 45_000).toISOString()
  const { data, error } = await db.from('reel_workers').select('id').gte('last_seen', since).order('last_seen', { ascending: false }).limit(1)
  if (error) return null // migration 00118 not run: GitHub only
  return data?.[0]?.id ?? null
}

/** Starts the GitHub workflow for a job. Returns an error message, or null when started. */
export async function dispatchGithubRender(jobId: string): Promise<string | null> {
  const token = process.env.GITHUB_REEL_TOKEN
  const repo = process.env.GITHUB_REEL_REPO
  if (!token || !repo) {
    return 'No renderer available: the computer worker is offline and GitHub rendering is not set up (GITHUB_REEL_TOKEN / GITHUB_REEL_REPO missing on the server).'
  }
  const res = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/render-reel.yml/dispatches`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ ref: 'main', inputs: { job_id: jobId } }),
  })
  if (res.ok) return null
  const detail = (await res.text()).slice(0, 200)
  console.error('[render-reel] GitHub dispatch failed', res.status, detail)
  return res.status === 401 || res.status === 403
    ? 'GitHub refused the render request — the token may be expired or missing Actions permission.'
    : `Could not start the renderer (GitHub HTTP ${res.status}).`
}
