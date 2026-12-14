'use client'

// Script & voice for an animated reel: the AI writes a 45–75 s script with
// a narrator and short cast lines ("Kuya Ben: …") in two line-aligned copies:
// the VOICE script (sound-it-out spelling + [emotion]/[pause] tags, what the
// AI voice reads) and the ON-SCREEN text (correct spelling, what viewers
// see). Staff edit both, then the narration is made — cast lines in a
// second voice, captions timed line by line.

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { ChevronDown, ChevronUp, Ear, Loader2, Mic, Sparkles } from 'lucide-react'
import type { ContentSuggestion } from '@/hooks/useContentSuggestions'
import { checkNarration, useGenerateVoiceScript, useSaveVoiceScript, useSynthesizeVoice, useTestVoice, useVoiceUsage } from '@/hooks/useContentSuggestions'
import { Input } from '@/components/ui/input'
import { requestsNeeded, TTS_FINAL_MODELS, TTS_PREVIEW_MODELS, type TtsModelUsage } from '@/lib/marketing/tts-quota'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { VoiceSelect } from '@/components/marketing/voice-select'
import { NarrationLanguageSelect } from '@/components/marketing/narration-language-select'
import { defaultVoiceFor, getNarrationVoice } from '@/lib/marketing/voices'
import { parseNarrationLanguage, type NarrationLanguage } from '@/lib/marketing/narration-language'
import { parseScriptLines } from '@/lib/marketing/reel-script'
import { DELIVERY_TAGS, captionText, stripDeliveryTags } from '@/lib/marketing/voice-direction'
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
  const [captions, setCaptions] = useState(suggestion.caption_script ?? '')
  // Follow the saved scripts when they change on the server (e.g. after "Write reel script").
  const [saved, setSaved] = useState(suggestion.voice_script)
  if (saved !== suggestion.voice_script) { setSaved(suggestion.voice_script); setScript(suggestion.voice_script ?? '') }
  const [savedCaptions, setSavedCaptions] = useState(suggestion.caption_script)
  if (savedCaptions !== suggestion.caption_script) { setSavedCaptions(suggestion.caption_script); setCaptions(suggestion.caption_script ?? '') }
  const testVoice = useTestVoice()
  const usage = useVoiceUsage(open)
  const [testText, setTestText] = useState('')
  const [testUrl, setTestUrl] = useState<string | null>(null)
  useEffect(() => () => { if (testUrl) URL.revokeObjectURL(testUrl) }, [testUrl])
  const [taking, setTaking] = useState<'preview' | 'final' | null>(null)
  const busy = generate.isPending || save.isPending || synthesize.isPending
  const expressive = getNarrationVoice(voice).kind === 'gemini'

  const lines = parseScriptLines(script)
  const captionLines = parseScriptLines(captions)
  const spoken = lines.map((l) => stripDeliveryTags(l.text))
  const words = spoken.reduce((a, t) => a + t.split(/\s+/).filter(Boolean).length, 0)
  const seconds = Math.round(words / 2.6)
  const castLines = lines.filter((l) => l.speaker).length
  const chars = spoken.reduce((a, t) => a + t.length, 0)
  const aligned = !captions.trim() || captionLines.length === lines.length
  const needed = requestsNeeded(lines.map((l) => l.speaker))
  const speakerMismatch = aligned && captions.trim() ? captionLines.findIndex((l, i) => l.speaker !== lines[i]?.speaker) : -1
  // Captions from the voice script with tags removed (a starting point when writing your own).
  const copyFromVoice = () => setCaptions(script.split(/\n+/).map((l) => captionText(l)).filter(Boolean).join('\n'))

  const write = () => generate.mutate({ id: suggestion.id, language, mode: 'animated', format }, {
    onSuccess: (text) => { setScript(text); toast.success('Reel script written — edit anything, then make the narration') },
    onError: (e) => toast.error(e.message),
  })
  // take 'preview': rough draft with the lite voice (own allowance) — pacing and timing only;
  // 'final': the main expressive voice. Tricky words are checked with "Hear it" (main voice).
  const narrate = async (take: 'preview' | 'final') => {
    setTaking(take)
    try {
      if (script !== (suggestion.voice_script ?? '') || captions !== (suggestion.caption_script ?? '')) {
        await save.mutateAsync({ id: suggestion.id, voice_script: script, caption_script: captions.trim() ? captions : null })
      }
      const r = await synthesize.mutateAsync({ id: suggestion.id, voice, take })
      if (r.notice) toast.warning(r.notice)
      else if (take === 'preview') toast.success('Rough draft ready — check pacing and pauses. Pronunciation may differ in the final voice.')
      else toast.success('Narration ready — listen to it, then make the storyboard')
      // The voice now and then reads a [tag] aloud: listen for it (free text model, no voice requests).
      checkNarration(suggestion.id).then((c) => {
        if (!c.spoken.length) return
        const where = c.spoken.map((x) => `line ${x.line} (“${x.heard}”)`).join(', ')
        toast.warning(`The voice said a tag out loud: ${where}. Make the narration again, or remove that tag from the voice script first.`, { duration: 20000 })
      })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to make the narration')
    } finally {
      setTaking(null)
    }
  }
  const hear = () => testVoice.mutate({ text: testText, voice }, {
    onSuccess: (url) => setTestUrl(url),
    onError: (e) => toast.error(e.message),
  })
  const isPreviewTake = /-preview-/.test(suggestion.voice_media?.original_filename ?? '')
  const pick = (models: string[]) => usage.data?.models.find((m) => models.includes(m.model))
  const left = (u?: TtsModelUsage) => (u && u.limit != null ? Math.max(0, u.limit - u.used) : null)
  const previewU = pick(TTS_PREVIEW_MODELS)
  const finalU = pick(TTS_FINAL_MODELS)
  const resets = usage.data ? new Date(usage.data.resetsAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : ''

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
            One line per spoken line, the same lines in both boxes. The narrator&apos;s lines are plain; a cast member&apos;s start with their name, e.g. <code>Kuya Ben: Na naman?</code> — they get their own voice and a speech bubble.
            Cast: {CAST.map((c) => c.name).join(', ')}.
          </p>
          <div className="grid gap-3 lg:grid-cols-2">
            <div className="space-y-1">
              <p className="text-xs font-medium">🔊 Voice script — what the AI voice reads</p>
              <Textarea value={script} onChange={(e) => setScript(e.target.value)} rows={14} className="text-sm font-mono" disabled={busy}
                placeholder="Click “Write reel script” for a 45–75 second story, or write your own." />
              <p className="text-[11px] text-muted-foreground leading-snug">
                Spell words the way they sound (<code>Es-Way-Dee</code>, <code>alas-sais</code>, <code>forty kilos</code>). Start each line with a tone in brackets and add pauses:{' '}
                {DELIVERY_TAGS.map((t) => `[${t}]`).join(' ')}. Tags are acted, not read aloud, and never shown on screen.
              </p>
            </div>
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium">💬 On-screen text — what viewers see</p>
                <button type="button" className="text-[11px] text-blue-700 hover:underline disabled:opacity-50" onClick={copyFromVoice} disabled={busy || !script.trim()}>
                  Copy from voice script
                </button>
              </div>
              <Textarea value={captions} onChange={(e) => setCaptions(e.target.value)} rows={14} className="text-sm font-mono" disabled={busy}
                placeholder="Correct spelling for captions (SYD, sydconstruct.com, 40kg). Leave empty to show the voice script without its tags." />
              <p className={`text-[11px] leading-snug ${aligned && speakerMismatch < 0 ? 'text-muted-foreground' : 'text-amber-700'}`}>
                {!aligned
                  ? `Line count differs (${captionLines.length} vs ${lines.length} voice lines) — captions will follow the voice script until they match.`
                  : speakerMismatch >= 0
                  ? `Line ${speakerMismatch + 1} has a different speaker than the voice script.`
                  : 'Line N here is shown while line N of the voice script is spoken.'}
              </p>
            </div>
          </div>
          <p className={`text-xs ${chars > 2000 ? 'text-destructive' : 'text-muted-foreground'}`}>
            {lines.length} lines · {castLines} cast lines · about {seconds}s · {chars}/2000 characters spoken
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <NarrationLanguageSelect value={language} onChange={(l) => { setLanguage(l); setVoice(defaultVoiceFor(l)) }} disabled={busy} />
            <Button variant="outline" size="sm" onClick={write} disabled={busy}>
              {generate.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Sparkles className="mr-1.5 h-4 w-4" />}
              {script.trim() ? 'Rewrite reel script' : 'Write reel script'}
            </Button>
            <VoiceSelect value={voice} onChange={setVoice} disabled={busy} />
            {expressive && (
              <Button variant="outline" size="sm" onClick={() => narrate('preview')} disabled={busy || !script.trim() || chars > 2000}
                title="Lite voice with its own daily allowance — for pacing and timing only; it pronounces some words differently">
                {taking === 'preview' ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Ear className="mr-1.5 h-4 w-4" />}
                Rough draft
              </Button>
            )}
            <Button size="sm" onClick={() => narrate('final')} disabled={busy || !script.trim() || chars > 2000}>
              {taking === 'final' ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Mic className="mr-1.5 h-4 w-4" />}
              {expressive ? 'Make final narration' : hasNarration ? 'Remake narration' : 'Make narration'}
            </Button>
          </div>
          {expressive && (
            <div className="space-y-2 rounded-md border bg-background p-2">
              <p className="text-[11px] text-muted-foreground">
                Expressive voice requests today
                {' · '}<span className={previewU?.exhausted ? 'text-destructive' : ''}>Draft: {previewU?.used ?? 0}{previewU?.limit != null ? ` of ${previewU.limit}` : ''} used</span>
                {' · '}<span className={finalU?.exhausted ? 'text-destructive' : ''}>Final: {finalU?.used ?? 0}{finalU?.limit != null ? ` of ${finalU.limit}` : ''} used</span>
                {resets && <> · resets {resets}</>}
                {' · '}this script needs {needed} per narration.
                {(previewU?.limit == null || finalU?.limit == null) && ' (A limit shows once Google has refused a request — Google doesn’t publish free limits.)'}
                {left(finalU) != null && left(finalU)! < needed && <span className="text-amber-700"> Not enough final requests left today — make the final narration after the reset.</span>}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Input value={testText} onChange={(e) => setTestText(e.target.value)} maxLength={300} className="h-8 flex-1 min-w-48 text-xs"
                  placeholder="Test tricky words: Es-Way-Dee, Jee-Ay sheet, Talakag, alas-sais" disabled={testVoice.isPending}
                  onKeyDown={(e) => { if (e.key === 'Enter' && testText.trim()) hear() }} />
                <Button variant="outline" size="sm" onClick={hear} disabled={testVoice.isPending || !testText.trim()}>
                  {testVoice.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Ear className="mr-1.5 h-4 w-4" />}
                  Hear it
                </Button>
              </div>
              {testUrl && <audio key={testUrl} src={testUrl} controls autoPlay className="w-full h-9" />}
              <p className="text-[11px] text-muted-foreground">Checks pronunciation with the final voice (1 final request). Test only the tricky words, then make the final narration once. Nothing is saved.</p>
            </div>
          )}
          {hasNarration && suggestion.voice_media?.storage_key && (
            <div className="space-y-1 rounded-md border bg-background p-2">
              <p className="text-xs font-medium">Listen to the narration
                {isPreviewTake
                  ? <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">Rough draft — pacing only; make the final narration</span>
                  : <span className="ml-2 rounded bg-green-100 px-1.5 py-0.5 text-[10px] font-medium text-green-800">Final take</span>}
              </p>
              {/* key: reload the player when a new narration is made */}
              <audio key={suggestion.voice_media.storage_key} src={getContentMediaUrl(suggestion.voice_media.storage_key)} controls preload="none" className="w-full h-9" />
              <p className="text-[11px] text-muted-foreground">
                Word said wrong? Spell it the way it sounds in the voice script (e.g. &ldquo;Jee-Ay sheet&rdquo;). Too flat? Change the [tone] tags or add a [pause]. Then remake the narration — the on-screen text keeps its correct spelling.
              </p>
            </div>
          )}
          {hasNarration && <p className="text-xs text-amber-700">Remaking the narration changes the timing — make the storyboard again afterwards.</p>}
        </div>
      )}
    </div>
  )
}
