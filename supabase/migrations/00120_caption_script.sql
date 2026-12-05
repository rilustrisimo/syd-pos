-- Migration 00120: separate on-screen text from the voice script
--
-- voice_script is what the narration voice READS: sound-it-out spelling
-- ("Es-Way-Dee", "alas-sais"), plus delivery tags like [excited] or
-- [short pause]. caption_script is what viewers SEE: the same lines, one
-- per line in the same order ("Name: text" for cast lines), in correct
-- spelling and without tags. When it's empty, captions fall back to the
-- voice script with the tags removed.

ALTER TABLE content_suggestions ADD COLUMN IF NOT EXISTS caption_script text;
