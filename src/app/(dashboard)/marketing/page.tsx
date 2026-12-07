'use client'

import { Suspense, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { Megaphone, Sparkles, Search, ExternalLink, Check, X, Trash2, Image as ImageIcon, Wand2, Lightbulb, Copy, Film, Clapperboard, Palette } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { toast } from 'sonner'
import {
  useContentSuggestions,
  useGenerateContentSuggestion,
  useUpdateContentSuggestionCaption,
  useAttachCreativeMedia,
  useGenerateCreative,
  useUpdateContentSuggestionScript,
  useGenerateVoiceScript,
  useSaveVoiceScript,
  useSynthesizeVoice,
  useReviewContentSuggestion,
  useDeleteContentSuggestion,
  useDesignSlides,
  type ContentSuggestion,
  type SuggestionStatus,
  type SuggestionPlatform,
  type CreativeTemplate,
} from '@/hooks/useContentSuggestions'
import { useContentMedia, getContentMediaUrl } from '@/hooks/useContentMedia'
import { useContentIdeas } from '@/hooks/useContentIdeas'
import { MediaLightbox } from '@/components/marketing/media-lightbox'
import { ReelBuilderDialog } from '@/components/marketing/reel-builder-dialog'
import { AnimatedReelDialog } from '@/components/marketing/animated-reel-dialog'
import { PostPlanner } from '@/components/marketing/post-planner'
import { CreativeStyleBadge } from '@/components/marketing/creative-style-badge'
import { CanvaPromptPanel } from '@/components/marketing/canva-prompt-panel'
import { DesignStudioDialog } from '@/components/marketing/design-studio-dialog'
import { CalendarReminders } from '@/components/marketing/calendar-reminders'
import { VoiceSelect } from '@/components/marketing/voice-select'
import { defaultVoiceFor } from '@/lib/marketing/voices'
import { NarrationLanguageSelect } from '@/components/marketing/narration-language-select'
import { DEFAULT_NARRATION_LANGUAGE, type NarrationLanguage } from '@/lib/marketing/narration-language'
import {
  FORMAT_LABELS,
  FORMAT_COLORS,
  AUDIENCE_LABELS,
  AUDIENCE_COLORS,
  buildAdLink,
  copyToClipboard,
} from '@/lib/marketing/formats'
import { usePOSProductSearch } from '@/hooks/useTransactions'
import { useShopBranchId } from '@/hooks/useShopSettings'

const STATUS_TABS: { value: SuggestionStatus | 'all'; label: string }[] = [
  { value: 'suggested', label: 'Needs Review' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'all', label: 'All' },
]

const STATUS_COLORS: Record<SuggestionStatus, string> = {
  suggested: 'bg-yellow-100 text-yellow-800 border-yellow-200',
  approved: 'bg-green-100 text-green-800 border-green-200',
  rejected: 'bg-gray-100 text-gray-500 border-gray-200',
}

const CREATIVE_TEMPLATES: { value: CreativeTemplate; label: string }[] = [
  { value: 'new-arrival', label: 'New Arrival' },
  { value: 'promo', label: 'Promo / Sale' },
  { value: 'spotlight', label: 'Spotlight' },
]

function NewSuggestionForm({ onCreated }: { onCreated: () => void }) {
  const generate = useGenerateContentSuggestion()
  const { data: branchId } = useShopBranchId()
  const { data: mediaList = [] } = useContentMedia()
  const searchParams = useSearchParams()
  const ideaId = searchParams.get('idea')
  const { data: ideas = [] } = useContentIdeas()
  const linkedIdea = ideaId ? ideas.find((i) => i.id === ideaId) : undefined

  const [productQuery, setProductQuery] = useState('')
  const { data: searchResults = [], isLoading: isSearching } = usePOSProductSearch(productQuery, branchId ?? '')
  const [selectedProduct, setSelectedProduct] = useState<{ id: string; name: string } | null>(null)
  const [selectedMediaId, setSelectedMediaId] = useState<string>('')
  const [notes, setNotes] = useState('')
  const [platform, setPlatform] = useState<SuggestionPlatform>('facebook')

  useEffect(() => {
    if (linkedIdea?.source_product && !selectedProduct) {
      setSelectedProduct(linkedIdea.source_product)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkedIdea?.id])

  async function handleGenerate() {
    if (!selectedProduct && !selectedMediaId && !linkedIdea && !notes.trim()) {
      toast.error('Pick a product, media item, or idea, or write a brief, before generating.')
      return
    }
    try {
      await generate.mutateAsync({
        source_product_id: selectedProduct?.id,
        source_media_id: selectedMediaId || undefined,
        source_idea_id: linkedIdea?.id,
        notes: notes.trim() || undefined,
        platform,
      })
      toast.success('Draft generated — review it below')
      setSelectedProduct(null)
      setProductQuery('')
      setSelectedMediaId('')
      setNotes('')
      onCreated()
    } catch (e: any) {
      toast.error(e.message || 'Failed to generate')
    }
  }

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold flex items-center gap-2">
          <Sparkles className="w-4 h-4" /> New Suggestion
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {linkedIdea && (
          <div className="flex items-center gap-2 text-sm bg-blue-50 border border-blue-200 rounded-md px-3 py-2 text-blue-800">
            <Lightbulb className="w-3.5 h-3.5 flex-shrink-0" />
            Generating from idea: <span className="font-medium">{linkedIdea.title}</span>
          </div>
        )}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-xs text-slate-500">Product (optional)</label>
            {selectedProduct ? (
              <div className="flex items-center justify-between border rounded-md px-3 py-2 text-sm bg-muted/30">
                <span className="truncate">{selectedProduct.name}</span>
                <Button size="sm" variant="ghost" className="h-6 w-6 p-0" onClick={() => setSelectedProduct(null)}>
                  <X className="w-3.5 h-3.5" />
                </Button>
              </div>
            ) : (
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <Input
                  placeholder="Search product by name or code..."
                  value={productQuery}
                  onChange={(e) => setProductQuery(e.target.value)}
                  className="pl-8 h-9 text-sm"
                />
                {productQuery.length >= 2 && (
                  <div className="absolute z-10 mt-1 w-full max-h-48 overflow-y-auto border rounded-md bg-white shadow-md divide-y">
                    {isSearching ? (
                      <p className="text-xs text-slate-400 p-2 text-center">Searching...</p>
                    ) : searchResults.length === 0 ? (
                      <p className="text-xs text-slate-400 p-2 text-center">No products found</p>
                    ) : (
                      searchResults.map((p: any) => (
                        <button
                          key={p.id}
                          type="button"
                          className="w-full text-left px-3 py-1.5 text-xs hover:bg-slate-50 truncate"
                          onClick={() => { setSelectedProduct({ id: p.id, name: p.name }); setProductQuery('') }}
                        >
                          {p.name}
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="space-y-1">
            <label className="text-xs text-slate-500">Media (optional)</label>
            <Select value={selectedMediaId} onValueChange={setSelectedMediaId}>
              <SelectTrigger className="h-9 text-sm">
                <SelectValue placeholder="Pick from the library" />
              </SelectTrigger>
              <SelectContent>
                {mediaList.map((m) => (
                  <SelectItem key={m.id} value={m.id}>{m.original_filename}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-xs text-slate-500">Brief / notes (optional)</label>
          <Textarea
            placeholder="e.g. emphasize the bulk discount, mention it's back in stock..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            className="text-sm"
          />
        </div>

        <div className="flex items-center justify-between">
          <Select value={platform} onValueChange={(v) => setPlatform(v as SuggestionPlatform)}>
            <SelectTrigger className="h-9 text-sm w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="facebook">Facebook</SelectItem>
              <SelectItem value="instagram">Instagram</SelectItem>
              <SelectItem value="both">Both</SelectItem>
            </SelectContent>
          </Select>
          <Button onClick={handleGenerate} disabled={generate.isPending}>
            <Sparkles className="w-4 h-4 mr-2" />
            {generate.isPending ? 'Generating...' : 'Generate Draft'}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

// What's needed when uploading the post to Meta's scheduler: when to post,
// tags to add, and — for ads — the ad name and tracked link that tie Ads
// Manager and GA4 results back to this concept.
function PostingDetails({ suggestion }: { suggestion: ContentSuggestion }) {
  const idea = suggestion.source_idea
  const code = suggestion.concept_code
  if (!idea?.best_time && !idea?.tags && !code) return null

  return (
    <div className="rounded-md border bg-slate-50 px-3 py-2 text-xs space-y-1.5">
      {idea?.best_time && (
        <p><span className="font-medium text-slate-600">Post at:</span> {idea.planned_for ? `${idea.planned_for}, ` : ''}{idea.best_time}</p>
      )}
      {idea?.tags && (
        <p><span className="font-medium text-slate-600">Tag:</span> {idea.tags}</p>
      )}
      {code && (
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-medium text-slate-600">Ad name:</span>
          <code className="bg-white border rounded px-1.5 py-0.5">{code}</code>
          <Button size="sm" variant="outline" className="h-6 text-[11px] gap-1 px-2" onClick={() => copyToClipboard(buildAdLink(code, 'paid'), 'Ad link')}>
            <Copy className="w-3 h-3" /> Copy ad link
          </Button>
          <Button size="sm" variant="ghost" className="h-6 text-[11px] gap-1 px-2" onClick={() => copyToClipboard(buildAdLink(code, 'organic'), 'Post link')}>
            <Copy className="w-3 h-3" /> Copy post link
          </Button>
        </div>
      )}
    </div>
  )
}

function SuggestionCard({ suggestion }: { suggestion: ContentSuggestion }) {
  const updateCaption = useUpdateContentSuggestionCaption()
  const updateScript = useUpdateContentSuggestionScript()
  const generateVoiceScript = useGenerateVoiceScript()
  const saveVoiceScript = useSaveVoiceScript()
  const synthesizeVoice = useSynthesizeVoice()
  // Defaults follow the post's language: Taglish → Filipino voice, English → Kore.
  const [voice, setVoice] = useState(() => defaultVoiceFor(suggestion.language))
  const [scriptLanguage, setScriptLanguage] = useState<NarrationLanguage>(suggestion.language ?? DEFAULT_NARRATION_LANGUAGE)
  const attachCreative = useAttachCreativeMedia()
  const generateCreative = useGenerateCreative()
  const review = useReviewContentSuggestion()
  const deleteSuggestion = useDeleteContentSuggestion()
  const { data: mediaList = [] } = useContentMedia()

  const currentCaption = suggestion.caption_final ?? suggestion.caption_draft
  const [caption, setCaption] = useState(currentCaption)
  const currentScript = suggestion.script ?? ''
  const [script, setScript] = useState(currentScript)
  const currentVoiceScript = suggestion.voice_script ?? ''
  const [voiceScript, setVoiceScript] = useState(currentVoiceScript)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [template, setTemplate] = useState<CreativeTemplate>('new-arrival')
  const dirty = caption !== currentCaption
  const scriptDirty = script !== currentScript
  const voiceScriptDirty = voiceScript !== currentVoiceScript
  const voiceUrl = suggestion.voice_media ? getContentMediaUrl(suggestion.voice_media.storage_key) : null

  function handleGenerateCreative() {
    generateCreative.mutate(
      { id: suggestion.id, template },
      { onSuccess: () => toast.success('Creative generated'), onError: (e) => toast.error(e.message) }
    )
  }

  const sourceUrl = suggestion.source_media ? getContentMediaUrl(suggestion.source_media.storage_key) : null
  const creativeUrl = suggestion.creative_media ? getContentMediaUrl(suggestion.creative_media.storage_key) : null
  const creativeIsVideo = suggestion.creative_media?.media_type === 'video'
  const isReel = suggestion.format === 'reel'
  const creativePrompt = suggestion.creative_prompt ?? suggestion.source_idea?.creative_prompt
  const [showReelBuilder, setShowReelBuilder] = useState(false)
  const [showAnimatedReel, setShowAnimatedReel] = useState(false)
  const [showDesigner, setShowDesigner] = useState(false)
  const { data: designSlides = [] } = useDesignSlides(!isReel ? suggestion.creative_slide_ids : null)
  // The carousel slides, when the current creative is one of the designer's renders.
  const slideStrip = designSlides.length > 1 && designSlides[0].id === suggestion.creative_media_id ? designSlides : []

  function handleSaveCaption() {
    updateCaption.mutate(
      { id: suggestion.id, caption_final: caption },
      { onSuccess: () => toast.success('Caption updated'), onError: (e) => toast.error(e.message) }
    )
  }

  function handleSaveScript() {
    updateScript.mutate(
      { id: suggestion.id, script },
      { onSuccess: () => toast.success('Script updated'), onError: (e) => toast.error(e.message) }
    )
  }

  function handleGenerateVoiceScript() {
    generateVoiceScript.mutate({ id: suggestion.id, language: scriptLanguage }, {
      onSuccess: (newVoiceScript) => { setVoiceScript(newVoiceScript); toast.success('Voice script generated') },
      onError: (e) => toast.error(e.message),
    })
  }

  function handleSaveVoiceScript() {
    saveVoiceScript.mutate(
      { id: suggestion.id, voice_script: voiceScript },
      { onSuccess: () => toast.success('Voice script updated'), onError: (e) => toast.error(e.message) }
    )
  }

  function handleSynthesizeVoice() {
    synthesizeVoice.mutate({ id: suggestion.id, voice }, {
      onSuccess: (r) => { if (r.notice) toast.warning(r.notice); else toast.success('Narration synthesized') },
      onError: (e) => toast.error(e.message),
    })
  }

  return (
    <Card>
      <CardContent className="pt-4 space-y-3">
        <div className="flex items-center gap-2 flex-wrap">
          <Badge variant="outline" className={STATUS_COLORS[suggestion.status]}>{suggestion.status}</Badge>
          <Badge variant="outline" className="capitalize">{suggestion.platform}</Badge>
          {suggestion.format && (
            <Badge variant="outline" className={FORMAT_COLORS[suggestion.format]}>{FORMAT_LABELS[suggestion.format]}</Badge>
          )}
          {suggestion.audience && (
            <Badge variant="outline" className={AUDIENCE_COLORS[suggestion.audience]}>{AUDIENCE_LABELS[suggestion.audience]}</Badge>
          )}
          <CreativeStyleBadge style={suggestion.creative_style} />
          {suggestion.source_product && (
            <span className="text-xs text-slate-500">Product: {suggestion.source_product.name}</span>
          )}
          {suggestion.source_idea && (
            <span className="text-xs text-slate-500 flex items-center gap-1">
              <Lightbulb className="w-3 h-3" /> {suggestion.source_idea.title}
            </span>
          )}
        </div>

        {(sourceUrl || creativeUrl) && (
          <div className="flex gap-2">
            {sourceUrl && (
              <div className="w-20 h-20 rounded-md overflow-hidden bg-slate-100 flex-shrink-0">
                <MediaLightbox
                  url={sourceUrl}
                  mediaType={suggestion.source_media?.media_type === 'video' ? 'video' : 'image'}
                  label={suggestion.source_media?.original_filename}
                  trigger={
                    suggestion.source_media?.media_type === 'image' ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={sourceUrl} alt="" className="w-full h-full object-cover" />
                    ) : (
                      <video src={sourceUrl} className="w-full h-full object-cover" muted />
                    )
                  }
                />
              </div>
            )}
            {slideStrip.map((m, i) => (
              <div key={m.id} className="w-16 h-20 rounded-md overflow-hidden bg-slate-100 flex-shrink-0 ring-2 ring-blue-400">
                <MediaLightbox
                  url={getContentMediaUrl(m.storage_key)}
                  mediaType="image"
                  label={m.original_filename}
                  trigger={
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={getContentMediaUrl(m.storage_key)} alt={`Slide ${i + 1}`} className="w-full h-full object-cover" />
                  }
                />
              </div>
            ))}
            {creativeUrl && !slideStrip.length && (
              <div className="w-20 h-20 rounded-md overflow-hidden bg-slate-100 flex-shrink-0 ring-2 ring-blue-400">
                <MediaLightbox
                  url={creativeUrl}
                  mediaType={creativeIsVideo ? 'video' : 'image'}
                  label="Creative"
                  trigger={
                    creativeIsVideo ? (
                      <video src={creativeUrl} className="w-full h-full object-cover" muted />
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={creativeUrl} alt="Creative" className="w-full h-full object-cover" />
                    )
                  }
                />
              </div>
            )}
          </div>
        )}

        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <label className="text-xs font-medium text-slate-600">Script — used for narration &amp; creative text</label>
            {scriptDirty && (
              <Button size="sm" variant="outline" className="h-6 text-[11px] px-2" onClick={handleSaveScript} disabled={updateScript.isPending}>
                Save
              </Button>
            )}
          </div>
          <Textarea
            value={script}
            onChange={(e) => setScript(e.target.value)}
            rows={4}
            className="text-sm"
            placeholder="No script yet — regenerate this suggestion to get one."
          />
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <label className="text-xs text-slate-500">Voice script — for narration audio</label>
            {voiceScriptDirty && (
              <Button size="sm" variant="outline" className="h-6 text-[11px] px-2" onClick={handleSaveVoiceScript} disabled={saveVoiceScript.isPending}>
                Save
              </Button>
            )}
          </div>
          <Textarea
            value={voiceScript}
            onChange={(e) => setVoiceScript(e.target.value)}
            rows={2}
            className="text-sm"
            placeholder="Generate a spoken-style version of the script, or write your own."
          />
          <div className="flex items-center gap-2 pt-1 flex-wrap">
            <NarrationLanguageSelect value={scriptLanguage} onChange={setScriptLanguage} disabled={generateVoiceScript.isPending} />
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-xs"
              onClick={handleGenerateVoiceScript}
              disabled={generateVoiceScript.isPending || !script.trim()}
            >
              {generateVoiceScript.isPending ? 'Generating...' : 'Generate Script'}
            </Button>
            <VoiceSelect value={voice} onChange={setVoice} disabled={synthesizeVoice.isPending} />
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-xs"
              onClick={handleSynthesizeVoice}
              disabled={synthesizeVoice.isPending || !voiceScript.trim()}
            >
              {synthesizeVoice.isPending ? 'Synthesizing...' : 'Synthesize Narration'}
            </Button>
            {voiceUrl && (
              <audio controls src={voiceUrl} className="h-8 flex-1 min-w-[180px]" />
            )}
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-xs text-slate-500">Caption — the actual post text</label>
          <Textarea
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            rows={3}
            className="text-sm"
          />
        </div>

        <PostingDetails suggestion={suggestion} />

        {!isReel && (
          <div className="flex items-center gap-2 flex-wrap rounded-md border border-blue-200 bg-blue-50/50 px-3 py-2">
            <Button size="sm" className="h-8 text-xs gap-1" onClick={() => setShowDesigner(true)}>
              <Palette className="w-3.5 h-3.5" /> {suggestion.post_design ? 'Edit design' : 'Design post'}
            </Button>
            <span className="text-[11px] text-slate-600">
              Makes the {suggestion.format === 'carousel' ? 'carousel slides' : 'post image'} here (1080 × 1350, exact text, SYD brand). Prefer Canva? Use the Canva prompt below — same design.
            </span>
          </div>
        )}

        {!isReel && (
          <CanvaPromptPanel
            prompt={creativePrompt}
            ideaId={suggestion.source_idea_id ?? undefined}
            suggestionId={suggestion.source_idea_id ? undefined : suggestion.id}
            isCarousel={suggestion.format === 'carousel'}
          />
        )}

        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 flex-wrap">
            <Select value={template} onValueChange={(v) => setTemplate(v as CreativeTemplate)}>
              <SelectTrigger className="h-8 text-xs w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CREATIVE_TEMPLATES.map((t) => (
                  <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              size="sm"
              variant="outline"
              className="h-8 text-xs gap-1"
              onClick={handleGenerateCreative}
              disabled={generateCreative.isPending}
            >
              <Wand2 className="w-3.5 h-3.5" />
              {generateCreative.isPending ? 'Generating...' : 'Generate Creative'}
            </Button>
            <Select
              value={suggestion.creative_media_id ?? ''}
              onValueChange={(v) => attachCreative.mutate({ id: suggestion.id, creative_media_id: v || null })}
            >
              <SelectTrigger className="h-8 text-xs w-44">
                <SelectValue placeholder="Attach existing..." />
              </SelectTrigger>
              <SelectContent>
                {mediaList.filter((m) => m.media_type === 'image' || (isReel && m.media_type === 'video')).map((m) => (
                  <SelectItem key={m.id} value={m.id}>{m.original_filename}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <a href="https://www.canva.com/create/" target="_blank" rel="noopener noreferrer">
              <Button size="sm" variant="outline" className="h-8 text-xs gap-1">
                Create in Canva <ExternalLink className="w-3 h-3" />
              </Button>
            </a>
            {isReel && (
              <Button
                size="sm"
                className="h-8 text-xs gap-1"
                onClick={() => setShowReelBuilder(true)}
              >
                <Film className="w-3.5 h-3.5" /> Build Reel
              </Button>
            )}
            {isReel && (
              <Button
                size="sm"
                variant="outline"
                className="h-8 text-xs gap-1"
                onClick={() => setShowAnimatedReel(true)}
              >
                <Clapperboard className="w-3.5 h-3.5" /> Animated Reel
              </Button>
            )}
          </div>

          <div className="flex items-center gap-1">
            {dirty && (
              <Button size="sm" variant="outline" className="h-8 text-xs" onClick={handleSaveCaption} disabled={updateCaption.isPending}>
                Save Caption
              </Button>
            )}
            {suggestion.status === 'suggested' && (
              <>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-8 w-8 p-0 text-green-600 hover:text-green-700"
                  onClick={() => review.mutate({ id: suggestion.id, status: 'approved' })}
                >
                  <Check className="w-4 h-4" />
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-8 w-8 p-0 text-slate-400 hover:text-red-600"
                  onClick={() => review.mutate({ id: suggestion.id, status: 'rejected' })}
                >
                  <X className="w-4 h-4" />
                </Button>
              </>
            )}
            <Button
              size="sm"
              variant="ghost"
              className="h-8 w-8 p-0 text-slate-400 hover:text-red-600"
              onClick={() => setShowDeleteConfirm(true)}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>
      </CardContent>

      {!isReel && showDesigner && (
        <DesignStudioDialog suggestion={suggestion} open={showDesigner} onOpenChange={setShowDesigner} />
      )}
      {isReel && showAnimatedReel && (
        <AnimatedReelDialog
          suggestion={suggestion}
          open={showAnimatedReel}
          onOpenChange={setShowAnimatedReel}
        />
      )}

      {isReel && showReelBuilder && (
        <ReelBuilderDialog
          suggestion={suggestion}
          open={showReelBuilder}
          onOpenChange={setShowReelBuilder}
        />
      )}

      <AlertDialog open={showDeleteConfirm} onOpenChange={setShowDeleteConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this suggestion?</AlertDialogTitle>
            <AlertDialogDescription>This can&apos;t be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deleteSuggestion.mutate(suggestion.id, { onSuccess: () => setShowDeleteConfirm(false) })}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}

function MarketingFeedPage() {
  const [statusTab, setStatusTab] = useState<SuggestionStatus | 'all'>('suggested')
  const { data: suggestions = [], isLoading, refetch } = useContentSuggestions(statusTab === 'all' ? undefined : statusTab)

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
          <Megaphone className="w-6 h-6" />
          Content Feed
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">AI-drafted post ideas, awaiting your review</p>
      </div>

      <PostPlanner />

      <CalendarReminders />

      <NewSuggestionForm onCreated={() => refetch()} />

      <div className="flex gap-2">
        {STATUS_TABS.map((tab) => (
          <Button
            key={tab.value}
            size="sm"
            variant={statusTab === tab.value ? 'default' : 'outline'}
            onClick={() => setStatusTab(tab.value)}
          >
            {tab.label}
          </Button>
        ))}
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-16 text-slate-400 text-sm">Loading...</div>
      ) : suggestions.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-slate-400 gap-2">
          <ImageIcon className="w-10 h-10 opacity-30" />
          <p className="text-sm">No suggestions here yet</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {suggestions.map((s) => <SuggestionCard key={s.id} suggestion={s} />)}
        </div>
      )}
    </div>
  )
}

export default function MarketingFeedPageWrapper() {
  return (
    <Suspense>
      <MarketingFeedPage />
    </Suspense>
  )
}
