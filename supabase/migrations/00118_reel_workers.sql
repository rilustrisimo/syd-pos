-- Migration 00118: local reel render workers
--
-- Animated reels can now render on the owner's computer (reel-renderer/
-- worker.mjs) instead of GitHub Actions. The worker checks in here every few
-- seconds; when one checked in within the last minute, the app leaves new
-- jobs queued for it and doesn't start GitHub. When none is online, GitHub
-- renders as before.
--
-- Only the worker (service role, bypasses RLS) writes; staff can read so the
-- app can show "Rendering on <computer>".

CREATE TABLE IF NOT EXISTS reel_workers (
  id         text PRIMARY KEY,            -- computer name
  last_seen  timestamptz NOT NULL DEFAULT now(),
  busy_job   uuid,                         -- job being rendered, if any
  info       jsonb                         -- e.g. { "gpu": true, "version": 1 }
);

ALTER TABLE reel_workers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff can read reel workers" ON reel_workers;
CREATE POLICY "Staff can read reel workers" ON reel_workers
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM users WHERE users.id = auth.uid() AND users.role IN ('admin', 'manager')));
