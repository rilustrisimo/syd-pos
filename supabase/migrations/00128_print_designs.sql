-- Print designer (Marketing → Print kit → Designs): saved designs for
-- calling cards, tarps, banners, notices, signs, flyers and stickers.
-- The design itself (texts, layout, colours, photo, QR) lives in `data`;
-- the app renders it at real size for printing, PDF or image download.

CREATE TABLE IF NOT EXISTS print_designs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  format text NOT NULL,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  qr_link_id uuid REFERENCES qr_links(id) ON DELETE SET NULL,
  is_deleted boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES auth.users(id) DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_print_designs_updated ON print_designs (updated_at DESC) WHERE NOT is_deleted;

ALTER TABLE print_designs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS staff_print_designs ON print_designs;
CREATE POLICY staff_print_designs ON print_designs TO authenticated USING (true) WITH CHECK (true);
