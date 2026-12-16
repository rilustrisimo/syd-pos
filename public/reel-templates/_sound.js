/*
 * Soundtrack for the 3D reels: a music bed and sound effects, synthesized in
 * code from the reel itself (no samples, nothing to license). The same audio
 * plays in the in-app preview (Web Audio) and goes into the rendered MP4
 * (reel-renderer/render.mjs asks the page for it as a WAV and mixes it under
 * the narration).
 *
 *   window.REEL_EVENTS   moments the engines push while building ({ t, kind })
 *   window.REEL_SOUND    { buffers(), wavBase64(), play(fromSeconds) → stop }
 *
 * reel.sound = { music: 'auto' | 'upbeat' | 'warm' | 'focus' | 'off', sfx: true | false }
 * Music ducks under the voice (scene by scene), so speech always stays clear.
 * Deterministic: the same reel always gives the same audio.
 */
(function () {
  window.REEL_EVENTS = window.REEL_EVENTS || []
  const SR = 44100

  // ── Deterministic noise ──────────────────────────────────────────────────
  let seed = 1234567
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646 }
  const noise = () => rnd() * 2 - 1
  const midi = (n) => 440 * Math.pow(2, (n - 69) / 12)

  function mix(buf, t0, n, fn, pan = 0, gain = 1) {
    const [L, R] = buf, i0 = Math.round(t0 * SR)
    const gl = gain * Math.min(1, 1 - pan), gr = gain * Math.min(1, 1 + pan)
    for (let k = 0; k < n; k++) {
      const i = i0 + k
      if (i < 0) continue
      if (i >= L.length) break
      const v = fn(k / SR, k)
      L[i] += v * gl; R[i] += v * gr
    }
  }

  // ── Instruments ──────────────────────────────────────────────────────────
  /** Soft pad note: a few harmonics, slow swell and release. */
  function pad(buf, t, dur, note, gain) {
    const f = midi(note), n = Math.round((dur + 0.6) * SR), det = [1, 1.004, 0.996]
    mix(buf, t, n, (s) => {
      const env = Math.min(1, s / 0.5) * (s > dur ? Math.max(0, 1 - (s - dur) / 0.6) : 1)
      let v = 0
      for (const d of det) v += Math.sin(2 * Math.PI * f * d * s) + 0.35 * Math.sin(4 * Math.PI * f * d * s) + 0.12 * Math.sin(6 * Math.PI * f * d * s)
      return v * env * 0.33
    }, 0, gain)
  }
  /** Plucked note (marimba-ish): sine + 2nd/4th harmonic, quick decay. */
  function pluck(buf, t, note, gain, pan, decay = 0.28) {
    const f = midi(note), n = Math.round(decay * 4 * SR)
    mix(buf, t, n, (s) => {
      const env = Math.exp(-s / decay) * Math.min(1, s / 0.004)
      return (Math.sin(2 * Math.PI * f * s) + 0.3 * Math.sin(4 * Math.PI * f * s) * Math.exp(-s / 0.08) + 0.12 * Math.sin(8 * Math.PI * f * s) * Math.exp(-s / 0.04)) * env
    }, pan, gain)
  }
  function bass(buf, t, dur, note, gain) {
    const f = midi(note), n = Math.round((dur + 0.08) * SR)
    mix(buf, t, n, (s) => {
      const env = Math.min(1, s / 0.01) * (s > dur ? Math.max(0, 1 - (s - dur) / 0.08) : Math.exp(-s / (dur * 1.6)))
      const ph = (f * s) % 1
      return (Math.sin(2 * Math.PI * f * s) * 0.8 + (ph < 0.5 ? 4 * ph - 1 : 3 - 4 * ph) * 0.25) * env
    }, 0, gain)
  }
  function kick(buf, t, gain) {
    mix(buf, t, Math.round(0.3 * SR), (s) => {
      const f = 45 + 80 * Math.exp(-s / 0.04)
      return Math.sin(2 * Math.PI * f * s - 0.5) * Math.exp(-s / 0.12)
    }, 0, gain)
  }
  function clap(buf, t, gain) {
    let lp = 0
    mix(buf, t, Math.round(0.18 * SR), (s) => { const x = noise(); const hp = x - lp; lp = lp * 0.7 + x * 0.3; return hp * Math.exp(-s / 0.045) }, 0.1, gain)
  }
  function hat(buf, t, gain, pan) {
    let prev = 0
    mix(buf, t, Math.round(0.05 * SR), (s) => { const x = noise(); const v = x - prev; prev = x; return v * Math.exp(-s / 0.012) }, pan, gain)
  }
  function shaker(buf, t, gain) {
    let prev = 0
    mix(buf, t, Math.round(0.09 * SR), (s) => { const x = noise(); const v = x - prev; prev = x; return v * Math.sin(Math.PI * Math.min(1, s / 0.09)) }, -0.2, gain)
  }

  // ── Music ────────────────────────────────────────────────────────────────
  // Chords as MIDI notes (C major). Problem scenes use the darker progression.
  const BRIGHT = [[60, 64, 67], [55, 59, 62], [57, 60, 64], [53, 57, 60]] // C G Am F
  const DARK = [[57, 60, 64], [53, 57, 60], [50, 53, 57], [52, 56, 59]]   // Am F Dm E
  const MOODS = {
    upbeat: { bpm: 104, drums: true, arp: 8, padGain: 0.05, arpGain: 0.075, bassGain: 0.13 },
    warm: { bpm: 84, drums: false, arp: 4, padGain: 0.06, arpGain: 0.07, bassGain: 0.1, shaker: true },
    focus: { bpm: 92, drums: false, arp: 8, padGain: 0.045, arpGain: 0.05, bassGain: 0.1, pulse: true },
  }
  function moodOf(reel) {
    const m = reel.sound && reel.sound.music
    if (m && m !== 'auto') return m
    if (reel.style === 'studio-3d') return 'focus'
    if (reel.style === 'golden-3d') return 'warm'
    return 'upbeat'
  }
  /** Seconds the voice is speaking (scene by scene), for ducking. */
  function speechSpans(reel) {
    const lead = reel.leadSeconds || 0
    return (reel.scenes || []).filter((s) => (s.spoken || '').trim()).map((s, i) => [Math.max(lead, s.start) + (i === 0 ? 0 : 0.05), Math.max(s.start + 0.3, (s.end ?? s.start + 2) - 0.25)])
  }

  function music(reel, buf, dur) {
    const mood = moodOf(reel)
    if (mood === 'off' || !MOODS[mood]) return
    const M = MOODS[mood], beat = 60 / M.bpm, bar = beat * 4
    const scenes = reel.scenes || []
    const darkAt = (t) => { const sc = scenes.find((s) => t >= s.start && t < (s.end ?? Infinity)); return sc && sc.role === 'problem' }
    const endAt = dur - 2.4
    for (let b = 0, t = 0; t < endAt; b++, t += bar) {
      const dark = darkAt(t + bar / 2)
      const chord = (dark ? DARK : BRIGHT)[b % 4]
      chord.forEach((n) => pad(buf, t, bar, n, M.padGain))
      // Bass: root an octave or two down.
      const root = chord[0] - 24
      if (mood === 'upbeat') for (let k = 0; k < 8; k++) bass(buf, t + k * beat / 2, beat / 2 * 0.8, k % 4 === 3 ? root + 7 : root, M.bassGain * (k % 2 ? 0.7 : 1))
      else for (let k = 0; k < 2; k++) bass(buf, t + k * beat * 2, beat * 1.8, root, M.bassGain)
      // Arpeggio up the chord (plus the octave), panned side to side.
      const steps = M.arp === 8 ? 8 : 4, tones = [...chord.map((n) => n + 12), chord[0] + 24]
      for (let k = 0; k < steps; k++) {
        const nt = M.pulse ? (k % 2 ? chord[2] + 12 : chord[0] + 12) : tones[(k + (b % 2)) % tones.length]
        pluck(buf, t + k * (bar / steps), nt, M.arpGain * (dark ? 0.75 : 1), k % 2 ? 0.35 : -0.35, M.pulse ? 0.16 : 0.3)
      }
      if (M.drums && !dark) {
        for (let k = 0; k < 4; k++) {
          if (k % 2 === 0) kick(buf, t + k * beat, 0.32)
          else clap(buf, t + k * beat, 0.11)
        }
        for (let k = 0; k < 8; k++) hat(buf, t + k * beat / 2 + (k % 2 ? 0.01 : 0), k % 2 ? 0.05 : 0.03, k % 2 ? 0.3 : -0.3)
      } else if (M.drums || M.pulse) kick(buf, t, 0.2)
      if (M.shaker) for (let k = 0; k < 8; k++) shaker(buf, t + k * beat / 2, k % 2 ? 0.04 : 0.025)
    }
    // Ending: the home chord rings out.
    ;[48, 60, 64, 67, 72].forEach((n, k) => pluck(buf, endAt + k * 0.06, n, 0.09, k % 2 ? 0.3 : -0.3, 0.9))
    BRIGHT[0].forEach((n) => pad(buf, endAt, 1.6, n, M.padGain * 1.2))

    // Duck under speech, fade in and out.
    const spans = speechSpans(reel), [L, R] = buf, ramp = 0.18
    for (let i = 0; i < L.length; i++) {
      const t = i / SR
      let speaking = 0
      for (const [a, b] of spans) { if (t > a - ramp && t < b + ramp) { speaking = Math.max(speaking, Math.min(1, (t - (a - ramp)) / ramp, ((b + ramp) - t) / ramp)) } }
      const g = (1 - 0.68 * speaking) * Math.min(1, t / 0.8) * Math.min(1, Math.max(0, (dur - t) / 1.2))
      L[i] *= g; R[i] *= g
    }
  }

  // ── Sound effects ────────────────────────────────────────────────────────
  const SFX = {
    whoosh(buf, t, g = 1) { let lp = 0; mix(buf, t, Math.round(0.42 * SR), (s) => { const k = s / 0.42, c = 0.04 + 0.5 * Math.sin(Math.PI * k); lp += c * (noise() - lp); return lp * Math.sin(Math.PI * k) * 1.6 }, 0, 0.22 * g) },
    thud(buf, t, g = 1) { mix(buf, t, Math.round(0.22 * SR), (s) => Math.sin(2 * Math.PI * (40 + 70 * Math.exp(-s / 0.03)) * s) * Math.exp(-s / 0.07) + noise() * Math.exp(-s / 0.008) * 0.25, 0, 0.42 * g) },
    clack(buf, t, g = 1) { mix(buf, t, Math.round(0.12 * SR), (s) => (Math.sin(2 * Math.PI * 820 * s) * 0.5 + noise() * 0.5) * Math.exp(-s / 0.02) + Math.sin(2 * Math.PI * 120 * s) * Math.exp(-s / 0.05) * 0.6, 0, 0.3 * g) },
    pop(buf, t, g = 1) { mix(buf, t, Math.round(0.09 * SR), (s) => Math.sin(2 * Math.PI * (520 + 900 * s / 0.09) * s) * Math.exp(-s / 0.03), 0, 0.22 * g) },
    tick(buf, t, g = 1) { mix(buf, t, Math.round(0.03 * SR), (s) => Math.sin(2 * Math.PI * 2100 * s) * Math.exp(-s / 0.008), 0, 0.2 * g) },
    ding(buf, t, g = 1) { mix(buf, t, Math.round(1.0 * SR), (s) => (Math.sin(2 * Math.PI * 1318.5 * s) + 0.6 * Math.sin(2 * Math.PI * 1975.5 * s) * Math.exp(-s / 0.15)) * Math.exp(-s / 0.35), 0.15, 0.2 * g) },
    chime(buf, t, g = 1) { [72, 76, 79, 84].forEach((n, k) => pluck(buf, t + k * 0.07, n, 0.16 * g, k % 2 ? 0.3 : -0.3, 0.5)) },
    buzz(buf, t, g = 1) { mix(buf, t, Math.round(0.32 * SR), (s) => { const ph = (110 * s) % 1; return (ph < 0.5 ? 0.6 : -0.6) * Math.min(1, s / 0.01) * Math.max(0, 1 - s / 0.32) }, 0, 0.12 * g) },
    shimmer(buf, t, g = 1) { for (let k = 0; k < 7; k++) { const f = 2400 + rnd() * 2600; mix(buf, t + k * 0.07, Math.round(0.35 * SR), (s) => Math.sin(2 * Math.PI * f * s) * Math.exp(-s / 0.09), k % 2 ? 0.5 : -0.5, 0.06 * g) } },
    stamp(buf, t, g = 1) { SFX.thud(buf, t, 0.9 * g); let lp = 0; mix(buf, t, Math.round(0.1 * SR), (s) => { lp += 0.3 * (noise() - lp); return lp * Math.exp(-s / 0.025) * 2 }, 0, 0.25 * g) },
    coin(buf, t, g = 1) { [2637, 3136].forEach((f, k) => mix(buf, t + k * 0.06, Math.round(0.4 * SR), (s) => Math.sin(2 * Math.PI * f * s) * Math.exp(-s / 0.12), 0.2, 0.12 * g)) },
    crack(buf, t, g = 1) { mix(buf, t, Math.round(0.3 * SR), (s) => noise() * Math.exp(-s / 0.05) + Math.sin(2 * Math.PI * 70 * s) * Math.exp(-s / 0.1) * 0.6, 0, 0.3 * g) },
    boop(buf, t, g = 1) { mix(buf, t, Math.round(0.2 * SR), (s) => Math.sin(2 * Math.PI * (380 + 300 * s / 0.2) * s) * Math.exp(-s / 0.08), 0, 0.18 * g) },
    drip(buf, t, g = 1) { mix(buf, t, Math.round(0.12 * SR), (s) => Math.sin(2 * Math.PI * (1500 - 4000 * s) * s) * Math.exp(-s / 0.03), 0.1, 0.16 * g) },
    thunder(buf, t, g = 1) { let lp = 0; mix(buf, t, Math.round(1.8 * SR), (s) => { lp += 0.02 * (noise() - lp); return lp * 8 * Math.exp(-s / 0.6) * Math.min(1, s / 0.05) }, 0, 0.35 * g) },
    /** Long beds: hiss of smoke, rain, sizzling heat (dur in seconds). */
    hiss(buf, t, g = 1, dur = 2) { let lp = 0; mix(buf, t, Math.round(dur * SR), (s) => { lp += 0.15 * (noise() - lp); return lp * Math.min(1, s / 0.4, (dur - s) / 0.4) }, -0.1, 0.12 * g) },
    rain(buf, t, g = 1, dur = 3) { let lp = 0; mix(buf, t, Math.round(dur * SR), (s) => { lp += 0.35 * (noise() - lp); return (lp + (rnd() < 0.0008 ? 2 : 0)) * Math.min(1, s / 0.6, (dur - s) / 0.6) }, 0, 0.09 * g) },
    sizzle(buf, t, g = 1, dur = 1.5) { let prev = 0; mix(buf, t, Math.round(dur * SR), (s) => { const x = noise(); const v = (x - prev) * (rnd() < 0.3 ? 1 : 0.2); prev = x; return v * Math.min(1, s / 0.2, (dur - s) / 0.3) }, 0.2, 0.08 * g) },
  }

  function effects(reel, buf) {
    if (reel.sound && reel.sound.sfx === false) return
    for (const e of window.REEL_EVENTS) {
      const f = SFX[e.kind]
      if (f && Number.isFinite(e.t)) f(buf, e.t, e.gain ?? 1, e.dur)
    }
  }

  let cache = null
  function buffers() {
    if (cache) return cache
    const reel = window.REEL_DATA || window.REEL || {}
    const dur = Number(reel.durationSeconds) || 10
    const n = Math.ceil(dur * SR)
    const buf = [new Float32Array(n), new Float32Array(n)]
    seed = 1234567
    music(reel, buf, dur)
    seed = 7654321
    effects(reel, buf)
    // Soft limiter: never clips, whatever stacks up.
    for (const ch of buf) for (let i = 0; i < n; i++) { const v = ch[i]; ch[i] = Math.tanh(v * 1.2) / 1.2 }
    cache = buf
    return buf
  }

  /** 16-bit stereo WAV, base64 (for the renderer). */
  function wavBase64() {
    const [L, R] = buffers(), n = L.length
    const bytes = new Uint8Array(44 + n * 4), dv = new DataView(bytes.buffer)
    const str = (o, s) => { for (let i = 0; i < s.length; i++) bytes[o + i] = s.charCodeAt(i) }
    str(0, 'RIFF'); dv.setUint32(4, 36 + n * 4, true); str(8, 'WAVEfmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 2, true)
    dv.setUint32(24, SR, true); dv.setUint32(28, SR * 4, true); dv.setUint16(32, 4, true); dv.setUint16(34, 16, true); str(36, 'data'); dv.setUint32(40, n * 4, true)
    for (let i = 0; i < n; i++) { dv.setInt16(44 + i * 4, Math.max(-1, Math.min(1, L[i])) * 32767, true); dv.setInt16(46 + i * 4, Math.max(-1, Math.min(1, R[i])) * 32767, true) }
    let s = ''
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000))
    return btoa(s)
  }

  /** Preview: plays the soundtrack from `from` seconds; returns stop(). */
  function play(from = 0) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext
      if (!AC) return () => {}
      const ctx = new AC(), [L, R] = buffers()
      const b = ctx.createBuffer(2, L.length, SR); b.copyToChannel(L, 0); b.copyToChannel(R, 1)
      const src = ctx.createBufferSource(); src.buffer = b
      // The narration plays at full volume in the preview: keep the soundtrack a touch lower to match the render's mix.
      const gain = ctx.createGain(); gain.gain.value = 0.8
      src.connect(gain).connect(ctx.destination)
      if (ctx.state === 'suspended') ctx.resume().catch(() => {})
      src.start(0, Math.max(0, from))
      return () => { try { src.stop() } catch { /* already stopped */ } ctx.close().catch(() => {}) }
    } catch (e) {
      console.warn('soundtrack preview failed', e)
      return () => {}
    }
  }

  window.REEL_SOUND = { buffers, wavBase64, play, SFX: Object.keys(SFX) }
})()
