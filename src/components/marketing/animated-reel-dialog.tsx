'use client'

// Animated reel: script & voice (narrator + cast lines) → storyboard / shot
// list (one shot per spoken line) + style → live preview in an iframe (the
// real template, driven by the narration) → render to MP4 on the Mac worker
// (or GitHub), which attaches it to the post.

import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Loader2, Play, Square, Sparkles, Download, ExternalLink, Clapperboard } from 'lucide-react'
import type { ContentSuggestion } from '@/hooks/useContentSuggestions'
import { getContentMediaUrl } from '@/hooks/useContentMedia'
import { useGenerateStoryboard, useLatestReelJob, useRenderReel, type ReelFormat } from '@/hooks/useReelRenders'
import { getStoreContactInfo } from '@/lib/supabase/queries/shop-settings'
import {
  REEL_STYLES, PICKABLE_REEL_STYLES, DEFAULT_REEL_STYLE, REEL_MUSIC, DEFAULT_REEL_SOUND, buildReelData, type ReelMusic, formatPhoneForReel, POSES, MOODS, PROP_IDS,
  type ReelStyle, type SceneRole, type Storyboard, type StoryboardScene, type Pose, type Mood, type PropId,
} from '@/lib/marketing/reel-styles'
import { CAST, isCastId } from '@/lib/marketing/cast'
import { AnimatedReelScript } from '@/components/marketing/animated-reel-script'
import { CAMERA_MOVES, LOCATIONS, SHOT_SIZES, type Location, type Shot } from '@/lib/marketing/shot-list'
import { STUDIO_KITS, STUDIO_KIT_IDS, type StudioBeat, type StudioCard, type StudioKitId } from '@/lib/marketing/studio-kits'
import { STUDIO_MOVES, STUDIO_SIZES, type ShowItem } from '@/lib/marketing/studio-design'
import { checkShowItems, fixEquation } from '@/lib/marketing/explain-math'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'

const ROLE_LABELS: Record<SceneRole, string> = {
  hook: 'Hook', problem: 'Problem', solution: 'Solution', product: 'Product', proof: 'Points', cta: 'Call to action',
}
const label = (id: string) => id.replace(/_/g, ' ')
const PREVIEW_SCALE = 0.25 // 1080×1920 → 270×480

/** UTF-8 safe base64 for the template's ?data= parameter. */
const toBase64 = (s: string) => btoa(unescape(encodeURIComponent(s)))

export function AnimatedReelDialog({
  suggestion, open, onOpenChange,
}: { suggestion: ContentSuggestion; open: boolean; onOpenChange: (open: boolean) => void }) {
  const generate = useGenerateStoryboard()
  const render = useRenderReel()
  const { data: job } = useLatestReelJob(suggestion.id, open)

  const { data: contact } = useQuery({ queryKey: ['store-contact'], queryFn: getStoreContactInfo, staleTime: 5 * 60 * 1000 })

  // Local edits; until there are any, show the saved storyboard.
  const [edited, setEdited] = useState<Storyboard | null>(null)
  const storyboard = edited ?? suggestion.reel_storyboard
  // Starts on the style of the last render, until staff pick another.
  const [pickedStyle, setStyle] = useState<ReelStyle | null>(null)
  // Story (cast in a 3D world) or Studio 3D explainer; follows the saved storyboard until staff pick.
  const [pickedFormat, setFormat] = useState<ReelFormat | null>(null)
  const isStudio = !!(storyboard?.studio || storyboard?.kit)
  const format: ReelFormat = pickedFormat ?? (isStudio ? 'studio' : 'story')
  const [narrationSeconds, setNarrationSeconds] = useState<number | null>(null)
  const [playing, setPlaying] = useState(false)
  const audioRef = useRef<HTMLAudioElement>(null)
  const frameRef = useRef<HTMLIFrameElement>(null)
  const stopRef = useRef<(() => void) | null>(null)

  // A reel last rendered in a 2D style (no longer offered) opens in the default 3D style.
  const style: ReelStyle = pickedStyle ?? (isStudio ? 'studio-3d' : job?.style && (PICKABLE_REEL_STYLES as string[]).includes(job.style) ? job.style as ReelStyle : DEFAULT_REEL_STYLE)
  const voiceKey = suggestion.voice_media?.storage_key ?? null
  const hasNarration = !!voiceKey && (suggestion.voice_timepoints?.length ?? 0) > 0

  // Template data, rebuilt (debounced) as staff edit the storyboard.
  const reelData = useMemo(() => {
    if (!storyboard || !narrationSeconds) return null
    return buildReelData({
      style, storyboard, narrationSeconds,
      site: 'sydconstruct.com',
      phone: formatPhoneForReel(contact?.store_phone),
      logoUrl: '../syd-logo.svg',
    })
  }, [storyboard, narrationSeconds, style, contact?.store_phone])
  const [previewSrc, setPreviewSrc] = useState<string | null>(null)
  useEffect(() => {
    if (!reelData) return
    const t = setTimeout(() => {
      setPlaying(false)
      // encodeURIComponent: base64 contains "+", which a query string reads as a space.
      setPreviewSrc(`/reel-templates/${style}.html?data=${encodeURIComponent(toBase64(JSON.stringify(reelData)))}`)
    }, 500)
    return () => clearTimeout(t)
  }, [reelData, style])

  const stopPreview = () => {
    stopRef.current?.(); stopRef.current = null
    audioRef.current?.pause()
    setPlaying(false)
  }
  // Stop the narration when the preview reloads or the dialog closes (unmounts).
  useEffect(() => () => { stopRef.current?.(); stopRef.current = null; audioRef.current?.pause() }, [previewSrc])

  const playPreview = () => {
    const win = frameRef.current?.contentWindow as (Window & { play?: (a: HTMLAudioElement) => () => void; seek?: (t: number) => void }) | null
    const audio = audioRef.current
    if (!win?.play || !audio || !reelData) return
    stopPreview()
    audio.currentTime = 0
    win.seek?.(0)
    stopRef.current = win.play(audio)
    const lead = setTimeout(() => { audio.play().catch(() => {}) }, reelData.leadSeconds * 1000)
    const end = setTimeout(stopPreview, reelData.durationSeconds * 1000 + 300)
    const prevStop = stopRef.current
    stopRef.current = () => { prevStop?.(); clearTimeout(lead); clearTimeout(end) }
    setPlaying(true)
  }

  const updateScene = (i: number, patch: Partial<StoryboardScene>) =>
    setEdited((sb) => {
      const base = sb ?? suggestion.reel_storyboard
      return base ? { ...base, scenes: base.scenes.map((s, j) => (j === i ? { ...s, ...patch } : s)) } : base
    })

  // Numbers said vs. shown, per line (equation results are fixed when the storyboard is made).
  const showWarnings = useMemo(() => {
    const out: Record<number, string[]> = {}
    if (!storyboard?.studio) return out
    checkShowItems(storyboard.scenes.map((sc) => ({ text: sc.caption || sc.spoken, show: sc.studio?.show })), undefined, false)
      .warnings.forEach((w) => { (out[w.line - 1] ??= []).push(w.message) })
    return out
  }, [storyboard])

  const handleGenerate = async () => {
    try {
      const res = await generate.mutateAsync({ id: suggestion.id, format })
      setEdited(res.storyboard)
      if (format === 'studio') setStyle('studio-3d')
      const warnings = (res as { warnings?: { line: number; message: string }[] }).warnings ?? []
      if (warnings.length) toast.warning(`Storyboard ready — ${warnings.length} number check${warnings.length > 1 ? 's' : ''} to look at (marked ⚠ on the lines).`)
      else toast.success('Storyboard ready — edit any text, then preview')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to make the storyboard')
    }
  }

  const handleRender = async () => {
    if (!storyboard) return
    stopPreview()
    try {
      await render.mutateAsync({ suggestion_id: suggestion.id, style, storyboard, narration_seconds: narrationSeconds ?? undefined })
      toast.success('Rendering started — about 1–3 minutes. You can close this window.')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to start the render')
    }
  }

  const busy = job?.status === 'queued' || job?.status === 'rendering'

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-5xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Clapperboard className="w-5 h-5" /> Animated Reel</DialogTitle>
          <DialogDescription>
            Write the script and make the narration, then the storyboard (a director&apos;s shot for every line). Pick a style — the 3D styles act out every shot — preview it with the voice, then render the MP4.
          </DialogDescription>
        </DialogHeader>

        <AnimatedReelScript suggestion={suggestion} hasNarration={hasNarration} format={format} onFormatChange={setFormat} />

        {!hasNarration ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Make the narration above first — the animation is timed to it.
          </p>
        ) : (
          <div className="grid gap-6 md:grid-cols-[1fr_300px]">
            {/* Storyboard */}
            <div className="space-y-3 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-semibold">Storyboard</h3>
                <Button size="sm" variant={storyboard ? 'outline' : 'default'} onClick={handleGenerate} disabled={generate.isPending}>
                  {generate.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
                  {storyboard ? 'Rewrite with AI' : 'Make storyboard'}
                </Button>
              </div>
              {storyboard?.studio && (
                <div className="rounded-md border bg-muted/40 p-2 text-xs space-y-1">
                  <p><span className="font-medium">3D model designed for this reel:</span> {storyboard.studio.model.label} · {storyboard.studio.model.parts.length} parts{storyboard.studio.props.length ? ` · products: ${storyboard.studio.props.map((p) => p.label).join(', ')}` : ''}</p>
                  <p className="text-muted-foreground">{storyboard.studio.unit === 'STEP' ? 'Steps' : 'Layers'}: {storyboard.studio.steps.map((x, n) => `${n + 1}. ${x}`).join(' · ')}. Not right? Click Rewrite with AI to design it again.</p>
                </div>
              )}
              {storyboard?.kit && !storyboard.studio && (
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-muted-foreground">Studio 3D model:</span>
                  <Select value={storyboard.kit} onValueChange={(v) => setEdited({ ...storyboard, kit: v as StudioKitId })}>
                    <SelectTrigger className="h-7 w-56 text-xs" aria-label="3D model"><SelectValue /></SelectTrigger>
                    <SelectContent>{STUDIO_KIT_IDS.map((k) => <SelectItem key={k} value={k}>{STUDIO_KITS[k].label}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
              )}
              {!storyboard ? (
                <p className="text-sm text-muted-foreground py-6">Click <b>Make storyboard</b> to turn the narration into scenes.</p>
              ) : (
                storyboard.scenes.map((scene, i) => (
                  <div key={i} className="rounded-lg border p-3 space-y-2">
                    <div className="flex items-center gap-2">
                      <Badge variant="outline">Scene {i + 1}</Badge>
                      <Select value={scene.role} onValueChange={(v) => updateScene(i, { role: v as SceneRole })}>
                        <SelectTrigger className="h-7 w-40 text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {(Object.keys(ROLE_LABELS) as SceneRole[]).map((r) => <SelectItem key={r} value={r}>{ROLE_LABELS[r]}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      <span className="text-xs text-muted-foreground">at {scene.start.toFixed(1)}s</span>
                      {scene.speaker && <Badge variant="secondary" className="text-[10px]">{CAST.find((c) => c.id === scene.speaker)?.name} speaks</Badge>}
                    </div>
                    <p className="text-xs text-muted-foreground italic" title="As written for the voice">🔊 &ldquo;{scene.spoken}&rdquo;</p>
                    <div className="space-y-1">
                      <Label className="text-xs">On-screen text (captions — fix spelling here; the voice keeps the script&apos;s spelling)</Label>
                      <Input value={scene.caption ?? ''} placeholder={scene.spoken} maxLength={300}
                        onChange={(e) => updateScene(i, { caption: e.target.value || undefined })} />
                    </div>
                    {scene.studio && (storyboard.studio || storyboard.kit) && (
                      <StudioBeatEditor
                        steps={storyboard.studio ? storyboard.studio.steps : STUDIO_KITS[storyboard.kit!].parts.map((p) => p.label)}
                        unit={storyboard.studio?.unit ?? (storyboard.kit ? STUDIO_KITS[storyboard.kit].unit : 'LAYER')}
                        props={storyboard.studio?.props.map((p) => ({ id: p.id, label: p.label })) ?? []}
                        beat={scene.studio} warnings={showWarnings[i] ?? []} onChange={(studio) => updateScene(i, { studio })} />
                    )}
                    {scene.shot && !scene.studio && <ShotEditor shot={scene.shot} onChange={(shot) => updateScene(i, { shot })} />}
                    <div className="grid gap-2 sm:grid-cols-2">
                      <div className="space-y-1 sm:col-span-2">
                        <Label className="text-xs">Headline (1–4 words)</Label>
                        <Input value={scene.headline} maxLength={60} onChange={(e) => updateScene(i, { headline: e.target.value })} />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">Small line (optional)</Label>
                        <Input value={scene.sub ?? ''} maxLength={60} onChange={(e) => updateScene(i, { sub: e.target.value || undefined })} />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">Stamp (optional)</Label>
                        <Input value={scene.stamp ?? ''} maxLength={20} placeholder="optional, e.g. Tipid!" onChange={(e) => updateScene(i, { stamp: e.target.value || undefined })} />
                      </div>
                      {scene.role === 'proof' && (
                        <div className="space-y-1 sm:col-span-2">
                          <Label className="text-xs">Points (up to 3, separated by commas)</Label>
                          <Input
                            value={(scene.items ?? []).join(', ')}
                            onChange={(e) => updateScene(i, { items: e.target.value.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 3) })}
                          />
                        </div>
                      )}
                      {!scene.studio && <>
                      <div className="space-y-1 sm:col-span-2">
                        <Label className="text-xs">Character</Label>
                        <div className="flex flex-wrap gap-2">
                          <Select
                            value={scene.character?.cast ?? 'none'}
                            onValueChange={(v) => updateScene(i, { character: isCastId(v) ? { cast: v, pose: scene.character?.pose ?? 'stand', mood: scene.character?.mood } : undefined })}
                          >
                            <SelectTrigger className="h-8 w-40 text-xs" aria-label="Character"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="none">No character</SelectItem>
                              {CAST.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                            </SelectContent>
                          </Select>
                          {scene.character && (
                            <>
                              <Select value={scene.character.pose} onValueChange={(v) => updateScene(i, { character: { ...scene.character!, pose: v as Pose } })}>
                                <SelectTrigger className="h-8 w-32 text-xs" aria-label="Pose"><SelectValue /></SelectTrigger>
                                <SelectContent>{POSES.map((p) => <SelectItem key={p} value={p}>{label(p)}</SelectItem>)}</SelectContent>
                              </Select>
                              <Select value={scene.character.mood ?? 'none'} onValueChange={(v) => updateScene(i, { character: { ...scene.character!, mood: v === 'none' ? undefined : (v as Mood) } })}>
                                <SelectTrigger className="h-8 w-32 text-xs" aria-label="Mood"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="none">no mood mark</SelectItem>
                                  {MOODS.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}
                                </SelectContent>
                              </Select>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="space-y-1 sm:col-span-2">
                        <Label className="text-xs">Props (up to 3)</Label>
                        <div className="flex flex-wrap gap-1.5">
                          {(scene.props ?? []).map((p) => (
                            <button key={p} type="button" onClick={() => updateScene(i, { props: (scene.props ?? []).filter((x) => x !== p) })}
                              className="rounded-full border bg-primary/10 px-2 py-0.5 text-xs hover:bg-destructive/10" title="Remove">
                              {label(p)} ×
                            </button>
                          ))}
                          {(scene.props?.length ?? 0) < 3 && (
                            <Select value="" onValueChange={(v) => updateScene(i, { props: [...(scene.props ?? []), v as PropId] })}>
                              <SelectTrigger className="h-7 w-32 text-xs" aria-label="Add prop"><SelectValue placeholder="+ add prop" /></SelectTrigger>
                              <SelectContent>
                                {PROP_IDS.filter((p) => !(scene.props ?? []).includes(p)).map((p) => <SelectItem key={p} value={p}>{label(p)}</SelectItem>)}
                              </SelectContent>
                            </Select>
                          )}
                        </div>
                      </div>
                      </>}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Style, preview, render */}
            <div className="space-y-4">
              <div>
                <h3 className="font-semibold mb-2">Style</h3>
                <div className="grid grid-cols-4 gap-1.5 max-h-[340px] overflow-y-auto pr-1">
                  {PICKABLE_REEL_STYLES.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setStyle(s)}
                      title={REEL_STYLES[s].description}
                      className={`rounded-md overflow-hidden border-2 text-left ${style === s ? 'border-primary' : 'border-transparent hover:border-muted-foreground/40'}`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={`/reel-styles/${s}.jpg`} alt="" className="w-full aspect-[9/16] object-cover" />
                      <div className="px-1 py-0.5 text-[10px] leading-tight font-medium">{REEL_STYLES[s].label}</div>
                    </button>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground mt-1">{REEL_STYLES[style].description}</p>
                {storyboard && (() => {
                  // Soundtrack: music mood (ducks under the voice) and sound effects timed to the animation.
                  const sound = storyboard.sound ?? DEFAULT_REEL_SOUND
                  return (
                    <div className="flex items-center gap-3 mt-2">
                      <Select value={sound.music} onValueChange={(v) => setEdited({ ...storyboard, sound: { ...sound, music: v as ReelMusic } })}>
                        <SelectTrigger className="h-7 w-44 text-xs" aria-label="Music"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {(Object.keys(REEL_MUSIC) as ReelMusic[]).map((m) => <SelectItem key={m} value={m}>Music: {REEL_MUSIC[m]}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      <label className="flex items-center gap-1.5 text-xs">
                        <input type="checkbox" checked={sound.sfx} onChange={(e) => setEdited({ ...storyboard, sound: { ...sound, sfx: e.target.checked } })} />
                        Sound effects
                      </label>
                    </div>
                  )
                })()}
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="font-semibold">Preview</h3>
                  <Button size="sm" variant="outline" onClick={playing ? stopPreview : playPreview} disabled={!previewSrc}>
                    {playing ? <Square className="mr-1 h-3.5 w-3.5" /> : <Play className="mr-1 h-3.5 w-3.5" />}
                    {playing ? 'Stop' : 'Play'}
                  </Button>
                </div>
                <div className="relative mx-auto rounded-lg overflow-hidden bg-black" style={{ width: 1080 * PREVIEW_SCALE, height: 1920 * PREVIEW_SCALE }}>
                  {previewSrc ? (
                    <iframe
                      ref={frameRef}
                      key={previewSrc}
                      src={previewSrc}
                      title="Reel preview"
                      allow="autoplay"
                      className="absolute top-0 left-0 border-0 origin-top-left"
                      style={{ width: 1080, height: 1920, transform: `scale(${PREVIEW_SCALE})` }}
                    />
                  ) : (
                    <div className="absolute inset-0 flex items-center justify-center text-xs text-white/60 p-4 text-center">
                      {storyboard ? 'Loading preview…' : 'Make the storyboard to see a preview'}
                    </div>
                  )}
                </div>
                {voiceKey && (
                  <audio
                    ref={audioRef}
                    src={getContentMediaUrl(voiceKey)}
                    preload="auto"
                    onLoadedMetadata={(e) => setNarrationSeconds(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : null)}
                    className="hidden"
                  />
                )}
              </div>

              <Button className="w-full" onClick={handleRender} disabled={!storyboard || !reelData || busy || render.isPending}>
                {render.isPending || busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Clapperboard className="mr-2 h-4 w-4" />}
                {busy ? 'Rendering…' : 'Render MP4'}
              </Button>

              {job && (
                <div className="rounded-lg border p-3 text-sm space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-medium">Last render · {REEL_STYLES[job.style]?.label ?? job.style}</span>
                    <Badge variant={job.status === 'done' ? 'default' : job.status === 'failed' ? 'destructive' : 'secondary'}>
                      {{ queued: 'Queued', rendering: 'Rendering', done: 'Done', failed: 'Failed' }[job.status]}
                    </Badge>
                  </div>
                  {busy && (
                    <p className="text-xs text-muted-foreground">
                      {job.github_run_url?.startsWith('local:') ? `Rendering on ${job.github_run_url.slice(6)}. ` : ''}
                      Usually 1–3 minutes. The video is attached to this post when it&apos;s done.
                    </p>
                  )}
                  {job.status === 'queued' && <GithubFallback jobId={job.id} createdAt={job.created_at} />}
                  {job.status === 'failed' && <p className="text-xs text-destructive">{job.error}</p>}
                  {job.status === 'done' && job.output_media?.storage_key && (
                    <>
                      <video src={getContentMediaUrl(job.output_media.storage_key)} controls playsInline className="w-full rounded-md bg-black" />
                      <a href={getContentMediaUrl(job.output_media.storage_key)} download className="inline-flex items-center text-xs text-primary hover:underline">
                        <Download className="mr-1 h-3.5 w-3.5" /> Download MP4
                      </a>
                    </>
                  )}
                  {job.github_run_url && !job.github_run_url.startsWith('local:') && (
                    <a href={job.github_run_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center text-xs text-muted-foreground hover:underline ml-3">
                      Render log <ExternalLink className="ml-1 h-3 w-3" />
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

/** A job still queued after 90 s (the computer worker is asleep or off): offer GitHub instead. */
function GithubFallback({ jobId, createdAt }: { jobId: string; createdAt: string }) {
  const [now, setNow] = useState(() => Date.now())
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 5000); return () => clearInterval(t) }, [])
  if (sent || now - new Date(createdAt).getTime() < 90_000) return null
  const send = async () => {
    setSending(true)
    try {
      const res = await fetch('/api/content/render-reel/github', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ job_id: jobId }) })
      const j = await res.json()
      if (!res.ok) throw new Error(j.error || 'Failed')
      setSent(true)
      toast.success('Sent to GitHub — it starts in about a minute.')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed')
    } finally {
      setSending(false)
    }
  }
  return (
    <div className="flex items-center justify-between gap-2 rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 text-xs text-amber-800">
      <span>Still waiting — the computer renderer may be asleep.</span>
      <Button size="sm" variant="outline" className="h-7 text-xs" onClick={send} disabled={sending}>
        {sending && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}Render on GitHub instead
      </Button>
    </div>
  )
}

const words = (id: string) => id.replace(/_/g, ' ')

/** The director's shot for a scene: the note, what's in it, and quick changes to place and camera. */
function ShotEditor({ shot, onChange }: { shot: Shot; onChange: (shot: Shot) => void }) {
  const chips = [
    `${words(shot.time)}${shot.weather !== 'clear' ? ` · ${words(shot.weather)}` : ''}`,
    ...shot.cast.map((c) => `${CAST.find((m) => m.id === c.cast)?.name ?? c.cast}: ${words(c.action)}${c.target ? ` → ${words(c.target)}` : ''}`),
    ...shot.props.map((p) => `${words(p.id)} (${words(p.placement)}${p.action !== 'none' ? `, ${words(p.action)}` : ''})`),
    ...shot.effects.map((e) => `✨ ${words(e)}`),
    `text: ${words(shot.text)}`,
    `in: ${words(shot.transition)}`,
  ]
  return (
    <div className="rounded-md bg-muted/50 p-2 space-y-1.5">
      {shot.direction && <p className="text-xs"><span className="font-medium">Shot:</span> {shot.direction}</p>}
      <div className="flex flex-wrap gap-1">
        {chips.map((c, k) => <span key={k} className="rounded-full border bg-background px-2 py-0.5 text-[10px] text-muted-foreground">{c}</span>)}
      </div>
      <div className="flex flex-wrap gap-1.5">
        <Select value={shot.location} onValueChange={(v) => onChange({ ...shot, location: v as Location })}>
          <SelectTrigger className="h-7 w-44 text-xs" aria-label="Location"><SelectValue /></SelectTrigger>
          <SelectContent>{(Object.keys(LOCATIONS) as Location[]).map((l) => <SelectItem key={l} value={l}>{words(l)}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={shot.size} onValueChange={(v) => onChange({ ...shot, size: v as Shot['size'] })}>
          <SelectTrigger className="h-7 w-36 text-xs" aria-label="Shot size"><SelectValue /></SelectTrigger>
          <SelectContent>{SHOT_SIZES.map((x) => <SelectItem key={x} value={x}>{words(x)}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={shot.move} onValueChange={(v) => onChange({ ...shot, move: v as Shot['move'] })}>
          <SelectTrigger className="h-7 w-32 text-xs" aria-label="Camera move"><SelectValue /></SelectTrigger>
          <SelectContent>{CAMERA_MOVES.map((x) => <SelectItem key={x} value={x}>{words(x)}</SelectItem>)}</SelectContent>
        </Select>
      </div>
    </div>
  )
}


/** Studio 3D beat: the step on screen, camera, product, the boxed key word and the spec card. */
const SHOW_LABEL: Record<ShowItem['type'], string> = {
  measure: '📏 measure', area: '▭ area', count: '🔢 count', equation: '🧮 equation', highlight: '✨ highlight', add_extra: '➕ extra', cutaway: '✂️ cutaway', teardown: '💥 teardown',
}
/** "2.8 m × 2 m = 5.6 m²" ↔ ["2.8 m", "×", "2 m", "=", "5.6 m²"] */
const parseTerms = (text: string) => text.split(/\s+([×x*+÷/=−-])\s+/).map((x) => x.trim()).filter(Boolean)

/** Studio 3D beat: the step on screen, camera, product, the boxed key word and the spec card. */
function StudioBeatEditor({ steps, unit, props, beat, warnings, onChange }: {
  steps: string[]; unit: 'LAYER' | 'STEP'; props: { id: string; label: string }[]; beat: StudioBeat; warnings: string[]; onChange: (beat: StudioBeat) => void
}) {
  const setShow = (k: number, patch: Partial<ShowItem> | null) => {
    const list = [...(beat.show ?? [])]
    if (patch === null) list.splice(k, 1)
    else list[k] = { ...list[k], ...patch }
    onChange({ ...beat, show: list.length ? list : undefined })
  }
  const options = ['The problem', ...steps.map((p, n) => `${unit === 'LAYER' ? 'Layer' : 'Step'} ${n + 1}: ${p}`), 'Recap + call to action']
  const card: StudioCard = beat.card ?? { label: '', value: '', tone: 'neutral' }
  const setCard = (patch: Partial<StudioCard>) => {
    const next = { ...card, ...patch }
    onChange({ ...beat, card: next.value.trim() ? next : undefined })
  }
  return (
    <div className="rounded-md bg-muted/50 p-2 space-y-1.5">
      <div className="flex flex-wrap gap-1.5">
        <Select value={String(beat.step)} onValueChange={(v) => onChange({ ...beat, step: Number(v) })}>
          <SelectTrigger className="h-7 w-56 text-xs" aria-label="Model step"><SelectValue /></SelectTrigger>
          <SelectContent>{options.map((label, n) => <SelectItem key={n} value={String(n)}>{label}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={beat.size ?? 'auto'} onValueChange={(v) => onChange({ ...beat, size: v === 'auto' ? undefined : (v as StudioBeat['size']) })}>
          <SelectTrigger className="h-7 w-28 text-xs" aria-label="Shot size"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="auto">auto size</SelectItem>{STUDIO_SIZES.map((x) => <SelectItem key={x} value={x}>{x}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={beat.move ?? 'auto'} onValueChange={(v) => onChange({ ...beat, move: v === 'auto' ? undefined : (v as StudioBeat['move']) })}>
          <SelectTrigger className="h-7 w-32 text-xs" aria-label="Camera move"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="auto">auto move</SelectItem>{STUDIO_MOVES.map((x) => <SelectItem key={x} value={x}>{x.replace(/_/g, ' ')}</SelectItem>)}</SelectContent>
        </Select>
        {props.length > 0 && (
          <Select value={beat.prop ?? 'none'} onValueChange={(v) => onChange({ ...beat, prop: v === 'none' ? undefined : v, ...(v === 'none' && beat.focus?.startsWith('prop:') ? { focus: 'model' } : {}) })}>
            <SelectTrigger className="h-7 w-36 text-xs" aria-label="Product on turntable"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="none">no product</SelectItem>{props.map((p) => <SelectItem key={p.id} value={p.id}>{p.label}</SelectItem>)}</SelectContent>
          </Select>
        )}
        <Input className="h-7 w-36 text-xs" placeholder="key word (boxed)" maxLength={30} value={beat.key ?? ''}
          onChange={(e) => onChange({ ...beat, key: e.target.value || undefined })} />
      </div>
      {(beat.cast?.length || beat.effects?.length) ? (
        <div className="flex flex-wrap gap-1">
          {beat.cast?.map((c, k) => <span key={k} className="rounded-full border bg-background px-2 py-0.5 text-[10px] text-muted-foreground">{CAST.find((m) => m.id === c.cast)?.name ?? c.cast}: {c.action.replace(/_/g, ' ')} ({c.side})</span>)}
          {beat.effects?.map((e) => <span key={e} className="rounded-full border bg-background px-2 py-0.5 text-[10px] text-muted-foreground">✨ {e}</span>)}
        </div>
      ) : null}
      <div className="flex flex-wrap gap-1.5">
        <Input className="h-7 w-32 text-xs font-mono" placeholder="CARD LABEL" maxLength={22} value={card.label}
          onChange={(e) => setCard({ label: e.target.value.toUpperCase() })} />
        <Input className="h-7 w-40 text-xs font-mono" placeholder="value (empty = no card)" maxLength={28} value={card.value}
          onChange={(e) => setCard({ value: e.target.value })} />
        <Input className="h-7 w-40 text-xs font-mono" placeholder="small note" maxLength={40} value={card.note ?? ''}
          onChange={(e) => setCard({ note: e.target.value || undefined })} />
        <Select value={card.tone} onValueChange={(v) => setCard({ tone: v as StudioCard['tone'], meter: v === 'neutral' ? undefined : card.meter ?? (v === 'warn' ? 90 : 8) })}>
          <SelectTrigger className="h-7 w-28 text-xs" aria-label="Card colour"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="neutral">neutral</SelectItem>
            <SelectItem value="warn">red (problem)</SelectItem>
            <SelectItem value="ok">green (fixed)</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {!beat.show?.some((it) => it.type === 'teardown') && (beat.show?.length ?? 0) < 3 && (
        <button type="button" className="text-[11px] text-muted-foreground hover:text-foreground"
          onClick={() => onChange({ ...beat, show: [...(beat.show ?? []), { type: 'teardown', label: 'Layers' }] })}>
          + 💥 Teardown (layers fly apart with their names)
        </button>
      )}
      {beat.show?.length ? (
        <div className="space-y-1">
          <p className="text-[10px] font-medium text-muted-foreground">On screen (measured, counted, calculated)</p>
          {beat.show.map((it, k) => (
            <div key={k} className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-900">{SHOW_LABEL[it.type]}{it.part ? ` · ${it.part}` : ''}</span>
              {it.type === 'equation' ? (
                <Input className="h-7 w-72 text-xs font-mono" value={(it.terms ?? []).join(' ')}
                  onChange={(e) => setShow(k, { terms: parseTerms(e.target.value) })}
                  onBlur={() => { const f = fixEquation(it.terms ?? []); if (f.changed) setShow(k, { terms: f.terms }) }} />
              ) : (
                <>
                  {it.type === 'count' && (
                    <Input className="h-7 w-20 text-xs font-mono" placeholder="count" maxLength={12} value={it.value ?? ''} onChange={(e) => setShow(k, { value: e.target.value })} />
                  )}
                  {it.type === 'add_extra' && (
                    <Input className="h-7 w-16 text-xs font-mono" type="number" min={1} max={100} value={it.percent ?? 5} onChange={(e) => setShow(k, { percent: Number(e.target.value) || 5 })} />
                  )}
                  {it.type !== 'highlight' && it.type !== 'cutaway' && (
                    <Input className="h-7 w-32 text-xs font-mono" placeholder="label" maxLength={24} value={it.label ?? ''} onChange={(e) => setShow(k, { label: e.target.value })} />
                  )}
                </>
              )}
              <button type="button" className="text-[11px] text-muted-foreground hover:text-red-600" onClick={() => setShow(k, null)} aria-label="Remove">✕</button>
            </div>
          ))}
        </div>
      ) : null}
      {warnings.map((w, k) => <p key={k} className="text-[11px] text-amber-700">⚠ {w}</p>)}
      {beat.step === steps.length + 1 && <p className="text-[10px] text-muted-foreground">Recap: all parts separate in an exploded view.</p>}
    </div>
  )
}
