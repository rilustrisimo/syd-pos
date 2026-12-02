/*
 * Shared engine for the 3D reel styles (toon-3d, clay-3d, golden-3d).
 * Each style's HTML sets window.SKIN (look: palette, lighting, outlines,
 * fonts) and loads three.js, then this file.
 *
 * Same contract as _runtime.js: reads window.REEL (or ?data= / ?sample=story),
 * exposes window.seek(t) and window.play(audio), and sets
 * <html data-ready="1"> once the first frame is drawn. Every frame is a pure
 * function of t (no Math.random, no clocks), so renders are repeatable.
 *
 * What it builds from the storyboard, scene by scene:
 *  - a small set picked by role (home / farm / SYD store / yard) with trees,
 *    background extras walking by, rain when the scene has a rain cloud;
 *  - the scene's cast member in 3D (same poses as _cast.js), facing camera;
 *  - its props as low-poly objects with NAME TAGS (red "!" in problem
 *    scenes, green check in solution/product scenes); the main product sits
 *    on a turning pedestal in solution/product scenes;
 *  - a signboard when the headline has a number (12.5, 1:2:4, 1824…);
 *  - a camera move per role, karaoke captions, stamp, item pills and the CTA card.
 */
function toon3dStart() {
  const W = 1080, H = 1920
  const params = new URLSearchParams(location.search)
  const SKIN = Object.assign({
    outline: true, outlineTh: 1, ink: 0x18181b,
    ramp: [90, 170, 255],
    tint: 0, // 0..1 mix toward white (pastel looks)
    grass: 0x7fb24a, path: 0xb8ae9c, skyTop: '#5bb8ef', skyBottom: '#d7f0fb', rainTop: '#6b7c8c', rainBottom: '#c3ccd4',
    ambient: [0xffffff, 0.62], sun: [0xffffff, 0.72], sunPos: [-6, 10, 7], fog: null,
    font: 'Baloo 2', keyColor: '#FFD23F', letterbox: false,
  }, window.SKIN || {})

  // ── Data ────────────────────────────────────────────────────────────────
  const SAMPLE = {
    durationSeconds: 16, leadSeconds: 0.4,
    scenes: [
      { role: 'hook', start: 0, end: 2.6, headline: 'Tumutulo ang bubong!', character: { cast: 'ben', pose: 'worried', mood: 'surprised' }, props: ['house', 'rain_cloud'] },
      { role: 'problem', start: 2.6, end: 6.2, headline: 'Plastic lang ang tapal', sub: 'Babalik din ang tulo', character: { cast: 'nena', pose: 'think', mood: 'worried' }, props: ['roof', 'water_drop'] },
      { role: 'solution', start: 6.2, end: 10.4, headline: 'Bagong G.I. sheet', stamp: 'Sulit!', character: { cast: 'lyn', pose: 'point', mood: 'happy' }, props: ['gi_sheet', 'sealant'] },
      { role: 'proof', start: 10.4, end: 13.2, headline: '12.5 blocks bawat sqm', items: ['Tamang overlap', 'Sealant sa turnilyo'], character: { cast: 'mario', pose: 'thumbs_up', mood: 'happy' } },
      { role: 'cta', start: 13.2, end: 16, headline: 'Order na sa SYD', character: { cast: 'lyn', pose: 'phone', mood: 'happy' }, props: ['truck'] },
    ],
    product: { name: 'G.I. Sheet', imageUrl: null, prop: 'gi_sheet' },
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
    ramon: { vest: 0x5b9a3c, hat: 'straw' },
    joy: { vest: 0xf28c28, hat: 'hard', hatColor: 0xffc300 },
    ben: { vest: 0x2f7fd8, hat: 'cap', hatColor: 0x1e3a8a },
    lyn: { vest: 0xe63946, hat: 'cap', hatColor: 0xe63946, logo: true },
    nena: { vest: 0xd6336c, hat: 'bun', hatColor: 0x2b1d14, apron: 0xfff3bf },
    mario: { vest: 0x8d6e4f, hat: 'towel', hatColor: 0xf8f9fa },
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
  const S = 1.9 / 440
  const P3 = ([x, y], z = 0) => new THREE.Vector3((x - 150) * S, (440 - y) * S, z)

  const faceCache = {}
  function faceTex(mood) {
    if (faceCache[mood]) return faceCache[mood]
    return (faceCache[mood] = canvasTex(256, 256, (g) => {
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
      else { brow(66, 82, 106, 78); brow(150, 78, 190, 82) }
      // cheeks
      if (mood === 'happy') { g.fillStyle = 'rgba(255,120,120,.35)'; eye(60, 160, 20, 12); eye(196, 160, 20, 12); g.fillStyle = '#18181b' }
      if (mood === 'happy') {
        g.beginPath(); g.moveTo(92, 164); g.quadraticCurveTo(128, 218, 164, 164); g.closePath(); g.fillStyle = '#7a1f25'; g.fill(); g.lineWidth = 9; g.stroke()
      } else if (mood === 'surprised') {
        g.beginPath(); g.ellipse(128, 180, 18, 24, 0, 0, Math.PI * 2); g.fillStyle = '#7a1f25'; g.fill(); g.lineWidth = 9; g.stroke()
      } else if (mood === 'worried') {
        g.lineWidth = 10; g.beginPath(); g.moveTo(98, 190); g.quadraticCurveTo(128, 164, 158, 190); g.stroke()
        g.fillStyle = '#74c0fc'; g.beginPath(); g.moveTo(206, 60); g.quadraticCurveTo(222, 92, 206, 100); g.quadraticCurveTo(190, 92, 206, 60); g.fill()
      } else if (mood === 'thinking') {
        g.lineWidth = 10; g.beginPath(); g.moveTo(104, 180); g.lineTo(152, 172); g.stroke()
      } else {
        g.lineWidth = 10; g.beginPath(); g.moveTo(100, 170); g.quadraticCurveTo(128, 194, 156, 170); g.stroke()
      }
    }))
  }

  function stick(a, b, r = 0.034) {
    const len = a.distanceTo(b)
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 8), INK_SOLID)
    m.position.copy(a).add(b).multiplyScalar(0.5)
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize())
    m.castShadow = true
    return m
  }
  const dome = (r, color, th) => part(new THREE.SphereGeometry(r, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), color, { th })

  function figure(ch, look) {
    const c = look || CAST[ch.cast] || CAST.ben
    const pose = POSES[ch.pose] || POSES.stand
    const root = new THREE.Group()
    const body = new THREE.Group(); root.add(body)
    const shoulderR = P3([168, 142]), shoulderL = P3([132, 142])
    const hipR = P3([162, 258]), hipL = P3([138, 258])
    const j = pose.map((p, i) => P3(p, i < 4 ? 0.06 : 0))
    ;[[shoulderR, j[0], j[1]], [shoulderL, j[2], j[3]], [hipR, j[4], j[5]], [hipL, j[6], j[7]]].forEach(([a, b, e], i) => {
      body.add(stick(a, b)); body.add(stick(b, e))
      const end = ball(i < 2 ? 0.075 : 0.07, SKIN.ink, { outline: false })
      end.position.copy(e); if (i >= 2) end.scale.set(1.5, 0.7, 1.3)
      body.add(end)
    })
    if (ch.pose === 'phone') { const ph = box(0.1, 0.18, 0.03, 0x212529, { th: 0.01 }); ph.position.copy(j[1]).add(new THREE.Vector3(0, 0.08, 0.05)); body.add(ph) }
    if (ch.pose === 'thumbs_up') body.add(stick(j[1], j[1].clone().add(new THREE.Vector3(0.01, 0.12, 0)), 0.03))
    // vest body with shirt strip and belt
    const torso = part(new THREE.CapsuleGeometry(0.235, 0.34, 6, 16), c.vest, { th: 0.03 })
    torso.position.set(0, 0.99, 0); torso.scale.set(1, 1, 0.8); body.add(torso)
    if (c.apron) body.add(at(box(0.34, 0.42, 0.02, c.apron, { th: 0.012 }), 0, 0.9, 0.2))
    else {
      body.add(at(box(0.07, 0.5, 0.02, 0xffffff, { outline: false }), 0, 1.0, 0.19))
      body.add(at(box(0.22, 0.05, 0.02, 0xffffff, { outline: false }), 0, 1.23, 0.18))
      body.add(at(box(0.5, 0.06, 0.02, 0x3b2a1a, { outline: false }), 0, 0.8, 0.19))
    }
    // neck + head
    body.add(stick(P3([150, 140]), P3([150, 112]), 0.04))
    const head = new THREE.Group(); head.position.set(0, 1.62, 0); body.add(head)
    const skull = ball(0.4, 0xfbf6ee, { th: 0.03 }, 28); skull.scale.set(1.08, 0.95, 0.95); head.add(skull)
    const mood = ch.mood || (ch.pose === 'worried' ? 'worried' : ch.pose === 'think' ? 'thinking' : ch.pose === 'stand' || ch.pose === 'walk' ? 'neutral' : 'happy')
    const face = flat(faceTex(mood), 0.62, 0.62); face.position.set(0, -0.04, 0.385); head.add(face)
    // headwear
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
    root.userData = { body, head, pose: ch.pose }
    return root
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
    termite: () => group(at(ball(0.1, 0xe9c46a), 0, 0.1, 0), at(ball(0.08, 0xe9c46a), 0.15, 0.1, 0), at(ball(0.07, 0x9c6644), 0.28, 0.12, 0)),
  }
  // Name tags (Taglish product words). Props without one get no tag.
  const LABELS = {
    cement_bag: 'Semento', hollow_block: 'Hollow block', gi_sheet: 'G.I. sheet', gi_pipe: 'G.I. pipe', pvc_pipe: 'PVC pipe', rebar: 'Rebar',
    cyclone_wire: 'Cyclone wire', tie_wire: 'Tie wire', plywood: 'Plywood', board: 'Fiber cement board', lumber: 'Coco lumber', sand: 'Buhangin',
    gravel: 'Graba', paint_can: 'Pintura', paint_roller: 'Paint roller', sealant: 'Sealant', nails: 'Pako', hammer: 'Martilyo', shovel: 'Pala',
    wheelbarrow: 'Kartilya', tiles: 'Tiles', faucet: 'Gripo', bulb: 'LED bulb', electrical_wire: 'THHN wire', angle_bar: 'Angle bar', purlin: 'C-purlin',
    door: 'Pinto', concrete_post: 'Concrete post', formwork: 'Formwork', wall: 'Pader', roof: 'Bubong', fence: 'Bakod', crack: 'Lamat',
    rust: 'Kalawang', termite: 'Anay', rotten_post: 'Bulok na poste', wet_soil: 'Basang lupa', water_drop: 'Tulo', shield: 'Matibay',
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

  // ── Sets: one small world per scene, chosen by role ─────────────────────
  const scene3 = new THREE.Scene()
  const sky = (top, bottom) => canvasTex(4, 256, (g) => { const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, top); gr.addColorStop(1, bottom); g.fillStyle = gr; g.fillRect(0, 0, 4, 256) })
  const SKY_DAY = sky(SKIN.skyTop, SKIN.skyBottom), SKY_RAIN = sky(SKIN.rainTop, SKIN.rainBottom)
  if (SKIN.fog) scene3.fog = new THREE.Fog(SKIN.fog[0], SKIN.fog[1], SKIN.fog[2])
  scene3.add(new THREE.AmbientLight(SKIN.ambient[0], SKIN.ambient[1]))
  const sun = new THREE.DirectionalLight(SKIN.sun[0], SKIN.sun[1])
  sun.position.set(...SKIN.sunPos); sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 50 })
  sun.shadow.bias = -0.0008
  scene3.add(sun); scene3.add(sun.target)
  if (SKIN.fill) { const f = new THREE.DirectionalLight(SKIN.fill[0], SKIN.fill[1]); f.position.set(6, 4, 6); scene3.add(f) }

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

  const KIND_OF = { hook: 'home', problem: 'home', solution: 'store', product: 'store', proof: 'yard', cta: 'store' }
  const sets = scenes.map((sc, i) => {
    seed = 11 + i * 97
    const g = new THREE.Group(); g.visible = false
    const farm = sc.character?.cast === 'ramon'
    const kind = farm && (sc.role === 'hook' || sc.role === 'problem' || sc.role === 'proof') ? 'farm' : KIND_OF[sc.role] || 'yard'
    const rainy = (sc.props || []).includes('rain_cloud')
    const ground = new THREE.Mesh(new THREE.CircleGeometry(60, 48), toon(kind === 'store' ? SKIN.path : SKIN.grass))
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; g.add(ground)
    if (kind === 'store') { const lawn = new THREE.Mesh(new THREE.RingGeometry(9, 60, 48), toon(SKIN.grass)); lawn.rotation.x = -Math.PI / 2; lawn.position.y = 0.005; g.add(lawn) }
    if (kind === 'store') g.add(at(store(), 0, 0, -3.2))
    else if (kind === 'farm') g.add(at(farmHut(), -2.4, 0, -3.4, 0.3))
    else if (kind === 'home' && !(sc.props || []).some((p) => p === 'house' || p === 'roof')) g.add(at(PROPS.house(), -2.8, 0, -4.2, 0.35))
    for (let k = 0; k < 8; k++) {
      const ang = -2.4 + rnd() * 1.9, r = 7 + rnd() * 7
      g.add(tree(Math.cos(ang) * r * (rnd() > 0.5 ? 1 : -1), -Math.abs(Math.sin(ang)) * r - 2, 0.9 + rnd() * 0.6, rnd() > 0.6 ? 'palm' : 'round'))
    }
    if (kind === 'farm') g.add(at(PROPS.fence(), 2.4, 0, -1.8, -0.3))

    const items = []
    const ids = ((sc.props || []).length ? sc.props : sc.role === 'product' && data.product?.prop ? [data.product.prop] : []).filter((id) => PROPS[id]).slice(0, 3)
    const ground3 = ids.filter((id) => id !== 'rain_cloud' && id !== 'sun')
    // Solution/product scenes: the first real object goes on a turning pedestal.
    const hero = (sc.role === 'solution' || sc.role === 'product') && ground3.length ? ground3[0] : null
    if (sc.character) { const f = figure(sc.character); f.position.set(ground3.length ? -0.7 : 0, 0, 0.6); g.add(f); items.push({ obj: f, kind: 'fig', delay: 0 }) }
    const spots = sc.character ? [[0.75, 0.2], [1.55, -0.9], [0.05, -1.6]] : [[0, 0.3], [1.4, -0.7], [-1.4, -0.7]]
    const span = sc.character ? [(ground3.length ? -0.7 : 0) - 0.5, (ground3.length ? -0.7 : 0) + 0.5] : [0, 0]
    const grow = (obj) => { const b = new THREE.Box3().setFromObject(obj); if (isFinite(b.min.x)) { span[0] = Math.min(span[0], b.min.x); span[1] = Math.max(span[1], b.max.x) } }
    let n = 0
    const tags = []
    const tagKind = sc.role === 'problem' ? 'warn' : sc.role === 'solution' || sc.role === 'product' ? 'ok' : null
    ids.forEach((id) => {
      const p = makeProp(id)
      const skyObj = id === 'rain_cloud' || id === 'sun'
      const holder = new THREE.Group(); holder.add(p)
      if (id === 'house' || id === 'roof') { holder.position.set(1.0, 0, -1.8); p.scale.setScalar(0.85) }
      else if (skyObj) holder.position.set(0.6, 0, -0.5)
      else { const [x, z] = spots[n++] || [0, 0]; holder.position.set(x, 0, z) }
      if (id === hero) {
        const ped = group(at(cyl(0.85, 0.95, 0.3, 0xffffff, { th: 0.03 }, 32), 0, 0.15, 0), at(cyl(0.96, 0.96, 0.06, 0xe63946, { th: 0.02 }, 32), 0, 0.05, 0))
        holder.add(ped); p.position.y += 0.3; holder.userData.spin = p
        holder.position.set(sc.character ? 0.85 : 0, 0, 0.5)
        if (sc.character) g.children.find((c) => c.userData.body)?.position.set(-0.75, 0, 0.6)
      }
      if (!skyObj) grow(holder)
      g.add(holder); items.push({ obj: holder, kind: skyObj ? 'sky' : 'prop', delay: 0.18 + items.length * 0.16 })
      // name tag above it
      const label = id === data.product?.prop && data.product?.name && sc.role !== 'problem' ? data.product.name : LABELS[id]
      if (label && !skyObj && sc.role !== 'cta') {
        const bb = new THREE.Box3().setFromObject(holder)
        const tag = tagSprite(String(label).slice(0, 24), tagKind)
        let y = bb.max.y + 0.15
        // Tags close together side by side: lift this one above the other.
        for (const o of tags) if (Math.abs(o.x - holder.position.x) < 1.3 && Math.abs(o.y - y) < 0.5) y = o.y + 0.55
        tags.push({ x: holder.position.x, y })
        tag.position.set(holder.position.x, y, holder.position.z)
        g.add(tag); items.push({ obj: tag, kind: 'tag', delay: 0.55 + items.length * 0.18 })
      }
    })
    // Number from the headline on a signboard (explainers, history, facts).
    const num = sc.role !== 'cta' ? numberIn(sc.headline) : null
    if (num) {
      const sign = numberSign(num)
      sign.position.set(sc.character && !ground3.length ? 1.25 : 0.3, 0, ground3.length ? -2.4 : -0.6)
      sign.rotation.y = sc.character && !ground3.length ? -0.2 : 0
      g.add(sign); grow(sign); items.push({ obj: sign, kind: 'prop', delay: 0.3 })
    }
    // Passers-by in the background of outdoor scenes.
    const extras = []
    if (sc.role !== 'product') {
      const count = kind === 'store' ? 2 : 1
      for (let e = 0; e < count; e++) {
        const look = EXTRA_LOOKS[(i * 2 + e) % EXTRA_LOOKS.length]
        const f = figure({ cast: 'extra', pose: e % 2 ? 'carry' : 'walk', mood: 'neutral' }, look)
        f.scale.setScalar(0.92); g.add(f)
        extras.push({ obj: f, z: -2.4 - e * 1.6, dir: (i + e) % 2 ? 1 : -1, speed: 0.9 + e * 0.25 })
      }
    }
    if (rainy) {
      const pos = new Float32Array(320 * 6)
      for (let k = 0; k < 320; k++) { const x = (rnd() - 0.5) * 12, y = rnd() * 7, z = (rnd() - 0.5) * 8 - 1; pos.set([x, y, z, x - 0.05, y - 0.35, z], k * 6) }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
      const rain = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.8 }))
      rain.userData.rainLines = true; g.add(rain)
    }
    scene3.add(g)
    // Frame everything that matters: centre on it and back off until it fits the 9:16 width.
    const focusX = (span[0] + span[1]) / 2
    const need = Math.max(4.6, ((span[1] - span[0]) / 2 + 0.35) / (Math.tan((21 * Math.PI) / 180) * (W / H)))
    return { g, items, extras, sc, i, rainy, focusX, need }
  })

  // Camera move per scene (from → to), varied by role and index.
  const camera = new THREE.PerspectiveCamera(42, W / H, 0.1, 160)
  // Each move: from → to as [sideways offset, height, distance × what fits], plus the look-at height.
  function cameraFor(set, k) {
    const { sc, i, focusX: f, need } = set
    const side = i % 2 ? -1 : 1
    const moves = {
      hook: [[side * 1.8, 3.4, 1.5], [side * 0.4, 1.9, 1.0], 1.2],
      problem: [[side * -1.2, 1.1, 1.0], [side * -0.5, 1.4, 0.92], 1.3],
      solution: [[side * 2.4, 2.6, 1.3], [side * 0.6, 1.9, 1.0], 1.2],
      product: [[0.2, 1.4, 0.85], [0.7, 1.9, 1.0], 1.0],
      proof: [[side * -0.7, 1.7, 1.0], [side * 0.7, 1.9, 1.06], 1.3],
      cta: [[0, 1.7, 0.85], [0, 3.4, 1.7], 1.6],
    }
    const [a, b, lookY] = moves[sc.role] || moves.proof
    const e = ease(k)
    const z = need * lerp(a[2], b[2], e) + 0.6
    camera.position.set(f + lerp(a[0], b[0], e), lerp(a[1], b[1], e), z)
    // Look a bit above the subject so it sits low in the tall frame, under the captions like a film still.
    camera.lookAt(f, lookY + 0.6, sc.role === 'cta' ? -1 : 0)
  }

  // ── 2D overlay (captions, stamp, items, logo, CTA) ──────────────────────
  const ui = document.getElementById('ui')
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e }
  const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
  if (SKIN.letterbox) { ui.appendChild(el('div', 'bar top')); ui.appendChild(el('div', 'bar bottom')) }
  const flash = el('div', 'flash'); ui.appendChild(flash)
  if (data.logoUrl) ui.appendChild(el('div', 'logo', `<img src="${esc(data.logoUrl)}" alt="">`))

  const overlays = scenes.map((sc) => {
    const o = { words: [], extra: [] }
    const cap = el('div', 'cap ink')
    const words = String(sc.headline || '').trim().split(/\s+/).filter(Boolean)
    // Key word highlighted: a number if there is one, else the longest word (last on ties).
    let key = words.findIndex((w) => /\d/.test(w))
    if (key < 0) { let best = 0; words.forEach((w, n) => { const l = w.replace(/[^\p{L}\p{N}]/gu, '').length; if (l >= best) { best = l; key = n } }) }
    words.forEach((w, n) => { const s = el('span', 'w' + (n === key && words.length > 1 ? ' k' : ''), esc(w)); cap.appendChild(s); o.words.push(s) })
    if (sc.role === 'cta') cap.classList.add('cap-cta')
    ui.appendChild(cap); o.cap = cap
    if (sc.sub) { const s = el('div', 'sub ink', esc(sc.sub)); ui.appendChild(s); o.sub = s }
    if (sc.stamp) { const s = el('div', 'stamp', esc(sc.stamp)); ui.appendChild(s); o.stamp = s }
    if (sc.items?.length) {
      const b = el('div', 'items')
      sc.items.slice(0, 3).forEach((it, n) => { const c = el('div', 'item', `<b>${n + 1}</b>${esc(it)}`); b.appendChild(c); o.extra.push(c) })
      ui.appendChild(b); o.items = b
    }
    if (sc.role === 'product' && data.product?.imageUrl) { const p = el('div', 'photo', `<img src="${esc(data.product.imageUrl)}" crossorigin="anonymous" alt="">`); ui.appendChild(p); o.photo = p }
    if (sc.role === 'cta' && data.cta) {
      ui.appendChild(o.cta = el('div', 'cta', `<div class="site">${esc(data.cta.site || '')}</div>${data.cta.phone ? `<div class="phone">☎ ${esc(data.cta.phone)}</div>` : ''}`))
    }
    return o
  })
  const placeSubs = () => overlays.forEach((o) => { if (o.sub) o.sub.style.top = o.cap.offsetTop + o.cap.offsetHeight + 20 + 'px' })
  const show = (node, v) => { if (node) node.style.display = v ? '' : 'none' }

  // ── seek(t): the whole frame as a function of time ──────────────────────
  let current = -1
  window.seek = function (t) {
    t = clamp(t, 0, data.durationSeconds)
    let i = scenes.findIndex((s) => t < s.end)
    if (i < 0) i = scenes.length - 1
    const sc = scenes[i], set = sets[i]
    if (i !== current) {
      sets.forEach((s, n) => { s.g.visible = n === i })
      overlays.forEach((o, n) => { const on = n === i; [o.cap, o.sub, o.stamp, o.items, o.photo, o.cta].forEach((x) => show(x, on)) })
      scene3.background = set.rainy ? SKY_RAIN : SKY_DAY
      current = i
    }
    const dur = Math.max(0.3, sc.end - sc.start)
    const local = t - sc.start
    const k = local / dur

    cameraFor(set, k)
    set.items.forEach((it) => {
      const p = back((local - it.delay) / 0.45)
      const s = Math.max(0.001, p)
      if (it.kind === 'fig') {
        it.obj.scale.setScalar(s)
        const { body, head, pose } = it.obj.userData
        body.position.y = Math.abs(Math.sin(local * 3.2)) * 0.035
        head.rotation.z = Math.sin(local * 2.1) * 0.06
        head.rotation.y = Math.sin(local * 1.3) * 0.12
        if (pose === 'worried') body.position.x = Math.sin(local * 22) * 0.012
        it.obj.rotation.y = Math.atan2(camera.position.x - it.obj.position.x, camera.position.z - it.obj.position.z) * 0.85
      } else if (it.kind === 'tag') {
        it.obj.material.opacity = clamp(p * 1.5)
        const ts = set.need / 4.6 // farther camera → bigger tags, so they stay readable
        it.obj.scale.set(1.5 * s * ts, 0.4 * s * ts, 1)
        it.obj.center.set(0.5, -0.04 * Math.sin(local * 3))
      } else if (it.kind === 'sky') {
        it.obj.scale.setScalar(s)
        it.obj.position.x = 0.6 + Math.sin(local * 0.6) * 0.3
      } else {
        it.obj.scale.setScalar(s)
        if (it.obj.userData.spin) it.obj.userData.spin.rotation.y = local * 0.7
      }
    })
    set.extras.forEach((x) => {
      const pos = ((local * x.speed + (x.dir > 0 ? 0 : 6)) % 14) - 7
      x.obj.position.set(pos * x.dir, 0, x.z)
      x.obj.rotation.y = x.dir * Math.PI / 2
      x.obj.userData.body.position.y = Math.abs(Math.sin(local * 6)) * 0.05
    })
    set.g.children.forEach((c) => { if (c.userData.rainLines) c.position.y = -((local * 9) % 7) })

    // caption: words pop in one by one over the first ~45% of the scene
    const o = overlays[i]
    const n = o.words.length
    const span = Math.min(dur * 0.45, 0.22 * n + 0.2)
    o.words.forEach((w, m) => {
      const p = back((local - (m / Math.max(1, n)) * span) / 0.28)
      w.style.opacity = String(clamp(p * 1.5))
      w.style.transform = `translateY(${(1 - p) * 40}px) scale(${0.6 + 0.4 * p})`
    })
    if (o.sub) { const p = easeOut((local - span - 0.1) / 0.35); o.sub.style.opacity = String(p); o.sub.style.transform = `translateY(${(1 - p) * 24}px)` }
    if (o.stamp) { const p = back((local - dur * 0.35) / 0.3); o.stamp.style.opacity = String(clamp(p * 2)); o.stamp.style.transform = `rotate(-7deg) scale(${Math.max(0.001, 2.2 - 1.2 * p)})` }
    o.extra.forEach((c, m) => { const p = back((local - 0.35 - m * 0.3) / 0.35); c.style.opacity = String(clamp(p * 1.5)); c.style.transform = `translateX(${(1 - p) * -260}px)` })
    if (o.photo) { const p = back((local - 0.15) / 0.4); o.photo.style.transform = `scale(${Math.max(0.001, p)}) rotate(${(1 - p) * -12}deg)` }
    if (o.cta) { const p = back((local - 0.4) / 0.45); o.cta.style.transform = `translateY(${(1 - p) * 300}px)`; o.cta.style.opacity = String(clamp(p * 2)) }
    flash.style.opacity = i > 0 ? String(clamp(1 - local / 0.14) * 0.55) : '0'

    renderer.render(scene3, camera)
  }

  window.play = function (audio) {
    let raf
    const lead = data.leadSeconds || 0
    const start = performance.now()
    const tick = () => {
      const t = audio && !audio.paused ? audio.currentTime + lead : (performance.now() - start) / 1000
      window.seek(Math.min(t, data.durationSeconds))
      if (t < data.durationSeconds) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }

  window.ready = Promise.all([document.fonts.load(`800 100px "${SKIN.font}"`).catch(() => {})])
    .then(() => document.fonts.ready)
    .then(() => Promise.all([...document.images].map((im) => (im.complete ? null : im.decode().catch(() => {})))))
    .then(() => { placeSubs(); window.seek(0); document.documentElement.dataset.ready = '1' })
}

// Labels and signs are drawn on canvases while the scene is built, so wait
// for the style's font first (canvas text falls back to Arial otherwise).
;(function () {
  const font = (window.SKIN && window.SKIN.font) || 'Baloo 2'
  Promise.all([document.fonts.load(`800 100px "${font}"`), document.fonts.load(`600 100px "${font}"`)])
    .catch(() => {})
    .then(() => toon3dStart())
})()
