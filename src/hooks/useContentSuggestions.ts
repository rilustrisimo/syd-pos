'use client'

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { getClient } from '@/lib/supabase/client'
import type { ContentAudience, ContentFormat } from '@/hooks/useContentIdeas'
import type { ReelTimeline } from '@/lib/marketing/reel-timeline'
import type { CreativeStyle } from '@/lib/marketing/creative-styles'
import type { Storyboard } from '@/lib/marketing/reel-styles'
import type { TtsUsage } from '@/lib/marketing/tts-quota'
import type { PostDesign } from '@/lib/marketing/post-design'

// One caption chunk of the synthesized narration and when it starts
// (seconds into the audio), from Google TTS SSML mark timepoints.
export interface VoiceTimepoint {
  text: string
  start: number
  /** Cast member speaking this chunk (animated-reel scripts); absent = narrator. */
  speaker?: string
}

export type SuggestionStatus = 'suggested' | 'approved' | 'rejected'
export type SuggestionPlatform = 'facebook' | 'instagram' | 'both'

export interface ContentSuggestion {
  id: string
  source_product_id: string | null
  source_media_id: string | null
  source_idea_id: string | null
  creative_media_id: string | null
  platform: SuggestionPlatform
  notes: string | null
  script: string | null
  caption_draft: string
  caption_final: string | null
  voice_script: string | null
  /** On-screen text for an animated reel, line-aligned with voice_script (correct spelling, no tags). */
  caption_script?: string | null
  /** Canva prompt for a post made without an idea (else it's on the idea). */
  creative_prompt: string | null
  /** In-app design of an image/carousel post (designer dialog; migration 00121). */
  post_design?: PostDesign | null
  /** Rendered design slides in order (creative_media_id is the first). */
  creative_slide_ids?: string[] | null
  voice_media_id: string | null
  format: ContentFormat | null
  audience: ContentAudience | null
  concept_code: string | null
  creative_style: CreativeStyle | null
  /** On-screen text stickers for a reel, one per shot (from the planner). */
  reel_stickers: string[] | null
  voice_timepoints: VoiceTimepoint[] | null
  reel_timeline: ReelTimeline | null
  /** Animated reel storyboard (Animated reel dialog), when one was made. */
  reel_storyboard: Storyboard | null
  /** English or Taglish (from the idea); picks the default narration voice. */
  language?: 'english' | 'taglish' | null
  status: SuggestionStatus
  reviewed_by: string | null
  reviewed_at: string | null
  created_at: string
  // joined
  source_product?: { id: string; name: string } | null
  source_media?: { id: string; media_type: string; storage_key: string; original_filename: string } | null
  source_idea?: {
    id: string
    title: string
    creative_prompt: string | null
    stock_keywords: string | null
    hashtags: string | null
    tags: string | null
    best_time: string | null
    purpose: string | null
    planned_for: string | null
  } | null
  creative_media?: { id: string; media_type: string; storage_key: string; original_filename: string } | null
  voice_media?: { id: string; media_type: string; storage_key: string; original_filename?: string | null } | null
}

const keys = {
  all: ['content_suggestions'] as const,
  list: (status?: SuggestionStatus) => [...keys.all, 'list', status ?? 'all'] as const,
}

export function useContentSuggestions(statusFilter?: SuggestionStatus) {
  return useQuery({
    queryKey: keys.list(statusFilter),
    queryFn: async () => {
      const supabase = getClient()
      let q = supabase
        .from('content_suggestions')
        .select(`
          *,
          source_product:products(id, name),
          source_media:content_media!content_suggestions_source_media_id_fkey(id, media_type, storage_key, original_filename),
          source_idea:content_ideas(id, title, creative_prompt, stock_keywords, hashtags, tags, best_time, purpose, planned_for),
          creative_media:content_media!content_suggestions_creative_media_id_fkey(id, media_type, storage_key, original_filename),
          voice_media:content_media!content_suggestions_voice_media_id_fkey(id, media_type, storage_key, original_filename)
        `)
        .order('created_at', { ascending: false })

      if (statusFilter) q = q.eq('status', statusFilter)

      const { data, error } = await q
      if (error) throw new Error(error.message)
      return (data ?? []) as ContentSuggestion[]
    },
    staleTime: 1000 * 30,
  })
}

export interface GenerateSuggestionInput {
  source_product_id?: string
  source_media_id?: string
  source_idea_id?: string
  notes?: string
  platform?: SuggestionPlatform
}

// Goes through the API route (not a direct insert) since generating a
// suggestion calls the Claude API with a server-only key.
export function useGenerateContentSuggestion() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: GenerateSuggestionInput) => {
      const res = await fetch('/api/content/generate-suggestion', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to generate suggestion')
      return data.suggestion as ContentSuggestion
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  })
}

export function useUpdateContentSuggestionCaption() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, caption_final }: { id: string; caption_final: string }) => {
      const supabase = getClient()
      const { error } = await supabase
        .from('content_suggestions')
        .update({ caption_final })
        .eq('id', id)
      if (error) throw new Error(error.message)
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  })
}

export function useUpdateContentSuggestionScript() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, script }: { id: string; script: string }) => {
      const supabase = getClient()
      const { error } = await (supabase as any)
        .from('content_suggestions')
        .update({ script })
        .eq('id', id)
      if (error) throw new Error(error.message)
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  })
}

// Goes through the API route since it calls Gemini with a server-only key.
export function useGenerateVoiceScript() {
  const qc = useQueryClient()
  return useMutation({
    // mode 'animated': a 45–75 s animated-reel script with cast lines (returns the treatment used).
    // format 'studio': a narrator-only "the 5 layers of…" explainer for Studio 3D.
    mutationFn: async ({ id, language, mode, format }: { id: string; language?: string; mode?: 'animated'; format?: 'story' | 'studio' }) => {
      const res = await fetch('/api/content/generate-voice-script', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ suggestion_id: id, language, mode, format }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to generate voice script')
      return data.voice_script as string
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  })
}

// Manual edit of the voice script — mirrors useUpdateContentSuggestionScript.
export function useSaveVoiceScript() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, voice_script, caption_script }: { id: string; voice_script: string; caption_script?: string | null }) => {
      const supabase = getClient()
      const { error } = await (supabase as any)
        .from('content_suggestions')
        .update(caption_script === undefined ? { voice_script } : { voice_script, caption_script })
        .eq('id', id)
      if (error) throw new Error(error.message)
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  })
}

// Goes through the API route since it calls Cloudflare Workers AI with a
// server-only token and uploads the result to R2.
export function useSynthesizeVoice() {
  const qc = useQueryClient()
  return useMutation({
    // take 'preview': the lite Gemini voice (own daily allowance) for checking before the final take.
    mutationFn: async ({ id, voice, take }: { id: string; voice?: string; take?: 'preview' | 'final' }) => {
      const res = await fetch('/api/content/synthesize-voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ suggestion_id: id, voice, take }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to synthesize narration')
      return data as { media: unknown; notice?: string | null; take?: 'preview' | 'final' }
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: keys.all })
      qc.invalidateQueries({ queryKey: ['content_media'] })
      qc.invalidateQueries({ queryKey: ['voice-usage'] })
    },
  })
}

// Saved (debounced) while editing a reel. The builder keeps its own working
// copy, so the refetch this triggers doesn't disturb editing — it just
// means reopening the builder shows the latest saved timeline.
export function useSaveReelTimeline() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, reel_timeline }: { id: string; reel_timeline: ReelTimeline }) => {
      const supabase = getClient()
      const { error } = await (supabase as any)
        .from('content_suggestions')
        .update({ reel_timeline })
        .eq('id', id)
      if (error) throw new Error(error.message)
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  })
}

export function useAttachCreativeMedia() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, creative_media_id }: { id: string; creative_media_id: string | null }) => {
      const supabase = getClient()
      const { error } = await supabase
        .from('content_suggestions')
        .update({ creative_media_id })
        .eq('id', id)
      if (error) throw new Error(error.message)
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  })
}

export type CreativeTemplate = 'new-arrival' | 'promo' | 'spotlight'

// Goes through the API route since generating a creative renders a PNG
// server-side (next/og) and uploads it to R2 with server-only credentials.
export function useGenerateCreative() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, template }: { id: string; template: CreativeTemplate }) => {
      const res = await fetch('/api/content/generate-creative', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ suggestion_id: id, template }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to generate creative')
      return data.media
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.all })
      qc.invalidateQueries({ queryKey: ['content_media'] })
    },
  })
}

export function useReviewContentSuggestion() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, status }: { id: string; status: 'approved' | 'rejected' }) => {
      const supabase = getClient()
      const { data: { user } } = await supabase.auth.getUser()
      const { error } = await supabase
        .from('content_suggestions')
        .update({ status, reviewed_by: user?.id ?? null, reviewed_at: new Date().toISOString() })
        .eq('id', id)
      if (error) throw new Error(error.message)
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  })
}

export function useDeleteContentSuggestion() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const supabase = getClient()
      const { error } = await supabase.from('content_suggestions').delete().eq('id', id)
      if (error) throw new Error(error.message)
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  })
}

/** Today's Gemini voice requests per model, with learned daily limits. */
export function useVoiceUsage(enabled = true) {
  return useQuery({
    queryKey: ['voice-usage'],
    enabled,
    staleTime: 30_000,
    queryFn: async () => {
      const res = await fetch('/api/content/voice-usage')
      if (!res.ok) throw new Error('Failed to load voice usage')
      return res.json() as Promise<TtsUsage>
    },
  })
}

/** Reads a few words with the preview voice; returns an object URL for an <audio>. */
export function useTestVoice() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ text, voice }: { text: string; voice: string }) => {
      const res = await fetch('/api/content/test-voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, voice }),
      })
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Voice test failed')
      return URL.createObjectURL(await res.blob())
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['voice-usage'] }),
  })
}

// ── In-app post designer ────────────────────────────────────────

/** Opens (or redesigns) the post's in-app design: { design, redesigned }. */
export function usePostDesign() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: { suggestion_id: string; redesign?: boolean; pattern?: string }) => {
      const res = await fetch('/api/content/post-design', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to design the post')
      return data as { design: PostDesign; redesigned: boolean }
    },
    onSuccess: (r) => {
      // A redesign also rewrote the Canva prompt.
      if (r.redesigned) {
        qc.invalidateQueries({ queryKey: keys.all })
        qc.invalidateQueries({ queryKey: ['content_ideas'] })
      }
    },
  })
}

export interface DesignMedia { id: string; media_type: string; storage_key: string; original_filename: string }

/** Renders the design's slides and attaches them to the post. */
export function useRenderPostDesign() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: { suggestion_id: string; design: PostDesign }) => {
      const res = await fetch('/api/content/render-design', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to make the images')
      return data.media as DesignMedia[]
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.all })
      qc.invalidateQueries({ queryKey: ['content_media'] })
    },
  })
}

/** Saves the design without rendering (so edits survive closing the designer). */
export function useSavePostDesign() {
  return useMutation({
    mutationFn: async ({ id, design }: { id: string; design: PostDesign }) => {
      const supabase = getClient()
      const { error } = await (supabase as any).from('content_suggestions').update({ post_design: design }).eq('id', id)
      if (error) throw new Error(error.message)
    },
  })
}

/** The rendered slides of a post, in order. */
export function useDesignSlides(ids: string[] | null | undefined) {
  return useQuery({
    queryKey: ['content_media', 'slides', ...(ids ?? [])],
    queryFn: async () => {
      const supabase = getClient()
      const { data, error } = await (supabase as any)
        .from('content_media')
        .select('id, media_type, storage_key, original_filename')
        .in('id', ids!)
      if (error) throw new Error(error.message)
      const byId = new Map(((data ?? []) as DesignMedia[]).map((m) => [m.id, m]))
      return ids!.map((id) => byId.get(id)).filter(Boolean) as DesignMedia[]
    },
    enabled: !!ids?.length,
    staleTime: 60_000,
  })
}

/** AI photos made today and the free daily cap (Cloudflare Workers AI). */
export function useAiImageUsage(enabled = true) {
  return useQuery({
    queryKey: ['ai_image_usage'],
    queryFn: async () => {
      const res = await fetch('/api/content/ai-image')
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to load AI image usage')
      return data as { used: number; cap: number; configured: boolean }
    },
    enabled,
    staleTime: 15_000,
  })
}

/** Makes one AI photo (saved to the media library) for a design slide. */
export function useGenerateAiImage() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (prompt: string) => {
      const res = await fetch('/api/content/ai-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'AI image failed')
      return data as { url: string; used: number; cap: number }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ai_image_usage'] })
      qc.invalidateQueries({ queryKey: ['content_media'] })
    },
  })
}

/** Listens to the narration for delivery tags read out loud (free text model, no voice requests). */
export async function checkNarration(id: string): Promise<{ checked: boolean; spoken: { tag: string; line: number; heard: string }[] }> {
  try {
    const res = await fetch('/api/content/check-narration', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ suggestion_id: id }) })
    return res.ok ? await res.json() : { checked: false, spoken: [] }
  } catch {
    return { checked: false, spoken: [] }
  }
}
