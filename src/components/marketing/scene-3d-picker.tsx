'use client'

import { useEffect, useRef, useState } from 'react'
import { Camera, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { getContentMediaUrl, useCreateContentMedia } from '@/hooks/useContentMedia'
import { uploadMediaFile } from '@/lib/marketing/upload'
import { CAST, type CastId } from '@/lib/marketing/cast'
import { PROP_IDS, type PropId } from '@/lib/marketing/reel-styles'
import { ACTIONS, EFFECTS, LOCATIONS, SHOT_SIZES, TIMES, WEATHER, type Location } from '@/lib/marketing/shot-list'
import { STUDIO_KITS, STUDIO_KIT_IDS, type StudioKitId } from '@/lib/marketing/studio-kits'
import { STILL_CANVAS, STILL_SECONDS, stillReelData, studioSteps, type CastStillOptions, type StillLook, type StillOptions } from '@/lib/marketing/still-3d'
import { DESIGN_SIZE, type DesignImage } from '@/lib/marketing/post-design'

const toBase64 = (s: string) => btoa(unescape(encodeURIComponent(s)))
const words = (s: string) => s.replace(/_/g, ' ')
const LOOKS: { id: StillLook; label: string }[] = [
  { id: 'toon-3d', label: 'Toon 3D' },
  { id: 'clay-3d', label: 'Clay 3D' },
  { id: 'golden-3d', label: 'Golden hour 3D' },
  { id: 'diorama-3d', label: 'Diorama 3D' },
]
const MOODS = ['happy', 'worried', 'surprised', 'thinking', 'neutral'] as const
type Person = CastStillOptions['cast'][number]
/** Where the 4:5 post photo is cut from the 9:16 reel frame (its middle). */
const CROP_Y = Math.round((STILL_CANVAS.height - DESIGN_SIZE.height) / 2)

type EngineWindow = Window & { seek?: (t: number) => void }

function Pick<T extends string>({ value, onChange, options, label, className = 'w-40' }: {
  value: T
  onChange: (v: T) => void
  options: readonly T[] | { value: T; label: string }[]
  label: string
  className?: string
}) {
  const items = (options as readonly (T | { value: T; label: string })[]).map((o) => (typeof o === 'string' ? { value: o, label: words(o) } : o))
  return (
    <label className="flex flex-col gap-0.5 text-[11px] text-slate-500">
      {label}
      <Select value={value} onValueChange={(v) => onChange(v as T)}>
        <SelectTrigger className={`h-8 text-xs capitalize ${className}`}><SelectValue /></SelectTrigger>
        <SelectContent className="max-h-72">
          {items.map((o) => <SelectItem key={o.value} value={o.value} className="capitalize">{o.label}</SelectItem>)}
        </SelectContent>
      </Select>
    </label>
  )
}

/**
 * "3D scene" tab of the designer's photo picker: set up a cast scene or a
 * Studio 3D model, see it live, and use the frame as the slide's photo
 * (uploaded to the media library like any other photo).
 */
export function Scene3DPicker({ onPick }: { onPick: (img: DesignImage) => void }) {
  const [kind, setKind] = useState<'cast' | 'studio'>('cast')
  const [look, setLook] = useState<StillLook>('toon-3d')
  const [location, setLocation] = useState<Location>('store_front')
  const [time, setTime] = useState<CastStillOptions['time']>('morning')
  const [weather, setWeather] = useState<CastStillOptions['weather']>('clear')
  const [size, setSize] = useState<CastStillOptions['size']>('medium')
  const [people, setPeople] = useState<(Person | null)[]>([{ cast: 'lyn', action: 'thumbs_up', mood: 'happy' }, null])
  const [prop, setProp] = useState<PropId | 'none'>('none')
  const [effect, setEffect] = useState<CastStillOptions['effect'] | 'none'>('none')
  const [kit, setKit] = useState<StudioKitId>('roof')
  const [step, setStep] = useState(STUDIO_KITS.roof.parts.length)
  const [moment, setMoment] = useState(3.2)
  const [ready, setReady] = useState(false)
  const [saving, setSaving] = useState(false)
  const frameRef = useRef<HTMLIFrameElement>(null)
  const createMedia = useCreateContentMedia()

  const options: StillOptions = kind === 'studio'
    ? { kind, kit, step }
    : { kind, look, location, time, weather, size, cast: people.filter((p): p is Person => !!p), prop: prop === 'none' ? null : prop, effect: effect === 'none' ? null : effect }
  const { style, data } = stillReelData(options)
  const src = `/reel-templates/${style}.html?data=${encodeURIComponent(toBase64(JSON.stringify(data)))}`
  // Rebuilding the preview on every change is heavy (three.js); wait for a pause.
  const [shownSrc, setShownSrc] = useState(src)
  useEffect(() => { const t = setTimeout(() => setShownSrc(src), 400); return () => clearTimeout(t) }, [src])

  // Wait for the engine, then hold the chosen moment.
  useEffect(() => {
    setReady(false)
    let stop = false
    const poll = () => {
      if (stop) return
      const doc = frameRef.current?.contentDocument
      const win = frameRef.current?.contentWindow as EngineWindow | null
      if (doc?.documentElement.dataset.ready === '1' && win?.seek) { win.seek(moment); setReady(true); return }
      setTimeout(poll, 150)
    }
    poll()
    return () => { stop = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shownSrc])
  useEffect(() => { if (ready) (frameRef.current?.contentWindow as EngineWindow | null)?.seek?.(moment) }, [moment, ready])

  async function captureShot() {
    const frame = frameRef.current
    const win = frame?.contentWindow as EngineWindow | null
    const gl = frame?.contentDocument?.getElementById('gl') as HTMLCanvasElement | null
    if (!win?.seek || !gl) return
    setSaving(true)
    try {
      win.seek(moment)
      const out = document.createElement('canvas')
      out.width = DESIGN_SIZE.width
      out.height = DESIGN_SIZE.height
      out.getContext('2d')!.drawImage(gl, 0, CROP_Y, DESIGN_SIZE.width, DESIGN_SIZE.height, 0, 0, DESIGN_SIZE.width, DESIGN_SIZE.height)
      const blob = await new Promise<Blob | null>((r) => out.toBlob(r, 'image/jpeg', 0.92))
      if (!blob) throw new Error('Could not capture the 3D frame')
      const name = kind === 'studio' ? `3d-studio-${kit}-step${step}` : `3d-${look}-${location}`
      const fields = await uploadMediaFile(blob, `${name}-${Date.now()}.jpg`, 'image/jpeg')
      await createMedia.mutateAsync(fields)
      const url = getContentMediaUrl(fields.storage_key)
      onPick({ url, thumb: url, source: 'library', credit: null })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save the 3D shot')
    } finally {
      setSaving(false)
    }
  }

  const setPerson = (i: number, patch: Partial<Person> | null) => setPeople((ps) => ps.map((p, j) => {
    if (j !== i) return p
    if (patch === null) return null
    return { ...(p ?? { cast: 'ben' as CastId, action: 'stand', mood: 'happy' }), ...patch }
  }))
  const W = 260
  const scale = W / STILL_CANVAS.width

  return (
    <div className="grid gap-4 sm:grid-cols-[260px_1fr]">
      <div className="space-y-2">
        <div className="relative overflow-hidden rounded-md bg-slate-900" style={{ width: W, height: DESIGN_SIZE.height * scale }}>
          <iframe
            ref={frameRef}
            key={shownSrc}
            src={shownSrc}
            title="3D scene"
            className="absolute left-0 border-0 origin-top-left pointer-events-none"
            style={{ width: STILL_CANVAS.width, height: STILL_CANVAS.height, top: -CROP_Y * scale, transform: `scale(${scale})` }}
          />
          {!ready && <div className="absolute inset-0 flex items-center justify-center text-xs text-white/70"><Loader2 className="w-4 h-4 animate-spin mr-1" /> Building the scene…</div>}
        </div>
        <label className="flex items-center gap-2 text-[11px] text-slate-500">
          Moment
          <input type="range" min={0.3} max={STILL_SECONDS - 0.1} step={0.1} value={moment} onChange={(e) => setMoment(Number(e.target.value))} className="flex-1 accent-blue-600" />
        </label>
        <Button className="w-full gap-1.5" onClick={captureShot} disabled={!ready || saving}>
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />} Use this shot
        </Button>
      </div>

      <div className="space-y-3">
        <div className="flex gap-2">
          <Button size="sm" variant={kind === 'cast' ? 'default' : 'outline'} className="h-7 text-xs" onClick={() => setKind('cast')}>Cast scene</Button>
          <Button size="sm" variant={kind === 'studio' ? 'default' : 'outline'} className="h-7 text-xs" onClick={() => setKind('studio')}>Studio 3D model</Button>
        </div>
        {kind === 'cast' ? (
          <>
            <div className="flex flex-wrap gap-2">
              <Pick label="Look" value={look} onChange={setLook} options={LOOKS.map((l) => ({ value: l.id, label: l.label }))} className="w-36" />
              <Pick label="Place" value={location} onChange={setLocation} options={Object.keys(LOCATIONS) as Location[]} />
              <Pick label="Time" value={time} onChange={setTime} options={TIMES} className="w-28" />
              <Pick label="Weather" value={weather} onChange={setWeather} options={WEATHER} className="w-28" />
              <Pick label="Camera" value={size} onChange={setSize} options={SHOT_SIZES} className="w-36" />
            </div>
            {[0, 1].map((i) => {
              const p = people[i]
              return (
                <div key={i} className="flex flex-wrap gap-2 items-end">
                  <Pick label={i === 0 ? 'Person' : 'Second person'} value={p?.cast ?? 'none'}
                    onChange={(v) => setPerson(i, v === 'none' ? null : { cast: v as CastId })}
                    options={[{ value: 'none', label: 'Nobody' }, ...CAST.map((c) => ({ value: c.id, label: c.name }))]} className="w-36" />
                  {p && <Pick label="Doing" value={p.action} onChange={(v) => setPerson(i, { action: v })} options={ACTIONS} className="w-32" />}
                  {p && <Pick label="Mood" value={p.mood} onChange={(v) => setPerson(i, { mood: v })} options={MOODS} className="w-28" />}
                </div>
              )
            })}
            <div className="flex flex-wrap gap-2">
              <Pick label="Object" value={prop} onChange={setProp} options={['none', ...PROP_IDS] as (PropId | 'none')[]} />
              <Pick label="Effect" value={effect ?? 'none'} onChange={(v) => setEffect(v)} options={['none', ...EFFECTS] as (typeof EFFECTS[number] | 'none')[]} />
            </div>
          </>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Pick label="Model" value={kit} onChange={(k) => { setKit(k); setStep(STUDIO_KITS[k].parts.length) }}
              options={STUDIO_KIT_IDS.map((k) => ({ value: k, label: STUDIO_KITS[k].label }))} className="w-56" />
            <Pick label="Show" value={String(step)} onChange={(v) => setStep(Number(v))}
              options={studioSteps(kit).map((s) => ({ value: String(s.step), label: s.label }))} className="w-72" />
          </div>
        )}
        <p className="text-[11px] text-slate-500">
          Your own 3D cast and models — the same characters as your reels, so posts and reels match. Drag “Moment” to pick the frame; the post’s text is added by the designer.
        </p>
      </div>
    </div>
  )
}
