# Reel renderer

Turns an animated reel (`public/reel-templates/<style>.html` + the narration)
into an MP4, uploads it to R2 and attaches it to the post.

It runs in one of two places:

| Where | When | How |
|---|---|---|
| **This Mac** (`worker.mjs`) | whenever the worker is running | faster, uses the Mac's GPU, no GitHub minutes |
| GitHub Actions (`render-reel.yml`) | fallback when the Mac is off or asleep | the app starts it automatically |

The worker checks in every 15 seconds (`reel_workers` table, migration
00118). While it's online the app leaves new renders for it. If a render
waits more than 90 seconds, the reel dialog offers **Render on GitHub instead**.

## One-time setup on the Mac

1. Run migration `supabase/migrations/00118_reel_workers.sql` in the Supabase SQL editor.
2. Install the tools (native Apple Silicon Homebrew):
   ```bash
   /opt/homebrew/bin/brew install ffmpeg
   cd reel-renderer
   npm ci
   npx playwright install chromium
   ```
3. Create `reel-renderer/.env` yourself (it's git-ignored — never commit it or
   paste the keys into chat). Same values as the GitHub secrets / Vercel:
   ```
   SUPABASE_URL=
   SUPABASE_SERVICE_ROLE_KEY=
   CLOUDFLARE_ACCOUNT_ID=
   CLOUDFLARE_R2_ACCESS_KEY_ID=
   CLOUDFLARE_R2_SECRET_ACCESS_KEY=
   CLOUDFLARE_R2_BUCKET=
   R2_PUBLIC_URL=
   # optional
   FFMPEG_PATH=/opt/homebrew/bin/ffmpeg
   REEL_WORKER_NAME=SYD Mac
   ```
4. Try it in a terminal: `npm run worker` → "Reel worker … online". Render a
   reel from the app; the dialog shows "Rendering on SYD Mac".
5. Make it start at login: `./install-agent.sh` (remove with
   `./install-agent.sh remove`). Log: `~/Library/Logs/syd-reel-worker.log`.

Keep the Mac from sleeping while it should render (System Settings →
Displays/Energy → prevent automatic sleeping when the display is off), or
rely on the GitHub fallback.

## Render a file by hand

```bash
node render.mjs --local reel.json narration.mp3 out.mp4
```
