/*
 * Studio 3D explainer engine (studio-3d.html). One realistic model per reel,
 * built up part by part in a dark studio: physically based materials, studio
 * reflections, soft shadows, depth of field and a soft glow; the camera
 * glides between beats; spec cards with leader lines, a "LAYER n / 5" pill
 * and captions that light up word by word.
 *
 * Reads window.REEL (or ?data=): data.kit picks the model (KITS below — ids,
 * part order and count match src/lib/marketing/studio-kits.ts), and each
 * scene's `studio` beat says which step is on screen (0 = the problem,
 * 1..5 = the parts, 6 = exploded recap + CTA), the caption's key word and a
 * spec card. Scenes without beats get a plan spread evenly over the parts.
 *
 * Same contract as the other templates: window.seek(t) draws the frame at
 * t seconds (deterministic), window.play(audio) plays it live, and
 * <html data-ready="1"> once fonts and the scene are built.
 */
function studio3dStart() {
  const W = 1080, H = 1920
  const params = new URLSearchParams(location.search)
  const SAMPLE = {
    kit: 'roof', durationSeconds: 16.4, leadSeconds: 0.4,
    scenes: [
      { start: 0, end: 2.6, spoken: 'Bakit tumutulo pa rin ang bubong mo?', studio: { step: 0, key: 'tumutulo', card: { label: 'LEAK RISK', value: 'HIGH', note: 'plastic + old yero', tone: 'warn', meter: 92 } } },
      { start: 2.6, end: 5.0, spoken: 'Layer 1: matibay na C-purlin bilang frame.', studio: { step: 1, key: 'C-purlin', card: { label: 'FRAME', value: 'C-purlin', note: 'galvanized steel', tone: 'neutral' } } },
      { start: 5.0, end: 7.6, spoken: 'Layer 2: pre-painted G.I. sheet.', studio: { step: 2, key: 'G.I. sheet', card: { label: 'ROOF SHEET', value: 'Pre-painted G.I.', note: 'lower gauge = thicker', tone: 'neutral' } } },
      { start: 7.6, end: 9.9, spoken: 'Layer 3: tamang overlap ng bawat sheet.', studio: { step: 3, key: 'overlap', card: { label: 'OVERLAP', value: 'Tamang lapat', note: 'sheet over sheet', tone: 'neutral' } } },
      { start: 9.9, end: 12.3, spoken: 'Layer 4: roofing screw sa itaas ng alon.', studio: { step: 4, key: 'roofing screw', card: { label: 'ROOFING SCREW', value: 'with rubber washer', note: 'on the crest', tone: 'neutral' } } },
      { start: 12.3, end: 14.3, spoken: 'Layer 5: sealant sa dugtungan.', studio: { step: 5, key: 'sealant', card: { label: 'SEALANT', value: 'Sa dugtungan', note: 'seals the laps', tone: 'neutral' } } },
      { start: 14.3, end: 16.4, spoken: 'Limang layer. Wala nang tulo.', studio: { step: 6, key: 'Wala', card: { label: 'LEAK RISK', value: 'LOW', note: 'all 5 layers', tone: 'ok', meter: 6 } } },
    ],
    product: { name: null, imageUrl: null, prop: null },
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
  const scenes = (data.scenes && data.scenes.length ? data.scenes : SAMPLE.scenes).slice().sort((a, b) => a.start - b.start)
  const DUR = Number(data.durationSeconds) || scenes[scenes.length - 1].end || 10

  // ── Helpers ─────────────────────────────────────────────────────────────
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
  const lerp = (a, b, k) => a + (b - a) * k
  const ease = (x) => { x = clamp(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2 }
  const easeOut = (x) => 1 - Math.pow(1 - clamp(x), 3)
  const back = (x) => { x = clamp(x); const c = 1.6; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2) }
  const win = (t, a, b) => clamp((t - a) / (b - a))
  const rand = (i) => { const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x) }
  const V = (a) => new THREE.Vector3(a[0], a[1], a[2])
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
  const CAST_NAMES = { ramon: 'Mang Ramon', joy: 'Engr. Joy', ben: 'Kuya Ben', lyn: 'Boss J', nena: 'Aling Nena', mario: 'Mang Mario' }

  // ── Renderer: physically based, studio reflections, soft shadows ───────
  const canvas = document.getElementById('gl')
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(1); renderer.setSize(W, H, false)
  renderer.outputEncoding = THREE.sRGBEncoding
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.physicallyCorrectLights = true
  renderer.localClippingEnabled = true
  const scene = new THREE.Scene()
  // Colours are linear with sRGB output: convert so the backdrop really is near-black.
  const BG = new THREE.Color(0x0b0c0e).convertSRGBToLinear()
  scene.background = BG
  scene.fog = new THREE.Fog(BG, 10, 26)
  const pmrem = new THREE.PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(new THREE.RoomEnvironment(), 0.04).texture
  const key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.set(-4, 9, 6); key.castShadow = true
  key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 30 }); key.shadow.bias = -0.0005; key.shadow.radius = 4
  scene.add(key)
  const rim = new THREE.DirectionalLight(0x9ec3ff, 1.4); rim.position.set(5, 3, -6); scene.add(rim)
  scene.add(new THREE.HemisphereLight(0x8a96aa, 0x111214, 0.35))
  const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 64), new THREE.MeshStandardMaterial({ color: 0x0e0f11, roughness: 0.7, metalness: 0.2, envMapIntensity: 0.15 }))
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor)

  // ── Materials ───────────────────────────────────────────────────────────
  // Hex colours are sRGB; the renderer works in linear light, so convert (otherwise everything washes out).
  const lin = (hex) => new THREE.Color(hex).convertSRGBToLinear()
  const std = (color, o) => new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.8, metalness: 0 }, o || {}, { color: lin(color) }))
  const phys = (color, o) => new THREE.MeshPhysicalMaterial(Object.assign({ roughness: 0.4, metalness: 0 }, o || {}, { color: lin(color) }))
  const DS = THREE.DoubleSide
  const M = {
    sheetRed: phys(0xb3261e, { metalness: 0.55, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.2, side: DS }),
    sheetRed2: phys(0x9c2019, { metalness: 0.55, roughness: 0.34, clearcoat: 0.8, clearcoatRoughness: 0.2, side: DS }),
    rust: std(0x4a2818, { metalness: 0.1, roughness: 0.95, side: DS }),
    steel: std(0xb9c0c8, { metalness: 0.9, roughness: 0.28 }),
    zinc: std(0x8f989f, { metalness: 0.9, roughness: 0.38 }),
    rubber: std(0x111111, { roughness: 0.6 }),
    sealant: phys(0xe9ecef, { roughness: 0.25, clearcoat: 1 }),
    plastic: std(0x8d97a3, { roughness: 0.6, transparent: true, opacity: 0.55, side: DS }),
    concrete: std(0x8e8f8b, { roughness: 0.95 }),
    concreteWet: phys(0x5f615e, { roughness: 0.35, clearcoat: 0.4 }),
    concreteOld: std(0x77746d, { roughness: 1 }),
    plywood: std(0xc49a5e, { roughness: 0.75 }),
    lumber: std(0xa8743f, { roughness: 0.8 }),
    rebar: std(0x5b524a, { metalness: 0.75, roughness: 0.45 }),
    rebarRust: std(0x7a3f1e, { metalness: 0.3, roughness: 0.9 }),
    block: std(0xa3a49f, { roughness: 0.97 }),
    plaster: std(0xa8a195, { roughness: 0.95 }),
    paintCream: std(0xd8c6a0, { roughness: 0.55 }),
    screed: std(0x9a9a95, { roughness: 0.9 }),
    membrane: phys(0x3f7fc1, { roughness: 0.45, clearcoat: 0.6 }),
    adhesive: std(0x8f918f, { roughness: 0.9 }),
    tile: phys(0xebe7df, { roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.08 }),
    grout: std(0x77746e, { roughness: 0.95 }),
    crack: std(0x121212, { roughness: 1 }),
    putty: std(0xd8d2c6, { roughness: 0.9 }),
    skim: std(0xe6e2da, { roughness: 0.8 }),
    primer: std(0xf3f3ef, { roughness: 0.6 }),
    coat1: std(0x5aa39c, { roughness: 0.5 }),
    coat2: phys(0x2b7a74, { roughness: 0.38, clearcoat: 0.3 }),
    oldPaint: std(0xc4ad82, { roughness: 0.85 }),
    flake: std(0xe0d2b0, { roughness: 0.85, side: DS }),
    stain: std(0x2e281e, { roughness: 1, transparent: true, opacity: 0.45, depthWrite: false }),
    pipe: phys(0x2f6db5, { roughness: 0.35, clearcoat: 0.5 }),
    pipeOld: std(0x4d6784, { roughness: 0.7 }),
    fitting: phys(0x2a5fa0, { roughness: 0.4, clearcoat: 0.4 }),
    solvent: phys(0x8e5bd6, { roughness: 0.2, clearcoat: 1 }),
    teflon: std(0xf7f7f7, { roughness: 0.7 }),
    chrome: std(0xe6e9ee, { metalness: 1, roughness: 0.12 }),
    tileWall: phys(0x7f8891, { roughness: 0.3, clearcoat: 0.6 }),
    water: phys(0x8ec5ff, { roughness: 0.05, transmission: 0.6, thickness: 0.2 }),
    puddle: phys(0x6f8fae, { roughness: 0.05, metalness: 0.1, clearcoat: 1, transparent: true, opacity: 0.7 }),
    wetSheen: phys(0x9fb9cc, { roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.45 }),
    burlap: std(0x8c6c44, { roughness: 1 }),
    sleeve: std(0xf0efe9, { roughness: 0.95 }),
    handle: std(0xd4a017, { roughness: 0.5 }),
  }

  // ── Geometry helpers ───────────────────────────────────────────────────
  function mesh(geo, mat, x, y, z) { const m = new THREE.Mesh(geo, mat); m.position.set(x || 0, y || 0, z || 0); m.castShadow = true; m.receiveShadow = true; return m }
  const box = (w, h, d, mat, x, y, z) => mesh(new THREE.BoxGeometry(w, h, d), mat, x, y, z)
  const rbox = (w, h, d, r, mat, x, y, z) => mesh(new THREE.RoundedBoxGeometry(w, h, d, 3, r), mat, x, y, z)
  const cyl = (r1, r2, h, mat, x, y, z, seg) => mesh(new THREE.CylinderGeometry(r1, r2, h, seg || 20), mat, x, y, z)
  function group() { const g = new THREE.Group(); for (const c of arguments) g.add(c); return g }
  /** A round bar between two points. */
  function bar(a, b, r, mat, seg) {
    const A = V(a), B = V(b), m = cyl(r, r, A.distanceTo(B), mat, 0, 0, 0, seg || 10)
    m.position.copy(A).add(B).multiplyScalar(0.5)
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize())
    return m
  }
  /** A zigzag crack (thin dark bars) from a to b; `fixed` is the axis that stays flat (the surface). */
  function crack(a, b, n, jitter, fixed, seed) {
    const pts = []
    for (let i = 0; i <= n; i++) {
      const k = i / n, p = [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)]
      if (i > 0 && i < n) for (let ax = 0; ax < 3; ax++) if (ax !== fixed) p[ax] += (rand(seed + i * 3 + ax) - 0.5) * jitter
      pts.push(p)
    }
    const g = new THREE.Group()
    for (let i = 0; i < n; i++) { const s = bar(pts[i], pts[i + 1], 0.011, M.crack, 6); s.castShadow = false; g.add(s) }
    return g
  }
  const revealCrack = (g, k) => g.children.forEach((c, i) => { c.visible = k * g.children.length > i })
  function part(obj, o) { obj.userData = Object.assign({ enter: 'drop', explode: [0, 0, 0], anchor: [0, 0, 0] }, o); return obj }
  /** Clip a part with a plane that sweeps along an axis (paint / pour / coat). World axes: kit roots sit unrotated at the origin. */
  function coat(p, axis, from, to) {
    const n = axis === 'y' ? [0, -1, 0] : axis === 'x' ? [-1, 0, 0] : [0, 0, -1]
    const plane = new THREE.Plane(V(n), 1e5)
    p.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.clippingPlanes = [plane]; o.material.clipShadows = true } })
    Object.assign(p.userData, { enter: 'coat', plane, range: [from, to] })
    return p
  }
  function roller() {
    const sleeve = cyl(0.055, 0.055, 0.3, M.sleeve.clone(), 0, 0, 0)
    sleeve.rotation.z = Math.PI / 2
    const g = group(sleeve, bar([0.17, 0, 0], [0.17, -0.12, 0.08], 0.008, M.steel), bar([-0.15, 0, 0], [0.17, 0, 0], 0.006, M.steel), bar([0.17, -0.12, 0.08], [0.17, -0.42, 0.16], 0.018, M.handle))
    g.userData.sleeve = sleeve
    return g
  }

  // ── Kits: the models ───────────────────────────────────────────────────
  // Each returns { root, parts[5], base?, problem: { root, update(t, k) }, center, r, elev, yaw0, span, rain? }.
  // Part enters: rise / drop / slide / pop / grow / coat / stagger (children one by one).
  const KITS = {}

  KITS.roof = function () {
    const WAVES = 8, SW = 2.6, SL = 3.4, AMP = 0.07, TH = 0.012
    const SEAT = 0.9 + AMP + TH // valleys sit on top of the purlins
    function sheet(mat) {
      const g = new THREE.Group()
      ;[0, -TH].forEach((dy, n) => {
        const geo = new THREE.PlaneGeometry(SW, SL, WAVES * 24, 1); geo.rotateX(-Math.PI / 2)
        const p = geo.attributes.position
        for (let i = 0; i < p.count; i++) p.setY(i, Math.sin(((p.getX(i) / SW) + 0.5) * WAVES * Math.PI * 2) * AMP + dy)
        geo.computeVertexNormals()
        const m = mesh(geo, n ? mat.clone() : mat); if (n) m.material.color.multiplyScalar(0.55)
        g.add(m)
      })
      return g
    }
    const crestX = (k) => ((k + 0.25) / WAVES - 0.5) * SW
    function purlin() {
      const s = new THREE.Shape(), w = 0.1, h = 0.2, t = 0.012, lip = 0.03
      s.moveTo(0, 0); s.lineTo(w, 0); s.lineTo(w, lip); s.lineTo(w - t, lip); s.lineTo(w - t, t); s.lineTo(t, t); s.lineTo(t, h - t); s.lineTo(w - t, h - t); s.lineTo(w - t, h - lip); s.lineTo(w, h - lip); s.lineTo(w, h); s.lineTo(0, h); s.closePath()
      const geo = new THREE.ExtrudeGeometry(s, { depth: 3.2, bevelEnabled: false }); geo.translate(-w / 2, -h, -1.6); geo.rotateY(Math.PI / 2)
      return mesh(geo, M.zinc)
    }
    function screw() {
      const g = group(cyl(0.05, 0.05, 0.014, M.rubber, 0, 0, 0, 24), cyl(0.04, 0.042, 0.012, M.steel, 0, 0.012, 0, 24), cyl(0.026, 0.026, 0.035, M.steel, 0, 0.035, 0, 6), cyl(0.012, 0.006, 0.12, M.steel, 0, -0.06, 0, 10))
      return g
    }
    const root = new THREE.Group(); root.rotation.x = -0.18 // a gentle pitch
    const purlins = group(...[-1.1, 0, 1.1].map((z) => { const p = purlin(); p.position.set(0, 0.9, z); return p }))
    const sheetA = sheet(M.sheetRed); sheetA.position.set(-0.62, SEAT, 0)
    const sheetB = sheet(M.sheetRed2); sheetB.position.set(0.66, SEAT + 0.016, 0)
    const screws = new THREE.Group()
    for (const k of [1, 3, 5, 7]) for (const z of [-1.1, 0, 1.1]) { const s = screw(); s.position.set(crestX(k) - 0.62, SEAT + AMP + 0.008, z); screws.add(s) }
    for (const k of [0, 2, 4, 6]) for (const z of [-1.1, 0, 1.1]) { const s = screw(); s.position.set(crestX(k) + 0.66, SEAT + 0.016 + AMP + 0.008, z); screws.add(s) }
    const lapX = 0.66 - SW / 2 + 0.02, by = SEAT + 0.02 + AMP * 0.2
    const bead = mesh(new THREE.TubeGeometry(new THREE.LineCurve3(V([lapX, by, -1.65]), V([lapX, by, 1.65])), 40, 0.022, 10), M.sealant)
    const parts = [
      part(purlins, { enter: 'stagger', dist: -2.2, anchor: [1.3, 0.8, 1.1], explode: [0, -0.7, 0] }),
      part(sheetA, { enter: 'drop', anchor: [-1.2, 1.0, 0.9], explode: [0, -0.2, 0] }),
      part(sheetB, { enter: 'slide', anchor: [lapX, 1.0, 1.2], explode: [0, 0.25, 0] }),
      part(screws, { enter: 'stagger', dist: 1.2, anchor: [crestX(3) - 0.62, 1.0, 1.1], explode: [0, 0.85, 0] }),
      part(bead, { enter: 'grow', axis: 'z', len: 3.3, anchor: [lapX, 1.0, 0.2], explode: [0, 0.55, 0] }),
    ]
    parts.forEach((p) => root.add(p))
    // The problem: an old rusty sheet patched with plastic, drops getting through.
    const prob = new THREE.Group()
    const rusty = sheet(M.rust); rusty.position.set(0, SEAT, 0); rusty.rotation.x = -0.18; prob.add(rusty)
    const tarp = mesh(new THREE.PlaneGeometry(1.4, 1.2, 20, 20), M.plastic)
    { const p = tarp.geometry.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 6) * 0.03 + Math.cos(p.getY(i) * 5) * 0.03); tarp.geometry.computeVertexNormals() }
    tarp.rotation.x = -Math.PI / 2 - 0.18; tarp.position.set(0.3, 1.08, 0.2); prob.add(tarp)
    const drops = Array.from({ length: 10 }, () => { const d = mesh(new THREE.SphereGeometry(0.035, 12, 10), M.water); prob.add(d); return d })
    return {
      root, parts, center: [0, 1.0, 0], r: 2.0, elev: 0.42, yaw0: 0.5, span: 1.0, rain: { x: 1.95, z: 1.7, top: 1.05, sheetStep: 2 },
      problem: { root: prob, update(t) { drops.forEach((d, n) => { const k = (t * 0.9 + n / drops.length) % 1; d.position.set(-0.6 + (n % 5) * 0.32, 0.85 - k * 0.85, -0.2 + Math.floor(n / 5) * 0.5); d.scale.setScalar(1 - k * 0.4) }) } },
    }
  }

  KITS.slab = function () {
    const L = 3.0, D = 2.4, Y = 0.9
    const root = new THREE.Group()
    const form = group(
      box(L, 0.03, D, M.plywood, 0, Y, 0),
      box(L, 0.2, 0.03, M.plywood, 0, Y + 0.1, D / 2), box(L, 0.2, 0.03, M.plywood, 0, Y + 0.1, -D / 2),
      box(0.03, 0.2, D, M.plywood, L / 2, Y + 0.1, 0), box(0.03, 0.2, D, M.plywood, -L / 2, Y + 0.1, 0),
    )
    for (const x of [-1.3, 0, 1.3]) for (const z of [-1, 1]) form.add(box(0.08, Y - 0.015, 0.08, M.lumber, x, (Y - 0.015) / 2, z))
    form.add(bar([-1.3, 0.15, 1], [0, 0.75, 1], 0.018, M.lumber), bar([1.3, 0.15, 1], [0, 0.75, 1], 0.018, M.lumber))
    const ry = Y + 0.015 + 0.045
    const rebar = new THREE.Group()
    for (let z = -1.0; z <= 1.001; z += 0.25) rebar.add(bar([-1.4, ry, z], [1.4, ry, z], 0.011, M.rebar))
    for (let x = -1.25; x <= 1.251; x += 0.25) rebar.add(bar([x, ry + 0.022, -1.1], [x, ry + 0.022, 1.1], 0.011, M.rebar))
    const spacers = new THREE.Group()
    for (const x of [-1, 0, 1]) for (const z of [-0.75, 0, 0.75]) spacers.add(box(0.07, 0.034, 0.07, M.concrete, x, Y + 0.032, z))
    const pour = coat(group(box(L - 0.06, 0.15, D - 0.06, M.concreteWet, 0, Y + 0.09, 0)), 'x', -1.5, 1.5)
    const curing = coat(group(box(L - 0.1, 0.012, D - 0.1, M.wetSheen, 0, Y + 0.172, 0), box(0.9, 0.01, D - 0.2, M.burlap, -0.9, Y + 0.18, 0)), 'x', -1.5, 1.5)
    const parts = [
      part(form, { enter: 'rise', anchor: [1.5, Y + 0.1, 1.2], explode: [0, -0.6, 0] }),
      part(rebar, { enter: 'stagger', dist: 0.9, anchor: [0.5, ry, 0.75], explode: [0, 0.4, 0] }),
      part(spacers, { enter: 'stagger', dist: 0, pop: true, anchor: [1, Y + 0.04, 0.75], explode: [0, 0.18, 0] }),
      Object.assign(pour, { userData: Object.assign(pour.userData, { anchor: [-0.7, Y + 0.16, 0.6], explode: [0, 0.8, 0] }) }),
      Object.assign(curing, { userData: Object.assign(curing.userData, { anchor: [0.6, Y + 0.18, -0.2], explode: [0, 1.15, 0] }) }),
    ]
    parts.forEach((p) => root.add(p))
    // The problem: a cracked slab with rusty bars poking out of the edge.
    const prob = group(box(L, 0.15, D, M.concreteOld, 0, Y + 0.075, 0))
    for (const x of [-1.3, 1.3]) for (const z of [-1, 1]) prob.add(box(0.08, Y, 0.08, M.lumber, x, Y / 2, z))
    for (const z of [0.3, 0.55, 0.8]) prob.add(bar([L / 2 - 0.05, Y + 0.07, z], [L / 2 + 0.22, Y + 0.09, z + 0.04], 0.012, M.rebarRust))
    const cracks = [crack([-1.3, Y + 0.152, -0.9], [0.4, Y + 0.152, 0.3], 9, 0.25, 1, 3), crack([0.2, Y + 0.152, 0.1], [1.4, Y + 0.152, 0.7], 7, 0.2, 1, 17), crack([-0.2, Y + 0.152, 0.2], [-0.7, Y + 0.152, 1.1], 6, 0.2, 1, 41)]
    cracks.forEach((c) => prob.add(c))
    return {
      root, parts, center: [0, 0.85, 0], r: 2.0, elev: 0.55, yaw0: 0.6, span: 1.0,
      problem: { root: prob, update(t) { cracks.forEach((c, i) => revealCrack(c, win(t, 0.2 + i * 0.35, 1.6 + i * 0.35))) } },
    }
  }

  KITS.chb_wall = function () {
    const FY = 0.3, BL = 0.4, BH = 0.2, BT = 0.15, GAP = 0.012
    const root = new THREE.Group()
    const footing = group(box(2.9, 0.3, 0.6, M.concrete, 0, 0.15, 0))
    const vbar = new THREE.Group()
    for (const x of [-0.9, -0.3, 0.3, 0.9]) vbar.add(bar([x, 0.05, 0], [x, 2.55, 0], 0.012, M.rebar))
    const blocks = new THREE.Group()
    for (let r = 0; r < 10; r++) {
      const edges = r % 2 ? [-1.2, -1.0, -0.6, -0.2, 0.2, 0.6, 1.0, 1.2] : [-1.2, -0.8, -0.4, 0, 0.4, 0.8, 1.2]
      for (let i = 0; i < edges.length - 1; i++) blocks.add(rbox(edges[i + 1] - edges[i] - GAP, BH - GAP, BT, 0.01, M.block, (edges[i] + edges[i + 1]) / 2, FY + BH / 2 + r * BH, 0))
    }
    const plaster = coat(group(box(2.42, 2.0, 0.02, M.plaster, 0, FY + 1.0, BT / 2 + 0.012)), 'y', FY, FY + 2.0)
    const finish = coat(group(box(2.42, 2.0, 0.008, M.paintCream, 0, FY + 1.0, BT / 2 + 0.027)), 'y', FY, FY + 2.0)
    const parts = [
      part(footing, { enter: 'rise', anchor: [1.25, 0.3, 0.3], explode: [0, -0.3, 0] }),
      part(vbar, { enter: 'stagger', dist: -2.6, anchor: [0.9, 2.45, 0], explode: [0, 0.7, 0] }),
      part(blocks, { enter: 'stagger', dist: 0.6, anchor: [-0.8, 1.3, 0.08], explode: [0, 0, 0] }),
      Object.assign(plaster, { userData: Object.assign(plaster.userData, { anchor: [0.7, 1.6, 0.09], explode: [0, 0, 0.45] }) }),
      Object.assign(finish, { userData: Object.assign(finish.userData, { anchor: [-0.5, 2.0, 0.1], explode: [0, 0, 0.9] }) }),
    ]
    parts.forEach((p) => root.add(p))
    const prob = group(box(2.9, 0.3, 0.6, M.concrete, 0, 0.15, 0), box(2.4, 2.0, 0.15, std(0xb4ab98, { roughness: 0.95 }), 0, FY + 1.0, 0))
    const stair = crack([-0.7, 2.25, 0.078], [0.6, 0.45, 0.078], 12, 0.18, 2, 7)
    prob.add(stair)
    const stain = mesh(new THREE.CircleGeometry(0.45, 32), M.stain, 0.75, 0.62, 0.079); stain.scale.set(1.4, 0.6, 1); prob.add(stain)
    return {
      root, parts, center: [0, 1.25, 0], r: 2.0, elev: 0.16, yaw0: 0.35, span: 0.55,
      problem: { root: prob, update(t) { revealCrack(stair, win(t, 0.2, 1.8)) } },
    }
  }

  KITS.tile_floor = function () {
    const root = new THREE.Group()
    const base = group(box(2.7, 0.35, 2.7, M.concrete, 0, 0.175, 0), box(2.5, 0.05, 2.5, M.screed, 0, 0.375, 0))
    const waterproof = coat(group(box(2.5, 0.012, 2.5, M.membrane, 0, 0.406, 0)), 'x', -1.25, 1.25)
    const adhesive = new THREE.Group()
    for (let i = 0; i < 30; i++) adhesive.add(box(0.05, 0.014, 2.48, M.adhesive, -1.22 + i * 0.084, 0.419, 0))
    coat(adhesive, 'x', -1.26, 1.26)
    const tiles = new THREE.Group()
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) tiles.add(rbox(0.6, 0.022, 0.6, 0.006, M.tile, -0.93 + i * 0.62, 0.438, -0.93 + j * 0.62))
    const grout = new THREE.Group()
    for (const c of [-0.62, 0, 0.62]) { grout.add(box(0.02, 0.018, 2.48, M.grout, c, 0.436, 0)); grout.add(box(2.48, 0.018, 0.02, M.grout, 0, 0.436, c)) }
    coat(grout, 'x', -1.25, 1.25)
    const parts = [
      part(base, { enter: 'rise', anchor: [1.25, 0.38, 1.25], explode: [0, 0, 0] }),
      Object.assign(waterproof, { userData: Object.assign(waterproof.userData, { anchor: [-1.0, 0.41, 1.1], explode: [0, 0.3, 0] }) }),
      Object.assign(adhesive, { userData: Object.assign(adhesive.userData, { anchor: [0.4, 0.42, 1.0], explode: [0, 0.55, 0] }) }),
      part(tiles, { enter: 'stagger', dist: 0.8, anchor: [-0.3, 0.45, 0.3], explode: [0, 0.85, 0] }),
      Object.assign(grout, { userData: Object.assign(grout.userData, { anchor: [0.31, 0.45, 0.62], explode: [0, 0.85, 0] }) }),
    ]
    parts.forEach((p) => root.add(p))
    const prob = group(box(2.7, 0.35, 2.7, M.concrete, 0, 0.175, 0), box(2.5, 0.05, 2.5, M.screed, 0, 0.375, 0))
    const popped = []
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const t = rbox(0.6, 0.022, 0.6, 0.006, M.tile, -0.93 + i * 0.62, 0.413, -0.93 + j * 0.62); prob.add(t)
      if ((i === 1 && j === 2) || (i === 2 && j === 2) || (i === 2 && j === 1)) popped.push(t)
    }
    const tcrack = crack([-0.35, 0.426, -0.6], [0.25, 0.426, -0.2], 6, 0.12, 1, 23); prob.add(tcrack)
    return {
      root, parts, center: [0, 0.4, 0], r: 1.85, elev: 0.62, yaw0: 0.6, span: 1.0,
      problem: {
        root: prob,
        update(t) {
          popped.forEach((p, n) => { const k = easeOut(win(t, 0.3 + n * 0.25, 1.0 + n * 0.25)); p.position.y = 0.413 + k * (0.05 + n * 0.02) + Math.sin(t * 6 + n) * 0.006 * k; p.rotation.set(k * (0.12 - n * 0.09), 0, k * (n - 1) * 0.1) })
          revealCrack(tcrack, win(t, 0.4, 1.4))
        },
      },
    }
  }

  KITS.paint_wall = function () {
    const FY = 0.25, WH = 2.2, Z = 0.075
    const root = new THREE.Group()
    const crackA = crack([-0.8, 2.1, Z + 0.003], [-0.1, 1.1, Z + 0.003], 9, 0.14, 2, 5), crackB = crack([0.5, 0.6, Z + 0.003], [0.95, 1.5, Z + 0.003], 6, 0.12, 2, 31)
    const base = group(box(2.8, FY, 0.5, M.concrete, 0, FY / 2, 0), box(2.4, WH, 0.15, M.plaster, 0, FY + WH / 2, 0), crackA, crackB)
    const repair = new THREE.Group()
    ;[[-0.62, 1.85], [-0.4, 1.5], [-0.2, 1.2], [0.6, 0.8], [0.82, 1.3]].forEach(([x, y], i) => { const p = rbox(0.34 + rand(i) * 0.1, 0.24 + rand(i + 9) * 0.1, 0.006, 0.003, M.putty, x, y, Z + 0.006); repair.add(p) })
    const layer = (mat, dz) => coat(group(box(2.4, WH, 0.004, mat, 0, FY + WH / 2, Z + dz)), 'y', FY, FY + WH)
    const skim = layer(M.skim, 0.012), primer = layer(M.primer, 0.016), coat1 = layer(M.coat1, 0.02), coat2 = layer(M.coat2, 0.024)
    const tool = roller(); tool.visible = false; root.add(tool)
    const withTool = (p, color, anchor, dz) => Object.assign(p, { userData: Object.assign(p.userData, { anchor, explode: [0, 0, dz], tool, toolColor: color, toolZ: Z + 0.09 }) })
    const parts = [
      part(repair, { enter: 'stagger', pop: true, dist: 0, anchor: [-0.4, 1.5, Z], explode: [0, 0, 0.15] }),
      Object.assign(skim, { userData: Object.assign(skim.userData, { anchor: [0.7, 2.0, Z], explode: [0, 0, 0.3] }) }),
      withTool(primer, 0xf3f3ef, [-0.7, 0.9, Z], 0.45),
      withTool(coat1, 0x5aa39c, [0.6, 1.7, Z], 0.6),
      withTool(coat2, 0x2b7a74, [-0.3, 2.1, Z], 0.75),
    ]
    parts.forEach((p) => root.add(p))
    const prob = group(box(2.8, FY, 0.5, M.concrete, 0, FY / 2, 0), box(2.4, WH, 0.15, M.oldPaint, 0, FY + WH / 2, 0))
    const flakes = []
    for (let i = 0; i < 26; i++) {
      const f = mesh(new THREE.PlaneGeometry(0.1 + rand(i) * 0.14, 0.07 + rand(i + 50) * 0.1), M.flake, -1.0 + rand(i + 3) * 2.0, FY + 0.3 + rand(i + 7) * 1.8, Z + 0.01)
      f.rotation.set((rand(i + 11) - 0.5) * 0.9, (rand(i + 13) - 0.5) * 0.9, rand(i + 17) * 3)
      f.userData.home = f.position.clone(); prob.add(f); flakes.push(f)
    }
    ;[[-0.6, 0.55, 0.5], [0.4, 0.5, 0.35], [0.9, 0.7, 0.25]].forEach(([x, y, r]) => { const s = mesh(new THREE.CircleGeometry(r, 32), M.stain, x, y, Z + 0.004); s.scale.y = 0.7; prob.add(s) })
    return {
      root, parts, base, center: [0, 1.3, 0], r: 2.0, elev: 0.12, yaw0: 0.3, span: 0.55,
      problem: {
        root: prob,
        update(t) {
          flakes.forEach((f, i) => {
            const falling = i % 3 === 0, k = falling ? ((t * 0.35 + rand(i + 21)) % 1) : 0
            f.position.copy(f.userData.home); f.position.y -= k * 1.6; f.position.z += k * 0.5
            f.rotation.z = rand(i + 17) * 3 + k * 4
          })
        },
      },
    }
  }

  KITS.plumbing = function () {
    const root = new THREE.Group(), R = 0.035
    const wall = group(box(2.6, 2.3, 0.08, M.tileWall, 0, 1.15, -0.25))
    for (let y = 0.3; y < 2.3; y += 0.3) wall.add(box(2.6, 0.008, 0.005, M.grout, 0, y, -0.208))
    for (let x = -1.2; x < 1.3; x += 0.3) wall.add(box(0.008, 2.3, 0.005, M.grout, x, 1.15, -0.208))
    function pipes(mat) {
      return group(bar([-1.0, 0.02, 0], [-1.0, 0.8, 0], R, mat, 16), bar([-0.9, 0.9, 0], [0.1, 0.9, 0], R, mat, 16), bar([0.3, 0.9, 0], [0.9, 0.9, 0], R, mat, 16), bar([0.2, 1.0, 0], [0.2, 1.55, 0], R, mat, 16))
    }
    function fittings(mat) {
      const elbow = mesh(new THREE.TorusGeometry(0.1, 0.044, 12, 24, Math.PI / 2), mat, -0.9, 0.8, 0); elbow.rotation.z = Math.PI / 2
      const tee = group(bar([0.08, 0.9, 0], [0.32, 0.9, 0], 0.048, mat, 18), bar([0.2, 0.9, 0], [0.2, 1.03, 0], 0.048, mat, 18))
      return group(elbow, bar([-1.0, 0.72, 0], [-1.0, 0.82, 0], 0.048, mat, 18), bar([-0.92, 0.9, 0], [-0.82, 0.9, 0], 0.048, mat, 18), tee, bar([0.9, 0.9, 0], [1.0, 0.9, 0], 0.05, mat, 18))
    }
    const solvent = new THREE.Group()
    ;[[-1.0, 0.72, 'y'], [-0.82, 0.9, 'x'], [0.08, 0.9, 'x'], [0.32, 0.9, 'x'], [0.2, 1.03, 'y'], [0.9, 0.9, 'x']].forEach(([x, y, ax]) => {
      const ring = mesh(new THREE.TorusGeometry(0.05, 0.009, 8, 28), M.solvent, x, y, 0)
      if (ax === 'y') ring.rotation.x = Math.PI / 2; else ring.rotation.y = Math.PI / 2
      solvent.add(ring)
    })
    const teflon = group(cyl(0.03, 0.03, 0.1, M.zinc, 0.2, 1.6, 0), cyl(0.034, 0.034, 0.07, M.teflon, 0.2, 1.6, 0, 24))
    const spout = mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(V([0, 0.03, 0]), V([0, 0.06, 0.2]), V([0, -0.07, 0.24])), 20, 0.022, 12), M.chrome)
    const faucet = group(cyl(0.05, 0.05, 0.1, M.chrome, 0, 0, 0, 24), spout, bar([0, 0.05, 0], [0, 0.11, -0.05], 0.012, M.chrome), box(0.03, 0.02, 0.16, M.chrome, 0, 0.12, -0.1))
    faucet.position.set(0.2, 1.7, 0)
    const parts = [
      part(pipes(M.pipe), { enter: 'stagger', dist: 0.7, anchor: [-1.0, 0.45, 0], explode: [0, 0, 0] }),
      part(fittings(M.fitting), { enter: 'stagger', pop: true, dist: 0, anchor: [0.2, 0.9, 0.05], explode: [0, 0, 0.35] }),
      part(solvent, { enter: 'stagger', pop: true, dist: 0, anchor: [-0.82, 0.9, 0.05], explode: [0, 0, 0.6] }),
      part(teflon, { enter: 'pop', anchor: [0.2, 1.6, 0.04], explode: [0, 0.12, 0.8] }),
      part(faucet, { enter: 'drop', dist: 1.2, anchor: [0.2, 1.76, 0.2], explode: [0, 0.3, 0.95] }),
    ]
    parts.forEach((p) => root.add(p))
    const prob = group(pipes(M.pipeOld), fittings(M.pipeOld))
    const puddle = mesh(new THREE.CircleGeometry(0.42, 40), M.puddle, 0.25, 0.004, 0.25); puddle.rotation.x = -Math.PI / 2; puddle.scale.set(1.3, 0.8, 1); prob.add(puddle)
    const drips = Array.from({ length: 6 }, () => { const d = mesh(new THREE.SphereGeometry(0.026, 12, 10), M.water); prob.add(d); return d })
    return {
      root, parts, base: wall, center: [0, 1.0, 0], r: 1.9, elev: 0.2, yaw0: 0.35, span: 0.6,
      problem: {
        root: prob,
        update(t) {
          drips.forEach((d, n) => { const k = (t * 1.1 + n / drips.length) % 1; d.position.set(0.2 + (n % 2 ? 0.08 : -0.06), 0.86 - k * k * 0.84, 0.03); d.scale.set(1, 1 + k * 0.6, 1) })
          puddle.scale.set(1.3 + Math.sin(t * 2) * 0.03, 0.8, 1)
        },
      },
    }
  }

  // ── Which model, and the plan (beats) ──────────────────────────────────
  const KIT_MATCH = {
    roof: /roof|bubong|yero|g\.?i\.? ?sheet|purlin|leak|tulo|gutter|sealant|screw|turnilyo/gi,
    slab: /slab|buhos|concrete|kongkreto|semento|cement|rebar|bakal|gravel|graba|sand|buhangin|formwork|plywood|mixer/gi,
    chb_wall: /hollow ?block|chb|wall|pader|mortar|plaster|palitada|extension|kwarto|room/gi,
    tile_floor: /tile|tiles|baldosa|grout|adhesive|bathroom|banyo|kitchen|kusina|floor|sahig/gi,
    paint_wall: /paint|pintura|primer|skim ?coat|putty|elastomeric|latex|enamel|repaint|peel|roller/gi,
    plumbing: /pvc|ppr|pipe|tubo|plumbing|faucet|gripo|teflon|solvent|drain|elbow/gi,
  }
  function detectKit() {
    const text = [(data.product && data.product.name) || '', ...scenes.map((s) => s.spoken || s.headline || '')].join(' ')
    let best = 'roof', score = 0
    for (const id in KIT_MATCH) { const n = (text.match(KIT_MATCH[id]) || []).length; if (n > score) { best = id; score = n } }
    return best
  }
  const kitId = KITS[data.kit] ? data.kit : detectKit()
  const kit = KITS[kitId]()
  const UNIT = { roof: 'LAYER', slab: 'STEP', chb_wall: 'LAYER', tile_floor: 'LAYER', paint_wall: 'LAYER', plumbing: 'STEP' }[kitId]
  const PART_LABELS = {
    roof: ['C-purlin frame', 'Pre-painted G.I. sheet', 'Proper overlap', 'Roofing screws', 'Sealant on the laps'],
    slab: ['Formwork & shoring', 'Rebar grid', 'Spacers', 'Concrete pour', 'Curing'],
    chb_wall: ['Footing', 'Vertical rebar', 'Hollow blocks', 'Plaster', 'Skim coat & paint'],
    tile_floor: ['Level base', 'Waterproofing', 'Tile adhesive', 'Tiles', 'Grout'],
    paint_wall: ['Patch the cracks', 'Skim coat', 'Primer', 'First topcoat', 'Second topcoat'],
    plumbing: ['The right pipe', 'Fittings', 'Solvent cement', 'Teflon tape', 'Faucet'],
  }[kitId]
  scene.add(kit.root); scene.add(kit.problem.root)
  if (kit.base) { kit.base.userData.home = kit.base.position.clone(); kit.root.add(kit.base) }
  kit.parts.forEach((p) => {
    p.userData.home = p.position.clone()
    if (p.userData.enter === 'stagger') p.children.forEach((c) => { c.userData.home = c.position.clone() })
  })

  const hasBeats = scenes.some((s) => s.studio && Number.isFinite(Number(s.studio.step)))
  const n = scenes.length
  const beats = scenes.map((s, i) => {
    let step
    if (hasBeats) step = s.studio ? clamp(Math.round(Number(s.studio.step)) || 0, 0, 6) : null
    else step = i === 0 ? 0 : i === n - 1 && n > 2 ? 6 : n > 2 ? 1 + Math.floor(((i - 1) * 5) / Math.max(1, n - 2)) : 1
    let card = s.studio && s.studio.card
    if (!hasBeats && step >= 1 && step <= 5 && (i === 1 || step !== (1 + Math.floor(((i - 2) * 5) / Math.max(1, n - 2))))) card = { label: `${UNIT} ${step}`, value: PART_LABELS[step - 1], tone: 'neutral' }
    return { start: s.start, end: s.end, spoken: s.spoken || s.headline || '', speaker: s.speaker, step, key: s.studio && s.studio.key, card }
  })
  // Steps only move forward (a scene without a step keeps the last one).
  beats.forEach((b, i) => { const prev = i ? beats[i - 1].step : 0; b.step = b.step == null ? prev : Math.max(prev, b.step) })
  // When each part starts to appear: shortly after the first line that reaches it (skipped parts follow in turn).
  const partAt = [], ENTER = 1.2
  {
    let prev = 0
    beats.forEach((b) => {
      const top = Math.min(5, b.step)
      for (let s = prev + 1; s <= top; s++) partAt[s] = b.start + 0.35 + (s - prev - 1) * 0.55
      prev = Math.max(prev, top)
    })
    for (let s = 1; s <= 5; s++) if (partAt[s] == null) partAt[s] = DUR + 1
  }
  const firstBuild = (beats.find((b) => b.step >= 1) || { start: DUR + 1 }).start
  const recapAt = (beats.find((b) => b.step >= 6) || { start: DUR + 1 }).start

  // ── Rain (roof only) ───────────────────────────────────────────────────
  let rain = null
  const RN = 420, rainPos = new Float32Array(RN * 6), seeds = []
  if (kit.rain) {
    for (let i = 0; i < RN; i++) seeds.push([rand(i), rand(i + 1000), rand(i + 2000)])
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(rainPos, 3))
    rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xbfd8ff, transparent: true, opacity: 0.55 })); scene.add(rain)
  }

  // ── Camera + post-processing: depth of field, soft glow ────────────────
  const camera = new THREE.PerspectiveCamera(34, W / H, 0.1, 80)
  // Frame the model in the lower-middle, below the captions.
  camera.setViewOffset(W, H, 0, -170, W, H)
  const composer = new THREE.EffectComposer(renderer)
  composer.setPixelRatio(1); composer.setSize(W, H)
  composer.addPass(new THREE.RenderPass(scene, camera))
  const bokeh = new THREE.BokehPass(scene, camera, { focus: 6, aperture: 0.0016, maxblur: 0.007, width: W, height: H })
  composer.addPass(bokeh)
  composer.addPass(new THREE.UnrealBloomPass(new THREE.Vector2(W, H), 0.32, 0.6, 0.88))

  const anchorHome = (p) => kit.root.localToWorld(V(p.userData.anchor))
  const tmpV = new THREE.Vector3()
  function anchorNow(p) {
    tmpV.set(...p.userData.anchor).add(p.position).sub(p.userData.home)
    return kit.root.localToWorld(tmpV.clone())
  }
  kit.root.updateMatrixWorld(true)
  const YAW = [0.55, -0.45, 0.25, -0.7, 0.75, -0.2, 0.4, -0.6, 0.1]
  const ELV = [0, 0.1, -0.05, 0.14, 0.04, -0.08, 0.1]
  const CENTER = V(kit.center)
  function camFor(i, u) {
    const b = beats[i], len = Math.max(0.5, b.end - b.start), p = clamp(u / len)
    const partView = b.step >= 1 && b.step <= 5
    const target = CENTER.clone()
    if (partView) target.lerp(anchorHome(kit.parts[b.step - 1]), 0.5)
    const dist = kit.r * (partView ? 4.4 : b.step === 6 ? 6.0 : 5.4) * (1 - 0.06 * p)
    const yaw = kit.yaw0 + YAW[i % YAW.length] * kit.span + (i % 2 ? -1 : 1) * 0.16 * p
    const el = clamp(kit.elev + ELV[i % ELV.length], 0.04, 1.2)
    const pos = new THREE.Vector3(Math.sin(yaw) * Math.cos(el), Math.sin(el), Math.cos(yaw) * Math.cos(el)).multiplyScalar(dist).add(target)
    return { pos, target }
  }
  function cameraAt(t) {
    let i = beats.findIndex((b) => t < b.end); if (i < 0) i = beats.length - 1
    const b = beats[i], u = Math.max(0, t - b.start)
    let c = camFor(i, u)
    const T = Math.min(1.0, (b.end - b.start) * 0.4)
    if (i > 0 && u < T) {
      const a = camFor(i - 1, beats[i - 1].end - beats[i - 1].start), k = ease(u / T)
      c = { pos: a.pos.lerp(c.pos, k), target: a.target.lerp(c.target, k) }
    }
    camera.position.copy(c.pos); camera.lookAt(c.target)
    bokeh.uniforms.focus.value = c.pos.distanceTo(c.target)
    return i
  }

  // ── Overlay UI ──────────────────────────────────────────────────────────
  const ui = document.getElementById('ui')
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e }
  ui.appendChild(el('div', 'vignette'))
  if (data.logoUrl !== null) { const l = el('img', 'logo'); l.src = data.logoUrl || '../syd-logo.svg'; ui.appendChild(l) }
  const caption = el('div', 'caption'); ui.appendChild(caption)
  const norm = (w) => w.toLowerCase().replace(/[^\p{L}\p{N}-]/gu, '')
  const capEls = beats.map((b) => {
    const box = el('div'); box.style.display = 'none'
    const words = b.spoken.split(/\s+/).filter(Boolean)
    box.style.fontSize = (words.length <= 8 ? 70 : words.length <= 13 ? 62 : words.length <= 18 ? 54 : 48) + 'px'
    const keyW = (b.key || '').split(/\s+/).map(norm).filter(Boolean)
    let ka = -1
    if (keyW.length) for (let i = 0; i + keyW.length <= words.length; i++) if (keyW.every((k, j) => norm(words[i + j]) === k)) { ka = i; break }
    const units = []
    for (let i = 0; i < words.length; i++) {
      if (i === ka) {
        const s = el('span', 'w key', esc(words.slice(i, i + keyW.length).join(' ')) + '<i style="left:-9px;top:-9px"></i><i style="right:-9px;bottom:-9px"></i>')
        box.appendChild(s); units.push(s); i += keyW.length - 1
      } else { const s = el('span', 'w', esc(words[i])); box.appendChild(s); units.push(s) }
      box.appendChild(document.createTextNode(' '))
    }
    caption.appendChild(box)
    return { box, units }
  })
  const speakerTag = el('div', 'speaker'); ui.appendChild(speakerTag)
  const pill = el('div', 'pill', `${UNIT} <b>1</b> / 5 <div class="bars">${'<span></span>'.repeat(5)}</div>`); ui.appendChild(pill)
  const pillNum = pill.querySelector('b'), pillBars = [...pill.querySelectorAll('.bars span')]
  const cards = beats.map((b) => {
    if (!b.card || !b.card.value) return null
    const c = b.card, tone = c.tone === 'warn' ? 'red' : c.tone === 'ok' ? 'green' : ''
    const e = el('div', 'card ' + tone, `<div class="k">${esc(c.label)}</div><div class="v">${esc(c.value)}</div>${c.note ? `<div class="s">${esc(c.note)}</div>` : ''}${c.meter ? `<div class="bar"><i style="width:${clamp(c.meter / 100) * 100}%"></i></div>` : ''}`)
    e.style.opacity = '0'; ui.appendChild(e)
    return e
  })
  const lead = { line: el('div', 'leader'), dot: el('div', 'dot') }; ui.appendChild(lead.line); ui.appendChild(lead.dot)
  const phone = data.cta && data.cta.phone
  const cta = el('div', 'cta', `<b>SYD</b> Construction Supplies<div class="sub">${esc((data.cta && data.cta.site) || 'sydconstruct.com')}${phone ? ' · ' + esc(phone) : ''}</div>`); ui.appendChild(cta)

  function showCard(c, p, x, y, anchor) {
    c.style.left = x + 'px'; c.style.top = y + 'px'
    c.style.opacity = String(clamp(p * 1.4)); c.style.transform = `scale(${0.85 + 0.15 * easeOut(p)}) translateY(${(1 - easeOut(p)) * 30}px)`
    if (!anchor || p <= 0) return false
    anchor.project(camera)
    const ax = (anchor.x + 1) / 2 * W, ay = (1 - anchor.y) / 2 * H
    const cx = x < ax ? x + c.offsetWidth : x, cy = y + c.offsetHeight / 2
    const len = Math.hypot(ax - cx, ay - cy) * easeOut(p)
    Object.assign(lead.line.style, { left: cx + 'px', top: cy + 'px', width: len + 'px', transform: `rotate(${Math.atan2(ay - cy, ax - cx)}rad)`, opacity: String(clamp(p * 1.4)) })
    Object.assign(lead.dot.style, { left: ax + 'px', top: ay + 'px', opacity: String(clamp((p - 0.5) * 2)) })
    return true
  }

  // ── Part animation ─────────────────────────────────────────────────────
  function enter(p, k) {
    const u = p.userData, h = u.home
    p.position.copy(h); p.scale.set(1, 1, 1); p.visible = k > 0
    if (u.plane) u.plane.constant = 1e5
    if (k <= 0) return
    switch (u.enter) {
      case 'rise': p.position.y = h.y - (1 - back(k)) * (u.dist || 2.2); break
      case 'drop': p.position.y = h.y + (1 - easeOut(k)) * (u.dist || 2.4); break
      case 'slide': p.position.x = h.x + (1 - easeOut(k)) * (u.dist || 3.2); break
      case 'pop': p.scale.setScalar(Math.max(0.001, back(k))); break
      case 'grow': { const s = Math.max(0.001, easeOut(k)), ax = u.axis || 'z'; p.scale[ax] = s; p.position[ax] = h[ax] + (s - 1) * u.len / 2; break }
      case 'coat': if (k < 1) u.plane.constant = lerp(u.range[0], u.range[1], easeOut(k)); break
      case 'stagger': {
        const n = p.children.length
        p.children.forEach((c, i) => {
          const a = n > 1 ? (i / (n - 1)) * 0.6 : 0, ki = win(k, a, a + 0.4), ch = c.userData.home
          c.visible = ki > 0; c.position.copy(ch); c.scale.set(1, 1, 1)
          if (u.pop) c.scale.setScalar(Math.max(0.001, back(ki)))
          else c.position.y = ch.y + (1 - easeOut(ki)) * (u.dist == null ? 1.2 : u.dist)
        })
        break
      }
    }
  }

  // ── seek(t) ─────────────────────────────────────────────────────────────
  window.seek = function (t) {
    t = clamp(t, 0, DUR)
    const bi = cameraAt(t), beat = beats[bi]

    // The problem, then it sinks away as the build starts.
    const out = easeOut(win(t, firstBuild, firstBuild + 0.8))
    kit.problem.root.visible = out < 1
    kit.problem.root.position.y = -out * 2.6
    kit.problem.update(t)
    if (kit.base) { const k = win(t, firstBuild + 0.05, firstBuild + 0.85); kit.base.visible = k > 0; kit.base.position.y = kit.base.userData.home.y - (1 - back(k)) * 2.2 }

    // Parts build up; the recap explodes them apart.
    const ex = easeOut(win(t, recapAt + 0.15, recapAt + 1.3))
    let tool = null
    kit.parts.forEach((p) => { if (p.userData.tool) p.userData.tool.visible = false })
    kit.parts.forEach((p, s) => {
      const u = p.userData, dur = u.enter === 'stagger' ? ENTER * 1.4 : ENTER
      const k = win(t, partAt[s + 1], partAt[s + 1] + dur)
      enter(p, k)
      // A paint roller rides the edge of the coat while it's being applied.
      if (u.tool && k > 0 && k < 1) {
        tool = u.tool
        tool.userData.sleeve.material.color.copy(lin(u.toolColor))
        tool.position.set(Math.sin(k * Math.PI * 7) * 0.85, lerp(u.range[0], u.range[1], easeOut(k)), u.toolZ)
      }
      p.position.x += u.explode[0] * ex; p.position.y += u.explode[1] * ex; p.position.z += u.explode[2] * ex
    })
    if (tool) tool.visible = true

    // Rain: stops on the roof once the sheets are on (and leaks through the hook's patch).
    if (rain) {
      const R = kit.rain, sheetDone = partAt[R.sheetStep] + ENTER
      for (let i = 0; i < RN; i++) {
        const [sx, sy, sz] = seeds[i]
        const x = (sx - 0.5) * 7, z = (sz - 0.5) * 6, fall = (t * 7 + sy * 7) % 7
        let y = 6.5 - fall
        const over = Math.abs(x) < R.x && Math.abs(z) < R.z
        if (over && (t > sheetDone || t < firstBuild) && y < R.top) y = R.top + ((fall * 3) % 0.15)
        rainPos.set([x, y, z, x - 0.02, y + 0.28, z], i * 6)
      }
      rain.geometry.attributes.position.needsUpdate = true
      rain.material.opacity = 0.55 * (1 - win(t, recapAt, recapAt + 0.9) * 0.75)
    }
    key.intensity = 2.4 + 0.6 * win(t, recapAt, recapAt + 0.7)

    // Caption: words light up as they're spoken; the key word gets its selection box.
    capEls.forEach((c, i) => { c.box.style.display = i === bi ? '' : 'none' })
    const cur = capEls[bi], kw = win(t, beat.start + 0.05, beat.end - 0.35), nU = cur.units.length
    cur.units.forEach((w, i) => {
      const on = kw * nU > i
      w.classList.toggle('on', on)
      if (w.classList.contains('key')) w.style.setProperty('--k', on ? String(clamp((kw * nU - i) * 2)) : '0')
    })
    speakerTag.textContent = beat.speaker && CAST_NAMES[beat.speaker] ? CAST_NAMES[beat.speaker] : ''
    speakerTag.style.opacity = speakerTag.textContent ? '1' : '0'

    // Step pill.
    const st = beat.step
    pill.style.opacity = st >= 1 && st <= 5 ? '1' : '0'
    pillNum.textContent = String(clamp(st, 1, 5))
    pillBars.forEach((b, i) => b.classList.toggle('on', i < st))

    // Spec card (one per line), with a leader line to its part.
    let led = false
    cards.forEach((c, i) => {
      if (!c) return
      const b = beats[i]
      if (i !== bi) { c.style.opacity = '0'; return }
      const p = win(t, b.start + 0.3, b.start + 0.75) * (1 - win(t, b.end - 0.3, b.end))
      const partView = b.step >= 1 && b.step <= 5
      const anchor = partView ? anchorNow(kit.parts[b.step - 1]) : null
      let x = W - 70 - c.offsetWidth, y = 600
      if (anchor) {
        const sp = anchor.clone().project(camera), ax = (sp.x + 1) / 2 * W
        x = ax > W / 2 ? 70 : W - 70 - c.offsetWidth
        y = i % 2 ? 1420 : 600
      }
      if (b.step === 6 && i === beats.length - 1) y = 600
      led = showCard(c, p, x, y, anchor) || led
    })
    if (!led) { lead.line.style.opacity = '0'; lead.dot.style.opacity = '0' }
    const last = beats[beats.length - 1]
    cta.style.opacity = String(beat === last && last.step === 6 ? easeOut(win(t, last.start + 0.5, last.start + 1.1)) : 0)

    composer.render()
  }

  window.play = function (audio) {
    let raf; const start = performance.now()
    const tick = () => { const t = audio && !audio.paused ? audio.currentTime + (data.leadSeconds || 0) : (performance.now() - start) / 1000; window.seek(Math.min(t, DUR)); if (t < DUR) raf = requestAnimationFrame(tick) }
    raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf)
  }
  window.seek(0)
  document.documentElement.dataset.ready = '1'
}

Promise.all([document.fonts.load('600 70px Inter'), document.fonts.load('800 70px Inter'), document.fonts.load('700 30px "JetBrains Mono"')])
  .catch(() => {})
  .then(studio3dStart)
