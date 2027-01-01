-- Insights → Year in Review: the AI-written story for the yearly slide
-- report is cached in insights_briefs with kind 'yearly' (one row per
-- generation; the newest for that year is used).

ALTER TABLE public.insights_briefs DROP CONSTRAINT IF EXISTS insights_briefs_kind_check;
ALTER TABLE public.insights_briefs ADD CONSTRAINT insights_briefs_kind_check CHECK (kind IN ('weekly', 'monthly', 'yearly'));
