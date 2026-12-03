'use client'

// Script & voice for an animated reel: the AI writes a 45–75 s script with
// a narrator and short cast lines ("Kuya Ben: …"), staff edit it, then the
// narration is made — cast lines in a second voice.

import { useState } from 'react'
import { toast } from 'sonner'
import { ChevronDown, ChevronUp, Loader2, Mic, Sparkles } from 'lucide-react'
import type { ContentSuggestion } from '@/hooks/useContentSuggestions'
import { useGenerateVoiceScript, useSaveVoiceScript, useSynthesizeVoice } from '@/hooks/useContentSuggestions'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { VoiceSelect } from '@/components/marketing/voice-select'
import { NarrationLanguageSelect } from '@/components/marketing/narration-language-select'
import { defaultVoiceFor } from '@/lib/marketing/voices'
import { parseNarrationLanguage, type NarrationLanguage } from '@/lib/marketing/narration-language'
import { parseScriptLines } from '@/lib/marketing/reel-script'
import { CAST } from '@/lib/marketing/cast'
import { getContentMediaUrl } from '@/hooks/useContentMedia'
import type { ReelFormat } from '@/hooks/useReelRenders'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

export function AnimatedReelScript({ suggestion, hasNarration, format, onFormatChange }: {
  suggestion: ContentSuggestion; hasNarration: boolean; format: ReelFormat; onFormatChange: (f: ReelFormat) => void
}) {
  const generate = useGenerateVoiceScript()
  const save = useSaveVoiceScript()
  const synthesize = useSynthesizeVoice()
  const [open, setOpen] = useState(!hasNarration)
  const [language, setLanguage] = useState<NarrationLanguage>(parseNarrationLanguage(suggestion.language))
  const [voice, setVoice] = useState(() => defaultVoiceFor(suggestion.language as 'english' | 'taglish' | null))
  const [script, setScript] = useState(suggestion.voice_script ?? '')
  // Follow the saved script when it changes on the server (e.g. after "Write reel script").
  const [saved, setSaved] = useState(suggestion.voice_script)
  if (saved !== suggestion.voice_script) { setSaved(suggestion.voice_script); setScript(suggestion.voice_script ?? '') }
  const busy = generate.isPending || save.isPending || synthesize.isPending

  const lines = parseScriptLines(script)
  const words = lines.reduce((a, l) => a + l.text.split(/\s+/).filter(Boolean).length, 0)
  const seconds = Math.round(words / 2.6)
  const castLines = lines.filter((l) => l.speaker).length
  const chars = lines.reduce((a, l) => a + l.text.length, 0)

  const write = () => generate.mutate({ id: suggestion.id, language, mode: 'animated', format }, {
    onSuccess: (text) => { setScript(text); toast.success('Reel script written — edit anything, then make the narration') },
    onError: (e) => toast.error(e.message),
  })
  const narrate = async () => {
    try {
      if (script !== (suggestion.voice_script ?? '')) await save.mutateAsync({ id: suggestion.id, voice_script: script })
      await synthesize.mutateAsync({ id: suggestion.id, voice })
      toast.success('Narration ready — now make the storyboard')
      setOpen(false)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to make the narration')
    }
  }

  return (
    <div className="rounded-lg border bg-slate-50/60">
      <button type="button" className="flex w-full items-center justify-between px-3 py-2 text-left" onClick={() => setOpen((v) => !v)}>
        <span className="font-semibold text-sm flex items-center gap-2"><Mic className="h-4 w-4" /> Script &amp; voice
          {hasNarration && <span className="text-xs font-normal text-green-700">narration ready</span>}
        </span>
        {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
      </button>
      {open && (
        <div className="space-y-2 px-3 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <Select value={format} onValueChange={(v) => onFormatChange(v as ReelFormat)} disabled={busy}>
              <SelectTrigger className="h-8 w-72 text-xs" aria-label="Reel format"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="story">Story — cast in a 3D world (45–75 s)</SelectItem>
                <SelectItem value="studio">Studio 3D explainer — &ldquo;the 5 layers of…&rdquo; (40–60 s)</SelectItem>
              </SelectContent>
            </Select>
            {format === 'studio' && <span className="text-xs text-muted-foreground">Narrator only; a realistic model builds up layer by layer.</span>}
          </div>
          <p className="text-xs text-muted-foreground">
            One line per spoken line. The narrator&apos;s lines are plain; a cast member&apos;s start with their name, e.g. <code>Kuya Ben: Na naman?</code> — they get their own voice and a speech bubble.
            Cast: {CAST.map((c) => c.name).join(', ')}.
          </p>
          <Textarea value={script} onChange={(e) => setScript(e.target.value)} rows={12} className="text-sm font-mono" disabled={busy}
            placeholder="Click “Write reel script” for a 45–75 second story, or write your own." />
          <p className={`text-xs ${chars > 2000 ? 'text-destructive' : 'text-muted-foreground'}`}>
            {lines.length} lines · {castLines} cast lines · about {seconds}s · {chars}/2000 characters
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <NarrationLanguageSelect value={language} onChange={(l) => { setLanguage(l); setVoice(defaultVoiceFor(l)) }} disabled={busy} />
            <Button variant="outline" size="sm" onClick={write} disabled={busy}>
              {generate.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Sparkles className="mr-1.5 h-4 w-4" />}
              {script.trim() ? 'Rewrite reel script' : 'Write reel script'}
            </Button>
            <VoiceSelect value={voice} onChange={setVoice} disabled={busy} />
            <Button size="sm" onClick={narrate} disabled={busy || !script.trim() || chars > 2000}>
              {synthesize.isPending || save.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Mic className="mr-1.5 h-4 w-4" />}
              {hasNarration ? 'Remake narration' : 'Make narration'}
            </Button>
          </div>
          {hasNarration && suggestion.voice_media?.storage_key && (
            <div className="space-y-1 rounded-md border bg-background p-2">
              <p className="text-xs font-medium">Listen to the narration</p>
              {/* key: reload the player when a new narration is made */}
              <audio key={suggestion.voice_media.storage_key} src={getContentMediaUrl(suggestion.voice_media.storage_key)} controls preload="none" className="w-full h-9" />
              <p className="text-[11px] text-muted-foreground">
                Word said wrong? Spell it the way it sounds in the script (e.g. &ldquo;dyi-ay sheet&rdquo;) and remake the narration. The on-screen text keeps the correct spelling — set it per scene in the storyboard.
              </p>
            </div>
          )}
          {hasNarration && <p className="text-xs text-amber-700">Remaking the narration changes the timing — make the storyboard again afterwards.</p>}
        </div>
      )}
    </div>
  )
}
