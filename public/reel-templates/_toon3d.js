/*
 * Shared engine for the 3D reel styles (toon-3d, clay-3d, golden-3d).
 * Each style's HTML sets window.SKIN (look: palette, lighting, outlines,
 * fonts) and loads three.js, then this file.
 *
 * Same contract as _runtime.js: reads window.REEL (or ?data=), exposes
 * window.seek(t) and window.play(audio), and sets <html data-ready="1"> once
 * the first frame is drawn. Every frame is a pure function of t (no
 * Math.random, no clocks), so renders are repeatable.
 *
 * Each scene is a SHOT (src/lib/marketing/shot-list.ts — keep the
 * vocabulary in sync): a location lit by time of day and weather; up to 3
 * cast members with positions and actions (jointed limbs, talking mouths);
 * up to 5 objects placed on the ground, in hands, on a pedestal, on the roof,
 * falling…, with actions and name tags; effects; a camera size and move; a
 * text treatment (subtitles timed to the voice, speech bubbles, lower
 * thirds, counters, myth/fact, quote and title cards); and a transition.
 * Scenes without a shot (older storyboards) get one built from their role,
 * character and props.
 */
function toon3dStart() {
  const W = 1080, H = 1920
  const params = new URLSearchParams(location.search)
  const SKIN = Object.assign({
    outline: true, outlineTh: 1, ink: 0x18181b,
    ramp: [90, 170, 255],
    tint: 0, // 0..1 mix toward white (pastel looks)
    skyTint: 0, skyTintColor: '#ffffff',
    timeMap: {}, // e.g. golden: { noon: 'sunset', afternoon: 'sunset' }
    grass: 0x7fb24a, path: 0xb8ae9c,
    ambient: [0xffffff, 0.62], sun: [0xffffff, 0.72], fog: null, fill: null,
    font: 'Baloo 2', letterbox: false,
  }, window.SKIN || {})

  // ── Data ────────────────────────────────────────────────────────────────
  const SAMPLE = {
    durationSeconds: 24, leadSeconds: 0.4,
    scenes: [
      { role: 'hook', start: 0, end: 3.4, spoken: 'Alas-sais ng umaga. Umuulan na naman sa Talakag.', headline: 'Umuulan na naman',
        shot: { location: 'house_front', time: 'morning', weather: 'rain', size: 'wide', move: 'push_in', cast: [{ cast: 'ben', action: 'look_up', mood: 'worried', position: 'center' }], props: [{ id: 'water_drop', placement: 'falling', action: 'none', highlight: 'warn', label: 'Tulo' }], effects: ['rain'], text: 'title_card', transition: 'cut', direction: 'Wide on the house in the rain; Ben looks up at the leak.' } },
      { role: 'problem', start: 3.4, end: 6.6, spoken: 'Na naman? Kakatapal ko lang nito kahapon!', speaker: 'ben', headline: 'Na naman?',
        shot: { location: 'house_front', time: 'morning', weather: 'rain', size: 'close_up', move: 'handheld', cast: [{ cast: 'ben', action: 'talk', mood: 'worried', position: 'center' }], props: [], effects: ['anger'], text: 'speech_bubble', transition: 'whip_left', direction: 'Close on Ben, annoyed.' } },
      { role: 'problem', start: 6.6, end: 10, spoken: 'Plastic at lumang yero lang kasi ang tapal niya.', headline: 'Plastic lang',
        shot: { location: 'roof_top', time: 'morning', weather: 'rain', size: 'high_angle', move: 'orbit_left', cast: [{ cast: 'ben', action: 'facepalm', mood: 'worried', position: 'left' }], props: [{ id: 'rust', placement: 'ground', action: 'shake', highlight: 'warn', label: 'Lumang yero' }], effects: ['drip', 'x_mark'], text: 'karaoke', transition: 'cut', direction: 'Up on the roof: the rusty patch, Ben facepalms.' } },
      { role: 'solution', start: 10, end: 14, spoken: 'Kaya pumunta siya sa SYD. Si Boss J ang may sagot.', headline: 'Sa SYD',
        shot: { location: 'store_front', time: 'noon', weather: 'clear', size: 'wide', move: 'crane_down', cast: [{ cast: 'ben', action: 'walk_in', position: 'left' }, { cast: 'lyn', action: 'wave', mood: 'happy', position: 'right' }], props: [], effects: [], text: 'lower_third', textDetail: 'Boss J · SYD Construction', transition: 'fade_black', direction: 'Ben walks up to the store; Boss J waves.' } },
      { role: 'solution', start: 14, end: 17.4, spoken: 'Pre-painted G.I. sheet, gauge 26, at sealant sa bawat turnilyo.', speaker: 'lyn', headline: 'G.I. sheet',
        shot: { location: 'store_aisle', time: 'noon', weather: 'clear', size: 'medium', move: 'orbit_right', cast: [{ cast: 'lyn', action: 'point_at', target: 'gi_sheet', mood: 'happy', position: 'left' }], props: [{ id: 'gi_sheet', placement: 'pedestal', action: 'spin', highlight: 'ok', label: 'G.I. sheet' }, { id: 'sealant', placement: 'ground', action: 'drop_in', highlight: 'ok', label: 'Sealant' }], effects: ['sparkle'], text: 'speech_bubble', transition: 'zoom_through', direction: 'Hero shot of the sheet on the pedestal.' } },
      { role: 'proof', start: 17.4, end: 21, spoken: 'Pagdating ng susunod na ulan, tuyo na ang sala.', headline: 'Tuyo na',
        shot: { location: 'house_front', time: 'sunset', weather: 'clear', size: 'low_angle', move: 'crane_up', cast: [{ cast: 'ben', action: 'celebrate', mood: 'happy', position: 'center' }], props: [{ id: 'roof', placement: 'ground', action: 'assemble', highlight: 'ok', label: 'Bagong bubong' }], effects: ['check_burst', 'confetti'], text: 'karaoke', transition: 'iris', direction: 'Payoff at sunset, Ben celebrates.' } },
      { role: 'cta', start: 21, end: 24, spoken: 'Tumawag o mag-text sa SYD, nasa screen ang number.', headline: 'Order na sa SYD',
        shot: { location: 'store_front', time: 'sunset', weather: 'clear', size: 'wide', move: 'pull_out', cast: [{ cast: 'lyn', action: 'phone', mood: 'happy', position: 'center' }], props: [{ id: 'truck', placement: 'ground', action: 'slide_in', highlight: 'none' }], effects: [], text: 'karaoke', transition: 'flash', direction: 'Store at sunset, truck rolls in.' } },
    ],
    product: { name: 'Pre-painted G.I. Sheet', imageUrl: null, prop: 'gi_sheet' },
    cta: { site: 'sydconstruct.com', phone: '+63 945 801 3640' },
    logoUrl: '../syd-logo.svg',
  }
  function readData() {
    if (window.REEL) return window.REEL
    if (params.get('data')) {
      const b64 = params.get('data').replace(/ /g, '+')
      try { return JSON.parse(decodeURIComponent(escape(atob(b64)))) } catch (e) { console.error(e) }
    }
    return SAMPLE
  }
  const data = readData()
  window.REEL_DATA = data
  const scenes = data.scenes.map((s, i) => ({ ...s, end: s.end ?? (data.scenes[i + 1]?.start ?? data.durationSeconds) }))
  // Sound cues for _sound.js (music + effects), filled while the shots are built.
  const EVENTS = window.REEL_EVENTS || (window.REEL_EVENTS = [])
  EVENTS.length = 0

  // ── Helpers ─────────────────────────────────────────────────────────────
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
  const lerp = (a, b, k) => a + (b - a) * k
  const ease = (x) => { x = clamp(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2 }
  const easeOut = (x) => 1 - Math.pow(1 - clamp(x), 3)
  const back = (x) => { x = clamp(x); const c = 1.9; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2) }
  let seed = 7
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646 }
  const FONT = `"${SKIN.font}", Arial, sans-serif`
  const tintColor = (c) => (SKIN.tint ? new THREE.Color(c).lerp(new THREE.Color(0xffffff), SKIN.tint) : new THREE.Color(c))

  // ── Renderer, toon material, outlines ───────────────────────────────────
  const canvas = document.getElementById('gl')
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(1)
  renderer.setSize(W, H, false)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap

  const ramp = new THREE.DataTexture(new Uint8Array(SKIN.ramp), SKIN.ramp.length, 1, THREE.RedFormat)
  ramp.minFilter = ramp.magFilter = THREE.NearestFilter
  ramp.needsUpdate = true
  const mats = {}
  const toon = (color, extra) => {
    const key = color + (extra ? JSON.stringify(extra) : '')
    return mats[key] || (mats[key] = new THREE.MeshToonMaterial({ color: tintColor(color), gradientMap: ramp, ...(extra || {}) }))
  }
  const INK = new THREE.MeshBasicMaterial({ color: SKIN.ink, side: THREE.BackSide })
  const INK_SOLID = new THREE.MeshBasicMaterial({ color: SKIN.ink })

  /** A mesh plus an inverted-hull outline (scaled copy, back faces, ink colour). */
  function part(geo, mat, o = {}) {
    const g = new THREE.Group()
    const m = new THREE.Mesh(geo, typeof mat === 'number' || typeof mat === 'string' ? toon(mat) : mat)
    m.castShadow = o.shadow !== false; m.receiveShadow = true
    g.add(m)
    if (o.outline !== false && SKIN.outline) {
      geo.computeBoundingBox()
      const s = new THREE.Vector3(); geo.boundingBox.getSize(s)
      const th = (o.th ?? 0.035) * SKIN.outlineTh
      const hull = new THREE.Mesh(geo, INK)
      hull.scale.set(1 + (2 * th) / Math.max(s.x, 0.02), 1 + (2 * th) / Math.max(s.y, 0.02), 1 + (2 * th) / Math.max(s.z, 0.02))
      const c = new THREE.Vector3(); geo.boundingBox.getCenter(c)
      hull.position.set(c.x * (1 - hull.scale.x), c.y * (1 - hull.scale.y), c.z * (1 - hull.scale.z))
      g.add(hull)
    }
    if (o.x != null || o.y != null || o.z != null) g.position.set(o.x || 0, o.y || 0, o.z || 0)
    if (o.rx || o.ry || o.rz) g.rotation.set(o.rx || 0, o.ry || 0, o.rz || 0)
    if (o.s) g.scale.setScalar(o.s)
    return g
  }
  const box = (w, h, d, c, o) => part(new THREE.BoxGeometry(w, h, d), c, o)
  const cyl = (rt, rb, h, c, o, seg = 14) => part(new THREE.CylinderGeometry(rt, rb, h, seg), c, o)
  const ball = (r, c, o, seg = 18) => part(new THREE.SphereGeometry(r, seg, Math.round(seg * 0.75)), c, o)
  const group = (...kids) => { const g = new THREE.Group(); kids.forEach((k) => k && g.add(k)); return g }
  const at = (obj, x, y, z, ry) => { obj.position.set(x, y, z); if (ry) obj.rotation.y = ry; return obj }

  /** A drawing on a canvas, as a texture. */
  function canvasTex(w, h, draw) {
    const c = document.createElement('canvas'); c.width = w; c.height = h
    draw(c.getContext('2d'), w, h)
    const t = new THREE.CanvasTexture(c); t.anisotropy = 4
    return t
  }
  const flat = (tex, w, h, o = {}) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: o.double ? THREE.DoubleSide : THREE.FrontSide }))
    if (o.x != null) m.position.set(o.x, o.y || 0, o.z || 0)
    return m
  }
  /** Largest font size (px) at which text fits maxW on a canvas. */
  const fitFont = (g, text, weight, max, maxW) => { let s = max; do { g.font = `${weight} ${s}px ${FONT}`; s -= 4 } while (g.measureText(text).width > maxW && s > 16); return s + 4 }


  // ── Cast ────────────────────────────────────────────────────────────────
  // Ids match src/lib/marketing/cast.ts. "extra" figures are passers-by.
  const CAST = {
    ramon: { vest: 0x5b9a3c, hat: 'straw', tag: 'Mang Ramon · Magsasaka' },
    joy: { vest: 0xf28c28, hat: 'hard', hatColor: 0xffc300, tag: 'Engr. Joy · Site engineer' },
    ben: { vest: 0x2f7fd8, hat: 'cap', hatColor: 0x1e3a8a, tag: 'Kuya Ben · Homeowner' },
    lyn: { vest: 0xe63946, hat: 'cap', hatColor: 0xe63946, logo: true, tag: 'Boss J · SYD Construction' },
    nena: { vest: 0xd6336c, hat: 'bun', hatColor: 0x2b1d14, apron: 0xfff3bf, tag: 'Aling Nena · Homeowner' },
    mario: { vest: 0x8d6e4f, hat: 'towel', hatColor: 0xf8f9fa, tag: 'Mang Mario · Mason' },
  }
  const EXTRA_LOOKS = [
    { vest: 0x20c997, hat: 'hair', hatColor: 0x2b1d14 }, { vest: 0x7950f2, hat: 'cap', hatColor: 0x495057 },
    { vest: 0xfab005, hat: 'straw' }, { vest: 0x4dabf7, hat: 'bun', hatColor: 0x2b1d14 },
  ]
  // Same joints as _cast.js (SVG 300x440, R = viewer's right): elbowR, handR, elbowL, handL, kneeR, footR, kneeL, footL.
  const LEGS = [[172, 335], [182, 420], [128, 335], [118, 420]]
  const POSES = {
    stand: [[185, 200], [195, 258], [115, 200], [105, 258], ...LEGS],
    walk: [[188, 198], [212, 248], [118, 196], [96, 238], [178, 330], [204, 412], [132, 335], [104, 404]],
    point: [[212, 122], [278, 92], [115, 200], [105, 258], ...LEGS],
    think: [[200, 192], [168, 112], [118, 200], [170, 206], ...LEGS],
    worried: [[208, 112], [186, 56], [92, 112], [114, 56], ...LEGS],
    happy: [[206, 96], [234, 40], [94, 96], [66, 40], ...LEGS],
    carry: [[188, 192], [178, 222], [112, 192], [122, 222], ...LEGS],
    shrug: [[204, 176], [236, 140], [96, 176], [64, 140], ...LEGS],
    thumbs_up: [[212, 192], [218, 130], [115, 200], [105, 258], ...LEGS],
    phone: [[206, 170], [176, 96], [115, 200], [105, 258], ...LEGS],
  }
  // Older storyboards' poses → shot actions.
  const POSE_ACTION = { stand: 'stand', walk: 'walk_in', point: 'point_at', think: 'think', worried: 'worried', happy: 'celebrate', carry: 'carry', shrug: 'shrug', thumbs_up: 'thumbs_up', phone: 'phone' }
  const S = 1.9 / 440
  const P3 = ([x, y], z = 0) => new THREE.Vector3((x - 150) * S, (440 - y) * S, z)
  const SHOULDER_R = [168, 142], SHOULDER_L = [132, 142], HIP_R = [162, 258], HIP_L = [138, 258]

  /** Joint positions (SVG space) for an action at time t (seconds into the shot). */
  function jointsFor(action, t) {
    const base = (name) => POSES[name].map((p) => [p[0], p[1]])
    const s = Math.sin(t * 9), c = Math.cos(t * 9)
    switch (action) {
      case 'talk': { const j = base('stand'); const g = (Math.sin(t * 4.2) + 1) / 2; j[0] = [196, 186 - g * 18]; j[1] = [222 + g * 10, 176 - g * 44]; return j }
      case 'hammer': { const j = base('stand'); const a = (Math.sin(t * 10) + 1) / 2; j[0] = [214, 160 + a * 30]; j[1] = [236, 92 + a * 120]; return j }
      case 'walk_in': case 'walk_out': case 'run': {
        const f = action === 'run' ? 1.6 : 1
        const w = Math.sin(t * 9 * f)
        return [[188, 198], [195 - w * 34, 252], [112, 198], [105 + w * 34, 252], [150 + 22 + w * 26, 335], [150 + 30 + w * 48, 420 - Math.max(0, w) * 22], [150 - 22 - w * 26, 335], [150 - 30 - w * 48, 420 - Math.max(0, -w) * 22]]
      }
      case 'celebrate': { const j = base('happy'); j[1] = [236 + s * 12, 40 + c * 8]; j[3] = [64 - s * 12, 40 - c * 8]; return j }
      case 'wave': { const j = base('point'); j[0] = [212, 120]; j[1] = [262 + Math.sin(t * 12) * 22, 56]; return j }
      case 'facepalm': { const j = base('think'); j[1] = [160, 74]; return j }
      case 'mix': { const j = base('carry'); j[1] = [178 + c * 16, 236 + s * 10]; j[3] = [122 + c * 16, 236 + s * 10]; return j }
      case 'measure': return [[214, 150], [276, 150], [86, 150], [24, 150], ...LEGS]
      case 'point_at': return base('point')
      case 'look_up': case 'shake_head': case 'nod': case 'stand': return base('stand')
      case 'worried': return base('worried')
      case 'celebrate_static': return base('happy')
      default: return base(POSES[action] ? action : 'stand')
    }
  }

  const faceCache = {}
  function faceTex(mood, open) {
    const key = mood + (open ? '_o' : '')
    if (faceCache[key]) return faceCache[key]
    return (faceCache[key] = canvasTex(256, 256, (g) => {
      g.lineCap = 'round'; g.lineJoin = 'round'; g.fillStyle = '#18181b'; g.strokeStyle = '#18181b'
      const eye = (x, y, rx, ry) => { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fill() }
      if (mood === 'happy') { g.lineWidth = 11; g.beginPath(); g.arc(88, 122, 20, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); g.beginPath(); g.arc(168, 122, 20, Math.PI * 1.1, Math.PI * 1.9); g.stroke() }
      else if (mood === 'surprised') { eye(88, 112, 13, 19); eye(168, 112, 13, 19) }
      else { eye(88, 114, 11, 17); eye(168, 114, 11, 17) }
      g.lineWidth = 13
      const brow = (x1, y1, x2, y2) => { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke() }
      if (mood === 'worried') { brow(64, 74, 104, 86); brow(192, 74, 152, 86) }
      else if (mood === 'thinking') { brow(66, 84, 106, 84); brow(150, 70, 190, 80) }
      else if (mood === 'surprised') { brow(66, 70, 106, 66); brow(150, 66, 190, 70) }
      else if (mood === 'angry') { brow(64, 80, 104, 92); brow(192, 80, 152, 92) }
      else { brow(66, 82, 106, 78); brow(150, 78, 190, 82) }
      if (mood === 'happy') { g.fillStyle = 'rgba(255,120,120,.35)'; eye(60, 160, 20, 12); eye(196, 160, 20, 12); g.fillStyle = '#18181b' }
      if (open) {
        g.beginPath(); g.ellipse(128, 180, 24, mood === 'happy' ? 26 : 18, 0, 0, Math.PI * 2); g.fillStyle = '#7a1f25'; g.fill(); g.lineWidth = 9; g.stroke()
        g.fillStyle = '#e8737f'; g.beginPath(); g.ellipse(128, 192, 12, 6, 0, 0, Math.PI * 2); g.fill()
      } else if (mood === 'happy') {
        g.beginPath(); g.moveTo(92, 164); g.quadraticCurveTo(128, 218, 164, 164); g.closePath(); g.fillStyle = '#7a1f25'; g.fill(); g.lineWidth = 9; g.stroke()
      } else if (mood === 'surprised') {
        g.beginPath(); g.ellipse(128, 180, 18, 24, 0, 0, Math.PI * 2); g.fillStyle = '#7a1f25'; g.fill(); g.lineWidth = 9; g.stroke()
      } else if (mood === 'worried' || mood === 'angry') {
        g.lineWidth = 10; g.beginPath(); g.moveTo(98, 190); g.quadraticCurveTo(128, 164, 158, 190); g.stroke()
        if (mood === 'worried') { g.fillStyle = '#74c0fc'; g.beginPath(); g.moveTo(206, 60); g.quadraticCurveTo(222, 92, 206, 100); g.quadraticCurveTo(190, 92, 206, 60); g.fill() }
      } else if (mood === 'thinking') {
        g.lineWidth = 10; g.beginPath(); g.moveTo(104, 180); g.lineTo(152, 172); g.stroke()
      } else {
        g.lineWidth = 10; g.beginPath(); g.moveTo(100, 170); g.quadraticCurveTo(128, 194, 156, 170); g.stroke()
      }
    }))
  }

  const UP = new THREE.Vector3(0, -1, 0)
  /** A limb: upper + lower stick hinged at the middle joint, pointing down by default. */
  function limb(len1, len2, endR, endScale) {
    const top = new THREE.Group()
    const s1 = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, len1, 8), INK_SOLID); s1.position.y = -len1 / 2; s1.castShadow = true; top.add(s1)
    const mid = new THREE.Group(); mid.position.y = -len1; top.add(mid)
    const s2 = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, len2, 8), INK_SOLID); s2.position.y = -len2 / 2; s2.castShadow = true; mid.add(s2)
    const end = new THREE.Group(); end.position.y = -len2; mid.add(end)
    const ball_ = new THREE.Mesh(new THREE.SphereGeometry(endR, 12, 9), INK_SOLID); ball_.castShadow = true
    if (endScale) ball_.scale.set(...endScale)
    end.add(ball_)
    return { top, mid, end, len1, len2 }
  }
  const tmpQ = new THREE.Quaternion(), tmpV = new THREE.Vector3()
  /** Points a limb from its root through the joint to the end (all in figure space). */
  function aimLimb(l, root, joint, endP) {
    const d1 = tmpV.copy(joint).sub(root).normalize()
    l.top.quaternion.setFromUnitVectors(UP, d1)
    const d2 = endP.clone().sub(joint).normalize().applyQuaternion(tmpQ.copy(l.top.quaternion).invert())
    l.mid.quaternion.setFromUnitVectors(UP, d2)
  }
  const dome = (r, color, th) => part(new THREE.SphereGeometry(r, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), color, { th })

  function figure(castId, look) {
    const c = look || CAST[castId] || CAST.ben
    const root = new THREE.Group()
    const body = new THREE.Group(); root.add(body)
    const sR = P3(SHOULDER_R), sL = P3(SHOULDER_L), hR = P3(HIP_R), hL = P3(HIP_L)
    const arm = () => limb(0.27, 0.27, 0.075)
    const leg = () => limb(0.35, 0.37, 0.07, [1.5, 0.7, 1.3])
    const limbs = { armR: arm(), armL: arm(), legR: leg(), legL: leg() }
    limbs.armR.top.position.copy(sR); limbs.armL.top.position.copy(sL); limbs.legR.top.position.copy(hR); limbs.legL.top.position.copy(hL)
    Object.values(limbs).forEach((l) => body.add(l.top))
    const torso = part(new THREE.CapsuleGeometry(0.235, 0.34, 6, 16), c.vest, { th: 0.03 })
    torso.position.set(0, 0.99, 0); torso.scale.set(1, 1, 0.8); body.add(torso)
    if (c.apron) body.add(at(box(0.34, 0.42, 0.02, c.apron, { th: 0.012 }), 0, 0.9, 0.2))
    else {
      body.add(at(box(0.07, 0.5, 0.02, 0xffffff, { outline: false }), 0, 1.0, 0.19))
      body.add(at(box(0.22, 0.05, 0.02, 0xffffff, { outline: false }), 0, 1.23, 0.18))
      body.add(at(box(0.5, 0.06, 0.02, 0x3b2a1a, { outline: false }), 0, 0.8, 0.19))
    }
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.14, 8), INK_SOLID); neck.position.set(0, 1.4, 0); body.add(neck)
    const head = new THREE.Group(); head.position.set(0, 1.62, 0); body.add(head)
    const skull = ball(0.4, 0xfbf6ee, { th: 0.03 }, 28); skull.scale.set(1.08, 0.95, 0.95); head.add(skull)
    const face = flat(faceTex('neutral'), 0.62, 0.62); face.position.set(0, -0.04, 0.385); head.add(face)
    if (c.hat === 'straw') {
      head.add(at(cyl(0.68, 0.68, 0.035, 0xe9c46a, { th: 0.02 }, 24), 0, 0.29, 0))
      head.add(at(cyl(0.26, 0.31, 0.22, 0xe9c46a, { th: 0.02 }, 18), 0, 0.41, 0))
      head.add(at(cyl(0.315, 0.315, 0.05, 0x9c6644, { outline: false }, 18), 0, 0.33, 0))
    } else if (c.hat === 'hard') {
      const d = dome(0.39, c.hatColor, 0.02); d.position.y = 0.2; d.scale.set(1.05, 0.85, 1.05); head.add(d)
      head.add(at(cyl(0.47, 0.47, 0.035, c.hatColor, { th: 0.015 }, 24), 0, 0.21, 0.03))
    } else if (c.hat === 'cap') {
      const d = dome(0.39, c.hatColor, 0.02); d.position.y = 0.2; d.scale.set(1.04, 0.72, 1.04); head.add(d)
      head.add(at(box(0.4, 0.035, 0.26, c.hatColor, { th: 0.015 }), 0, 0.22, 0.42))
      if (c.logo) {
        const l = flat(canvasTex(256, 96, (g) => { g.font = `800 72px ${FONT}`; g.fillStyle = '#fff'; g.textAlign = 'center'; g.fillText('SYD', 128, 74) }), 0.3, 0.11)
        l.position.set(0, 0.36, 0.3); l.rotation.x = -0.55; head.add(l)
      }
    } else if (c.hat === 'bun' || c.hat === 'hair') {
      const d = dome(0.395, c.hatColor, 0.02); d.position.y = 0.1; d.scale.set(1.06, 0.95, 1.02); head.add(d)
      if (c.hat === 'bun') head.add(at(ball(0.17, c.hatColor, { th: 0.02 }), 0, 0.5, -0.12))
    } else if (c.hat === 'towel') {
      const d = dome(0.395, c.hatColor, 0.02); d.position.y = 0.16; d.scale.set(1.05, 0.7, 1.05); head.add(d)
      head.add(at(cyl(0.415, 0.415, 0.08, 0xadb5bd, { th: 0.012 }, 24), 0, 0.17, 0))
      head.add(at(box(0.16, 0.3, 0.04, c.hatColor, { th: 0.012 }), 0, -0.02, -0.4))
    }
    root.userData = { body, head, face, limbs, castId }
    return root
  }

  /** Poses a figure for an action at time t; `talking` animates the mouth. */
  function poseFigure(fig, action, mood, t, talking) {
    const { body, head, face, limbs } = fig.userData
    const j = jointsFor(action, t).map((p, i) => P3(p, i < 4 ? 0.06 : 0))
    aimLimb(limbs.armR, limbs.armR.top.position, j[0], j[1])
    aimLimb(limbs.armL, limbs.armL.top.position, j[2], j[3])
    aimLimb(limbs.legR, limbs.legR.top.position, j[4], j[5])
    aimLimb(limbs.legL, limbs.legL.top.position, j[6], j[7])
    const m = mood || (action === 'worried' || action === 'facepalm' ? 'worried' : action === 'think' ? 'thinking' : action === 'celebrate' || action === 'thumbs_up' || action === 'wave' ? 'happy' : 'neutral')
    const open = talking && Math.sin(t * 15) > -0.2
    face.material.map = faceTex(m, open)
    body.position.set(0, 0, 0)
    head.rotation.set(0, Math.sin(t * 1.3) * 0.1, Math.sin(t * 2.1) * 0.05)
    if (action === 'celebrate') body.position.y = Math.abs(Math.sin(t * 6)) * 0.22
    else if (action === 'walk_in' || action === 'walk_out' || action === 'run') body.position.y = Math.abs(Math.sin(t * 9)) * 0.05
    else body.position.y = Math.abs(Math.sin(t * 2.4)) * 0.02
    if (action === 'worried') body.position.x = Math.sin(t * 22) * 0.012
    if (action === 'shake_head') head.rotation.y = Math.sin(t * 10) * 0.4
    if (action === 'nod') head.rotation.x = Math.sin(t * 8) * 0.22
    if (action === 'look_up') head.rotation.x = -0.45
    if (talking) head.rotation.x += Math.sin(t * 7) * 0.05
  }
  // ── Props (low-poly, ~human scale) ──────────────────────────────────────
  const labelTex = (text, bg, fg) => canvasTex(512, 256, (g) => { g.fillStyle = bg; g.fillRect(0, 0, 512, 256); g.fillStyle = fg; fitFont(g, text, 800, 110, 470); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 256, 136) })
  const corrugated = (w, h, color, waves = 9) => {
    const geo = new THREE.PlaneGeometry(w, h, waves * 8, 1)
    const p = geo.attributes.position
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin((p.getX(i) / w) * Math.PI * 2 * waves) * 0.035)
    geo.computeVertexNormals()
    const m = new THREE.Mesh(geo, toon(color, { side: THREE.DoubleSide })); m.castShadow = true; m.receiveShadow = true
    const g = group(m)
    if (SKIN.outline) g.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(w, h)), new THREE.LineBasicMaterial({ color: SKIN.ink })))
    return g
  }
  /** Two corrugated slopes meeting at a ridge (len = slope length, a = pitch). */
  function pitched(w, len, a, color, top) {
    const g = new THREE.Group()
    ;[1, -1].forEach((side) => {
      const s = corrugated(w, len, side > 0 ? color : new THREE.Color(color).multiplyScalar(0.85).getHex())
      s.rotation.x = side > 0 ? a - Math.PI / 2 : Math.PI / 2 - a
      s.position.set(0, top + (len / 2) * Math.sin(a), side * (len / 2) * Math.cos(a))
      g.add(s)
    })
    return g
  }
  function gable(w, h, depth, color) {
    const shape = new THREE.Shape(); shape.moveTo(-w / 2, 0); shape.lineTo(w / 2, 0); shape.lineTo(0, h); shape.closePath()
    const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }); geo.center()
    return part(geo, color)
  }
  const PROPS = {
    cement_bag: () => { const g = box(0.55, 0.82, 0.26, 0xd8d2c4); g.add(flat(labelTex('CEMENT', '#c1121f', '#fff'), 0.46, 0.23, { x: 0, y: 0.05, z: 0.135 })); g.position.y = 0.41; return group(g) },
    hollow_block: () => { const g = new THREE.Group(); for (let i = 0; i < 3; i++) for (let k = 0; k < 2; k++) g.add(at(box(0.4, 0.2, 0.2, 0xa9a69c, { th: 0.02 }), (k - 0.5) * 0.42 + (i % 2) * 0.1, 0.1 + i * 0.21, 0)); return g },
    gi_sheet: () => { const g = corrugated(1.1, 1.5, 0xb9c6cf); g.position.set(0, 0.78, 0); g.rotation.x = -0.18; return group(g) },
    roof: () => group(at(box(1.6, 0.8, 1.3, 0xf2e8cf), 0, 0.4, 0), pitched(1.9, 0.95, 0.5, 0xb3412b, 0.8), at(gable(1.6, 0.44, 1.28, 0xf2e8cf), 0, 1.02, 0)),
    gi_pipe: () => { const g = new THREE.Group(); for (let i = 0; i < 3; i++) g.add(at(cyl(0.055, 0.055, 1.6, 0xcfd8dc, { th: 0.015, rz: Math.PI / 2 }), 0, 0.06 + i * 0.11, (i % 2) * 0.06)); return g },
    pvc_pipe: () => { const g = new THREE.Group(); for (let i = 0; i < 3; i++) g.add(at(cyl(0.06, 0.06, 1.6, i % 2 ? 0xf28c28 : 0x2f7fd8, { th: 0.015, rz: Math.PI / 2 }), 0, 0.06 + i * 0.12, 0)); return g },
    rebar: () => { const g = new THREE.Group(); for (let i = 0; i < 7; i++) g.add(at(cyl(0.022, 0.022, 1.9, 0x8b5a3c, { th: 0.012, rz: Math.PI / 2 }), 0, 0.04 + (i % 3) * 0.05, (i - 3) * 0.05)); return g },
    angle_bar: () => { const g = new THREE.Group(); for (let i = 0; i < 2; i++) { g.add(at(box(1.8, 0.02, 0.1, 0x6b7280, { th: 0.01 }), 0, 0.02 + i * 0.12, 0)); g.add(at(box(1.8, 0.1, 0.02, 0x6b7280, { th: 0.01 }), 0, 0.07 + i * 0.12, -0.04)) } return g },
    purlin: () => PROPS.angle_bar(),
    tie_wire: () => { const g = part(new THREE.TorusGeometry(0.25, 0.07, 10, 28), 0x9ca3af); g.rotation.x = Math.PI / 2; g.position.y = 0.08; return group(g) },
    electrical_wire: () => { const g = part(new THREE.TorusGeometry(0.28, 0.09, 10, 28), 0xf28c28); g.rotation.x = Math.PI / 2; g.position.y = 0.1; return group(g) },
    plywood: () => { const g = box(1.2, 1.6, 0.04, 0xd9b382); g.position.set(0, 0.8, 0); g.rotation.x = -0.12; return group(g) },
    board: () => { const g = box(1.2, 1.6, 0.03, 0xe7e5e4); g.position.set(0, 0.8, 0); g.rotation.x = -0.12; return group(g) },
    lumber: () => { const g = new THREE.Group(); for (let i = 0; i < 4; i++) g.add(at(box(1.8, 0.1, 0.1, 0xc08a5a, { th: 0.015 }), 0, 0.05 + Math.floor(i / 2) * 0.1, (i % 2) * 0.11)); return g },
    sand: () => at(cyl(0.05, 0.75, 0.55, 0xe6c88a, { th: 0.03 }, 10), 0, 0.27, 0),
    gravel: () => at(cyl(0.05, 0.7, 0.5, 0x8e8e8e, { th: 0.03 }, 8), 0, 0.25, 0),
    wet_soil: () => at(cyl(0.9, 0.95, 0.05, 0x5a3e2b, { th: 0.02 }, 18), 0, 0.02, 0),
    paint_can: () => { const g = cyl(0.22, 0.22, 0.36, 0x2f7fd8, {}, 18); g.position.y = 0.18; g.add(flat(labelTex('PAINT', '#fff', '#2f7fd8'), 0.32, 0.16, { x: 0, y: 0, z: 0.225 })); return group(g) },
    sealant: () => group(at(cyl(0.09, 0.09, 0.5, 0xf1faee, {}, 12), 0, 0.25, 0), at(cyl(0.006, 0.05, 0.2, 0xe63946, {}, 10), 0, 0.6, 0), at(flat(labelTex('SEAL', '#e63946', '#fff'), 0.16, 0.08), 0, 0.28, 0.095)),
    paint_roller: () => group(at(cyl(0.08, 0.08, 0.4, 0xffd23f, { rz: Math.PI / 2 }), 0, 0.7, 0), at(cyl(0.02, 0.02, 0.7, SKIN.ink, { outline: false }), 0, 0.33, 0)),
    nails: () => { const g = box(0.4, 0.18, 0.3, 0xc08a5a); g.position.y = 0.09; for (let i = 0; i < 6; i++) g.add(at(cyl(0.012, 0.012, 0.14, 0x9ca3af, { outline: false }), -0.12 + (i % 3) * 0.12, 0.12, i < 3 ? -0.05 : 0.06)); return group(g) },
    hammer: () => group(at(cyl(0.03, 0.03, 0.7, 0x9c6644, {}), 0, 0.35, 0), at(box(0.26, 0.09, 0.09, 0x4b5563), 0, 0.7, 0)),
    shovel: () => group(at(cyl(0.025, 0.025, 1.2, 0x9c6644, {}), 0, 0.75, 0), at(box(0.3, 0.38, 0.03, 0x6b7280), 0, 0.17, 0)),
    wheelbarrow: () => group(at(cyl(0.5, 0.32, 0.36, 0x2f9e44, { th: 0.025 }, 4), 0, 0.5, 0, Math.PI / 4), at(part(new THREE.TorusGeometry(0.16, 0.06, 8, 18), SKIN.ink, { outline: false }), 0.55, 0.2, 0, Math.PI / 2), at(cyl(0.02, 0.02, 1.0, SKIN.ink, { rz: Math.PI / 2, outline: false }), -0.5, 0.45, 0.2), at(cyl(0.02, 0.02, 1.0, SKIN.ink, { rz: Math.PI / 2, outline: false }), -0.5, 0.45, -0.2)),
    truck: () => {
      const g = new THREE.Group()
      g.add(at(box(1.1, 1.0, 1.4, 0xf4a261), 1.35, 0.85, 0))
      g.add(at(box(0.05, 0.45, 1.1, 0x9fd6f5, { outline: false }), 1.91, 1.0, 0))
      g.add(at(box(2.2, 0.55, 1.5, 0xe63946), -0.4, 0.75, 0))
      g.add(flat(labelTex('SYD DELIVERY', '#e63946', '#fff'), 1.6, 0.5, { x: -0.4, y: 0.78, z: 0.76 }))
      ;[[1.3, 0.7], [1.3, -0.7], [-1.0, 0.7], [-1.0, -0.7]].forEach(([x, z]) => g.add(at(cyl(0.3, 0.3, 0.22, 0x27272a, { rx: Math.PI / 2, th: 0.02 }, 18), x, 0.3, z)))
      // cargo
      for (let i = 0; i < 3; i++) g.add(at(box(0.5, 0.3, 0.4, 0xd8d2c4, { th: 0.015 }), -1.0 + i * 0.55, 1.18, 0.2))
      g.scale.setScalar(0.8)
      return g
    },
    house: () => {
      const g = new THREE.Group()
      g.add(at(box(2.4, 1.6, 2.0, 0xf2e8cf), 0, 0.8, 0))
      g.add(at(gable(2.4, 0.9, 1.98, 0xf2e8cf), 0, 2.05, 0))
      g.add(pitched(2.6, 1.42, 0.58, 0xb3412b, 1.58))
      g.add(at(box(0.55, 0.95, 0.05, 0x9c6644, { th: 0.02 }), 0.6, 0.48, 1.01))
      g.add(at(box(0.55, 0.45, 0.05, 0x9fd6f5, { th: 0.02 }), -0.55, 0.95, 1.01))
      return g
    },
    wall: () => { const t = canvasTex(512, 512, (g) => { g.fillStyle = '#d6c7a1'; g.fillRect(0, 0, 512, 512); g.strokeStyle = '#8d7b58'; g.lineWidth = 6; for (let r = 0; r < 8; r++) for (let c = -1; c < 5; c++) g.strokeRect(c * 128 + (r % 2) * 64, r * 64, 128, 64) }); const g = box(1.8, 1.5, 0.2, new THREE.MeshToonMaterial({ map: t, gradientMap: ramp })); g.position.y = 0.75; return group(g) },
    concrete_post: () => at(box(0.25, 1.6, 0.25, 0xa9a69c), 0, 0.8, 0),
    rotten_post: () => { const g = box(0.22, 1.3, 0.22, 0x6b4f32); g.position.y = 0.6; g.rotation.z = 0.15; return group(g) },
    formwork: () => { const g = new THREE.Group(); g.add(at(box(1.0, 0.6, 0.04, 0xd9b382), 0, 0.3, 0.3)); g.add(at(box(1.0, 0.6, 0.04, 0xd9b382), 0, 0.3, -0.3)); return g },
    fence: () => { const g = new THREE.Group(); for (let i = 0; i < 4; i++) g.add(at(box(0.1, 1.1, 0.1, 0x9c6644), -1.2 + i * 0.8, 0.55, 0)); g.add(at(box(2.6, 0.08, 0.05, 0xb07d4f), 0, 0.85, 0.06)); g.add(at(box(2.6, 0.08, 0.05, 0xb07d4f), 0, 0.4, 0.06)); return g },
    cyclone_wire: () => {
      const t = canvasTex(256, 256, (g) => { g.strokeStyle = '#9ca3af'; g.lineWidth = 6; for (let i = -256; i < 512; i += 42) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 256, 256); g.stroke(); g.beginPath(); g.moveTo(i + 256, 0); g.lineTo(i, 256); g.stroke() } })
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 2)
      return group(flat(t, 2.2, 1.4, { x: 0, y: 0.75, z: 0, double: true }), at(cyl(0.05, 0.05, 1.6, 0xcfd8dc, {}), -1.12, 0.8, 0), at(cyl(0.05, 0.05, 1.6, 0xcfd8dc, {}), 1.12, 0.8, 0))
    },
    door: () => at(box(0.9, 2.0, 0.08, 0x9c6644), 0, 1.0, 0),
    tiles: () => { const g = new THREE.Group(); for (let i = 0; i < 5; i++) g.add(at(box(0.6, 0.03, 0.6, i % 2 ? 0xe7e5e4 : 0xd6d3d1, { th: 0.012 }), (i % 2) * 0.03, 0.02 + i * 0.035, 0)); return g },
    faucet: () => group(at(cyl(0.04, 0.04, 0.5, 0xcfd8dc), 0, 0.25, 0), at(cyl(0.035, 0.035, 0.3, 0xcfd8dc, { rz: Math.PI / 2 }), 0.13, 0.5, 0), at(box(0.14, 0.05, 0.05, 0xe63946), 0, 0.58, 0)),
    bulb: () => group(at(part(new THREE.SphereGeometry(0.2, 18, 14), new THREE.MeshBasicMaterial({ color: 0xfff3b0 })), 0, 0.5, 0), at(cyl(0.09, 0.09, 0.16, 0x9ca3af), 0, 0.27, 0)),
    phone: () => at(box(0.2, 0.36, 0.03, 0x18181b), 0, 0.2, 0),
    shield: () => { const g = cyl(0.45, 0.45, 0.08, 0x1d4ed8, { rx: Math.PI / 2 }, 6); g.position.y = 0.7; g.add(flat(labelTex('SYD', '#1d4ed8', '#fff'), 0.5, 0.25, { x: 0, y: 0, z: 0.05 })); return group(g) },
    pig: () => {
      const g = new THREE.Group()
      const b = ball(0.36, 0xf4a6b5); b.scale.set(1.35, 0.95, 0.95); b.position.y = 0.45; g.add(b)
      g.add(at(ball(0.24, 0xf4a6b5), 0.5, 0.55, 0))
      g.add(at(cyl(0.09, 0.09, 0.1, 0xe07a8f, { rz: Math.PI / 2 }), 0.74, 0.52, 0))
      ;[[0.3, 0.17], [0.3, -0.17], [-0.3, 0.17], [-0.3, -0.17]].forEach(([x, z]) => g.add(at(cyl(0.06, 0.06, 0.24, 0xf4a6b5), x, 0.12, z)))
      g.add(at(cyl(0.001, 0.09, 0.14, 0xf4a6b5, {}, 6), 0.47, 0.78, 0.12)); g.add(at(cyl(0.001, 0.09, 0.14, 0xf4a6b5, {}, 6), 0.47, 0.78, -0.12))
      g.add(at(ball(0.03, SKIN.ink, { outline: false }), 0.68, 0.62, 0.1)); g.add(at(ball(0.03, SKIN.ink, { outline: false }), 0.68, 0.62, -0.1))
      g.rotation.y = -0.6
      return g
    },
    chicken: () => group(at(ball(0.22, 0xffffff), 0, 0.3, 0), at(ball(0.13, 0xffffff), 0.17, 0.5, 0), at(box(0.1, 0.08, 0.03, 0xe63946), 0.17, 0.65, 0), at(cyl(0.001, 0.04, 0.08, 0xffc300, { rz: -Math.PI / 2 }), 0.32, 0.5, 0)),
    rain_cloud: () => { const g = new THREE.Group(); [[-0.5, 0, 0.45], [0, 0.15, 0.6], [0.55, 0, 0.45], [0.1, -0.15, 0.4]].forEach(([x, y, r]) => g.add(at(ball(r, 0x9aa5b1), x, y, 0))); g.position.y = 3.4; return g },
    sun: () => { const g = group(at(part(new THREE.SphereGeometry(0.5, 20, 16), new THREE.MeshBasicMaterial({ color: 0xffd23f })), 0, 0, 0)); g.position.y = 3.6; return g },
    water_drop: () => group(at(ball(0.16, 0x4dabf7), 0, 0.5, 0), at(cyl(0.001, 0.14, 0.22, 0x4dabf7, {}, 12), 0, 0.68, 0)),
    crack: () => { const t = canvasTex(256, 256, (g) => { g.strokeStyle = '#18181b'; g.lineWidth = 10; g.beginPath(); g.moveTo(30, 20); g.lineTo(110, 100); g.lineTo(90, 150); g.lineTo(170, 230); g.stroke() }); return group(PROPS.wall(), flat(t, 1.0, 1.0, { x: 0, y: 0.75, z: 0.11 })) },
    rust: () => { const g = corrugated(1.1, 1.4, 0xa0522d); g.position.y = 0.75; return group(g) },
    bucket: () => group(at(cyl(0.24, 0.18, 0.36, 0x339af0, { th: 0.02 }, 18), 0, 0.18, 0), at(part(new THREE.TorusGeometry(0.2, 0.012, 6, 18, Math.PI), 0x495057, { outline: false }), 0, 0.36, 0)),
    termite: () => group(at(ball(0.1, 0xe9c46a), 0, 0.1, 0), at(ball(0.08, 0xe9c46a), 0.15, 0.1, 0), at(ball(0.07, 0x9c6644), 0.28, 0.12, 0)),
  }
  // Name tags (Taglish product words). Props without one get no tag.
  const LABELS = {
    cement_bag: 'Semento', hollow_block: 'Hollow block', gi_sheet: 'G.I. sheet', gi_pipe: 'G.I. pipe', pvc_pipe: 'PVC pipe', rebar: 'Rebar',
    cyclone_wire: 'Cyclone wire', tie_wire: 'Tie wire', plywood: 'Plywood', board: 'Fiber cement board', lumber: 'Coco lumber', sand: 'Buhangin',
    gravel: 'Graba', paint_can: 'Pintura', paint_roller: 'Paint roller', sealant: 'Sealant', nails: 'Pako', hammer: 'Martilyo', shovel: 'Pala',
    wheelbarrow: 'Kartilya', tiles: 'Tiles', faucet: 'Gripo', bulb: 'LED bulb', electrical_wire: 'THHN wire', outlet: 'Saksakan', angle_bar: 'Angle bar', purlin: 'C-purlin',
    door: 'Pinto', concrete_post: 'Concrete post', formwork: 'Formwork', wall: 'Pader', roof: 'Bubong', fence: 'Bakod', crack: 'Lamat',
    rust: 'Kalawang', termite: 'Anay', bucket: 'Timba', rotten_post: 'Bulok na poste', wet_soil: 'Basang lupa', water_drop: 'Tulo', shield: 'Matibay',
  }
  // ── Electrical wire, sized: THHN #14/#12/#10… (number → mm², colour), as in src/lib/marketing/brand.ts WIRE_SIZES.
  const WIRE = { 14: ['2.0', 0xe03131], 12: ['3.5', 0x1c7ed6], 10: ['5.5', 0xf2c94c], 8: ['8.0', 0x343a40], 6: ['14', 0x2f9e44] }
  /** The wire size a line names: "THHN #12", "number twelve", "3.5 mm²". */
  function wireSizeIn(text) {
    const t = String(text || '')
    const n = /#\s?(\d{1,2})\b/.exec(t) || /\bnumber\s+(\d{1,2})\b/i.exec(t)
    if (n && WIRE[+n[1]]) return +n[1]
    const m = /(\d{1,2}(?:\.\d)?)\s*(?:mm²|mm2|millimeter)/i.exec(t)
    if (m) { const k = Object.keys(WIRE).find((a) => +WIRE[a][0] === +m[1]); if (k) return +k }
    return null
  }
  /** A tube through points (no outline: the hull trick only works on convex shapes). */
  const tube = (pts, r, color, seg = 40) => part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), seg, r, 8), color, { outline: false })
  /** A short cylinder from a to b. */
  function rod(a, b, r, color) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), m = cyl(r, r, A.distanceTo(B), color, { outline: false }, 10)
    m.position.copy(A).add(B).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize())
    return m
  }
  /** A reel of THHN wire: drum, flanges, wound turns (thicker wire = fewer, fatter turns) and a free end with bare copper. */
  function wireReel(awg) {
    const [mm2, color] = WIRE[awg] || ['2.0', 0xf28c28]
    const tr = 0.017 * Math.sqrt(+mm2 / 2), Y = 0.34, R0 = 0.15, half = 0.13
    const g = new THREE.Group()
    const drum = cyl(R0, R0, half * 2, 0xf1f3f5, {}, 20); drum.position.set(0, Y, 0); drum.rotation.z = Math.PI / 2; g.add(drum)
    for (const sx of [-1, 1]) { const f = cyl(0.31, 0.31, 0.035, 0x2b2f36, {}, 28); f.position.set(sx * (half + 0.02), Y, 0); f.rotation.z = Math.PI / 2; g.add(f) }
    let r = R0
    for (let L = 0; L < 3; L++) {
      r = R0 + tr * (1 + 2 * L)
      const n = Math.max(3, Math.floor((half * 2 - 2 * tr) / (2 * tr))), pts = []
      for (let k = 0; k <= n * 16; k++) { const u = k / (n * 16), a = u * n * Math.PI * 2 + L; pts.push([-half + tr + u * (half * 2 - 2 * tr) * (L % 2 ? -1 : 1) + (L % 2 ? half * 2 - 2 * tr : 0), Y + Math.cos(a) * r, Math.sin(a) * r]) }
      g.add(tube(pts, tr, color, n * 24))
    }
    const end = [[half - tr, Y + r, 0], [half + 0.06, Y + r + 0.08, 0.2], [half + 0.1, 0.22, 0.45], [half + 0.12, tr + 0.01, 0.62]]
    g.add(tube(end, tr, color, 30))
    g.add(rod([half + 0.12, tr + 0.01, 0.62], [half + 0.13, tr + 0.01, 0.72], tr * 0.62, 0xd9822b))
    return g
  }
  /** A wall outlet with a plug in, the wire run going up the wall; scorched when it's the problem. */
  function outletWall(awg, scorched) {
    const color = (WIRE[awg] || [0, 0xe03131])[1]
    const g = new THREE.Group()
    if (scorched) { const s = new THREE.Mesh(new THREE.CircleGeometry(0.3, 24), new THREE.MeshBasicMaterial({ color: 0x2b2b2b, transparent: true, opacity: 0.55 })); s.position.set(0, 0.42, -0.005); s.scale.y = 1.25; g.add(s) }
    g.add(at(box(0.34, 0.46, 0.05, 0xf8f9fa, { th: 0.02 }), 0, 0.23, 0))
    for (const y of [0.34, 0.13]) {
      g.add(at(box(0.22, 0.14, 0.02, 0xe9ecef, { outline: false }), 0, y, 0.03))
      for (const x of [-0.045, 0.045]) g.add(at(box(0.02, 0.06, 0.012, 0x212529, { outline: false }), x, y, 0.042))
    }
    g.add(at(box(0.13, 0.11, 0.09, 0x212529, { th: 0.02 }), 0, 0.34, 0.08))
    g.add(tube([[0, 0.29, 0.1], [0.03, 0.0, 0.17], [0.06, -0.5, 0.22], [0.1, -1.0, 0.32]], 0.018, 0x212529, 30))
    g.add(tube([[0, 0.46, 0.012], [0, 0.8, 0.012], [0, 1.2, 0.012]], 0.022, color, 12))
    return g
  }
  /** One prop for a scene: sized wire and outlets read the size from the line said. */
  function buildProp(p, sc) {
    const awg = wireSizeIn(`${sc.spoken || ''} ${sc.headline || ''} ${(sc.items || []).join(' ')}`)
    if (p.id === 'outlet' || (p.id === 'electrical_wire' && p.placement === 'on_wall')) return outletWall(awg, p.highlight === 'warn' || p.action === 'shake')
    // A line comparing sizes ("mas maliit ang numero, mas makapal") shows #14, #12 and #10 side by side.
    if (p.id === 'electrical_wire' && !awg && /numero|number|makapal|manipis|kapal|gauge|sizes?|laki/i.test(sc.spoken || '') && p.placement !== 'hands') {
      const g = new THREE.Group(); [14, 12, 10].forEach((a, k) => { const r = wireReel(a); r.position.x = (k - 1) * 0.78; r.scale.setScalar(0.85); g.add(r) }); g.userData.lineup = true; return g
    }
    if (p.id === 'electrical_wire') return wireReel(awg)
    return PROPS[p.id] ? PROPS[p.id]() : null
  }
  const wireLabel = (p, sc) => {
    if (p.id === 'outlet' || (p.id === 'electrical_wire' && p.placement === 'on_wall')) return 'Saksakan'
    if (p.id !== 'electrical_wire') return null
    const awg = wireSizeIn(`${sc.spoken || ''} ${sc.headline || ''} ${(sc.items || []).join(' ')}`)
    if (!awg && /numero|number|makapal|manipis|kapal|gauge|sizes?|laki/i.test(sc.spoken || '') && p.placement !== 'hands') return '#14 · #12 · #10'
    return awg ? `THHN #${awg} · ${WIRE[awg][0]} mm²` : null
  }
  const makeProp = (id) => (PROPS[id] ? PROPS[id]() : null)

  /** Rounded name tag with an icon: 'warn' (red !), 'ok' (green check) or none. */
  function tagSprite(text, kind) {
    const tex = canvasTex(640, 170, (g) => {
      const icon = kind ? 120 : 0
      const size = fitFont(g, text, 800, 84, 560 - icon)
      g.font = `800 ${size}px ${FONT}`
      const w = Math.min(620, g.measureText(text).width + 70 + icon)
      const x0 = (640 - w) / 2
      const bg = kind === 'warn' ? '#e03131' : kind === 'ok' ? '#2f9e44' : '#ffffff'
      g.fillStyle = '#18181b'; g.beginPath(); g.roundRect(x0, 8, w, 126, 63); g.fill()
      g.fillStyle = bg; g.beginPath(); g.roundRect(x0 + 8, 14, w - 16, 112, 56); g.fill()
      g.fillStyle = '#18181b'; g.beginPath(); g.moveTo(320 - 22, 132); g.lineTo(320 + 22, 132); g.lineTo(320, 166); g.fill()
      if (kind) {
        g.fillStyle = '#fff'; g.beginPath(); g.arc(x0 + 70, 70, 38, 0, Math.PI * 2); g.fill()
        g.strokeStyle = bg; g.lineWidth = 14; g.lineCap = 'round'; g.beginPath()
        if (kind === 'warn') { g.moveTo(x0 + 70, 50); g.lineTo(x0 + 70, 76); g.stroke(); g.fillStyle = bg; g.beginPath(); g.arc(x0 + 70, 94, 7, 0, Math.PI * 2); g.fill() }
        else { g.moveTo(x0 + 52, 72); g.lineTo(x0 + 66, 86); g.lineTo(x0 + 90, 56); g.stroke() }
      }
      g.fillStyle = kind ? '#fff' : '#18181b'; g.textAlign = 'center'; g.textBaseline = 'middle'
      g.fillText(text, x0 + icon / 2 + w / 2 - (kind ? 6 : 0), 74)
    })
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }))
    sp.scale.set(1.5, 0.4, 1); sp.renderOrder = 10; sp.center.set(0.5, 0)
    return sp
  }

  /** A roadside signboard with the headline's number (12.5, 1:2:4, 1824…). */
  function numberSign(text) {
    const tex = canvasTex(768, 384, (g) => {
      g.fillStyle = '#fffbe6'; g.fillRect(0, 0, 768, 384)
      g.strokeStyle = '#18181b'; g.lineWidth = 22; g.strokeRect(11, 11, 746, 362)
      g.fillStyle = '#c1121f'; fitFont(g, text, 800, 240, 680); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 384, 210)
    })
    const board = box(2.0, 1.0, 0.08, 0xfffbe6, { th: 0.03 })
    board.add(flat(tex, 1.96, 0.98, { x: 0, y: 0, z: 0.045 }))
    board.position.y = 1.55
    return group(board, at(cyl(0.05, 0.05, 1.2, 0x9c6644), -0.8, 0.6, -0.05), at(cyl(0.05, 0.05, 1.2, 0x9c6644), 0.8, 0.6, -0.05))
  }
  const numberIn = (headline) => (String(headline || '').match(/\d[\d.,:/]*\d|\d/) || [null])[0]

  function tree(x, z, s = 1, kind = 'round') {
    const g = new THREE.Group()
    if (kind === 'palm') {
      g.add(at(cyl(0.12, 0.17, 3.2, 0xa47148, {}, 8), 0, 1.6, 0))
      for (let k = 0; k < 6; k++) { const leaf = box(1.5, 0.04, 0.32, 0x4e9f3d, { th: 0.02 }); leaf.position.set(Math.cos(k) * 0.6, 3.15, Math.sin(k) * 0.6); leaf.rotation.set(0, -k, -0.45); g.add(leaf) }
    } else {
      g.add(at(cyl(0.14, 0.2, 1.6, 0x8d6e4f, {}, 8), 0, 0.8, 0))
      ;[[0, 2.0, 0, 0.9], [0.55, 1.7, 0.1, 0.65], [-0.5, 1.75, -0.1, 0.7], [0.05, 2.55, 0, 0.6]].forEach(([a, b, c, r]) => g.add(at(part(new THREE.IcosahedronGeometry(r, 1), 0x4e9f3d, { th: 0.04 }), a, b, c)))
    }
    g.position.set(x, 0, z); g.scale.setScalar(s)
    return g
  }
  function store() {
    const g = new THREE.Group()
    g.add(at(box(6, 3.2, 3, 0xf1ece2), 0, 1.6, 0))
    const roof = corrugated(6.6, 2.2, 0xc1121f, 14); roof.position.set(0, 3.45, 0.5); roof.rotation.x = -Math.PI / 2 + 0.25; g.add(roof)
    const sign = box(4.6, 0.8, 0.12, 0xffffff); sign.position.set(0, 2.75, 1.56)
    sign.add(flat(canvasTex(1024, 180, (c) => { c.fillStyle = '#c1121f'; c.fillRect(0, 0, 1024, 180); c.fillStyle = '#fff'; fitFont(c, 'SYD CONSTRUCTION SUPPLIES', 800, 110, 960); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('SYD CONSTRUCTION SUPPLIES', 512, 96) }), 4.4, 0.72, { x: 0, y: 0, z: 0.07 }))
    g.add(sign)
    g.add(at(box(2.2, 1.9, 0.06, 0x334155, { th: 0.02 }), -1.2, 0.95, 1.52))
    g.add(at(box(1.4, 1.1, 0.06, 0x9fd6f5, { th: 0.02 }), 1.6, 1.4, 1.52))
    for (let i = 0; i < 3; i++) g.add(at(PROPS.cement_bag(), 1.6 + i * 0.6, 0, 2.2))
    g.add(at(PROPS.hollow_block(), -2.4, 0, 2.2))
    return g
  }
  function farmHut() {
    const g = new THREE.Group()
    ;[[-1, -0.8], [1, -0.8], [-1, 0.8], [1, 0.8]].forEach(([x, z]) => g.add(at(cyl(0.08, 0.08, 1.0, 0xe9c46a, {}, 8), x, 0.5, z)))
    g.add(at(box(2.4, 1.3, 2.0, 0xd4b483), 0, 1.65, 0))
    g.add(at(gable(2.4, 0.8, 1.98, 0xd4b483), 0, 2.7, 0))
    g.add(pitched(2.8, 1.45, 0.55, 0xb08d57, 2.3))
    return g
  }


  // ── Lighting: time of day × weather (the skin can remap times) ──────────
  const scene3 = new THREE.Scene()
  const ambient = new THREE.AmbientLight(0xffffff, 0.6); scene3.add(ambient)
  const sun = new THREE.DirectionalLight(0xffffff, 0.7)
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 60 })
  sun.shadow.bias = -0.0008
  scene3.add(sun); scene3.add(sun.target)
  const fillLight = new THREE.DirectionalLight(0xffffff, 0); fillLight.position.set(6, 4, 6); scene3.add(fillLight)
  const lamp = new THREE.PointLight(0xffc878, 0, 14); lamp.position.set(1.5, 3.2, 2.5); scene3.add(lamp)
  const WINDOW = new THREE.MeshBasicMaterial({ color: 0x9fd6f5 })

  const TIME = {
    morning: { sky: ['#8ecdf2', '#fdf0d2'], sun: [0xfff1d6, 0.72], pos: [-9, 6, 8], amb: [0xffffff, 0.6] },
    noon: { sky: ['#4aaeee', '#d7f0fb'], sun: [0xffffff, 0.8], pos: [-2, 13, 4], amb: [0xffffff, 0.62] },
    afternoon: { sky: ['#5bb8ef', '#e3f4fb'], sun: [0xfff6e8, 0.74], pos: [-7, 9, 7], amb: [0xffffff, 0.6] },
    sunset: { sky: ['#f2845c', '#ffd59e'], sun: [0xffa760, 0.95], pos: [-12, 3.6, 4], amb: [0xffd2b0, 0.5] },
    night: { sky: ['#0b1a3a', '#2c4677'], sun: [0x9db4ff, 0.3], pos: [-5, 10, 5], amb: [0x7080b0, 0.38] },
  }
  const skyCache = {}
  function skyTex(top, bottom, stars) {
    const key = top + bottom + stars
    return skyCache[key] || (skyCache[key] = canvasTex(64, 512, (g) => {
      const mix = (c) => (SKIN.skyTint ? '#' + new THREE.Color(c).lerp(new THREE.Color(SKIN.skyTintColor), SKIN.skyTint).getHexString() : c)
      const gr = g.createLinearGradient(0, 0, 0, 512); gr.addColorStop(0, mix(top)); gr.addColorStop(1, mix(bottom)); g.fillStyle = gr; g.fillRect(0, 0, 64, 512)
      if (stars) { g.fillStyle = '#fff'; for (let i = 0; i < 40; i++) g.fillRect((i * 37) % 64, (i * 53) % 300, 1.5, 1.5) }
    }))
  }
  /** Lights the world for a shot. */
  function applyLight(time, weather) {
    const tm = TIME[SKIN.timeMap[time] || time] || TIME.afternoon
    const dim = weather === 'storm' ? 0.42 : weather === 'rain' ? 0.55 : weather === 'cloudy' ? 0.7 : 1
    let [top, bottom] = tm.sky
    if (weather !== 'clear') {
      const grey = weather === 'storm' ? '#3d4651' : weather === 'rain' ? '#6b7c8c' : '#9aa8b4'
      top = '#' + new THREE.Color(top).lerp(new THREE.Color(grey), weather === 'cloudy' ? 0.55 : 0.8).getHexString()
      bottom = '#' + new THREE.Color(bottom).lerp(new THREE.Color('#c3ccd4'), weather === 'cloudy' ? 0.45 : 0.7).getHexString()
    }
    scene3.background = skyTex(top, bottom, time === 'night' && weather === 'clear')
    sun.color.setHex(tm.sun[0]); sun.intensity = tm.sun[1] * dim * (SKIN.sun[1] / 0.72)
    sun.position.set(...tm.pos)
    ambient.color.setHex(tm.amb[0]); ambient.intensity = tm.amb[1] * (weather === 'clear' ? 1 : 0.9) * (SKIN.ambient[1] / 0.62)
    fillLight.intensity = SKIN.fill ? SKIN.fill[1] : 0
    if (SKIN.fill) fillLight.color.setHex(SKIN.fill[0])
    lamp.intensity = time === 'night' ? 1.1 : 0
    WINDOW.color.setHex(time === 'night' || time === 'sunset' ? 0xffd27a : 0x9fd6f5)
    scene3.fog = SKIN.diorama ? null : SKIN.fog ? new THREE.Fog(SKIN.fog[0], SKIN.fog[1], SKIN.fog[2]) : time === 'night' ? new THREE.Fog(0x1a2a4a, 12, 40) : weather === 'storm' || weather === 'rain' ? new THREE.Fog(0x9aa5b1, 10, 38) : null
  }

  // ── Contact shadows: a soft dark pool where things meet the ground (cheap, works without a GPU too) ──
  const contactTex = canvasTex(128, 128, (g) => { const gr = g.createRadialGradient(64, 64, 4, 64, 64, 62); gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.22)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128) })
  const contactMat = new THREE.MeshBasicMaterial({ map: contactTex, transparent: true, depthWrite: false, opacity: SKIN.contact ?? 0.85 })
  function contactShadow(w, d) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), contactMat)
    m.rotation.x = -Math.PI / 2; m.scale.set(w, d, 1); m.position.y = 0.012; m.renderOrder = 1
    return m
  }

  // ── Diorama skin: each set becomes a tiny world on a floating cut-away block ──
  const TILE = { x0: -4.7, x1: 4.7, z0: -3.7, z1: 3.1 }
  function dioramaize(g) {
    g.updateMatrixWorld(true)
    const bb = new THREE.Box3(), c = new THREE.Vector3(), s = new THREE.Vector3()
    let topMat = null
    for (const o of g.children.slice()) {
      bb.setFromObject(o); if (bb.isEmpty()) continue
      bb.getCenter(c); bb.getSize(s)
      const flat = s.y < 0.06
      // Ground discs, lawns and room floors: the block's top takes over (keeping the floor's look).
      if (flat && Math.max(s.x, s.z) > 6) { if (!topMat && o.isMesh && o.geometry.type !== 'RingGeometry') topMat = o.material; g.remove(o); continue }
      // Ceilings: cut away so we look in.
      if (flat && c.y > 3) { g.remove(o); continue }
      // Anything off the block (tree rings, far houses, the truck out back) goes.
      if (c.x < TILE.x0 - 0.3 || c.x > TILE.x1 + 0.3 || c.z < TILE.z0 - 0.7 || c.z > TILE.z1 + 0.3 || c.y < -0.5) { g.remove(o); continue }
      // Room side walls: as deep as the block.
      if (o.isMesh && o.geometry.type === 'PlaneGeometry' && Math.abs(Math.abs(o.rotation.y) - Math.PI / 2) < 0.01) { o.scale.x = (TILE.z1 - TILE.z0) / 9; o.position.z = (TILE.z0 + TILE.z1) / 2 }
    }
    const bw = TILE.x1 - TILE.x0, bd = TILE.z1 - TILE.z0, cx = (TILE.x0 + TILE.x1) / 2, cz = (TILE.z0 + TILE.z1) / 2
    const top = part(new THREE.BoxGeometry(bw, 0.18, bd), topMat || toon(SKIN.grass), { th: 0.04 }); top.position.set(cx, -0.09, cz); top.children[0].receiveShadow = true; g.add(top)
    g.add(at(box(bw, 0.75, bd, 0x5a3a22, { th: 0.04 }), cx, -0.18 - 0.375, cz))
    g.add(at(box(bw * 0.96, 0.55, bd * 0.96, 0x4f545e, { th: 0.04 }), cx, -0.93 - 0.275, cz))
    // A few stones in the soil face.
    for (let k = 0; k < 7; k++) g.add(at(ball(0.07 + rnd() * 0.07, 0xa39b8f, { th: 0.015 }, 8), TILE.x0 + 0.6 + rnd() * (bw - 1.2), -0.35 - rnd() * 0.4, TILE.z1 + 0.005))
  }

  // ── 3D numbers: the scene's number (THHN #12, 3.5 mm², 12.5, 5%) as chunky extruded type ──
  const NUM_FONT = window.__numFont || null
  /** The number a scene is about: shot.number if set ("none" = no number), else from the headline / items. */
  function numberOf(sc, shot) {
    if (!NUM_FONT || shot.number === 'none' || ['counter', 'myth_fact', 'title_card'].includes(shot.text) || sc.role === 'cta') return null
    if (typeof shot.number === 'string' && shot.number.trim()) return { main: shot.number.trim().slice(0, 12), sub: null }
    const srcs = [sc.headline, ...(sc.items || [])].map((x) => String(x || ''))
    const unit = /\d+(?:[.,]\d+)?\s?(?:mm²|mm2|m²|m2|sqm|mm|cm|kg|kilos?|%|pcs|bags?|sako)(?![a-z])/i
    const gauge = srcs.map((t) => /#\s?\d{1,2}\b/.exec(t)).find(Boolean)
    const withUnit = srcs.map((t) => unit.exec(t)).find(Boolean)
    if (gauge) return { main: gauge[0].replace(/\s/g, ''), sub: withUnit ? withUnit[0].replace(/mm2\b/i, 'mm²') : null }
    if (withUnit) return { main: withUnit[0].replace(/mm2\b/i, 'mm²'), sub: null }
    const bare = /(^|\s)(\d+(?:[.,]\d+)?)(?=\s|$)/.exec(srcs[0])
    return bare ? { main: bare[2], sub: null } : null
  }
  /** Extruded text (bevelled, with a dark offset backing so it reads on any background). "²" is drawn as a small raised 2. */
  function textMesh(str, size, color) {
    const g = new THREE.Group(), bits = String(str).split('²')
    let x = 0
    const add = (txt, sz, dy) => {
      const geo = new THREE.TextGeometry(txt, { font: NUM_FONT, size: sz, height: sz * 0.34, curveSegments: 5, bevelEnabled: true, bevelThickness: sz * 0.05, bevelSize: sz * 0.035, bevelSegments: 2 })
      geo.computeBoundingBox()
      const bx = geo.boundingBox, w = bx.max.x - bx.min.x
      // Coloured faces, dark extruded sides: each letter reads crisply from any angle (like a real sign).
      const m = new THREE.Mesh(geo, [toon(color), toon(0x2b2d36)]); m.position.set(x - bx.min.x, dy, 0); m.castShadow = true
      const back = new THREE.Mesh(geo, INK_SOLID); back.position.set(m.position.x + sz * 0.06, dy - sz * 0.07, -sz * 0.14)
      g.add(back, m); x += w + sz * 0.1
    }
    bits.forEach((b, k) => { if (b) add(b, size, 0); if (k < bits.length - 1) add('2', size * 0.5, size * 0.52) })
    g.children.forEach((c) => { c.position.x -= x / 2 })
    return g
  }
  function numberObj(n) {
    const g = new THREE.Group()
    const main = textMesh(n.main, 0.62, SKIN.numberColor ?? 0xffbf1f); main.position.y = n.sub ? 0.5 : 0.08; g.add(main)
    if (n.sub) { const s = textMesh(n.sub, 0.3, 0xffffff); s.position.y = 0.06; g.add(s) }
    return g
  }

  // ── Locations ───────────────────────────────────────────────────────────
  // Each builder adds its set to g and returns anchors: interior (camera
  // stays inside), roof {x,y,z} for objects placed on_roof, wall z for on_wall.
  const groundDisc = (g, color, r = 60) => { const m = new THREE.Mesh(new THREE.CircleGeometry(r, 48), toon(color)); m.rotation.x = -Math.PI / 2; m.receiveShadow = true; g.add(m); return m }
  const strip = (g, w, d, color, x = 0, z = 0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), toon(color)); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.004, z); m.receiveShadow = true; g.add(m); return m }
  const win = (w, h) => new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.05), WINDOW)
  function treeRing(g, n, rmin = 7, kinds = 0.6) {
    for (let k = 0; k < n; k++) {
      const ang = -2.5 + rnd() * 2.0, r = rmin + rnd() * 7
      g.add(tree(Math.cos(ang) * r * (rnd() > 0.5 ? 1 : -1), -Math.abs(Math.sin(ang)) * r - 2, 0.9 + rnd() * 0.6, rnd() > kinds ? 'palm' : 'round'))
    }
  }
  function smallHouse(color = 0xf2e8cf, roof = 0xb3412b) {
    const h = PROPS.house(); h.traverse((o) => { if (o.isMesh && o.material?.color && o.material.color.getHex() === tintColor(0xf2e8cf).getHex() && color !== 0xf2e8cf) o.material = toon(color) })
    return h
  }
  function shelf(colors) {
    const g = new THREE.Group()
    g.add(at(box(2.4, 2.2, 0.5, 0x8d6e4f, { th: 0.02 }), 0, 1.1, 0))
    for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) {
      const col = colors[(r * 6 + c) % colors.length]
      g.add(at(cyl(0.12, 0.12, 0.3, col, { th: 0.012 }, 10), -1.0 + c * 0.4, 0.38 + r * 0.5, 0.18))
    }
    return g
  }
  function roomShell(g, floor, wall, opts = {}) {
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), opts.floorTex ? new THREE.MeshToonMaterial({ map: opts.floorTex, gradientMap: ramp }) : toon(floor))
    fl.rotation.x = -Math.PI / 2; fl.receiveShadow = true; g.add(fl)
    const back = new THREE.Mesh(new THREE.PlaneGeometry(9, 4.2), opts.wallTex ? new THREE.MeshToonMaterial({ map: opts.wallTex, gradientMap: ramp }) : toon(wall))
    back.position.set(0, 2.1, -2.8); back.receiveShadow = true; g.add(back)
    ;[-1, 1].forEach((sd) => { const side = new THREE.Mesh(new THREE.PlaneGeometry(9, 4.2), toon(new THREE.Color(wall).multiplyScalar(0.92).getHex())); side.position.set(sd * 4.2, 2.1, 1.2); side.rotation.y = -sd * Math.PI / 2; side.receiveShadow = true; g.add(side) })
  }
  const tileTex = (a, b, n = 8) => canvasTex(512, 512, (g) => { for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { g.fillStyle = (r + c) % 2 ? a : b; g.fillRect(c * 512 / n, r * 512 / n, 512 / n, 512 / n) } g.strokeStyle = 'rgba(0,0,0,.15)'; g.lineWidth = 3; for (let i = 0; i <= n; i++) { g.beginPath(); g.moveTo(i * 512 / n, 0); g.lineTo(i * 512 / n, 512); g.stroke(); g.beginPath(); g.moveTo(0, i * 512 / n); g.lineTo(512, i * 512 / n); g.stroke() } })

  const LOCATION = {
    store_front(g) { groundDisc(g, SKIN.path); const lawn = new THREE.Mesh(new THREE.RingGeometry(9, 60, 48), toon(SKIN.grass)); lawn.rotation.x = -Math.PI / 2; lawn.position.y = 0.005; g.add(lawn); g.add(at(store(), 0, 0, -3.4)); treeRing(g, 7); return { roof: { x: 0, y: 3.4, z: -2.6 }, wall: -1.8 } },
    store_aisle(g) {
      roomShell(g, 0xcfc7b8, 0xf1ece2)
      g.add(at(shelf([0x2f7fd8, 0xe63946, 0xffc300, 0xf1faee, 0x2f9e44]), -2.4, 0, -2.3)); g.add(at(shelf([0xf28c28, 0xcfd8dc, 0x2f7fd8, 0x9c6644]), 2.4, 0, -2.3))
      g.add(at(box(2.2, 1.0, 0.7, 0xc1121f), 0, 0.5, -2.2))
      const sign = flat(labelTex('SYD', '#c1121f', '#fff'), 1.4, 0.7, { x: 0, y: 3.2, z: -2.78 }); g.add(sign)
      return { interior: true, wall: -2.6, roof: { x: 0, y: 2.4, z: -2.2 } }
    },
    yard_stockpile(g) {
      groundDisc(g, 0xb9ad96); treeRing(g, 6)
      g.add(at(PROPS.rebar(), -2.6, 0, -2.2)); g.add(at(PROPS.lumber(), -2.6, 0.24, -2.2)); g.add(at(PROPS.hollow_block(), 2.6, 0, -2.4)); g.add(at(PROPS.hollow_block(), 3.2, 0, -2.0))
      g.add(at(PROPS.sand(), -3.6, 0, -0.8)); g.add(at(PROPS.gravel(), 3.8, 0, -0.6))
      for (let i = 0; i < 4; i++) g.add(at(box(1.2, 0.04, 1.6, 0xb9c6cf, { th: 0.012 }), 0.6, 0.03 + i * 0.05, -3.4))
      g.add(at(PROPS.truck(), -0.5, 0, -5.2, 0.2))
      return { wall: -2.2, roof: { x: 0.6, y: 0.3, z: -3.4 } }
    },
    house_front(g) { groundDisc(g, SKIN.grass); strip(g, 1.4, 6, 0xc9b79c, 0.6, 0.5); g.add(at(PROPS.house(), 0, 0, -3.2)); g.add(at(PROPS.fence(), -3.2, 0, -1.6, 0.3)); g.add(at(PROPS.fence(), 3.4, 0, -1.6, -0.3)); treeRing(g, 8); return { roof: { x: 0, y: 2.3, z: -2.9 }, wall: -2.15 } },
    house_construction(g) {
      groundDisc(g, 0xa89b84); treeRing(g, 6)
      const t = canvasTex(256, 256, (c) => { c.fillStyle = '#b8b3a7'; c.fillRect(0, 0, 256, 256); c.strokeStyle = '#8a857a'; c.lineWidth = 4; for (let r = 0; r < 8; r++) for (let k = -1; k < 3; k++) c.strokeRect(k * 128 + (r % 2) * 64, r * 32, 128, 32) })
      const wallM = new THREE.MeshToonMaterial({ map: t, gradientMap: ramp })
      ;[[-1.5, 1.6, 2.6], [1.6, 1.1, 2.4]].forEach(([x, h, w]) => { const wl = part(new THREE.BoxGeometry(w, h, 0.2), wallM); wl.position.set(x, h / 2, -2.6); g.add(wl) })
      for (let i = 0; i < 6; i++) g.add(at(cyl(0.02, 0.02, 1.2, 0x8b5a3c, { outline: false }), -2.6 + i * 1.0, 2.0, -2.6))
      ;[-3, 3].forEach((x) => { g.add(at(cyl(0.04, 0.04, 3.2, 0x9ca3af, {}), x, 1.6, -2.1)); g.add(at(cyl(0.04, 0.04, 3.2, 0x9ca3af, {}), x, 1.6, -3.1)) })
      g.add(at(box(6.2, 0.06, 1.0, 0xd9b382), 0, 2.3, -2.6))
      return { wall: -2.45, roof: { x: 0, y: 2.4, z: -2.6 } }
    },
    roof_top(g) {
      const deck = corrugated(14, 10, 0xb9c6cf, 40); deck.rotation.x = -Math.PI / 2; deck.position.y = 0.0; g.add(deck)
      for (let i = 0; i < 6; i++) { const h = smallHouse(); h.position.set(-9 + i * 3.6, -3.2, -9 - (i % 2) * 3); g.add(h) }
      treeRing(g, 6, 10)
      return { roof: { x: 0, y: 0.05, z: 0 }, wall: -1.5 }
    },
    living_room(g) {
      roomShell(g, 0xc8a27a, 0xf3e6cf, { floorTex: canvasTex(512, 512, (c) => { c.fillStyle = '#c8a27a'; c.fillRect(0, 0, 512, 512); c.strokeStyle = '#a5825d'; c.lineWidth = 5; for (let k = 0; k < 8; k++) { c.beginPath(); c.moveTo(0, k * 64); c.lineTo(512, k * 64); c.stroke() } }) })
      const ceil = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), toon(0xefe6d6)); ceil.rotation.x = Math.PI / 2; ceil.position.y = 3.6; g.add(ceil)
      const sofa = new THREE.Group(); sofa.add(at(box(2.4, 0.45, 0.9, 0x5c7cfa), 0, 0.35, 0)); sofa.add(at(box(2.4, 0.7, 0.25, 0x4c6ef5), 0, 0.75, -0.35)); sofa.add(at(box(0.25, 0.6, 0.9, 0x4c6ef5), -1.2, 0.5, 0)); sofa.add(at(box(0.25, 0.6, 0.9, 0x4c6ef5), 1.2, 0.5, 0)); sofa.position.set(-1.4, 0, -2.1); g.add(sofa)
      g.add(at(box(1.0, 0.4, 0.6, 0x9c6644), 1.2, 0.2, -1.6)); const w = win(1.4, 1.1); w.position.set(1.6, 2.0, -2.75); g.add(w)
      g.add(at(box(0.5, 0.7, 0.05, 0x9c6644, { th: 0.015 }), -2.6, 2.2, -2.75))
      return { interior: true, wall: -2.6, roof: { x: 0, y: 3.5, z: -1 } }
    },
    kitchen(g) {
      roomShell(g, 0, 0xfff3e0, { floorTex: tileTex('#e9e4dc', '#d6cfc4'), wallTex: tileTex('#ffffff', '#eef6f8', 12) })
      g.add(at(box(4.2, 1.0, 0.8, 0x9c6644), 0, 0.5, -2.35)); g.add(at(box(4.3, 0.06, 0.9, 0xe7e5e4, { th: 0.015 }), 0, 1.03, -2.35))
      g.add(at(PROPS.faucet(), 0.6, 1.03, -2.55)); const w = win(1.6, 1.1); w.position.set(-1.2, 2.2, -2.75); g.add(w)
      g.add(at(cyl(0.2, 0.2, 0.25, 0x495057, {}, 14), -1.4, 1.2, -2.35))
      return { interior: true, wall: -2.6, roof: { x: 0, y: 2.9, z: -2.4 } }
    },
    bathroom(g) {
      roomShell(g, 0, 0xffffff, { floorTex: tileTex('#cfe8f0', '#b7dbe6', 10), wallTex: tileTex('#f8fbfc', '#e3f1f5', 12) })
      g.add(at(box(0.9, 0.8, 0.6, 0xf8f9fa), -1.6, 0.4, -2.4)); g.add(at(PROPS.faucet(), -1.6, 0.8, -2.6))
      g.add(at(cyl(0.3, 0.26, 0.45, 0x4dabf7, {}, 16), 1.4, 0.23, -2.2)); g.add(at(PROPS.pvc_pipe(), 0.6, 0, -2.55))
      return { interior: true, wall: -2.6, roof: { x: 0, y: 2.9, z: -2.4 } }
    },
    farm_piggery(g) { groundDisc(g, SKIN.grass); strip(g, 5, 3.2, 0x7a5a3a, 2.0, -2.2); g.add(at(farmHut(), -2.6, 0, -3.6, 0.3)); g.add(at(PROPS.fence(), 2.0, 0, -0.8)); g.add(at(PROPS.pig(), 1.6, 0, -2.4)); g.add(at(PROPS.pig(), 2.9, 0, -2.0, 0.8)); treeRing(g, 8, 7, 0.4); return { roof: { x: -2.6, y: 2.9, z: -3.6 }, wall: -2.2 } },
    poultry_house(g) {
      groundDisc(g, SKIN.grass); treeRing(g, 7, 7, 0.4)
      const shed = new THREE.Group(); shed.add(at(box(4.4, 0.5, 2.4, 0xa9a69c), 0, 0.25, 0)); const cw = PROPS.cyclone_wire(); cw.scale.set(2, 1, 1); cw.position.set(0, 0.4, 1.2); shed.add(cw)
      shed.add(pitched(4.8, 1.5, 0.45, 0xb9c6cf, 1.9)); shed.add(at(box(0.1, 1.9, 0.1, 0x9c6644), -2.1, 0.95, 1.1)); shed.add(at(box(0.1, 1.9, 0.1, 0x9c6644), 2.1, 0.95, 1.1))
      shed.position.set(0, 0, -3.4); g.add(shed)
      for (let i = 0; i < 4; i++) g.add(at(PROPS.chicken(), -1.6 + i * 1.1, 0, -1.2 + (i % 2) * 0.5, i))
      return { roof: { x: 0, y: 2.4, z: -3.4 }, wall: -2.2 }
    },
    farm_road(g) {
      groundDisc(g, 0x86b44e); strip(g, 3, 60, 0xb8956a, 0, 0)
      for (let i = 0; i < 10; i++) g.add(tree((i % 2 ? 1 : -1) * (3 + (i % 3)), -2 - i * 3.2, 1 + rnd() * 0.4, 'palm'))
      const moto = new THREE.Group(); moto.add(at(cyl(0.28, 0.28, 0.1, 0x27272a, { rx: Math.PI / 2 }, 16), -0.55, 0.28, 0)); moto.add(at(cyl(0.28, 0.28, 0.1, 0x27272a, { rx: Math.PI / 2 }, 16), 0.55, 0.28, 0)); moto.add(at(box(1.0, 0.3, 0.3, 0xe63946), 0, 0.62, 0)); moto.add(at(box(0.5, 0.12, 0.32, 0x212529), -0.15, 0.82, 0))
      moto.position.set(2.2, 0, -1.6); moto.rotation.y = 0.5; g.add(moto)
      return { roof: { x: 0, y: 1.5, z: -2 }, wall: -2 }
    },
    barangay_street(g) {
      groundDisc(g, 0x8cc63f); strip(g, 60, 3.2, 0x9b9488, 0, -0.6)
      ;[[-6, 0xf2e8cf], [-2.4, 0xffd8a8], [1.6, 0xd0ebff], [5.4, 0xf2e8cf]].forEach(([x, col], i) => { const h = smallHouse(col); h.position.set(x, 0, -5 - (i % 2) * 0.8); h.scale.setScalar(0.95); g.add(h) })
      const sari = new THREE.Group(); sari.add(at(box(2.2, 1.8, 1.4, 0x74c0fc), 0, 0.9, 0)); sari.add(at(box(2.4, 0.1, 1.0, 0xe63946), 0, 1.9, 0.6)); sari.add(flat(labelTex('SARI-SARI', '#fff', '#e63946'), 1.8, 0.45, { x: 0, y: 1.55, z: 0.72 })); sari.position.set(-3.6, 0, -2.6); g.add(sari)
      g.add(at(cyl(0.06, 0.06, 3, 0x495057), 4, 1.5, -2.6)); g.add(at(box(0.9, 0.6, 0.05, 0xffffff), 4, 3.0, -2.5)); g.add(at(part(new THREE.TorusGeometry(0.24, 0.025, 6, 18), 0xe8590c), 4, 2.75, -2.25, 0))
      treeRing(g, 5, 9)
      return { roof: { x: 1.6, y: 2.3, z: -5 }, wall: -3 }
    },
    plaza_church(g) {
      groundDisc(g, 0xd9cdb4); treeRing(g, 8, 6, 0.7)
      const ch = new THREE.Group()
      ch.add(at(box(5, 4.2, 2.4, 0xe9d8a6), 0, 2.1, 0)); ch.add(at(gable(5, 1.8, 2.38, 0xe9d8a6), 0, 5.1, 0))
      ch.add(at(box(1.4, 6.6, 1.4, 0xe0cc92), 3.4, 3.3, 0.2)); ch.add(at(cyl(0.001, 0.9, 1.2, 0x9c3826, {}, 4), 3.4, 7.2, 0.2))
      ch.add(at(box(1.3, 2.2, 0.08, 0x6b4f32), 0, 1.1, 1.22)); const rw = win(0.9, 0.9); rw.position.set(0, 3.4, 1.22); ch.add(rw)
      ch.position.set(-0.6, 0, -6); g.add(ch)
      return { roof: { x: 0, y: 2.0, z: -3 }, wall: -3 }
    },
    old_times(g) { const r = LOCATION.workshop(g); return r },
    workshop(g) {
      groundDisc(g, 0xb59f7b); treeRing(g, 5, 8, 0.5)
      g.add(at(box(2.6, 0.12, 1.0, 0xa0703c), 0, 1.0, -1.8)); ;[[-1.1, -1.4], [1.1, -1.4], [-1.1, -2.2], [1.1, -2.2]].forEach(([x, z]) => g.add(at(box(0.1, 1.0, 0.1, 0x7a5230), x, 0.5, z)))
      g.add(at(PROPS.hammer(), -0.6, 1.06, -1.8)); g.add(at(PROPS.nails(), 0.5, 1.06, -1.8)); g.add(at(PROPS.lumber(), 0, 0, -3.2))
      const shed = new THREE.Group(); shed.add(pitched(6, 2, 0.35, 0x9c6644, 2.6)); ;[[-2.8, -1], [2.8, -1], [-2.8, 1], [2.8, 1]].forEach(([x, z]) => shed.add(at(box(0.12, 2.6, 0.12, 0x7a5230), x, 1.3, z))); shed.position.set(0, 0, -2); g.add(shed)
      return { roof: { x: 0, y: 1.1, z: -1.8 }, wall: -2.4 }
    },
    site_slab(g) {
      groundDisc(g, 0xa89b84); treeRing(g, 6)
      g.add(at(box(5, 0.12, 3, 0x9e9e9e, { th: 0.02 }), 0, 0.06, -2.2)); g.add(at(PROPS.formwork(), 2.8, 0, -1.4)); g.add(at(PROPS.rebar(), -3, 0, -0.8, 0.4))
      const mixer = new THREE.Group(); mixer.add(at(cyl(0.45, 0.6, 0.9, 0xf28c28, { rz: 0.5 }, 14), 0, 1.0, 0)); mixer.add(at(box(0.8, 0.5, 0.6, 0x495057), 0, 0.3, 0)); mixer.position.set(-2.8, 0, -3); g.add(mixer)
      return { roof: { x: 0, y: 0.15, z: -2.2 }, wall: -2.4 }
    },
  }
  const LOC_FALLBACK = { hook: 'house_front', problem: 'house_front', solution: 'store_front', product: 'store_aisle', proof: 'yard_stockpile', cta: 'store_front' }

  // ── Effects: each returns { obj, update(local, dur) } placed around a focus point ──
  const spriteCache = {}
  function iconSprite(kind, size = 0.6) {
    const tex = spriteCache[kind] || (spriteCache[kind] = canvasTex(256, 256, (g) => {
      g.lineCap = 'round'; g.lineJoin = 'round'
      const ink = '#18181b'
      if (kind === 'star') { g.fillStyle = '#fff6bf'; g.strokeStyle = '#ffd43b'; g.lineWidth = 10; g.beginPath(); for (let i = 0; i < 8; i++) { const r = i % 2 ? 40 : 110, a = (i / 8) * Math.PI * 2; g.lineTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r) } g.closePath(); g.fill(); g.stroke() }
      else if (kind === 'x') { g.strokeStyle = ink; g.lineWidth = 64; g.beginPath(); g.moveTo(50, 50); g.lineTo(206, 206); g.moveTo(206, 50); g.lineTo(50, 206); g.stroke(); g.strokeStyle = '#e03131'; g.lineWidth = 40; g.stroke() }
      else if (kind === 'check') { g.fillStyle = '#2f9e44'; g.strokeStyle = ink; g.lineWidth = 12; g.beginPath(); g.arc(128, 128, 110, 0, Math.PI * 2); g.fill(); g.stroke(); g.strokeStyle = '#fff'; g.lineWidth = 30; g.beginPath(); g.moveTo(70, 132); g.lineTo(112, 174); g.lineTo(190, 86); g.stroke() }
      else if (kind === 'arrow') { g.fillStyle = '#ffd43b'; g.strokeStyle = ink; g.lineWidth = 12; g.beginPath(); g.moveTo(128, 236); g.lineTo(40, 130); g.lineTo(96, 130); g.lineTo(96, 20); g.lineTo(160, 20); g.lineTo(160, 130); g.lineTo(216, 130); g.closePath(); g.fill(); g.stroke() }
      else if (kind === 'question') { g.fillStyle = '#fff'; g.strokeStyle = ink; g.lineWidth = 14; g.font = `800 220px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.strokeText('?', 128, 140); g.fillText('?', 128, 140) }
      else if (kind === 'heart') { g.fillStyle = '#ff6b81'; g.strokeStyle = ink; g.lineWidth = 12; g.beginPath(); g.moveTo(128, 220); g.bezierCurveTo(20, 140, 30, 40, 128, 80); g.bezierCurveTo(226, 40, 236, 140, 128, 220); g.fill(); g.stroke() }
      else if (kind === 'z') { g.fillStyle = '#a5d8ff'; g.strokeStyle = ink; g.lineWidth = 12; g.font = `800 200px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.strokeText('Z', 128, 140); g.fillText('Z', 128, 140) }
      else if (kind === 'anger') {
        // The cartoon "anger vein": four curved notches bending toward the centre.
        g.strokeStyle = '#e03131'; g.lineWidth = 26; g.lineCap = 'round'
        ;[[1, 1], [-1, 1], [-1, -1], [1, -1]].forEach(([dx, dy]) => { const cx = 128 + dx * 62, cy = 128 + dy * 62, a = Math.atan2(-dy, -dx); g.beginPath(); g.arc(cx, cy, 40, a - Math.PI / 2.6, a + Math.PI / 2.6); g.stroke() })
      }
      else if (kind === 'clock') { g.fillStyle = '#fff'; g.strokeStyle = ink; g.lineWidth = 14; g.beginPath(); g.arc(128, 128, 104, 0, Math.PI * 2); g.fill(); g.stroke(); for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; g.beginPath(); g.moveTo(128 + Math.cos(a) * 80, 128 + Math.sin(a) * 80); g.lineTo(128 + Math.cos(a) * 94, 128 + Math.sin(a) * 94); g.stroke() } }
      else if (kind === 'bolt') { g.fillStyle = '#ffe066'; g.strokeStyle = '#fff'; g.lineWidth = 6; g.beginPath(); g.moveTo(150, 0); g.lineTo(80, 130); g.lineTo(130, 130); g.lineTo(90, 256); g.lineTo(190, 100); g.lineTo(138, 100); g.lineTo(180, 0); g.closePath(); g.fill(); g.stroke() }
      else if (kind === 'smoke') { const gr = g.createRadialGradient(128, 128, 10, 128, 128, 120); gr.addColorStop(0, 'rgba(70,72,78,.9)'); gr.addColorStop(0.6, 'rgba(95,98,105,.55)'); gr.addColorStop(1, 'rgba(110,112,118,0)'); g.fillStyle = gr; g.fillRect(0, 0, 256, 256) }
      else if (kind === 'dust') { const gr = g.createRadialGradient(128, 128, 10, 128, 128, 120); gr.addColorStop(0, 'rgba(230,220,200,.95)'); gr.addColorStop(1, 'rgba(230,220,200,0)'); g.fillStyle = gr; g.fillRect(0, 0, 256, 256) }
      else if (kind === 'glow') { const gr = g.createRadialGradient(128, 128, 10, 128, 128, 128); gr.addColorStop(0, 'rgba(255,240,170,.9)'); gr.addColorStop(1, 'rgba(255,240,170,0)'); g.fillStyle = gr; g.fillRect(0, 0, 256, 256) }
      else if (kind === 'heat') { g.strokeStyle = 'rgba(255,140,60,.9)'; g.lineWidth = 14; for (let k = 0; k < 3; k++) { g.beginPath(); for (let y = 230; y > 20; y -= 10) g.lineTo(70 + k * 58 + Math.sin(y / 22) * 14, y); g.stroke() } }
    }))
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }))
    sp.scale.set(size, size, 1)
    return sp
  }
  const hand = (castFig) => castFig ? castFig.position : new THREE.Vector3()

  function makeEffect(kind, ctx) {
    const g = new THREE.Group()
    const F = ctx.focus, head = ctx.headOf
    const many = (n, make) => Array.from({ length: n }, (_, i) => { const o = make(i); g.add(o); return o })
    switch (kind) {
      case 'rain': {
        const pos = new Float32Array(360 * 6)
        for (let k = 0; k < 360; k++) { const x = F.x + (rnd() - 0.5) * 14, y = rnd() * 8, z = (rnd() - 0.5) * 10 - 1; pos.set([x, y, z, x - 0.05, y - 0.4, z], k * 6) }
        const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
        const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.75 })); g.add(lines)
        return { obj: g, update: (t) => { lines.position.y = -((t * 10) % 8) } }
      }
      case 'drip': case 'splash': {
        const drops = many(kind === 'splash' ? 10 : 5, () => ball(0.06, 0x4dabf7, { outline: false }, 8))
        return { obj: g, update: (t) => drops.forEach((d, i) => {
          if (kind === 'splash') { const k = ((t * 0.9 + i * 0.07) % 1); const a = i / drops.length * Math.PI * 2; d.position.set(F.x + Math.cos(a) * k * 0.9, 0.1 + Math.sin(k * Math.PI) * 0.7, F.z + Math.sin(a) * k * 0.5); return }
          const k = ((t * 1.1 + i / drops.length) % 1); d.position.set(F.x + (i - 2) * 0.35, 2.4 - k * 2.4, F.z + 0.3); d.scale.setScalar(1 - k * 0.3)
        }) }
      }
      case 'sparkle': {
        const st = many(7, () => iconSprite('star', 0.35))
        return { obj: g, update: (t) => st.forEach((s, i) => { const a = i * 0.9 + t * 0.8; s.position.set(F.x + Math.cos(a) * 0.9, 0.9 + Math.sin(i * 1.7 + t * 2) * 0.6 + 0.4, F.z + Math.sin(a) * 0.5 + 0.3); const p = (Math.sin(t * 6 + i * 2) + 1) / 2; s.scale.setScalar(0.12 + p * 0.3) }) }
      }
      case 'smoke': {
        const S = ctx.smokeAt || ctx.markAt
        const ps = many(9, () => iconSprite('smoke', 0.5))
        return { obj: g, update: (t) => ps.forEach((s, i) => { const k = ((t * 0.45 + i / 9) % 1); s.position.set(S.x + Math.sin(i * 2.1 + t * 1.3) * (0.08 + k * 0.35), S.y + k * 1.6, S.z + 0.1); s.scale.setScalar(0.3 + k * 1.1); s.material.opacity = (1 - k) * 0.85 }) }
      }
      case 'dust': {
        const ps = many(6, () => iconSprite('dust', 0.6))
        return { obj: g, update: (t) => ps.forEach((s, i) => { const k = ((t * 0.7 + i / 6) % 1); s.position.set(F.x + (i - 2.5) * 0.3 + k * (i - 2.5) * 0.3, 0.2 + k * 0.6, F.z + 0.5); s.scale.setScalar(0.3 + k * 1.2); s.material.opacity = 1 - k }) }
      }
      case 'confetti': {
        const cols = [0xe63946, 0xffd43b, 0x2f9e44, 0x4dabf7, 0xf06595]
        const ps = many(40, (i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.08, 0.13), new THREE.MeshBasicMaterial({ color: cols[i % 5], side: THREE.DoubleSide })); return m })
        const seeds = ps.map(() => [rnd() - 0.5, rnd(), rnd() - 0.5, rnd() * 6])
        return { obj: g, update: (t) => ps.forEach((p, i) => { const [sx, sy, sz, ph] = seeds[i]; const k = ((t * 0.35 + sy) % 1); p.position.set(F.x + sx * 5 + Math.sin(t * 2 + ph) * 0.3, 4.2 - k * 4.2, F.z + sz * 3 + 0.5); p.rotation.set(t * 3 + ph, t * 2 + ph, 0) }) }
      }
      case 'x_mark': case 'check_burst': {
        const s = iconSprite(kind === 'x_mark' ? 'x' : 'check', 1.0); g.add(s)
        const rays = kind === 'check_burst' ? many(8, () => iconSprite('star', 0.3)) : []
        const P = ctx.markAt
        return { obj: g, update: (t, dur) => {
          const p = back((t - dur * 0.3) / 0.35); s.scale.setScalar(Math.max(0.001, p) * 1.0); s.position.set(P.x, P.y + 0.3, P.z + 0.4)
          rays.forEach((r, i) => { const a = i / 8 * Math.PI * 2, k = clamp((t - dur * 0.3) / 0.6); r.position.set(P.x + Math.cos(a) * k * 1.1, P.y + 0.3 + Math.sin(a) * k * 1.1, P.z + 0.4); r.material.opacity = 1 - k })
        } }
      }
      case 'arrows': {
        const a = iconSprite('arrow', 0.6); g.add(a)
        const P = ctx.markAt
        return { obj: g, update: (t) => a.position.set(P.x, P.y + 0.7 + Math.abs(Math.sin(t * 5)) * 0.25, P.z + 0.3) }
      }
      case 'lightning': {
        const b = iconSprite('bolt', 2.4); g.add(b)
        return { obj: g, update: (t) => { const on = (t % 2.3) < 0.12 || ((t % 2.3) > 0.2 && (t % 2.3) < 0.27); b.visible = on; b.position.set(F.x + 1.5, 4.5, F.z - 4); ctx.flash(on ? 0.5 : 0) } }
      }
      case 'clock': {
        const c = iconSprite('clock', 0.9); g.add(c)
        const handM = new THREE.Mesh(new THREE.PlaneGeometry(0.04, 0.3), new THREE.MeshBasicMaterial({ color: 0x18181b, depthTest: false })); handM.renderOrder = 11; g.add(handM)
        const P = head(0)
        return { obj: g, update: (t) => { c.position.set(P.x + 0.8, P.y + 0.7, P.z + 0.2); handM.position.set(P.x + 0.8, P.y + 0.7, P.z + 0.25); handM.rotation.z = -t * 4; handM.geometry.translate(0, 0, 0) } }
      }
      case 'coins': {
        const ps = many(10, () => cyl(0.1, 0.1, 0.03, 0xffc300, { th: 0.01, rx: Math.PI / 2 }, 14))
        const seeds = ps.map(() => [rnd() - 0.5, rnd()])
        return { obj: g, update: (t) => ps.forEach((p, i) => { const k = ((t * 0.6 + seeds[i][1]) % 1); p.position.set(F.x + seeds[i][0] * 2, 3 - k * 2.9, F.z + 0.5); p.rotation.y = t * 6 + i }) }
      }
      case 'question_marks': case 'hearts': case 'zzz': case 'anger': case 'heat': {
        const kindMap = { question_marks: 'question', hearts: 'heart', zzz: 'z', anger: 'anger', heat: 'heat' }
        const ps = many(kind === 'anger' ? 1 : 3, () => iconSprite(kindMap[kind], 0.45))
        const P = head(0)
        return { obj: g, update: (t) => ps.forEach((p, i) => {
          if (kind === 'anger') { p.position.set(P.x + 0.35, P.y + 0.45, P.z + 0.3); p.scale.setScalar(0.35 + Math.abs(Math.sin(t * 8)) * 0.12); return }
          const k = ((t * 0.5 + i / 3) % 1); p.position.set(P.x + 0.4 + i * 0.2 + Math.sin(t * 3 + i) * 0.08, P.y + 0.4 + k * 0.9, P.z + 0.3); p.material.opacity = 1 - k * 0.8
        }) }
      }
      case 'speed_lines': return { obj: g, update: () => {}, overlay: 'speed' }
      default: return null
    }
  }

  // ── Shots → sets ────────────────────────────────────────────────────────
  /** A shot for scenes from older storyboards (role + character + props only). */
  function legacyShot(sc, i) {
    const role = sc.role || 'proof'
    const farm = sc.character?.cast === 'ramon' && ['hook', 'problem', 'proof'].includes(role)
    const props = (sc.props || []).length ? sc.props : role === 'product' && data.product?.prop ? [data.product.prop] : []
    const hl = role === 'problem' ? 'warn' : role === 'solution' || role === 'product' ? 'ok' : 'none'
    const hero = (role === 'solution' || role === 'product') && props.find((p) => p !== 'rain_cloud' && p !== 'sun')
    return {
      location: farm ? 'farm_piggery' : LOC_FALLBACK[role] || 'store_front',
      time: 'afternoon', weather: props.includes('rain_cloud') ? 'rain' : 'clear',
      size: { hook: 'wide', problem: 'medium', solution: 'medium', product: 'close_up', proof: 'medium', cta: 'wide' }[role] || 'medium',
      move: { hook: 'push_in', problem: 'handheld', solution: 'orbit_right', product: 'orbit_left', proof: 'pan_right', cta: 'pull_out' }[role] || 'push_in',
      cast: sc.character ? [{ cast: sc.character.cast, action: POSE_ACTION[sc.character.pose] || 'stand', mood: sc.character.mood, position: props.length ? 'left' : 'center' }] : [],
      props: props.filter((p) => p !== 'rain_cloud' && p !== 'sun').map((id) => ({ id, placement: id === hero ? 'pedestal' : 'ground', action: 'none', highlight: hl })),
      effects: props.includes('rain_cloud') ? ['rain'] : [],
      text: 'karaoke', transition: i === 0 ? 'cut' : 'flash', legacy: true,
    }
  }
  const POS_X = { left: -1.25, center: 0, right: 1.25, background: 0.7 }
  const PROP_SPOTS = [[1.15, 0.35], [-1.15, 0.35], [2.1, -0.6], [-2.1, -0.6], [0, -1.3], [0.55, 1.0]]

  const sets = scenes.map((sc, i) => {
    seed = 11 + i * 97
    const shot = sc.shot || legacyShot(sc, i)
    const g = new THREE.Group(); g.visible = false
    const loc = LOCATION[shot.location] ? shot.location : 'store_front'
    const anchors = LOCATION[loc](g) || {}
    if (SKIN.diorama) dioramaize(g)

    // Cast: positions, no two on the same spot.
    const taken = []
    const figs = (shot.cast || []).slice(0, 3).map((c) => {
      const fig = figure(c.cast)
      let x = POS_X[c.position] ?? 0
      const z = c.position === 'background' ? -1.6 : 0.6
      while (taken.some((t) => Math.abs(t - x) < 0.9)) x += x <= 0 ? -1.1 : 1.1
      taken.push(x)
      fig.position.set(x, 0, z); g.add(fig)
      fig.add(contactShadow(0.95, 0.7))
      return { ...c, fig, home: new THREE.Vector3(x, 0, z), dir: x < -0.1 ? -1 : 1 }
    })
    const figOf = (id) => figs.find((f) => f.cast === id)

    // Objects.
    const freeSpots = PROP_SPOTS.filter(([x]) => !taken.some((t) => Math.abs(t - x) < 0.75))
    let spot = 0
    const nextSpot = () => freeSpots[spot++] || PROP_SPOTS[(spot++) % PROP_SPOTS.length]
    const items = [], tags = [], effects = []
    const placed = []
    ;(shot.props || []).slice(0, 5).forEach((p, n) => {
      const obj = buildProp(p, sc); if (!obj) return
      const holder = new THREE.Group(); holder.add(obj)
      let parent = g
      const it = { p, obj, holder, delay: 0.15 + n * 0.14, kids: obj.children.slice() }
      if (p.placement === 'hands') {
        const f = figOf(p.holder) || figs[0]
        if (f) {
          parent = f.fig; obj.scale.setScalar(0.5)
          if (p.id === 'hammer' || p.id === 'paint_roller' || p.id === 'phone' || p.id === 'shovel') { f.fig.userData.limbs.armR.end.add(holder); parent = null; holder.rotation.x = Math.PI; obj.scale.setScalar(0.7) }
          else { holder.position.set(0, 0.95, 0.32); if (p.id === 'electrical_wire') { obj.scale.setScalar(0.72); holder.position.set(0, 0.78, 0.38) } }
        } else holder.position.set(...nextSpot().flatMap((v, k) => (k === 0 ? [v, 0] : [v])))
      } else if (p.placement === 'pedestal') {
        const ped = group(at(cyl(0.85, 0.95, 0.3, 0xffffff, { th: 0.03 }, 32), 0, 0.15, 0), at(cyl(0.96, 0.96, 0.06, 0xe63946, { th: 0.02 }, 32), 0, 0.05, 0))
        holder.add(ped); obj.position.y += 0.3; it.spin = true
        const x = figs.some((f) => Math.abs(f.home.x) < 0.5) ? (figs[0].home.x <= 0 ? 1.1 : -1.1) : 0
        holder.position.set(x, 0, 0.45)
      } else if (p.placement === 'on_roof' && anchors.roof) {
        holder.position.set(anchors.roof.x + (n % 2) * 0.6, anchors.roof.y, anchors.roof.z + 0.3); holder.rotation.x = -0.25
      } else if (p.placement === 'on_wall' || p.id === 'outlet') {
        // A wall section stands on the floor at the wall; outlets and fixtures hang on it.
        const [x] = nextSpot(); holder.position.set(x, p.id === 'wall' ? 0 : p.id === 'outlet' || p.id === 'electrical_wire' ? 1.05 : 1.0, (anchors.wall ?? -2) + (p.id === 'wall' ? 0.1 : 0.25))
      } else if (p.placement === 'stack') {
        const [x, z] = nextSpot(); holder.position.set(x, 0, z)
        const bb = new THREE.Box3().setFromObject(obj), h = bb.max.y - bb.min.y
        for (let k = 1; k < 3; k++) { const c = buildProp(p, sc); c.position.y = h * k; c.rotation.y = k * 0.2; holder.add(c) }
      } else {
        const [x, z] = nextSpot(); holder.position.set(x, 0, z)
      }
      if (parent) parent.add(holder)
      it.home = holder.position.clone()
      // Standing on the ground: a contact shadow under it, its own size.
      if (parent === g && holder.position.y < 0.05 && p.placement !== 'falling') {
        const bb = new THREE.Box3().setFromObject(obj), sx = Math.max(0.3, bb.max.x - bb.min.x), sz = Math.max(0.3, bb.max.z - bb.min.z)
        // Big things (a house, a truck) already cast a real shadow; a soft pool only reads under small ones.
        if (sx < 1.6 && sz < 1.6) {
        const cs = contactShadow(sx * 1.35, sz * 1.35); cs.position.x = (bb.min.x + bb.max.x) / 2 - holder.position.x; cs.position.z = (bb.min.z + bb.max.z) / 2 - holder.position.z; holder.add(cs)
        }
      }
      if (p.action === 'glow' || (it.spin && shot.effects?.includes('sparkle'))) { const halo = iconSprite('glow', 2.2); halo.position.y = 0.9; holder.add(halo); it.halo = halo }
      items.push(it)
      if (parent === g) placed.push(holder)
      // Name tag above it (not for objects in hands).
      // noLabel: post-image stills (the designer adds its own text).
      const label = p.noLabel ? null : p.label || wireLabel(p, sc) || (p.id === data.product?.prop && data.product?.name && p.highlight !== 'warn' ? data.product.name : LABELS[p.id])
      if (label && parent === g && (sc.role !== 'cta' || p.label)) {
        const bb = new THREE.Box3().setFromObject(holder)
        const kind = p.highlight === 'warn' ? 'warn' : p.highlight === 'ok' ? 'ok' : null
        const tag = tagSprite(String(label).slice(0, 24), kind)
        // Outlets: just above the plate (the wire run up the wall would put it far too high).
        let y = p.id === 'outlet' || (p.id === 'electrical_wire' && p.placement === 'on_wall') ? holder.position.y + 0.62 : bb.max.y + 0.15
        for (const o of tags) if (Math.abs(o.x - holder.position.x) < 1.3 && Math.abs(o.y - y) < 0.5) y = o.y + 0.55
        tags.push({ x: holder.position.x, y, tag, delay: it.delay + 0.4 })
        tag.position.set(holder.position.x, y, holder.position.z); g.add(tag)
      }
      if (p.action === 'drip') it.drip = true
    })

    // Older storyboards: number from the headline on a signboard.
    if (shot.legacy && sc.role !== 'cta') {
      const num = numberIn(sc.headline)
      if (num) { const sign = numberSign(num); const [x, z] = nextSpot(); sign.position.set(x, 0, z - 0.8); g.add(sign); items.push({ p: { action: 'none', placement: 'ground' }, obj: sign, holder: sign, delay: 0.3, home: sign.position.clone(), kids: [] }); placed.push(sign) }
    }

    // Passers-by outdoors.
    const extras = []
    if (!SKIN.diorama && !anchors.interior && loc !== 'roof_top' && loc !== 'old_times') {
      for (let e = 0; e < (loc === 'store_front' || loc === 'barangay_street' ? 2 : 1); e++) {
        const f = figure('extra', EXTRA_LOOKS[(i * 2 + e) % EXTRA_LOOKS.length]); f.scale.setScalar(0.92); g.add(f)
        extras.push({ fig: f, z: -2.6 - e * 1.5, dir: (i + e) % 2 ? 1 : -1, speed: 0.9 + e * 0.25, action: e % 2 ? 'carry' : 'walk_in' })
      }
    }

    // The scene's number in 3D, beside the subject (away from the first person), on the ground or at chest height in close shots.
    let number = null
    const num = numberOf(sc, shot)
    // (Toon close-ups are filled by a face: the speech bubble already says the number.)
    if (num && !(!SKIN.diorama && ['close_up', 'extreme_close_up', 'over_shoulder'].includes(shot.size))) {
      const obj = numberObj(num), close = ['close_up', 'extreme_close_up', 'over_shoulder'].includes(shot.size)
      const ref = figs[0] ? figs[0].home : (items.find((it) => it.holder.parent === g)?.holder.position ?? new THREE.Vector3(0, 0, 0))
      const away = figs[0] ? (figs[0].home.x <= 0 ? 1 : -1) : 1
      const sc_ = SKIN.diorama ? (close ? 0.45 : shot.size === 'wide' || shot.size === 'high_angle' ? 1.9 : 1.5) : shot.size === 'wide' || shot.size === 'high_angle' ? 1.0 : 0.72
      obj.scale.setScalar(sc_)
      // Diorama looks down from high up: lean the number back so it faces the camera.
      if (SKIN.diorama) obj.rotation.x = close ? -0.25 : -0.55
      // The first free spot beside the subject (not on a prop or a person).
      const occupied = [...figs.map((f) => f.home), ...items.filter((it) => it.holder.parent === g).map((it) => it.holder.position)]
      const step = close ? 0.62 : SKIN.diorama ? 1.85 : 1.3, z = (ref.z ?? 0) + (close ? 0.45 : SKIN.diorama ? 0.7 : 0.2)
      const xs = [away, -away, away * 1.6, -away * 1.6].map((k) => ref.x + k * step)
      const x = xs.find((cx) => occupied.every((o) => Math.abs(o.x - cx) > (close ? 0.45 : 0.95) || Math.abs(o.z - z) > 1.2)) ?? xs[0]
      obj.position.set(x, close ? 1.0 : 0.02, z)
      g.add(obj); number = { obj, home: obj.position.clone() }; placed.push(obj)
      if (!close) { const bb = new THREE.Box3().setFromObject(obj), cs = contactShadow((bb.max.x - bb.min.x) * 1.1, 0.7 * sc_); cs.position.set(obj.position.x, 0.012, obj.position.z); g.add(cs); number.shadow = cs }
      // Item pills that only repeat the number go (it's on screen already).
      const said = `${num.main} ${num.sub || ''}`.toLowerCase().replace(/\s+/g, '')
      if (sc.items) sc.items = sc.items.filter((x) => { const t = String(x).toLowerCase().replace(/\s+/g, '').replace('mm2', 'mm²'); return !t || !said.includes(t) })
    }

    // Who the shot is about, and how wide it must be to fit.
    const speaker = sc.speaker && figOf(sc.speaker)
    const pointer = figs.find((f) => f.action === 'point_at')
    const hero = items.find((it) => it.spin) || items.find((it) => it.p.highlight && it.p.highlight !== 'none' && it.holder.parent === g)
    const span = [Infinity, -Infinity]
    figs.forEach((f) => { span[0] = Math.min(span[0], f.home.x - 0.5); span[1] = Math.max(span[1], f.home.x + 0.5) })
    placed.forEach((h) => { const b = new THREE.Box3().setFromObject(h); if (isFinite(b.min.x) && b.max.y < 6) { span[0] = Math.min(span[0], b.min.x); span[1] = Math.max(span[1], b.max.x) } })
    // The 3D number needs breathing room (it stands nearer the camera than the set).
    if (number) { const b = new THREE.Box3().setFromObject(number.obj); span[0] = Math.min(span[0], b.min.x - 0.6); span[1] = Math.max(span[1], b.max.x + 0.6) }
    if (!isFinite(span[0])) { span[0] = -1; span[1] = 1 }
    const centre = (span[0] + span[1]) / 2
    // No people: the shot is about its first object (an outlet on the wall, a reel on the bench).
    const lead = !figs.length && !hero ? items.find((it) => it.holder.parent === g && it.p.id !== 'wall') : null
    const subject = speaker ? speaker.home : pointer && hero ? pointer.home.clone().lerp(hero.holder.position, 0.5) : hero && !figs.length ? hero.holder.position : lead ? lead.holder.position : figs[0] ? figs[0].home : new THREE.Vector3(centre, 0, 0)
    const subjectBox = !figs.length && (hero || lead) ? new THREE.Box3().setFromObject((hero || lead).holder) : null
    const focus = new THREE.Vector3(['close_up', 'extreme_close_up', 'over_shoulder'].includes(shot.size) ? subject.x : centre, 0, subject.z ?? 0)
    const need = Math.max(4.4, ((span[1] - span[0]) / 2 + 0.4) / (Math.tan((21 * Math.PI) / 180) * (W / H)))
    const markAt = hero ? hero.holder.position.clone().setY(new THREE.Box3().setFromObject(hero.holder).max.y) : new THREE.Vector3(focus.x, 1.6, focus.z)
    // Where smoke comes from: an outlet / wire on the wall, else the marked object.
    const smoker = items.find((it) => it.p.id === 'outlet' || (it.p.id === 'electrical_wire' && it.p.placement === 'on_wall'))
    const smokeAt = smoker ? smoker.holder.position.clone().add(new THREE.Vector3(0, 0.45, 0.15)) : markAt
    // Lines about smoke or fire near wiring get smoke even if the storyboard forgot it.
    if (smoker && /usok|umusok|smoke|sunog|nasunog|apoy|spark/i.test(sc.spoken || '') && !(shot.effects || []).includes('smoke')) shot.effects = [...(shot.effects || []), 'smoke']
    const ctxFx = {
      focus, markAt, smokeAt,
      headOf: (k) => (figs[k] ? figs[k].home.clone().setY(1.75) : new THREE.Vector3(focus.x, 1.8, focus.z)),
      flash: (v) => { flashBoost = Math.max(flashBoost, v) },
    }
    const fx = (shot.effects || []).map((k) => makeEffect(k, ctxFx)).filter(Boolean)
    items.filter((it) => it.drip).forEach((it) => { const e = makeEffect('drip', { ...ctxFx, focus: it.holder.position.clone() }); if (e) fx.push(e) })
    if (shot.weather === 'rain' || shot.weather === 'storm') { if (!(shot.effects || []).includes('rain')) fx.push(makeEffect('rain', ctxFx)) }
    if (shot.weather === 'storm' && !(shot.effects || []).includes('lightning')) fx.push(makeEffect('lightning', ctxFx))
    fx.forEach((e) => g.add(e.obj))

    scene3.add(g)

    // Sound cues for this shot (public/reel-templates/_sound.js plays them; times match the animation below).
    {
      const S = sc.start, D = Math.max(0.3, sc.end - sc.start), ev = (t, kind, gain, dur) => EVENTS.push({ t: S + t, kind, gain, dur })
      if (i > 0) ev(0, 'whoosh', ['whip_left', 'whip_right', 'zoom_through', 'slide_up'].includes(shot.transition) ? 1 : 0.5)
      items.forEach((it) => {
        const a = it.p.action
        if (a === 'drop_in') ev(it.delay + 0.62, 'thud', 0.8)
        else if (a === 'slide_in') ev(it.delay, 'whoosh', 0.5)
        else if (a === 'break') ev(D * 0.45, 'crack')
        else if (it.spin) ev(it.delay + 0.1, 'pop', 0.7)
      })
      for (const k of shot.effects || []) {
        if (k === 'check_burst') ev(0.35, 'ding')
        else if (k === 'x_mark') ev(0.3, 'buzz')
        else if (k === 'sparkle') ev(0.3, 'shimmer', 0.8)
        else if (k === 'smoke') ev(0.1, 'hiss', 1, D - 0.2)
        else if (k === 'heat') ev(0.1, 'sizzle', 1, D - 0.2)
        else if (k === 'lightning') ev(0.5, 'thunder')
        else if (k === 'coins') { ev(0.4, 'coin'); ev(0.9, 'coin', 0.8) }
        else if (k === 'confetti' || k === 'celebrate') { ev(0.3, 'pop'); ev(0.45, 'pop', 0.8); ev(0.6, 'pop', 0.6) }
        else if (k === 'question_marks') ev(0.4, 'boop')
        else if (k === 'anger') ev(0.3, 'buzz', 0.5)
        else if (k === 'drip') for (let t = 0.4; t < D - 0.2; t += 0.9) ev(t, 'drip', 0.8)
        else if (k === 'splash') ev(0.4, 'drip', 1.3)
        else if (k === 'clock') for (let t = 0.3; t < Math.min(D, 2.3); t += 0.5) ev(t, 'tick')
        else if (k === 'hearts') ev(0.4, 'pop', 0.6)
        else if (k === 'dust') ev(0.1, 'hiss', 0.5, Math.min(D, 1.6))
        else if (k === 'arrows' || k === 'speed_lines') ev(0.1, 'whoosh', 0.6)
      }
      if (shot.weather === 'rain' || shot.weather === 'storm' || (shot.effects || []).includes('rain')) ev(0, 'rain', shot.weather === 'storm' ? 1.4 : 1, D)
      if (number) ev(0.3 + 0.42, 'thud', 0.8)
      if (sc.stamp && !['title_card', 'counter', 'myth_fact', 'quote_card'].includes(shot.text)) ev(D * 0.35 + 0.12, 'stamp')
      ;(sc.items || []).slice(0, 3).forEach((_, m) => ev(0.35 + m * 0.3 + 0.12, 'pop', 0.55))
      if (shot.text === 'title_card' || shot.text === 'quote_card') ev(0.12, 'pop', 0.8)
      if (shot.text === 'lower_third') ev(0.3, 'whoosh', 0.4)
      if (shot.text === 'myth_fact') ev(0.35, 'stamp')
      if (shot.text === 'counter') for (let t = 0.2; t < 1.3; t += 0.1) ev(t, 'tick', 0.6)
      if (shot.text === 'speech_bubble') ev(0.02, 'pop', 0.45)
      if (sc.role === 'cta' && !scenes.slice(0, i).some((x) => x.role === 'cta')) ev(0.4, 'chime')
    }
    // Over the shoulder: who we look past (A) and who they face (B).
    const shoulderA = shot.size === 'over_shoulder' && figs.length > 1 ? (figs.find((f) => f !== speaker) || figs[0]) : null
    const shoulderB = shoulderA ? (speaker && speaker !== shoulderA ? speaker : figs.find((f) => f !== shoulderA)) : null
    return { g, sc, i, shot, figs, items, tags, extras, fx, anchors, focus, need, speaker, subjectBox, number, shoulderA, shoulderB, sepia: loc === 'old_times', speed: fx.some((e) => e.overlay === 'speed') }
  })
  let flashBoost = 0

  // ── Camera: shot size × move ────────────────────────────────────────────
  const camera = new THREE.PerspectiveCamera(42, W / H, 0.1, 160)
  const BASE_FOV = 42
  /** Diorama: a long lens from a high three-quarter view, the whole little world or a part of it. */
  function dioramaCamera(set, local, dur) {
    const { shot, focus: F, figs, speaker, i } = set
    const e = ease(clamp(local / dur)), side = i % 2 ? -1 : 1
    const who = speaker || figs[0]
    let yaw = side * 0.5, el = 0.5, r = 5.4, look = new THREE.Vector3(0, 0.3, -0.3)
    const b = set.subjectBox
    switch (shot.size) {
      case 'close_up': case 'over_shoulder':
        if (who) { r = 1.45; look = who.home.clone().setY(1.25) } else if (b) { r = Math.max(0.9, (b.max.x - b.min.x) * 1.3); look = b.getCenter(new THREE.Vector3()) }
        el = 0.32; break
      case 'extreme_close_up':
        if (b && !who) { r = Math.max(0.7, (b.max.x - b.min.x) * 0.9); look = b.getCenter(new THREE.Vector3()) } else if (who) { r = 0.95; look = who.home.clone().setY(1.45) }
        el = 0.28; break
      case 'medium': r = Math.max(3.0, set.need * 0.42); look = new THREE.Vector3(F.x * 0.8, 0.6, F.z * 0.6 - 0.3); el = 0.6; break
      case 'low_angle': r = 3.2; look = new THREE.Vector3(F.x * 0.8, 1.2, F.z * 0.6); el = 0.16; break
      case 'high_angle': r = 5.6; el = 0.8; break
      case 'top_down': r = 5.6; el = 1.35; break
    }
    switch (shot.move) {
      case 'push_in': case 'dolly_zoom': r *= lerp(1.15, 0.85, e); break
      case 'pull_out': r *= lerp(0.82, 1.15, e); break
      case 'orbit_left': yaw += lerp(0.45, -0.45, e); break
      case 'orbit_right': yaw += lerp(-0.45, 0.45, e); break
      case 'pan_left': look.x += lerp(0.9, -0.9, e); break
      case 'pan_right': look.x += lerp(-0.9, 0.9, e); break
      case 'crane_up': el += lerp(-0.18, 0.22, e); break
      case 'crane_down': el += lerp(0.3, 0, e); break
      case 'tracking': { const w = figs.find((f) => f.fig.userData.moving); if (w) look.x = w.fig.position.x; break }
    }
    const fov = 26, dist = r / (Math.tan((fov / 2) * Math.PI / 180) * (W / H))
    let cx = look.x + Math.sin(yaw) * Math.cos(el) * dist, cy = look.y + Math.sin(el) * dist, cz = look.z + Math.cos(yaw) * Math.cos(el) * dist
    if (shot.move === 'handheld') { cx += Math.sin(local * 1.7) * 0.05 * r; cy += Math.sin(local * 2.3) * 0.03 * r }
    camera.up.set(0, 1, 0)
    if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix() }
    camera.position.set(cx, cy, cz); camera.lookAt(look); camera.updateMatrixWorld(true)
  }
  function cameraFor(set, local, dur) {
    if (SKIN.diorama) return dioramaCamera(set, local, dur)
    const { shot, focus: F, need, figs, speaker, i } = set
    const k = clamp(local / dur), e = ease(k)
    let dist, y, lookY, fov = BASE_FOV
    const side = i % 2 ? -1 : 1
    let angle = ['wide', 'medium', 'low_angle', 'high_angle'].includes(shot.size) ? side * 0.16 : 0
    camera.up.set(0, 1, 0)
    switch (shot.size) {
      case 'wide': dist = need * 1.3 + 1; y = 2.8; lookY = 1.9; break
      case 'close_up': dist = 2.5; y = 1.75; lookY = 1.55; break
      case 'extreme_close_up': dist = 1.45; y = 1.6; lookY = 1.5; break
      case 'low_angle': dist = Math.max(4, need); y = 0.35; lookY = 2.0; break
      case 'high_angle': dist = need * 0.9 + 1; y = dist * 0.85 + 1.5; lookY = 0.5; break
      default: dist = Math.max(4.2, need * 0.95); y = 1.9; lookY = 1.9
    }
    // A close shot of an object (no people) frames the object, lower.
    if ((shot.size === 'close_up' || shot.size === 'extreme_close_up') && !figs.length) {
      // Frame the object itself: look at its middle, from a little above, as close as its size allows.
      const b = set.subjectBox
      if (b && isFinite(b.min.y)) { const mid = (b.min.y + b.max.y) / 2, sz = Math.max(b.max.x - b.min.x, (b.max.y - b.min.y) * 0.75, 0.4); lookY = mid; y = mid + 0.35; dist = Math.max(1.3, sz * (shot.size === 'extreme_close_up' ? 2.0 : 2.8)) }
      else { y = 1.1; lookY = 0.8 }
    }
    let panX = 0, dy = 0
    switch (shot.move) {
      case 'push_in': dist *= lerp(1.18, 0.82, e); break
      case 'pull_out': dist *= lerp(0.8, 1.28, e); break
      case 'orbit_left': angle += lerp(0.5, -0.5, e); break
      case 'orbit_right': angle += lerp(-0.5, 0.5, e); break
      case 'pan_left': panX = lerp(1.1, -1.1, e); break
      case 'pan_right': panX = lerp(-1.1, 1.1, e); break
      case 'crane_up': dy = lerp(-Math.min(1.2, y - 0.3), 1.8, e); break
      case 'crane_down': dy = lerp(2.4, 0, e); break
      case 'dolly_zoom': { const d0 = dist; dist *= lerp(0.7, 1.45, e); fov = (2 * Math.atan(Math.tan((BASE_FOV / 2) * Math.PI / 180) * (d0 * 0.7 / dist) * 1.15) * 180) / Math.PI; break }
      case 'tracking': { const w = figs.find((f) => f.fig.userData.moving); if (w) panX = w.fig.position.x - F.x; break }
    }
    let cx = F.x + Math.sin(angle) * dist + panX, cy = Math.max(0.3, y + dy), cz = F.z + Math.cos(angle) * dist
    let lx = F.x + panX * 0.7, lz = F.z
    if (shot.move === 'handheld') { cx += Math.sin(local * 1.7) * 0.07 + Math.sin(local * 4.1) * 0.025; cy += Math.sin(local * 2.3) * 0.05; lx += Math.sin(local * 1.1) * 0.04 }
    // Over the shoulder needs someone to look past: with one person it becomes a medium shot.
    const shoulder = !!set.shoulderA
    if (shot.size === 'over_shoulder' && !shoulder) { dist = Math.max(4.2, need * 0.95) * (shot.move === 'push_in' ? lerp(1.18, 0.82, e) : 1); cx = F.x + Math.sin(angle) * dist + panX; cy = 1.9; cz = F.z + Math.cos(angle) * dist; lookY = 1.9 }
    if (shoulder) {
      const a = set.shoulderA
      const b = set.shoulderB.fig.position
      const ap = a.fig.position, dirv = new THREE.Vector3(b.x - ap.x, 0, b.z - ap.z).normalize()
      // Behind A and off to one side, so A's head and shoulder frame the edge and B fills the shot.
      cx = ap.x - dirv.x * 1.9 + dirv.z * 1.05 + panX * 0.2; cy = 2.1; cz = ap.z - dirv.z * 1.9 - dirv.x * 1.05
      lx = b.x; lookY = 1.4; lz = b.z
      cx += Math.sin(local * 0.8) * 0.05
    }
    if (shot.size === 'top_down') { camera.up.set(0, 0, -1); cx = F.x + panX; cy = lerp(9.5, 7.5, shot.move === 'push_in' ? e : shot.move === 'pull_out' ? 1 - e : 0.5); cz = F.z + 0.6; lookY = 0; lx = F.x + panX * 0.5; lz = F.z }
    // Inside a room the camera can't back off past the open front wall: widen the lens instead.
    if (set.anchors.interior && shot.size !== 'top_down') {
      const want = Math.hypot(cx - F.x, cz - F.z)
      if (cz > 4.4) { const kz = (4.4 - F.z) / Math.max(0.1, cz - F.z); cx = F.x + (cx - F.x) * kz; cz = 4.4; const got = Math.hypot(cx - F.x, cz - F.z); fov = Math.min(78, (2 * Math.atan(Math.tan((fov / 2) * Math.PI / 180) * want / Math.max(0.5, got)) * 180) / Math.PI) }
      cx = clamp(cx, -3.7, 3.7); cy = Math.min(cy, 3.8)
    }
    camera.position.set(cx, cy, cz)
    if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix() }
    camera.lookAt(lx, lookY, lz)
    // Bubbles and labels project 3D points this frame: the camera matrices must be current
    // (otherwise they use the last frame's camera — a frame late, and wrong right after a cut).
    camera.updateMatrixWorld(true)
  }

  // ── 2D overlay ──────────────────────────────────────────────────────────
  const gl = document.getElementById('gl')
  const ui = document.getElementById('ui')
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e }
  const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
  const speedEl = el('div', 'speed'); ui.appendChild(speedEl)
  if (SKIN.letterbox) { ui.appendChild(el('div', 'bar top')); ui.appendChild(el('div', 'bar bottom')) }
  const veil = el('div', 'veil'); ui.appendChild(veil)
  const flash = el('div', 'flash'); ui.appendChild(flash)
  if (data.logoUrl) ui.appendChild(el('div', 'logo', `<img src="${esc(data.logoUrl)}" alt="">`))

  /** Splits spoken text into subtitle chunks (≤4 words, breaking after punctuation) with time shares. */
  function subtitleChunks(text) {
    const words = String(text || '').trim().split(/\s+/).filter(Boolean)
    const chunks = []; let cur = []
    words.forEach((w) => { cur.push(w); if (cur.length >= 4 || (/[.,!?;:—]$/.test(w) && cur.length >= 2)) { chunks.push(cur); cur = [] } })
    if (cur.length) { if (cur.length <= 1 && chunks.length) chunks[chunks.length - 1].push(...cur); else chunks.push(cur) }
    const total = chunks.reduce((a, c) => a + c.join(' ').length + 3, 0) || 1
    let acc = 0
    return chunks.map((c) => { const share = (c.join(' ').length + 3) / total; const from = acc; acc += share; return { words: c, from, to: acc } })
  }
  const keyIndex = (words) => { let k = words.findIndex((w) => /\d/.test(w)); if (k >= 0) return k; let best = 0; words.forEach((w, n) => { const l = w.replace(/[^\p{L}\p{N}]/gu, '').length; if (l >= best && l > 3) { best = l; k = n } }); return words.length > 1 ? k : -1 }
  const wordsHtml = (words) => { const k = keyIndex(words); return words.map((w, n) => `<span class="w${n === k ? ' k' : ''}">${esc(w)}</span>`).join(' ') }

  const overlays = sets.map((set) => {
    const { sc, shot } = set
    const box_ = el('div', 'scene-ui'); box_.style.display = 'none'; ui.insertBefore(box_, flash)
    const o = { box: box_, chunks: subtitleChunks(sc.spoken || sc.headline) }
    const nameTag = (id) => CAST[id]?.tag || ''
    if (shot.text !== 'none' && shot.text !== 'speech_bubble') { o.sub = el('div', 'subs ink'); box_.appendChild(o.sub); o.chunkEls = o.chunks.map((c) => { const d = el('div', 'chunk', wordsHtml(c.words)); o.sub.appendChild(d); return d }) }
    if (shot.text === 'speech_bubble') {
      o.bubble = el('div', 'bubble'); const who = set.speaker ? nameTag(set.speaker.cast).split(' · ')[0] : ''
      o.bubble.innerHTML = `${who ? `<div class="who">${esc(who)}</div>` : ''}<div class="said">${(sc.spoken || sc.headline || '').split(/\s+/).map((w) => `<span class="w">${esc(w)}</span>`).join(' ')}</div>`
      box_.appendChild(o.bubble); o.bubbleWords = [...o.bubble.querySelectorAll('.said .w')]
    }
    if (shot.text === 'title_card') { o.card = el('div', 'title-card', esc(sc.headline)); box_.appendChild(o.card) }
    if (shot.text === 'lower_third') {
      const id = (shot.cast || [])[0]?.cast
      const t = shot.textDetail || nameTag(id) || sc.headline
      const [a, b] = String(t).split(' · ')
      o.lower = el('div', 'lower-third', `<b>${esc(a)}</b>${b ? `<span>${esc(b)}</span>` : ''}`); box_.appendChild(o.lower)
    }
    if (shot.text === 'counter') {
      const src = shot.textDetail || numberIn(sc.headline) || ''
      const m = String(src).match(/\d[\d.,]*/)
      o.counter = el('div', 'counter', `<div class="num"></div><div class="lbl">${esc(sc.headline)}</div>`); box_.appendChild(o.counter)
      o.counterTarget = m ? parseFloat(m[0].replace(/,/g, '')) : null; o.counterRaw = src; o.counterDec = m && m[0].includes('.') ? m[0].split('.')[1].length : 0
    }
    if (shot.text === 'myth_fact') {
      const myth = /myth|mali|hindi totoo/i.test(shot.textDetail || '') || (!shot.textDetail && sc.role === 'problem')
      o.myth = el('div', 'myth ' + (myth ? 'is-myth' : 'is-fact'), `<div class="stampword">${myth ? 'MYTH' : 'FACT'}</div><div class="claim">${esc(sc.headline)}</div>`); box_.appendChild(o.myth)
    }
    if (shot.text === 'quote_card') {
      const who = set.speaker ? nameTag(set.speaker.cast).split(' · ')[0] : (shot.cast || [])[0] ? nameTag(shot.cast[0].cast).split(' · ')[0] : ''
      o.quote = el('div', 'quote', `<div class="q">“${esc(shot.textDetail || sc.headline)}”</div>${who ? `<div class="by">— ${esc(who)}</div>` : ''}`); box_.appendChild(o.quote)
    }
    // A stamp would sit on top of a card, so cards win.
    // Text that never covers other text: with a speech bubble (anywhere up top) the items go to the
    // bottom, under a top card they go mid-screen; a stamp moves off the items / bubble.
    const topCard = ['title_card', 'counter', 'myth_fact', 'quote_card'].includes(shot.text)
    const itemsZone = !sc.items?.length ? null : shot.text === 'speech_bubble' ? 'low' : topCard ? 'mid' : 'top'
    if (sc.stamp && !topCard) { o.stamp = el('div', 'stamp' + (shot.text === 'speech_bubble' ? ' low' : itemsZone === 'top' ? ' aside' : ''), esc(sc.stamp)); box_.appendChild(o.stamp) }
    if (sc.items?.length) { o.items = el('div', 'items ' + itemsZone); o.itemEls = sc.items.slice(0, 3).map((it, n) => { const c = el('div', 'item', `<b>${n + 1}</b>${esc(it)}`); o.items.appendChild(c); return c }); box_.appendChild(o.items) }
    if (sc.role === 'product' && data.product?.imageUrl) { o.photo = el('div', 'photo', `<img src="${esc(data.product.imageUrl)}" crossorigin="anonymous" alt="">`); box_.appendChild(o.photo) }
    if (sc.role === 'cta' && data.cta) { o.cta = el('div', 'cta', data.cta.phone ? `<div class="site">☎ ${esc(data.cta.phone)}</div><div class="phone">${esc(data.cta.site || '')}</div>` : `<div class="site">${esc(data.cta.site || '')}</div>`); box_.appendChild(o.cta) }
    return o
  })

  // ── seek(t): the whole frame as a function of time ──────────────────────
  const tmpP = new THREE.Vector3()
  let current = -1
  window.seek = function (t) {
    t = clamp(t, 0, data.durationSeconds)
    let i = scenes.findIndex((s) => t < s.end)
    if (i < 0) i = scenes.length - 1
    const set = sets[i], sc = set.sc, shot = set.shot, o = overlays[i]
    if (i !== current) {
      sets.forEach((s, n) => { s.g.visible = n === i })
      overlays.forEach((x, n) => { x.box.style.display = n === i ? '' : 'none' })
      applyLight(shot.time || 'afternoon', shot.weather || 'clear')
      current = i
    }
    const dur = Math.max(0.3, sc.end - sc.start)
    const local = t - sc.start
    flashBoost = 0

    // Cast.
    set.figs.forEach((f) => {
      const fig = f.fig
      let action = f.action, x = f.home.x, moving = false
      if (action === 'walk_in') { const p = clamp(local / 1.4); x = lerp(f.home.x + f.dir * 4.5, f.home.x, easeOut(p)); moving = p < 1; if (!moving) action = set.speaker === f ? 'talk' : 'stand' }
      else if (action === 'walk_out') { const p = clamp((local - dur * 0.45) / 1.6); x = lerp(f.home.x, f.home.x + f.dir * 6, p); moving = p > 0 && p < 1 }
      else if (action === 'run') { x = lerp(-f.dir * 5, f.dir * 5, clamp(local / dur)); moving = true }
      fig.position.x = x
      fig.userData.moving = moving
      const talking = set.speaker === f || action === 'talk'
      poseFigure(fig, moving ? (f.action === 'run' ? 'run' : 'walk_in') : action, f.mood === 'neutral' ? null : f.mood, local, talking && !moving)
      const pop = f.action === 'walk_in' || f.action === 'run' ? 1 : back(local / 0.4)
      fig.scale.set(Math.max(0.001, pop), Math.max(0.001, pop), Math.max(0.001, pop))
      if (moving) fig.rotation.y = (f.action === 'walk_out' ? f.dir : f.action === 'run' ? f.dir : -f.dir) * Math.PI / 2 * 0.85
      else if (set.shoulderA === f || set.shoulderB === f) {
        // Over the shoulder: the two face each other.
        const other = (set.shoulderA === f ? set.shoulderB : set.shoulderA).fig.position
        fig.rotation.y = Math.atan2(other.x - x, other.z - fig.position.z)
      } else {
        fig.rotation.y = Math.atan2(camera.position.x - x, camera.position.z - fig.position.z) * 0.8
        if (action === 'point_at' && f.target) {
          const tgt = set.items.find((it) => it.p.id === f.target)?.holder.position || set.figs.find((g2) => g2.cast === f.target)?.home
          if (tgt && tgt.x < x) fig.scale.x *= -1
        }
      }
    })
    set.extras.forEach((x) => {
      const pos = ((local * x.speed + (x.dir > 0 ? 0 : 6)) % 14) - 7
      x.fig.position.set(pos * x.dir, 0, x.z); x.fig.rotation.y = x.dir * Math.PI / 2
      poseFigure(x.fig, x.action === 'carry' ? 'carry' : 'walk_in', 'neutral', local + x.z, false)
    })

    // Objects.
    set.items.forEach((it) => {
      const lp = local - it.delay, a = it.p.action, h = it.holder
      let s = Math.max(0.001, back(lp / 0.45))
      h.position.copy(it.home)
      if (a === 'drop_in') { const p = clamp(lp / 0.7); s = lp < 0 ? 0.001 : 1; h.position.y = it.home.y + (1 - p) * (1 - p) * 4 - Math.abs(Math.sin(p * Math.PI * 2)) * (1 - p) * 0.1 }
      if (a === 'slide_in') { const p = easeOut(lp / 0.8); s = lp < 0 ? 0.001 : 1; h.position.x = it.home.x + (1 - p) * 5 }
      if (it.p.placement === 'falling') { const k = ((local * 0.8 + it.delay) % 1); h.position.y = it.home.y + 4.5 - k * 4.5; h.rotation.z = local * 2; s = 1 }
      if (a === 'spin' || it.spin) it.obj.rotation.y = local * (a === 'spin' ? 1.3 : 0.6)
      if (a === 'shake') { h.position.x += Math.sin(local * 34) * 0.03; it.obj.rotation.z = Math.sin(local * 27) * 0.05 }
      if (a === 'break') { const p = clamp((local - dur * 0.45) / 0.5); it.obj.rotation.z = p * 0.7; h.position.y -= p * 0.15; it.obj.scale.y = 1 - p * 0.25 }
      if (a === 'assemble' && it.kids.length > 1) { const p = clamp(lp / (dur * 0.6)); it.kids.forEach((c, n) => { c.visible = n / it.kids.length <= p }) ; s = lp < 0 ? 0.001 : 1 }
      if (it.halo) { it.halo.material.opacity = 0.55 + Math.sin(local * 4) * 0.25; it.halo.scale.setScalar(2.0 + Math.sin(local * 4) * 0.2) }
      h.scale.setScalar(s)
    })
    set.fx.forEach((e) => e.update(local, dur))
    if (set.number) {
      // Drops in with a bounce, then floats gently, turned toward the camera.
      const n = set.number, k = clamp((local - 0.3) / 0.6)
      n.obj.visible = local > 0.3
      n.obj.position.copy(n.home); n.obj.position.y += (1 - back(k)) * 2.2 + (k >= 1 ? Math.sin(local * 2.2) * 0.04 : 0)
      if (n.shadow) {
        // Small and faint while it's up in the air, full as it lands.
        const near = clamp(1 - (n.obj.position.y - n.home.y) / 2.2), b = n.shadow.userData.base || (n.shadow.userData.base = n.shadow.scale.clone())
        n.shadow.visible = local > 0.3; n.shadow.scale.set(b.x * (0.45 + 0.55 * near), b.y * (0.45 + 0.55 * near), 1)
      }
    }

    cameraFor(set, local, dur)
    // Tags draw on top of everything, so one right next to the camera would fill the frame: fade it out.
    set.tags.forEach((tg) => {
      const p = back((local - tg.delay) / 0.4), ts = SKIN.diorama ? clamp(camera.position.distanceTo(tg.tag.position) / 15, 0.35, 2.2) : set.need / 4.6 * (['close_up', 'extreme_close_up'].includes(shot.size) ? 0.6 : 1) * (set.anchors.interior ? 0.6 : 1)
      const near = clamp((camera.position.distanceTo(tg.tag.position) - 2.0) / 1.5)
      tg.tag.visible = near > 0.02
      tg.tag.material.opacity = clamp(p * 1.5) * near
      tg.tag.scale.set(1.5 * Math.max(0.001, p) * ts, 0.4 * Math.max(0.001, p) * ts, 1); tg.tag.center.set(0.5, -0.04 * Math.sin(local * 3))
    })

    // Subtitles: the chunk being spoken (times shared out by length).
    const speakEnd = Math.max(0.5, dur - 0.25)
    if (o.chunkEls) {
      const k = clamp(local / speakEnd)
      let n = o.chunks.findIndex((c) => k < c.to); if (n < 0) n = o.chunks.length - 1
      o.chunkEls.forEach((c, m) => {
        c.style.display = m === n ? '' : 'none'
        if (m === n) { const p = back((k - o.chunks[n].from) * speakEnd / 0.22); c.style.transform = `scale(${0.75 + 0.25 * Math.min(1, p)})`; c.style.opacity = String(clamp(p * 2)) }
      })
    }
    if (o.bubble) {
      const who = set.speaker || set.figs[0]
      const p = who ? who.fig.position : set.focus
      // The bubble's tail sits just above the head, whatever the camera angle (looking down squeezes the two together).
      tmpP.set(p.x, 1.85, p.z).project(camera); const headTop = (1 - tmpP.y) / 2 * H
      tmpP.set(p.x, 2.35, p.z).project(camera); tmpP.y = Math.max(tmpP.y, 1 - 2 * (headTop - 70) / H)
      // Above the speaker's head, fully on screen (its own width), never under the logo, clear of the items below.
      const bw = o.bubble.offsetWidth || 600, bh = o.bubble.offsetHeight || 260
      const sx = clamp((tmpP.x + 1) / 2 * W, bw / 2 + 28, W - bw / 2 - 28), sy = clamp((1 - tmpP.y) / 2 * H, Math.max(640, 230 + bh), o.items ? 1560 : 1180)
      o.bubble.style.left = sx + 'px'; o.bubble.style.top = sy + 'px'
      const pop = back(local / 0.3); o.bubble.style.transform = `translate(-50%, -100%) scale(${Math.max(0.001, pop)})`
      const shown = Math.ceil(clamp(local / speakEnd) * o.bubbleWords.length + 0.5)
      o.bubbleWords.forEach((w, m) => { w.style.opacity = m < shown ? '1' : '0.18' })
    }
    if (o.card) { const p = back((local - 0.1) / 0.45); o.card.style.transform = `translateX(-50%) rotate(-2deg) scale(${Math.max(0.001, p)})`; o.card.style.opacity = String(clamp(p * 2)) }
    if (o.lower) { const p = easeOut((local - 0.3) / 0.45); o.lower.style.transform = `translateX(${(1 - p) * -700}px)` }
    if (o.counter) {
      const p = easeOut((local - 0.2) / 1.1)
      o.counter.querySelector('.num').textContent = o.counterTarget == null ? o.counterRaw : (o.counterTarget * p).toFixed(o.counterDec)
      o.counter.style.transform = `translateX(-50%) scale(${Math.max(0.001, back(local / 0.4))})`
    }
    if (o.myth) { const p = back((local - 0.25) / 0.35); o.myth.querySelector('.stampword').style.transform = `rotate(-8deg) scale(${Math.max(0.001, 2.4 - 1.4 * p)})`; o.myth.querySelector('.stampword').style.opacity = String(clamp(p * 2)) }
    if (o.quote) { const p = easeOut((local - 0.2) / 0.5); o.quote.style.opacity = String(p); o.quote.style.transform = `translateX(-50%) translateY(${(1 - p) * 40}px)` }
    if (o.stamp) { const p = back((local - dur * 0.35) / 0.3); o.stamp.style.opacity = String(clamp(p * 2)); o.stamp.style.transform = `rotate(-7deg) scale(${Math.max(0.001, 2.2 - 1.2 * p)})` }
    if (o.itemEls) o.itemEls.forEach((c, m) => { const p = back((local - 0.35 - m * 0.3) / 0.35); c.style.opacity = String(clamp(p * 1.5)); c.style.transform = `translateX(${(1 - p) * -260}px)` })
    if (o.photo) { const p = back((local - 0.15) / 0.4); o.photo.style.transform = `scale(${Math.max(0.001, p)}) rotate(${(1 - p) * -12}deg)` }
    if (o.cta) { const p = back((local - 0.4) / 0.45); o.cta.style.transform = `translateY(${(1 - p) * 300}px)`; o.cta.style.opacity = String(clamp(p * 2)) }

    // Transition into this shot.
    const tr = i === 0 ? 'cut' : shot.transition
    let tf = '', blur = 0, veilO = 0, flashO = 0, iris = null
    if (tr === 'flash') flashO = clamp(1 - local / 0.16) * 0.6
    if (tr === 'whip_left' || tr === 'whip_right') { const p = easeOut(local / 0.24); tf = `translateX(${(1 - p) * (tr === 'whip_left' ? 420 : -420)}px)`; blur = (1 - p) * 14 }
    if (tr === 'zoom_through') { const p = easeOut(local / 0.32); tf = `scale(${1 + (1 - p) * 0.55})`; blur = (1 - p) * 10 }
    if (tr === 'slide_up') { const p = easeOut(local / 0.36); tf = `translateY(${(1 - p) * H}px)` }
    if (tr === 'fade_black') veilO = clamp(1 - local / 0.45)
    if (tr === 'iris') iris = clamp(local / 0.55) * 1400
    gl.style.transform = tf
    gl.style.filter = [set.sepia ? 'sepia(.85) contrast(1.05)' : '', blur > 0.2 ? `blur(${blur.toFixed(1)}px)` : ''].join(' ').trim()
    veil.style.opacity = String(veilO)
    veil.style.background = iris != null && iris < 1400 ? `radial-gradient(circle at 50% 46%, transparent ${iris}px, #000 ${iris + 2}px)` : '#000'
    if (iris != null && iris < 1400) veil.style.opacity = '1'
    flash.style.opacity = String(Math.max(flashO, flashBoost))
    speedEl.style.opacity = set.speed ? String(0.55 + Math.sin(local * 20) * 0.15) : '0'

    renderer.render(scene3, camera)
  }

  window.play = function (audio) {
    let raf
    // Music and sound effects (from the start, like the picture's clock).
    const stopSound = window.REEL_SOUND ? window.REEL_SOUND.play(0) : () => {}
    const lead = data.leadSeconds || 0
    const start = performance.now()
    const tick = () => {
      const t = audio && !audio.paused ? audio.currentTime + lead : (performance.now() - start) / 1000
      window.seek(Math.min(t, data.durationSeconds))
      if (t < data.durationSeconds) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => { cancelAnimationFrame(raf); stopSound() }
  }

  window.ready = Promise.all([...document.images].map((im) => (im.complete ? null : im.decode().catch(() => {}))))
    .then(() => { window.seek(0); document.documentElement.dataset.ready = '1' })
}

// Labels and signs are drawn on canvases while the scene is built, so wait
// for the style's fonts first (canvas text falls back to Arial otherwise).
;(function () {
  const font = (window.SKIN && window.SKIN.font) || 'Baloo 2'
  const extra = (window.SKIN && window.SKIN.captionFont) ? [document.fonts.load(`400 100px "${window.SKIN.captionFont}"`)] : []
  // The 3D numbers' typeface (skipped quietly if it can't load: the reel still renders).
  const numFont = THREE.FontLoader
    ? fetch('https://cdn.jsdelivr.net/npm/three@0.147.0/examples/fonts/helvetiker_bold.typeface.json').then((r) => r.json()).then((j) => { window.__numFont = new THREE.FontLoader().parse(j) }).catch(() => {})
    : Promise.resolve()
  Promise.all([document.fonts.load(`800 100px "${font}"`), document.fonts.load(`600 100px "${font}"`), numFont, ...extra])
    .catch(() => {})
    .then(() => toon3dStart())
})()
