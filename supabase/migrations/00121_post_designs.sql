-- Migration 00121: in-app post designer (image and carousel posts)
--
-- design_spec: the structured design Gemini writes for a post (layout
-- pattern, slides, exact texts, colors, image and icon choices). The same
-- spec produces the Canva prompt (creative_prompt) and the in-app design,
-- so both options always describe the same post. Saved where the Canva
-- prompt is saved: on the idea, or on a Feed post made without one.
--
-- post_design: the in-app design as edited in the designer (chosen
-- photos, edited texts and sizes), so it reopens where it was left.
--
-- creative_slide_ids: the rendered 1080x1350 PNGs in slide order (one for
-- an image post, 3-6 for a carousel). creative_media_id stays the first
-- slide, so everything that shows "the creative" keeps working.

ALTER TABLE content_ideas ADD COLUMN IF NOT EXISTS design_spec jsonb;
ALTER TABLE content_suggestions ADD COLUMN IF NOT EXISTS design_spec jsonb;
ALTER TABLE content_suggestions ADD COLUMN IF NOT EXISTS post_design jsonb;
ALTER TABLE content_suggestions ADD COLUMN IF NOT EXISTS creative_slide_ids uuid[];
