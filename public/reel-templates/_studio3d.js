/*
 * Studio 3D explainer engine (studio-3d.html). One realistic model per reel,
 * built up part by part in a dark studio: physically based materials, studio
 * reflections, soft shadows, depth of field and a soft glow; the camera
 * glides between beats; spec cards with leader lines, a "LAYER n / 5" pill
 * and captions that light up word by word.
 *
 * Reads window.REEL (or ?data=). data.studio is the model DESIGNED for this
 * reel (src/lib/marketing/studio-design.ts): blueprints of real-world shapes
 * built here live, the problem version, product props for a turntable, and
 * the step names. Older storyboards use data.kit (the premade KITS below,
 * in sync with studio-kits.ts). Each scene's `studio` beat says which step
 * is on screen (0 = the problem, 1..N = the parts, N+1 = exploded recap +
 * CTA), the camera (focus, size, move), effects, cast on stage (studio-styled
 * vinyl figures), a product on the turntable, the boxed key word and a spec
 * card. Scenes without beats get a plan spread evenly over the parts.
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
  /** A deformed (ribbed) rebar between two points: transverse ribs every ~0.7 d, so the ridges read in close-ups. */
  const ribGeo = {}
  function ribbedBar(a, b, r, mat) {
    const A = V(a), B = V(b), L = A.distanceTo(B)
    const key = r.toFixed(4) + ':' + L.toFixed(3)
    let geo = ribGeo[key]
    if (!geo) {
      const pitch = Math.max(0.004, r * 1.4), n = Math.max(1, Math.round(L / pitch)), pts = [new THREE.Vector2(0, -L / 2)]
      for (let i = 0; i < n; i++) {
        const y = -L / 2 + (i / n) * L
        pts.push(new THREE.Vector2(r * 0.94, y), new THREE.Vector2(r * 1.2, y + (L / n) * 0.18), new THREE.Vector2(r * 0.94, y + (L / n) * 0.42))
      }
      pts.push(new THREE.Vector2(r * 0.94, L / 2), new THREE.Vector2(0, L / 2))
      geo = ribGeo[key] = new THREE.LatheGeometry(pts, 8)
    }
    const m = mesh(geo, mat)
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
      root, parts, center: [0, 1.25, 0], r: 2.0, elev: 0.16, yaw0: 0.3, span: 0.55, yawMax: 0.8,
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
      root, parts, base, center: [0, 1.3, 0], r: 2.0, elev: 0.12, yaw0: 0.3, span: 0.55, yawMax: 0.8,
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
      root, parts, base: wall, center: [0, 1.0, 0], r: 1.9, elev: 0.2, yaw0: 0.3, span: 0.6, yawMax: 0.8,
      problem: {
        root: prob,
        update(t) {
          drips.forEach((d, n) => { const k = (t * 1.1 + n / drips.length) % 1; d.position.set(0.2 + (n % 2 ? 0.08 : -0.06), 0.86 - k * k * 0.84, 0.03); d.scale.set(1, 1 + k * 0.6, 1) })
          puddle.scale.set(1.3 + Math.sin(t * 2) * 0.03, 0.8, 1)
        },
      },
    }
  }

  // ── AI-designed models: blueprints → 3D (src/lib/marketing/studio-design.ts) ──
  const matCache = {}
  function matFor(name, color, state) {
    if (state === 'rusty') name = 'rust'
    const key = name + (color || '') + (state === 'wet' ? 'w' : '')
    if (matCache[key]) return matCache[key]
    const c = color ? parseInt(color.slice(1), 16) : null
    const P = {
      concrete: () => std(0x8e8f8b, { roughness: 0.95 }), wet_concrete: () => phys(0x5f615e, { roughness: 0.35, clearcoat: 0.4 }),
      old_concrete: () => std(0x77746d, { roughness: 1 }), galvanized: () => std(0x8f989f, { metalness: 0.9, roughness: 0.38 }),
      steel: () => std(0xb9c0c8, { metalness: 0.9, roughness: 0.28 }), rebar: () => std(0x5b524a, { metalness: 0.75, roughness: 0.45 }),
      rust: () => std(0x6a3a1e, { metalness: 0.2, roughness: 0.95, side: DS }), painted_metal: () => phys(c ?? 0xb3261e, { metalness: 0.55, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.2, side: DS }),
      chrome: () => std(0xe6e9ee, { metalness: 1, roughness: 0.12 }), copper: () => std(0xc8743a, { metalness: 1, roughness: 0.28 }), wood: () => std(c ?? 0xa8743f, { roughness: 0.8 }),
      plywood: () => std(0xc49a5e, { roughness: 0.75 }), fiber_cement: () => std(c ?? 0xb9b6ae, { roughness: 0.85 }),
      plastic: () => phys(c ?? 0xd8d8d8, { roughness: 0.35, clearcoat: 0.3, side: DS }), pvc: () => phys(c ?? 0x2f6db5, { roughness: 0.35, clearcoat: 0.5 }),
      rubber: () => std(0x161616, { roughness: 0.6 }), glass: () => phys(0xdfefff, { roughness: 0.05, transmission: 0.9, thickness: 0.1 }),
      water: () => phys(0x8ec5ff, { roughness: 0.05, transmission: 0.6, thickness: 0.2 }), tile: () => phys(c ?? 0xebe7df, { roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.08 }),
      grout: () => std(c ?? 0x77746e, { roughness: 0.95 }), paint: () => std(c ?? 0x2b7a74, { roughness: 0.5 }),
      plaster: () => std(0xa8a195, { roughness: 0.95 }), putty: () => std(0xd8d2c6, { roughness: 0.9 }),
      membrane: () => phys(c ?? 0x3f7fc1, { roughness: 0.45, clearcoat: 0.6 }), soil: () => std(0x5a4130, { roughness: 1 }),
      sand: () => std(0xc8b48a, { roughness: 1 }), gravel: () => std(0x8a857c, { roughness: 1 }),
      fabric: () => std(c ?? 0x8c6c44, { roughness: 1, side: DS }), paper: () => std(c ?? 0xd9c7a0, { roughness: 0.9 }),
    }
    const m = (P[name] || P.concrete)()
    if (state === 'wet') { m.color.multiplyScalar(0.6); m.roughness = 0.2 }
    return (matCache[key] = m)
  }
  /** One blueprint shape as a mesh/group at its own origin (bars and beads are placed absolutely). */
  function shapeMesh(p, mat) {
    const [w, h, d] = p.size, mn = (a, b) => Math.max(0.004, Math.min(a, b))
    switch (p.shape) {
      case 'rounded_box': return rbox(Math.max(w, 0.01), Math.max(h, 0.01), Math.max(d, 0.01), mn(Math.min(w, h, d) * 0.15, 0.05), mat)
      case 'cylinder': return cyl(Math.max(w, 0.01) / 2, Math.max(w, 0.01) / 2, Math.max(h, 0.01), mat, 0, 0, 0, 28)
      case 'sphere': return mesh(new THREE.SphereGeometry(Math.max(w, 0.01) / 2, 24, 18), mat)
      case 'cone': return mesh(new THREE.ConeGeometry(Math.max(w, 0.01) / 2, Math.max(h, 0.01), 28), mat)
      case 'torus': { const m = mesh(new THREE.TorusGeometry(Math.max(w, 0.02) / 2, Math.max(h, 0.004) / 2, 12, 36), mat); m.rotation.x = Math.PI / 2; return group(m) }
      case 'board': case 'box': return box(Math.max(w, 0.004), Math.max(h, 0.004), Math.max(d, 0.004), mat)
      case 'tile': return rbox(Math.max(w, 0.02), Math.max(h, 0.006), Math.max(d, 0.02), mn(h * 0.4, 0.004), mat)
      case 'wave_sheet': {
        const W_ = Math.max(w, 0.2), L_ = Math.max(d, 0.2), A = Math.max(h, 0.02) / 2, waves = Math.max(3, Math.round(W_ / 0.17)), g = new THREE.Group()
        ;[0, -0.01].forEach((dy, n) => {
          const geo = new THREE.PlaneGeometry(W_, L_, waves * 20, 1); geo.rotateX(-Math.PI / 2)
          const pa = geo.attributes.position
          for (let i = 0; i < pa.count; i++) pa.setY(i, Math.sin(((pa.getX(i) / W_) + 0.5) * waves * Math.PI * 2) * A + dy)
          geo.computeVertexNormals()
          const m = mesh(geo, n ? mat.clone() : mat); if (n) m.material.color.multiplyScalar(0.55); g.add(m)
        })
        return g
      }
      case 'c_channel': {
        const L_ = Math.max(w, 0.1), hh = Math.max(h, 0.05), ww = Math.max(d, 0.03), t = Math.min(0.012, ww * 0.15), lip = ww * 0.3
        const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(ww, 0); s.lineTo(ww, lip); s.lineTo(ww - t, lip); s.lineTo(ww - t, t); s.lineTo(t, t); s.lineTo(t, hh - t); s.lineTo(ww - t, hh - t); s.lineTo(ww - t, hh - lip); s.lineTo(ww, hh - lip); s.lineTo(ww, hh); s.lineTo(0, hh); s.closePath()
        const geo = new THREE.ExtrudeGeometry(s, { depth: L_, bevelEnabled: false }); geo.translate(-ww / 2, -hh / 2, -L_ / 2); geo.rotateY(Math.PI / 2)
        return mesh(geo, mat)
      }
      case 'block': {
        const ww = Math.max(w, 0.1), hh = Math.max(h, 0.05), dd = Math.max(d, 0.05)
        const s = new THREE.Shape(); s.moveTo(-ww / 2, -dd / 2); s.lineTo(ww / 2, -dd / 2); s.lineTo(ww / 2, dd / 2); s.lineTo(-ww / 2, dd / 2); s.closePath()
        const hw = ww * 0.3, hd = dd * 0.55
        ;[-ww * 0.22, ww * 0.22].forEach((cx) => { const hole = new THREE.Path(); hole.moveTo(cx - hw / 2, -hd / 2); hole.lineTo(cx - hw / 2, hd / 2); hole.lineTo(cx + hw / 2, hd / 2); hole.lineTo(cx + hw / 2, -hd / 2); hole.closePath(); s.holes.push(hole) })
        const geo = new THREE.ExtrudeGeometry(s, { depth: hh, bevelEnabled: false }); geo.rotateX(-Math.PI / 2); geo.translate(0, -hh / 2, 0)
        return mesh(geo, mat)
      }
      case 'bag': { const m = rbox(Math.max(w, 0.1), Math.max(h, 0.05), Math.max(d, 0.1), mn(Math.min(w, h, d) * 0.45, 0.08), mat); m.scale.y = 1; return group(m, box(Math.max(w, 0.1) * 0.5, Math.max(h, 0.05) * 0.4, 0.004, std(0x1d3557, { roughness: 0.8 }), 0, 0, Math.max(d, 0.1) / 2 + 0.002)) }
      case 'can': { const r = Math.max(w, 0.05) / 2, hh = Math.max(h, 0.05); return group(cyl(r, r, hh, mat, 0, 0, 0, 32), mesh(new THREE.TorusGeometry(r, 0.008, 8, 32), M.steel, 0, hh / 2, 0).rotateX(Math.PI / 2), cyl(r * 0.96, r * 0.96, 0.006, M.steel, 0, hh / 2, 0, 32)) }
      case 'screw': { const s = Math.max(w, 0.3); const g = group(cyl(0.05, 0.05, 0.014, M.rubber, 0, 0, 0, 24), cyl(0.04, 0.042, 0.012, M.steel, 0, 0.012, 0, 24), cyl(0.026, 0.026, 0.035, M.steel, 0, 0.035, 0, 6), cyl(0.012, 0.006, 0.12, M.steel, 0, -0.06, 0, 10)); g.scale.setScalar(s); return g }
      case 'bulb': { const s = Math.max(w, 0.3); const g = group(mesh(new THREE.SphereGeometry(0.06, 24, 18), phys(0xfff3d6, { roughness: 0.1, emissive: lin(0xffd27a), emissiveIntensity: 1.2 }), 0, 0.06, 0), cyl(0.025, 0.025, 0.05, M.steel, 0, -0.01, 0, 16)); g.scale.setScalar(s); return g }
      case 'faucet': {
        const s = Math.max(w, 0.3)
        const spout = mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(V([0, 0.03, 0]), V([0, 0.06, 0.2]), V([0, -0.07, 0.24])), 20, 0.022, 12), M.chrome)
        const g = group(cyl(0.05, 0.05, 0.1, M.chrome, 0, 0, 0, 24), spout, bar([0, 0.05, 0], [0, 0.11, -0.05], 0.012, M.chrome), box(0.03, 0.02, 0.16, M.chrome, 0, 0.12, -0.1)); g.scale.setScalar(s); return g
      }
    }
    return box(Math.max(w, 0.01), Math.max(h, 0.01), Math.max(d, 0.01), mat)
  }
  /** A blueprint part (with its repeats) as an object at its home position. */
  function buildPart(p) {
    const mat = matFor(p.shape === 'wave_sheet' && p.material !== 'rust' ? p.material : p.material, p.color, p.state)
    const linear = (p.shape === 'bar' || p.shape === 'bead') && p.from && p.to
    const one = () => {
      if (linear) {
        const m = p.shape === 'bead'
          ? Object.assign(mesh(new THREE.TubeGeometry(new THREE.LineCurve3(V(p.from), V(p.to)), 30, Math.max(p.size[0], 0.006) / 2, 10), mat), { userData: { draw: true } })
          : p.material === 'rebar' && p.size[0] >= 0.008 ? ribbedBar(p.from, p.to, p.size[0] / 2, mat)
          : bar(p.from, p.to, Math.max(p.size[0], 0.006) / 2, mat, 14)
        const o = new THREE.Group(); o.add(m)
        o.userData.dir = V(p.to).sub(V(p.from)).normalize(); o.userData.len = V(p.to).distanceTo(V(p.from)); o.userData.origin = V(p.from)
        return o
      }
      const m = shapeMesh(p, mat)
      const o = new THREE.Group(); o.add(m); o.position.set(...p.at)
      if (p.rot) o.rotation.set(...p.rot.map((x) => (x * Math.PI) / 180))
      o.userData.len = Math.max(p.size[1], 0.01)
      return o
    }
    const n1 = (p.repeat && p.repeat.count) || 1, n2 = (p.repeat2 && p.repeat2.count) || 1
    const s1 = (p.repeat && p.repeat.step) || [0, 0, 0], s2 = (p.repeat2 && p.repeat2.step) || [0, 0, 0]
    const g = new THREE.Group()
    for (let j = 0; j < n2; j++) for (let i = 0; i < n1; i++) {
      const o = one(); o.position.x += s1[0] * i + s2[0] * j; o.position.y += s1[1] * i + s2[1] * j; o.position.z += s1[2] * i + s2[2] * j
      g.add(o)
    }
    g.userData = { enter: p.enter, state: p.state, shape: p.shape, name: p.name, instances: true, tag: p.tag, tagNote: p.tagNote }
    return g
  }
  /** Problem marks on a built part: cracks, drips, flakes, wobble (in the problem root's local space). */
  function addDefects(rootG, partObj, list) {
    const b = new THREE.Box3().setFromObject(partObj), size = b.getSize(new THREE.Vector3()), st = partObj.userData.state
    if (st === 'cracked') {
      const flat = size.y < Math.max(size.x, size.z) * 0.6, seed = list.length * 13 + 5
      const c = flat
        ? crack([b.min.x + size.x * 0.15, b.max.y + 0.004, b.min.z + size.z * 0.2], [b.max.x - size.x * 0.2, b.max.y + 0.004, b.max.z - size.z * 0.15], 10, Math.min(size.x, size.z) * 0.25, 1, seed)
        : crack([b.min.x + size.x * 0.3, b.max.y - size.y * 0.08, b.max.z + 0.004], [b.max.x - size.x * 0.3, b.min.y + size.y * 0.1, b.max.z + 0.004], 11, size.x * 0.18, 2, seed)
      rootG.add(c); list.push({ type: 'crack', obj: c, i: list.length })
    } else if (st === 'leaking') {
      const drops = Array.from({ length: 6 }, () => { const d = mesh(new THREE.SphereGeometry(0.03, 12, 10), M.water); rootG.add(d); return d })
      const puddle = mesh(new THREE.CircleGeometry(Math.max(0.3, Math.min(size.x, size.z) * 0.3), 40), M.puddle); puddle.rotation.x = -Math.PI / 2; puddle.position.set((b.min.x + b.max.x) / 2, 0.004, (b.min.z + b.max.z) / 2 + size.z * 0.1); rootG.add(puddle)
      list.push({ type: 'drip', drops, x: (b.min.x + b.max.x) / 2, z: (b.min.z + b.max.z) / 2, y: b.min.y, w: size.x * 0.5 })
    } else if (st === 'peeling') {
      const flakes = []
      for (let i = 0; i < 18; i++) {
        const f = mesh(new THREE.PlaneGeometry(0.08 + rand(i) * 0.12, 0.06 + rand(i + 50) * 0.08), M.flake, b.min.x + rand(i + 3) * size.x, b.min.y + rand(i + 7) * size.y, b.max.z + 0.01)
        f.rotation.set((rand(i + 11) - 0.5) * 0.9, (rand(i + 13) - 0.5) * 0.9, rand(i + 17) * 3); f.userData.home = f.position.clone(); rootG.add(f); flakes.push(f)
      }
      list.push({ type: 'peel', flakes })
    } else if (st === 'loose') list.push({ type: 'loose', obj: partObj, home: partObj.position.clone() })
  }
  function updateDefects(list, t) {
    list.forEach((d) => {
      if (d.type === 'crack') revealCrack(d.obj, win(t, 0.2 + d.i * 0.3, 1.6 + d.i * 0.3))
      else if (d.type === 'drip') d.drops.forEach((p, n) => { const k = (t * 1.1 + n / d.drops.length) % 1; p.position.set(d.x + (rand(n) - 0.5) * d.w, d.y - k * k * Math.max(0.05, d.y), d.z); p.scale.set(1, 1 + k * 0.6, 1) })
      else if (d.type === 'peel') d.flakes.forEach((f, i) => { const k = i % 3 === 0 ? (t * 0.35 + rand(i + 21)) % 1 : 0; f.position.copy(f.userData.home); f.position.y -= k * 1.4; f.position.z += k * 0.4; f.rotation.z = rand(i + 17) * 3 + k * 4 })
      else if (d.type === 'loose') { d.obj.position.copy(d.home); d.obj.position.y += 0.04 + Math.abs(Math.sin(t * 3)) * 0.02; d.obj.rotation.z = Math.sin(t * 2.4) * 0.06 }
    })
  }
  function buildDesign(D) {
    const N = D.steps.length
    const root = new THREE.Group()
    const parts = Array.from({ length: N }, () => { const g = new THREE.Group(); g.userData = { enter: 'multi' }; root.add(g); return g })
    D.model.parts.forEach((p) => parts[clamp(p.step, 1, N) - 1].add(buildPart(p)))
    // Fit the model in the studio: about 3 m at most, centred, standing on the floor.
    root.updateMatrixWorld(true)
    const bb = new THREE.Box3().setFromObject(root), sz = bb.getSize(new THREE.Vector3()), maxDim = Math.max(sz.x, sz.y, sz.z, 0.01)
    // Guides stay at real size (stations are filmed one by one, next to real-size people).
    const sc = D.explainer === 'guide' ? 1 : maxDim > 3.4 ? 3.0 / maxDim : maxDim < 1.0 ? 1.6 / maxDim : 1
    const place = (g) => { g.scale.setScalar(sc); g.position.set(-((bb.min.x + bb.max.x) / 2) * sc, bb.min.y < 0 ? -bb.min.y * sc : 0, -((bb.min.z + bb.max.z) / 2) * sc) }
    place(root); root.updateMatrixWorld(true)
    // Problem version (same footprint), or an aged copy of the model when none was designed.
    const prob = new THREE.Group(), defects = []
    // Calculation explainers have no "problem" version unless one was designed.
    const probParts = D.problem ? D.problem.parts : D.explainer === 'calculate' ? [] : D.model.parts.map((p, i) => Object.assign({}, p, { state: i === 0 ? 'cracked' : /galvanized|steel|rebar|painted_metal/.test(p.material) ? 'rusty' : p.state }))
    probParts.forEach((p) => { const o = buildPart(Object.assign({}, p, { enter: 'drop' })); prob.add(o) })
    prob.updateMatrixWorld(true)
    prob.children.slice().forEach((o) => addDefects(prob, o, defects))
    place(prob)
    // World-space data per step: coat sweeps, anchors, explode offsets.
    const world = new THREE.Box3().setFromObject(root), wsz = world.getSize(new THREE.Vector3()), wc = world.getCenter(new THREE.Vector3())
    const R = clamp(Math.max(wsz.x, wsz.z, wsz.y * 0.9) / 2, 0.6, D.explainer === 'guide' ? 3.4 : 2.2)
    const tall = wsz.y > Math.max(wsz.x, wsz.z) * 0.9, thin = Math.min(wsz.x, wsz.z) < Math.max(wsz.x, wsz.z) * 0.35
    parts.forEach((g, s) => {
      const gb = new THREE.Box3().setFromObject(g)
      if (gb.isEmpty()) gb.setFromCenterAndSize(wc, new THREE.Vector3(0.1, 0.1, 0.1))
      const gc = gb.getCenter(new THREE.Vector3())
      g.children.forEach((pObj) => {
        if (pObj.userData.enter !== 'coat') return
        const pb = new THREE.Box3().setFromObject(pObj), ps = pb.getSize(new THREE.Vector3())
        const axis = ps.y <= Math.min(ps.x, ps.z) ? 'x' : 'y'
        coat(pObj, axis, axis === 'x' ? pb.min.x : pb.min.y, axis === 'x' ? pb.max.x : pb.max.y)
        pObj.userData.instances = false
      })
      // Anchor (in root-local space): the front top of the step's parts.
      const a = root.worldToLocal(new THREE.Vector3(gc.x, lerp(gc.y, gb.max.y, 0.6), gb.max.z))
      g.userData.anchor = [a.x, a.y, a.z]
      const e = D.explainer === 'guide' ? 0 : (s * R * 0.3) / sc
      g.userData.explode = D.explode === 'out' ? [0, 0, e] : [0, e, 0]
      // Guides: each step is its own station — the camera and cast go to it.
      g.userData.box = gb.clone()
    })
    const probBox = new THREE.Box3().setFromObject(prob)
    return {
      root, parts, center: [wc.x, wc.y, wc.z], r: R, elev: tall || thin ? 0.2 : 0.5,
      // Guides: stations face the camera (walls, panels), so stay fairly square-on.
      yaw0: D.explainer === 'guide' ? 0.15 : thin ? 0.22 : tall ? 0.35 : 0.55, span: D.explainer === 'guide' ? 0.5 : thin ? 0.45 : tall ? 0.6 : 1.0, yawMax: D.explainer === 'guide' ? 0.45 : thin ? 0.75 : 0,
      scale: sc, unit: D.unit, labels: D.steps, guide: D.explainer === 'guide', probBox: probBox.isEmpty() ? null : probBox,
      problem: { root: prob, update(t) { updateDefects(defects, t) } },
    }
  }

  // ── Cast: studio-styled vinyl figures ──────────────────────────────────
  const LOOK = {
    ramon: { skin: 0xa86f45, shirt: 0x5f7f45, pants: 0x3b3b3b, hat: 'straw' },
    joy: { skin: 0xc68c5c, shirt: 0xff7a1a, pants: 0x2f4f6f, hat: 'hard' },
    ben: { skin: 0xb97b4f, shirt: 0x3d6fb6, pants: 0x2d3e5c, hat: 'cap', hatColor: 0x1f3f7a },
    lyn: { skin: 0xc68c5c, shirt: 0xc8262c, pants: 0x1d1d1f, hat: 'cap', hatColor: 0xc8262c },
    nena: { skin: 0xc99066, shirt: 0xd96c9a, pants: 0x5a4a7a, hat: 'bun', apron: true },
    mario: { skin: 0x9c6a42, shirt: 0xe8e8e8, pants: 0x55483a, hat: 'towel' },
  }
  function figure(id) {
    const L = LOOK[id] || LOOK.ben, vinyl = (c) => phys(c, { roughness: 0.45, clearcoat: 0.6, clearcoatRoughness: 0.25 })
    const skin = vinyl(L.skin), shirt = vinyl(L.shirt), pants = vinyl(L.pants), dark = vinyl(0x15120f)
    const g = new THREE.Group(), body = new THREE.Group(); g.add(body)
    const leg = (x) => { const p = new THREE.Group(); p.position.set(x, 0.82, 0); p.add(mesh(new THREE.CapsuleGeometry(0.075, 0.62, 6, 14), pants, 0, -0.39, 0)); p.add(rbox(0.13, 0.07, 0.22, 0.03, dark, 0, -0.79, 0.04)); body.add(p); return p }
    const legs = [leg(-0.1), leg(0.1)]
    body.add(mesh(new THREE.CapsuleGeometry(0.2, 0.32, 8, 18), shirt, 0, 1.12, 0))
    if (L.apron) body.add(rbox(0.3, 0.42, 0.03, 0.02, vinyl(0xf3e6c8), 0, 1.0, 0.19))
    const head = new THREE.Group(); head.position.set(0, 1.56, 0); body.add(head)
    head.add(mesh(new THREE.SphereGeometry(0.19, 28, 22), skin))
    ;[-0.065, 0.065].forEach((x) => head.add(mesh(new THREE.SphereGeometry(0.026, 12, 10), dark, x, 0.02, 0.17)))
    const mouth = mesh(new THREE.SphereGeometry(0.035, 14, 10), vinyl(0x5a1f1f), 0, -0.07, 0.165); mouth.scale.set(1.3, 0.35, 0.5); head.add(mouth)
    if (L.hat === 'straw') { head.add(cyl(0.34, 0.34, 0.02, vinyl(0xd8b56a), 0, 0.12, 0, 32)); head.add(cyl(0.13, 0.17, 0.12, vinyl(0xd8b56a), 0, 0.19, 0, 24)) }
    if (L.hat === 'hard') { head.add(mesh(new THREE.SphereGeometry(0.205, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), vinyl(0xffc61a), 0, 0.05, 0)); head.add(cyl(0.24, 0.24, 0.02, vinyl(0xffc61a), 0, 0.05, 0.02, 28)) }
    if (L.hat === 'cap') { const c = vinyl(L.hatColor); head.add(mesh(new THREE.SphereGeometry(0.198, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2.2), c, 0, 0.04, 0)); head.add(rbox(0.2, 0.02, 0.15, 0.008, c, 0, 0.07, 0.2)) }
    if (L.hat === 'bun') { head.add(mesh(new THREE.SphereGeometry(0.2, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), dark, 0, 0.02, -0.01)); head.add(mesh(new THREE.SphereGeometry(0.09, 16, 12), dark, 0, 0.12, -0.17)) }
    if (L.hat === 'towel') { const tw = mesh(new THREE.TorusGeometry(0.17, 0.05, 10, 24), vinyl(0xf4f4f0), 0, 0.1, 0); tw.rotation.x = Math.PI / 2; head.add(tw); head.add(mesh(new THREE.SphereGeometry(0.17, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), vinyl(0xf4f4f0), 0, 0.1, 0)) }
    // Hand props (shown by the measure / calculate / write actions).
    const handProps = () => {
      const hp = new THREE.Group(); hp.position.set(0, -0.6, 0.05)
      const tape = group(rbox(0.11, 0.11, 0.05, 0.02, phys(0xffc53d, { roughness: 0.4, clearcoat: 0.6 })), box(0.5, 0.012, 0.025, std(0xf4d35e, { roughness: 0.5 }), 0.28, -0.03, 0))
      const calc = group(rbox(0.11, 0.17, 0.02, 0.01, phys(0x23262b, { roughness: 0.4 })), box(0.085, 0.045, 0.004, std(0x9fe3a0, { emissive: lin(0x7fd38a), emissiveIntensity: 0.6 }), 0, 0.045, 0.012))
      calc.rotation.x = -0.9
      const pad = group(box(0.16, 0.22, 0.012, std(0xf6f3ea, { roughness: 0.9 })), box(0.16, 0.03, 0.016, std(0x3d6fb6), 0, 0.1, 0))
      pad.rotation.x = -0.8
      hp.add(tape, calc, pad); tape.visible = calc.visible = pad.visible = false
      hp.userData = { tape, calc, pad }
      return hp
    }
    const arm = (x) => { const p = new THREE.Group(); p.position.set(x, 1.36, 0); p.add(mesh(new THREE.CapsuleGeometry(0.055, 0.44, 6, 12), shirt, 0, -0.26, 0)); p.add(mesh(new THREE.SphereGeometry(0.06, 14, 10), skin, 0, -0.55, 0)); const hp = handProps(); p.add(hp); p.userData.held = hp.userData; body.add(p); return p }
    const arms = [arm(-0.27), arm(0.27)]
    g.userData = { body, head, mouth, legs, arms }
    g.traverse((o) => { if (o.isMesh) o.castShadow = true })
    return g
  }
  /** Pose a figure for an action at u seconds into it; toward = +1 when the model is to its right. */
  function pose(f, action, u, toward, talking) {
    const { body, head, mouth, legs, arms } = f.userData
    body.position.y = 0; body.rotation.set(0, 0, 0); head.rotation.set(0, 0, 0)
    legs.forEach((l) => l.rotation.set(0, 0, 0)); arms.forEach((a) => a.rotation.set(0, 0, 0))
    arms[0].rotation.z = -0.08; arms[1].rotation.z = 0.08
    arms.forEach((a) => { const h = a.userData.held; h.tape.visible = h.calc.visible = h.pad.visible = false })
    const s = Math.sin, near = toward > 0 ? arms[1] : arms[0], far = toward > 0 ? arms[0] : arms[1]
    body.scale.y = 1 + s(u * 2.2) * 0.008
    switch (action) {
      case 'point': near.rotation.z = toward * 1.25; near.rotation.x = -0.35; head.rotation.y = toward * 0.35; break
      case 'wave': near.rotation.z = toward * 2.5 + s(u * 9) * 0.3; break
      case 'thumbs_up': near.rotation.x = -1.4; near.rotation.z = toward * 0.25; break
      case 'nod': head.rotation.x = s(u * 7) * 0.18; break
      case 'shake_head': head.rotation.y = s(u * 8) * 0.3; break
      case 'think': near.rotation.x = -2.2; near.rotation.z = -toward * 0.5; head.rotation.z = 0.12; break
      case 'worried': arms[0].rotation.z = -2.6 + s(u * 6) * 0.05; arms[1].rotation.z = 2.6 - s(u * 6) * 0.05; head.rotation.x = 0.1; break
      case 'celebrate': arms[0].rotation.z = -2.7; arms[1].rotation.z = 2.7; body.position.y = Math.abs(s(u * 6)) * 0.12; break
      case 'shrug': arms[0].rotation.z = -0.7; arms[1].rotation.z = 0.7; body.position.y = Math.abs(s(u * 3)) * 0.02; break
      case 'talk': far.rotation.x = -0.6 + s(u * 3) * 0.25; far.rotation.z = -toward * 0.2; head.rotation.x = s(u * 5) * 0.05; break
      // Stretching a tape measure toward the model.
      case 'measure': near.rotation.z = toward * 1.35; near.rotation.x = -0.25; near.userData.held.tape.visible = true; near.userData.held.tape.scale.x = toward; far.rotation.x = -0.5; head.rotation.y = toward * 0.4; break
      // Working it out on a calculator held at the chest.
      case 'calculate': near.rotation.x = -1.25; near.rotation.z = -toward * 0.45; near.userData.held.calc.visible = true; far.rotation.x = -1.05 + s(u * 10) * 0.06; far.rotation.z = toward * 0.4; head.rotation.x = 0.28; break
      // Writing the numbers on a notepad.
      case 'write': far.rotation.x = -1.2; far.rotation.z = toward * 0.4; far.userData.held.pad.visible = true; near.rotation.x = -1.0 + s(u * 12) * 0.08; near.rotation.z = -toward * 0.35; head.rotation.x = 0.3; break
    }
    mouth.scale.y = talking ? 0.35 + Math.abs(s(u * 15)) * 0.9 : 0.35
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
  const KIT_LABELS = {
    roof: ['C-purlin frame', 'Pre-painted G.I. sheet', 'Proper overlap', 'Roofing screws', 'Sealant on the laps'],
    slab: ['Formwork & shoring', 'Rebar grid', 'Spacers', 'Concrete pour', 'Curing'],
    chb_wall: ['Footing', 'Vertical rebar', 'Hollow blocks', 'Plaster', 'Skim coat & paint'],
    tile_floor: ['Level base', 'Waterproofing', 'Tile adhesive', 'Tiles', 'Grout'],
    paint_wall: ['Patch the cracks', 'Skim coat', 'Primer', 'First topcoat', 'Second topcoat'],
    plumbing: ['The right pipe', 'Fittings', 'Solvent cement', 'Teflon tape', 'Faucet'],
  }
  let kit
  if (data.studio && data.studio.model && data.studio.steps && data.studio.steps.length) {
    try { kit = buildDesign(data.studio) } catch (e) { console.error('studio design failed, using a premade model', e) }
  }
  if (!kit) {
    const id = KITS[data.kit] ? data.kit : detectKit()
    kit = KITS[id]()
    kit.unit = { roof: 'LAYER', slab: 'STEP', chb_wall: 'LAYER', tile_floor: 'LAYER', paint_wall: 'LAYER', plumbing: 'STEP' }[id]
    kit.labels = KIT_LABELS[id]
  }
  const N = kit.parts.length, RECAP = N + 1, UNIT = kit.unit, PART_LABELS = kit.labels
  scene.add(kit.root); scene.add(kit.problem.root)
  if (kit.base) { kit.base.userData.home = kit.base.position.clone(); kit.root.add(kit.base) }
  function cacheHomes(o) {
    o.userData.home = o.position.clone()
    if (o.userData.enter === 'stagger' || o.userData.enter === 'multi' || o.userData.instances) o.children.forEach(cacheHomes)
  }
  kit.parts.forEach(cacheHomes)
  kit.root.updateMatrixWorld(true)

  const hasBeats = scenes.some((s) => s.studio && Number.isFinite(Number(s.studio.step)))
  const n = scenes.length
  const evenStep = (i) => (i === 0 ? 0 : i === n - 1 && n > 2 ? RECAP : n > 2 ? 1 + Math.floor(((i - 1) * N) / Math.max(1, n - 2)) : 1)
  const beats = scenes.map((s, i) => {
    const st = s.studio || {}
    let step = hasBeats ? (s.studio ? clamp(Math.round(Number(st.step)) || 0, 0, RECAP) : null) : evenStep(i)
    let card = st.card
    if (!hasBeats && step >= 1 && step <= N && (i === 1 || step !== evenStep(i - 1))) card = { label: `${UNIT} ${step}`, value: PART_LABELS[step - 1], tone: 'neutral' }
    return {
      start: s.start, end: s.end, spoken: s.spoken || s.headline || '', speaker: s.speaker, step, key: st.key, card,
      focus: st.focus, size: st.size, move: st.move, effects: st.effects || [], cast: st.cast || [], prop: st.prop || (/^prop:/.test(st.focus || '') ? st.focus.slice(5) : null),
      // Explain layer: measure / area / count / equation / highlight / add_extra / cutaway (see "Explain layer" below).
      show: Array.isArray(st.show) ? st.show.slice(0, 3) : [], acts: [], noPill: st.noPill === true,
    }
  })
  // Steps only move forward (a scene without a step keeps the last one).
  beats.forEach((b, i) => { const prev = i ? beats[i - 1].step : 0; b.step = b.step == null ? prev : Math.max(prev, b.step) })
  // When each part starts to appear: shortly after the first line that reaches it (skipped parts follow in turn).
  const partAt = [], ENTER = 1.2
  {
    let prev = 0
    beats.forEach((b) => {
      const top = Math.min(N, b.step)
      for (let s = prev + 1; s <= top; s++) partAt[s] = b.start + 0.35 + (s - prev - 1) * 0.55
      prev = Math.max(prev, top)
    })
    for (let s = 1; s <= N; s++) if (partAt[s] == null) partAt[s] = DUR + 1
  }
  const firstBuild = (beats.find((b) => b.step >= 1) || { start: DUR + 1 }).start
  const recapAt = (beats.find((b) => b.step >= RECAP) || { start: DUR + 1 }).start
  const R = kit.r, CENTER = V(kit.center)

  // ── Product props on a turntable ───────────────────────────────────────
  const PED = new THREE.Vector3(R * 0.95 + 0.75, 0, R * 0.8)
  const props = {}
  ;((data.studio && data.studio.props) || []).forEach((p) => {
    try {
      const g = new THREE.Group()
      p.parts.forEach((q) => g.add(buildPart(Object.assign({}, q, { step: 1 }))))
      const bb = new THREE.Box3().setFromObject(g), sz = bb.getSize(new THREE.Vector3()), sc = 0.55 / Math.max(sz.x, sz.y, sz.z, 0.01)
      g.scale.setScalar(sc); g.position.set(-((bb.min.x + bb.max.x) / 2) * sc, 0.62 - bb.min.y * sc, -((bb.min.z + bb.max.z) / 2) * sc)
      const spin = new THREE.Group(); spin.add(g)
      const ped = group(cyl(0.42, 0.46, 0.6, phys(0x1b1d21, { roughness: 0.25, clearcoat: 1, metalness: 0.3 }), 0, 0.3, 0, 48), mesh(new THREE.TorusGeometry(0.43, 0.008, 8, 64), std(0xffc53d, { emissive: lin(0xffc53d), emissiveIntensity: 0.5 }), 0, 0.6, 0).rotateX(Math.PI / 2), spin)
      ped.position.copy(PED); ped.visible = false; scene.add(ped)
      props[p.id] = { ped, spin }
    } catch (e) { console.error(e) }
  })
  const pedTop = PED.clone().setY(0.85)

  // ── Cast on stage ──────────────────────────────────────────────────────
  const figures = {}
  beats.forEach((b) => b.cast.forEach((c) => { if (!figures[c.cast] && LOOK[c.cast]) { figures[c.cast] = figure(c.cast); figures[c.cast].visible = false; scene.add(figures[c.cast]) } }))
  /** Guides: the box of what a line is about — its station, or the display before step 1. */
  function stationBox(b) {
    if (!kit.guide) return null
    if (b.step >= 1 && b.step <= N) return kit.parts[b.step - 1].userData.box
    if (b.step === 0 && kit.probBox) return kit.probBox
    return null
  }
  function spotFor(b, c) {
    const same = b.cast.filter((x) => x.side === c.side), k = same.indexOf(c)
    const sgn = c.side === 'right' ? 1 : -1
    const sb = stationBox(b)
    if (sb) {
      // Beside the station, a little in front of it (guides have stations on both sides).
      const cx = (sb.min.x + sb.max.x) / 2, hw = (sb.max.x - sb.min.x) / 2
      return new THREE.Vector3(cx + sgn * (hw + 0.5 + k * 0.7), 0, (sb.min.z + sb.max.z) / 2 + 0.15)
    }
    let x = sgn * (R * 0.95 + 0.6 + k * 0.75), z = R * (c.side === 'right' ? 0.35 : 0.55)
    if (c.side === 'right' && b.prop && props[b.prop]) x += 0.95
    return new THREE.Vector3(x, 0, z)
  }
  const inBeat = (i, id) => i >= 0 && i < beats.length && beats[i].cast.some((c) => c.cast === id)

  // ── Rain (roof kit or a "rain" beat), drips, sparkle, dust, spotlight ──
  const RN = 420, rainPos = new Float32Array(RN * 6), seeds = []
  for (let i = 0; i < RN; i++) seeds.push([rand(i), rand(i + 1000), rand(i + 2000)])
  const rainGeo = new THREE.BufferGeometry(); rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3))
  const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: 0xbfd8ff, transparent: true, opacity: 0 })); scene.add(rain)
  const modelBox = new THREE.Box3().setFromObject(kit.root)
  const fxDrops = Array.from({ length: 8 }, () => { const d = mesh(new THREE.SphereGeometry(0.03, 12, 10), M.water); d.visible = false; scene.add(d); return d })
  const dotTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c) })()
  const pts = (count, color, size) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3)); const p = new THREE.Points(g, new THREE.PointsMaterial({ color, size, map: dotTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })); scene.add(p); return p }
  const sparkle = pts(46, 0xfff1c2, 0.06), dust = pts(80, 0xb59b7a, 0.035)
  const spot = new THREE.SpotLight(0xfff2d6, 0, 20, 0.45, 0.6); spot.position.set(0, 7, 3); scene.add(spot); scene.add(spot.target)
  const fxOn = (t, name) => {
    let v = 0
    beats.forEach((b) => { if (b.effects.includes(name)) v = Math.max(v, win(t, b.start, b.start + 0.4) * (1 - win(t, b.end - 0.3, b.end))) })
    return v
  }

  // ── Camera + post-processing: depth of field, soft glow ────────────────
  const camera = new THREE.PerspectiveCamera(34, W / H, 0.1, 80)
  // Frame the model in the lower-middle, below the captions.
  camera.setViewOffset(W, H, 0, -170, W, H)
  const HTAN = Math.tan(THREE.MathUtils.degToRad(34) / 2) * (W / H)
  // A second camera to look ahead (where a card's part will be on screen mid-line).
  const sideCam = camera.clone()
  const composer = new THREE.EffectComposer(renderer)
  composer.setPixelRatio(1); composer.setSize(W, H)
  composer.addPass(new THREE.RenderPass(scene, camera))
  const bokeh = new THREE.BokehPass(scene, camera, { focus: 6, aperture: 0.0016, maxblur: 0.007, width: W, height: H })
  composer.addPass(bokeh)
  composer.addPass(new THREE.UnrealBloomPass(new THREE.Vector2(W, H), 0.32, 0.6, 0.88))

  const anchorHome = (p) => kit.root.localToWorld(V(p.userData.anchor))
  function anchorNow(p) {
    const v = V(p.userData.anchor).add(p.position).sub(p.userData.home)
    return kit.root.localToWorld(v)
  }
  const YAW = [0.55, -0.45, 0.25, -0.7, 0.75, -0.2, 0.4, -0.6, 0.1]
  const ELV = [0, 0.1, -0.05, 0.14, 0.04, -0.08, 0.1]
  /** What a beat looks at (and how big it is) in world space. */
  function focusOf(i) {
    const b = beats[i], f = b.focus || ''
    // Frame what's being measured / counted on this line.
    // (also when the line measures/counts something and isn't about a person or a product)
    const measures = b.acts.some((a) => a.view && a.type !== 'highlight' && a.type !== 'cutaway')
    if (f === 'show' || (measures && !f.startsWith('cast:') && !f.startsWith('prop:') && !b.prop)) {
      // Everything shown on this line in one frame (and the cast beside it).
      const vs = b.acts.filter((x) => x.view).map((x) => x.view)
      if (vs.length) {
        const c = vs.reduce((acc, v) => acc.add(v.c), new THREE.Vector3()).multiplyScalar(1 / vs.length)
        let r = Math.max(...vs.map((v) => v.c.distanceTo(c) + v.r))
        b.cast.forEach((cm) => { const x = spotFor(b, cm); r = Math.max(r, Math.abs(x.x - c.x) + 0.5) })
        return { target: c, r, kind: 'show' }
      }
    }
    if (f.startsWith('cast:') && figures[f.slice(5)] && b.cast.some((c) => c.cast === f.slice(5))) {
      const c = b.cast.find((x) => x.cast === f.slice(5)), p = spotFor(b, c)
      return { target: p.clone().setY(1.25).lerp(CENTER, 0.3), r: 1.0, kind: 'cast' }
    }
    if (b.prop && props[b.prop]) return { target: pedTop.clone(), r: 0.6, kind: 'prop' }
    const sb = f !== 'model' || b.step === 0 ? stationBox(b) : null
    if (sb) {
      // Guides: frame the station (or the display) and whoever is beside it.
      const c = sb.getCenter(new THREE.Vector3()), sz = sb.getSize(new THREE.Vector3())
      let lo = sb.min.x, hi = sb.max.x
      b.cast.forEach((cm) => { const x = spotFor(b, cm).x; lo = Math.min(lo, x - 0.35); hi = Math.max(hi, x + 0.35) })
      // A close-up of the display (before step 1) looks at the bars themselves: the ribs read.
      if (b.step === 0 && b.size === 'close') {
        // The thickest bar on the display (deepest ribs), else the middle.
        const big = tags.filter((tg) => tg.step === 0).sort((x, y) => Number(y.digits) - Number(x.digits))[0]
        const at = big ? new THREE.Box3().setFromObject(big.obj).getCenter(new THREE.Vector3()) : c
        return { target: new THREE.Vector3(at.x, sb.min.y + sz.y * 0.62, sb.max.z), r: 0.32, kind: 'station' }
      }
      const r = Math.max((hi - lo) / 2, sz.y * 0.42, 0.45)
      return { target: new THREE.Vector3((lo + hi) / 2, Math.min(c.y, 0.9), c.z), r, kind: 'station' }
    }
    const partView = b.step >= 1 && b.step <= N
    const target = CENTER.clone()
    if (partView && f !== 'model') target.lerp(anchorHome(kit.parts[b.step - 1]), 0.5)
    let r = R
    // Whole-model shots with people on stage: frame the model and everyone beside it.
    if (b.cast.length && !(partView && f !== 'model')) {
      let lo = CENTER.x - R, hi = CENTER.x + R
      b.cast.forEach((c) => { const x = spotFor(b, c).x; lo = Math.min(lo, x - 0.45); hi = Math.max(hi, x + 0.45) })
      target.x = (lo + hi) / 2; r = (hi - lo) / 2
    }
    return { target, r, kind: partView && f !== 'model' ? 'part' : 'model' }
  }
  function camFor(i, u) {
    const b = beats[i], len = Math.max(0.5, b.end - b.start), p = clamp(u / len), fo = focusOf(i)
    const size = b.size || (fo.kind === 'part' ? 'medium' : 'wide')
    // Portrait frames are narrow: fit the subject's width with the horizontal field of view.
    const fit = fo.r / HTAN
    let dist = fo.kind === 'show' ? clamp((fo.r / HTAN) * ({ wide: 1.08, medium: 0.95, close: 0.8 }[size]), 1.5, 18)
      : fo.kind === 'station' ? clamp((fo.r / HTAN) * ({ wide: 1.15, medium: 1.0, close: 0.82 }[size]), 1.6, 14)
      : fo.kind === 'cast' ? { wide: 7.5, medium: 4.6, close: 3.0 }[size]
      : fo.kind === 'prop' ? { wide: 5.6, medium: 3.8, close: 2.7 }[size]
      : fit * ({ wide: b.step === RECAP ? 1.15 : 1.05, medium: 0.95, close: 0.72 }[size])
    if (fo.kind !== 'cast' && fo.kind !== 'prop' && fo.kind !== 'show' && fo.kind !== 'station') dist = Math.max(dist, 2.2)
    let yaw = kit.yaw0 + YAW[i % YAW.length] * kit.span, el = clamp(kit.elev + ELV[i % ELV.length], 0.04, 1.2)
    switch (b.move) {
      case 'orbit_left': yaw += 0.45 * kit.span * p; break
      case 'orbit_right': yaw -= 0.45 * kit.span * p; break
      case 'push_in': dist *= 1 - 0.12 * p; break
      case 'pull_out': dist *= 0.85 + 0.2 * p; break
      case 'crane_up': el = clamp(el - 0.15 + 0.35 * p, 0.04, 1.3); break
      case 'crane_down': el = clamp(el + 0.25 - 0.3 * p, 0.04, 1.3); break
      case 'top_down': el = 1.2; yaw += 0.15 * p; break
      case 'static': yaw += 0.03 * p; break
      default: yaw += (i % 2 ? -1 : 1) * 0.16 * p; dist *= 1 - 0.06 * p
    }
    // Thin things (walls) are never filmed edge-on.
    if (kit.yawMax) yaw = clamp(yaw, -kit.yawMax, kit.yawMax)
    const pos = new THREE.Vector3(Math.sin(yaw) * Math.cos(el), Math.sin(el), Math.cos(yaw) * Math.cos(el)).multiplyScalar(dist).add(fo.target)
    pos.y = Math.max(pos.y, 0.25)
    return { pos, target: fo.target }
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
    // Labels project 3D points this frame: the camera matrices must be current.
    camera.updateMatrixWorld(true)
    bokeh.uniforms.focus.value = c.pos.distanceTo(c.target)
    // Wide shots of big subjects: the backdrop fog starts just behind the subject.
    const fd = c.pos.distanceTo(c.target); scene.fog.near = Math.max(10, fd + 2); scene.fog.far = scene.fog.near + 16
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
  const pill = el('div', 'pill', `${UNIT} <b>1</b> / ${N} <div class="bars">${'<span></span>'.repeat(N)}</div>`); ui.appendChild(pill)
  const pillNum = pill.querySelector('b'), pillBars = [...pill.querySelectorAll('.bars span')]
  // Part tags pinned above what they label ("10 mm" over its station), from when it's built.
  const tags = []
  const addTags = (rootObj, stepOf) => rootObj.children.forEach((g, s) => {
    const list = g.userData && g.userData.tag ? [g] : g.children.filter((c) => c.userData && c.userData.tag)
    list.forEach((o) => {
      const u = o.userData, e = el('div', 'ptag', `${esc(u.tag)}${u.tagNote ? `<div class="n">${esc(u.tagNote)}</div>` : ''}`)
      e.style.opacity = '0'; ui.appendChild(e); tags.push({ obj: o, e, step: stepOf(s), digits: (String(u.tag).match(/\d+(\.\d+)?/) || [''])[0] })
    })
  })
  addTags(kit.root, (s) => s + 1)
  if (kit.problem && kit.problem.root) addTags(kit.problem.root, () => 0)
  const tagBox = new THREE.Box3(), tagTop = new THREE.Vector3()

  // Spec cards. A card that only repeats what's already on screen is dropped (the step
  // number — the pill shows it; a size the station's tag shows); the same card on
  // consecutive lines is ONE card that stays up (no fade out and back in).
  const stepWord = /^(step|layer|hakbang|patong|baitang)\s*(\d+|one|two|three|four|five|six|isa|dalawa|tatlo|apat|lima|anim)$/i
  const cardKey = (c) => (c ? `${c.label}|${c.value}`.toLowerCase().replace(/\s+/g, ' ') : '')
  const runs = [], cards = beats.map((b, i) => {
    let c = b.card
    if (!c || !c.value) return null
    if (stepWord.test(String(c.label || '').trim())) c = Object.assign({}, c, { label: '' })
    if (kit.guide) {
      // Tags on screen on this line: the display's (before step 1) or the stations built so far.
      const onScreen = tags.filter((tg) => (b.step === 0 ? tg.step === 0 : tg.step >= 1 && tg.step <= b.step))
      if (onScreen.some((tg) => tg.digits && new RegExp(`(^|\\D)${tg.digits}(\\D|$)`).test(`${c.label} ${c.value} ${c.note || ''}`))) return null
    }
    const prev = runs[runs.length - 1]
    if (prev && prev.last === i - 1 && prev.key === cardKey(c)) { prev.last = i; prev.end = b.end; return prev }
    const tone = c.tone === 'warn' ? 'red' : c.tone === 'ok' ? 'green' : ''
    const e = el('div', 'card ' + tone, `${c.label ? `<div class="k">${esc(c.label)}</div>` : ''}<div class="v">${esc(c.value)}</div>${c.note ? `<div class="s">${esc(c.note)}</div>` : ''}${c.meter ? `<div class="bar"><i style="width:${clamp(c.meter / 100) * 100}%"></i></div>` : ''}`)
    e.style.opacity = '0'; ui.appendChild(e)
    const run = { e, first: i, last: i, start: b.start, end: b.end, key: cardKey(c), side: null }
    runs.push(run)
    return run
  })
  const lead = { line: el('div', 'leader'), dot: el('div', 'dot') }; ui.appendChild(lead.line); ui.appendChild(lead.dot)
  const phone = data.cta && data.cta.phone
  const site = (data.cta && data.cta.site) || 'sydconstruct.com'
  const cta = el('div', 'cta', phone ? `Call or text <b>${esc(phone)}</b><div class="sub">${esc(site)}</div>` : `<b>SYD</b> Construction Supplies<div class="sub">${esc(site)}</div>`); ui.appendChild(cta)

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

  // ── Explain layer ──────────────────────────────────────────────────────
  // Per line, up to 3 "show" items that make the numbers visible, played in
  // order across the line (src/lib/marketing/studio-design.ts, SHOW_TYPES):
  //   measure   {from, to, label}        dimension line with end ticks + label
  //   area      {region, label}          translucent rectangle on the front face
  //   count     {part?, region?, value, label}  matching blocks light up one by one, a counter counts to `value`
  //   equation  {terms}                  big equation, terms pop in, the result counts up
  //   highlight {part}                   that part glows, everything else fades
  //   add_extra {part, percent, label}   extra pieces drop in beside the model ("+5%")
  //   cutaway   {part, axis}             the part is cut open to show inside
  //   teardown  {}                       every layer flies apart with its name, then they snap back (what's inside)
  // Coordinates are model metres: the blueprint's own space = kit.root's local space.
  const svgNS = 'http://www.w3.org/2000/svg'
  const xsvg = document.createElementNS(svgNS, 'svg'); xsvg.setAttribute('class', 'xsvg'); xsvg.setAttribute('width', W); xsvg.setAttribute('height', H)
  ui.insertBefore(xsvg, caption)
  const sEl = (tag, attrs) => { const e = document.createElementNS(svgNS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); xsvg.appendChild(e); return e }
  kit.root.updateMatrixWorld(true)
  const rootInv = kit.root.matrixWorld.clone().invert()
  const LB = new THREE.Box3().setFromObject(kit.root).applyMatrix4(rootInv) // model-space bounds
  const FRONT = LB.max.z + 0.03
  const toWorld = (p, z) => kit.root.localToWorld(new THREE.Vector3(Number(p[0]) || 0, Number(p[1]) || 0, p[2] == null ? (z ?? FRONT) : Number(p[2])))
  const proj = (v) => { const q = v.clone().project(camera); return [(q.x + 1) / 2 * W, (1 - q.y) / 2 * H] }
  const numOf = (s) => { const m = String(s ?? '').replace(/,/g, '').match(/-?\d+(\.\d+)?/); return m ? Number(m[0]) : null }
  const fmtLike = (v, sample) => { const dec = (String(sample).match(/\.(\d+)/) || [, ''])[1].length; return v.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec }) }

  // Every addressable piece (copies of repeated parts, kit stagger pieces) with its model-space box.
  const pieces = []
  kit.parts.forEach((stepG) => stepG.children.forEach((pObj) => {
    const u = pObj.userData
    if (u.instances || u.enter === 'stagger') pObj.children.forEach((c) => pieces.push({ obj: c, part: String(u.name || '').toLowerCase() }))
  }))
  pieces.forEach((it) => { it.box = new THREE.Box3().setFromObject(it.obj).applyMatrix4(rootInv); it.meshes = []; it.obj.traverse((m) => { if (m.isMesh && !Array.isArray(m.material)) it.meshes.push(m) }) })
  const partMatch = (f) => { const q = String(f || '').toLowerCase().trim(); return (it) => !q || it.part.includes(q) || q.includes(it.part) && it.part.length > 2 }
  /** Pieces in a front-face rectangle, with how much of each is inside (halves count as 0.5). */
  function piecesIn(region, filter) {
    const r = region && [region.x, region.y, region.w, region.h].every((v) => Number.isFinite(Number(v))) ? region : null
    return pieces.filter(filter).map((it) => {
      if (!r) return { it, w: 1 }
      const bx = it.box, ox = Math.max(0, Math.min(bx.max.x, r.x + r.w) - Math.max(bx.min.x, r.x)), oy = Math.max(0, Math.min(bx.max.y, r.y + r.h) - Math.max(bx.min.y, r.y))
      const area = Math.max(1e-6, (bx.max.x - bx.min.x) * (bx.max.y - bx.min.y))
      return { it, w: Math.round((ox * oy / area) * 4) / 4 }
    }).filter((x) => x.w >= 0.2).sort((a, b) => a.it.box.min.y - b.it.box.min.y || a.it.box.min.x - b.it.box.min.x)
  }
  const boundsOf = (list) => { const b = new THREE.Box3(); list.forEach((x) => b.union(x.it ? x.it.box : x.box)); return b }
  const viewOfBox = (b, pad = 0.8) => { const c = b.getCenter(new THREE.Vector3()), sz = b.getSize(new THREE.Vector3()); return { c: kit.root.localToWorld(c), r: Math.max(0.35, Math.max(sz.x, sz.y) * kit.scale * pad) } }

  // Material overrides (highlight glow, ghosting, cutaways) — reset every frame.
  const overridden = [], matClones = new Map()
  const variant = (src, kind, make) => { const k = src.uuid + kind; let m = matClones.get(k); if (!m) { m = make(src.clone()); matClones.set(k, m) } return m }
  const glowMat = (src) => variant(src, 'glow', (m) => { if (m.emissive) { m.emissive = lin(0xffc53d); m.emissiveIntensity = 0.55 } return m })
  const ghostMat = (src) => variant(src, 'ghost', (m) => { m.transparent = true; m.opacity = 0.16; m.depthWrite = false; return m })
  function setMat(m, mat) { if (m.userData.mat0 == null) m.userData.mat0 = m.material; overridden.push(m); m.material = mat }
  function resetMats() { for (const m of overridden) m.material = m.userData.mat0; overridden.length = 0 }
  const allMeshes = []; kit.root.traverse((m) => { if (m.isMesh && !Array.isArray(m.material)) allMeshes.push(m) })

  const xui = (cls, html) => { const e = el('div', cls, html); e.style.opacity = '0'; ui.appendChild(e); return e }
  const SHOW_TYPES = ['measure', 'area', 'count', 'equation', 'highlight', 'add_extra', 'cutaway', 'teardown']
  beats.forEach((b) => {
    const items = b.show.filter((x) => x && SHOW_TYPES.includes(x.type))
    const len = Math.max(0.8, b.end - b.start), n = items.length
    b.acts = items.map((x, k) => {
      const a = Object.assign({}, x, { t0: b.start + 0.2 + (len - 0.45) * (k / n), t1: b.start + 0.2 + (len - 0.45) * ((k + 1) / n) })
      try {
        if (a.type === 'measure' && Array.isArray(a.from) && Array.isArray(a.to)) {
          a.line = sEl('line', { class: 'mline' }); a.tA = sEl('line', { class: 'mtick' }); a.tB = sEl('line', { class: 'mtick' })
          a.tag = xui('mlabel', esc(a.label || ''))
          const A = toWorld(a.from), B = toWorld(a.to)
          a.A = A; a.B = B; a.view = { c: A.clone().lerp(B, 0.5), r: Math.max(0.4, A.distanceTo(B) * 0.6) }
        } else if ((a.type === 'area' || a.type === 'count') && a.region) {
          const r = a.region, z = r.z
          a.corners = [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]].map((p) => toWorld([p[0], p[1], z]))
          a.poly = sEl('polygon', { class: a.type === 'area' ? 'marea' : 'marea outline' })
          if (a.type === 'area') a.tag = xui('atag', esc(a.label || ''))
          a.view = viewOfBox(new THREE.Box3(new THREE.Vector3(r.x, r.y, FRONT), new THREE.Vector3(r.x + r.w, r.y + r.h, FRONT)))
        }
        if (a.type === 'count') {
          a.sel = piecesIn(a.region, partMatch(a.part))
          if (!a.view && a.sel.length) a.view = viewOfBox(boundsOf(a.sel))
          const given = a.value ?? (Array.isArray(a.to) ? null : a.to)
          const target = numOf(given) ?? a.sel.reduce((s2, x) => s2 + x.w, 0)
          a.target = target; a.sample = given ?? String(target)
          a.panel = xui('xpanel count', `<div class="num">0</div><div class="lbl">${esc(a.label || '')}</div>`)
          a.numEl = a.panel.querySelector('.num')
        } else if (a.type === 'equation' && Array.isArray(a.terms) && a.terms.length) {
          const eq = a.terms.indexOf('=')
          a.panel = xui('xpanel eq', a.terms.map((tm, j) => `<span class="${tm === '=' || /^[×x*+\-÷/]$/.test(tm) ? 'op' : j > eq && eq >= 0 ? 'res' : 'tm'}">${esc(tm)}</span>`).join(''))
          a.spans = [...a.panel.querySelectorAll('span')]
          const last = a.terms[a.terms.length - 1]
          a.resNum = eq >= 0 ? numOf(last) : null; a.resText = last
        } else if (a.type === 'teardown') {
          // Each layer gets its name tag and a leader line; the camera pulls back to fit the spread.
          a.bEnd = b.end
          a.tags = kit.parts.map((_, s) => xui('mlabel ttag', esc(PART_LABELS[s] || `Part ${s + 1}`)))
          a.leads = kit.parts.map(() => sEl('line', { class: 'tline' }))
          a.view = { c: CENTER.clone().setY(CENTER.y + R * 0.35), r: R * 1.55 }
        } else if (a.type === 'highlight' || a.type === 'cutaway') {
          a.sel = pieces.filter(partMatch(a.part)).map((it) => ({ it, w: 1 }))
          a.partObjs = []
          kit.parts.forEach((g) => g.children.forEach((pObj) => { if (partMatch(a.part)({ part: String(pObj.userData.name || '').toLowerCase() }) && a.part) a.partObjs.push(pObj) }))
          if (!a.partObjs.length && a.part) a.partObjs = pieces.filter(partMatch(a.part)).map((x) => x.obj)
          const meshes = []; a.partObjs.forEach((o) => o.traverse((m) => { if (m.isMesh && !Array.isArray(m.material)) meshes.push(m) }))
          a.meshes = meshes
          if (meshes.length) { const bb = new THREE.Box3(); a.partObjs.forEach((o) => bb.union(new THREE.Box3().setFromObject(o).applyMatrix4(rootInv))); a.view = viewOfBox(bb); a.mbox = bb }
          if (a.type === 'cutaway' && a.mbox) {
            const ax = ['x', 'y', 'z'].includes(a.axis) ? a.axis : 'y'
            a.plane = new THREE.Plane(new THREE.Vector3(ax === 'x' ? -1 : 0, ax === 'y' ? -1 : 0, ax === 'z' ? -1 : 0), 0)
            a.ax = ax
            a.cutMats = new Map()
          }
        } else if (a.type === 'add_extra') {
          const src = pieces.filter(partMatch(a.part))
          const pct = numOf(a.percent) ?? 5
          const count = clamp(Math.ceil(src.length * pct / 100), 1, 12)
          if (src.length) {
            const proto = src[0], sz = proto.box.getSize(new THREE.Vector3())
            a.extra = []
            for (let k = 0; k < count; k++) {
              const c = proto.obj.clone(true)
              const col = k % 3, row = Math.floor(k / 3)
              c.position.set(LB.max.x + 0.35 + col * (sz.x + 0.04) + sz.x / 2 - (proto.box.min.x + sz.x / 2) + proto.obj.position.x, proto.obj.position.y - proto.box.min.y + row * (sz.y + 0.01), proto.obj.position.z)
              c.visible = false; kit.root.add(c); a.extra.push(c)
            }
            a.extra.forEach((c) => { c.userData.home = c.position.clone() })
            // Frame the extra pieces with the near end of the model beside them.
            const stackW = 3 * (sz.x + 0.04), bb = new THREE.Box3(new THREE.Vector3(LB.max.x - stackW * 0.8, 0, LB.min.z), new THREE.Vector3(LB.max.x + 0.35 + stackW, Math.max(1, Math.ceil(count / 3) * (sz.y + 0.01)), LB.max.z))
            a.view = viewOfBox(bb, 0.6)
            a.tagAt = toWorld([LB.max.x + 0.35 + 1.5 * (sz.x + 0.04), Math.ceil(count / 3) * (sz.y + 0.01) + 0.15, proto.box.max.z])
            a.tag = xui('atag plus', esc(a.label || `+${pct}%`))
          }
        }
      } catch (e) { console.error('show item failed', x, e) }
      return a
    })
    b.hasPanel = b.acts.some((a) => a.panel)
  })
  const allActs = beats.flatMap((b) => b.acts)

  // ── Sound cues for _sound.js (music + effects), at the animation's own times ──
  {
    const EV = window.REEL_EVENTS || (window.REEL_EVENTS = [])
    EV.length = 0
    const ev = (t, kind, gain, dur) => { if (t >= 0 && t < DUR) EV.push({ t, kind, gain, dur }) }
    beats.forEach((b, i) => { if (i > 0) ev(b.start, 'whoosh', 0.35) })
    // Each step's parts land: a few clacks across its entrance.
    for (let s = 1; s <= N; s++) { const t = partAt[s]; if (t < DUR) for (let k = 0; k < 3; k++) ev(t + 0.25 + k * 0.3, k ? 'clack' : 'thud', k ? 0.55 : 0.8) }
    if (recapAt < DUR) ev(recapAt + 0.15, 'whoosh', 0.8)
    allActs.forEach((a) => {
      if (a.type === 'measure') ev(a.t0 + 0.55, 'tick')
      else if (a.type === 'area') ev(a.t0 + 0.3, 'pop', 0.6)
      else if (a.type === 'count' && a.sel) { const span = Math.max(0.8, Math.min(2.4, (a.t1 - a.t0) * 0.6)), n = Math.min(14, a.sel.length); for (let k = 0; k < n; k++) ev(a.t0 + 0.3 + (span * k) / Math.max(1, n), 'tick', 0.7) }
      else if (a.type === 'equation' && a.spans) { const k = Math.max(0.6, Math.min(1.8, (a.t1 - a.t0) * 0.55)); a.spans.forEach((_, j) => ev(a.t0 + (k * j) / a.spans.length + 0.05, j === a.spans.length - 1 ? 'ding' : 'pop', j === a.spans.length - 1 ? 0.7 : 0.5)) }
      else if (a.type === 'highlight') ev(a.t0 + 0.1, 'shimmer', 0.6)
      else if (a.type === 'add_extra' && a.extra) a.extra.forEach((_, j) => ev(a.t0 + j * 0.08 + 0.45, 'clack', 0.5))
      else if (a.type === 'cutaway') ev(a.t0, 'whoosh', 0.5)
      else if (a.type === 'teardown') { ev(a.t0, 'whoosh', 0.9); ev(a.bEnd - 0.35, 'clack', 0.9) }
    })
    runs.forEach((r) => { if (!beats[r.first].hasPanel) ev(r.start + 0.35, 'pop', 0.45) })
    if (kit.rain) ev(0, 'rain', 1, Math.min(DUR, recapAt))
    else beats.forEach((b) => { if (b.effects.includes('rain')) ev(b.start, 'rain', 1, b.end - b.start) })
    beats.forEach((b) => { if (b.effects.includes('sparkle')) ev(b.start + 0.2, 'shimmer', 0.7) })
    const last = beats[beats.length - 1]
    if (last && last.step === RECAP) ev(last.start + 0.5, 'chime')
  }

  /** How far a teardown is apart at time t: out over 0.9 s, held, back together over the line's last 0.6 s. */
  const teardownK = (t, a) => easeOut(win(t, a.t0, a.t0 + 0.9)) * (1 - easeOut(win(t, a.bEnd - 0.6, a.bEnd)))
  /** The current line's teardown spread (0..1), if it has one. */
  const teardownAt = (t, bi) => { const a = beats[bi].acts.find((x) => x.type === 'teardown'); return a ? teardownK(t, a) : 0 }

  /** Draws the current line's show items at time t. */
  function explainAt(t, bi) {
    resetMats()
    allActs.forEach((a) => {
      if (a.line) { a.line.style.opacity = '0'; a.tA.style.opacity = '0'; a.tB.style.opacity = '0' }
      if (a.poly) a.poly.style.opacity = '0'
      if (a.tag) a.tag.style.opacity = '0'
      if (a.panel) a.panel.style.opacity = '0'
      if (a.extra) a.extra.forEach((c) => { c.visible = false })
      if (a.tags) a.tags.forEach((e) => { e.style.opacity = '0' })
      if (a.leads) a.leads.forEach((e) => { e.style.opacity = '0' })
    })
    const b = beats[bi]
    const fadeOut = 1 - win(t, b.end - 0.25, b.end)
    const panels = b.acts.filter((a) => a.panel)
    b.acts.forEach((a) => {
      const p = win(t, a.t0, a.t0 + 0.6) * fadeOut
      if (p <= 0) return
      if (a.type === 'measure' && a.line) {
        const [ax, ay] = proj(a.A), [bx, by] = proj(a.B), k = easeOut(p)
        const ex = ax + (bx - ax) * k, ey = ay + (by - ay) * k, L = Math.hypot(bx - ax, by - ay) || 1, nx = -(by - ay) / L * 22, ny = (bx - ax) / L * 22
        a.line.setAttribute('x1', ax); a.line.setAttribute('y1', ay); a.line.setAttribute('x2', ex); a.line.setAttribute('y2', ey)
        a.tA.setAttribute('x1', ax - nx); a.tA.setAttribute('y1', ay - ny); a.tA.setAttribute('x2', ax + nx); a.tA.setAttribute('y2', ay + ny)
        a.tB.setAttribute('x1', bx - nx); a.tB.setAttribute('y1', by - ny); a.tB.setAttribute('x2', bx + nx); a.tB.setAttribute('y2', by + ny)
        a.line.style.opacity = String(fadeOut); a.tA.style.opacity = String(fadeOut); a.tB.style.opacity = String(k > 0.97 ? fadeOut : 0)
        const lp = clamp((p - 0.6) * 2.5)
        a.tag.style.opacity = String(lp)
        a.tag.style.left = ((ax + bx) / 2) + 'px'; a.tag.style.top = ((ay + by) / 2) + 'px'
        a.tag.style.transform = `translate(-50%, -50%) scale(${0.8 + 0.2 * easeOut(lp)})`
      }
      if (a.poly) {
        const g = easeOut(p), cs = a.corners.map(proj), cx = (cs[0][0] + cs[2][0]) / 2, cy = (cs[0][1] + cs[2][1]) / 2
        a.poly.setAttribute('points', cs.map(([x, y]) => `${cx + (x - cx) * g},${cy + (y - cy) * g}`).join(' '))
        a.poly.style.opacity = String(fadeOut)
        if (a.tag) { a.tag.style.opacity = String(clamp((p - 0.5) * 2.5)); a.tag.style.left = cx + 'px'; a.tag.style.top = Math.min(...cs.map((c) => c[1])) + 'px'; a.tag.style.transform = 'translate(-50%, -120%)' }
      }
      if (a.type === 'count' && a.sel) {
        // Pieces light up one by one over ~70% of the item's time; the counter follows.
        const span = Math.max(0.8, Math.min(2.4, (a.t1 - a.t0) * 0.6)), k = clamp((t - a.t0 - 0.3) / span)
        const lit = Math.floor(k * a.sel.length + 1e-6)
        a.sel.forEach((x, j) => { if (j < lit || k >= 1) x.it.meshes.forEach((m) => setMat(m, glowMat(m.userData.mat0 ?? m.material))) })
        a.numEl.textContent = fmtLike(a.target * easeOut(k), a.sample)
      }
      if (a.type === 'equation' && a.spans) {
        const k = clamp((t - a.t0) / Math.max(0.6, Math.min(1.8, (a.t1 - a.t0) * 0.55))), n = a.spans.length
        a.spans.forEach((sp, j) => { const on = clamp(k * n - j); sp.style.opacity = String(on); sp.style.transform = `scale(${0.6 + 0.4 * back(on)})` })
        const res = a.spans[n - 1], rk = clamp(k * n - (n - 1))
        if (a.resNum != null && rk > 0 && rk < 1) res.textContent = a.resText.replace(/-?[\d,]*\.?\d+/, fmtLike(a.resNum * easeOut(rk), a.resText.replace(/,/g, '')))
        else res.textContent = a.resText
      }
      if (a.type === 'highlight' && a.meshes && a.meshes.length) {
        const mine = new Set(a.meshes)
        allMeshes.forEach((m) => { if (!mine.has(m)) setMat(m, ghostMat(m.userData.mat0 ?? m.material)) })
        a.meshes.forEach((m) => setMat(m, glowMat(m.userData.mat0 ?? m.material)))
      }
      if (a.type === 'cutaway' && a.plane && a.mbox) {
        const lo = a.mbox.min[a.ax], hi = a.mbox.max[a.ax], cut = lerp(hi + 0.02, (lo + hi) / 2, easeOut(p))
        // Plane in world space: the model space value scaled into the scene.
        const w = toWorld([a.ax === 'x' ? cut : 0, a.ax === 'y' ? cut : 0, a.ax === 'z' ? cut : 0])
        a.plane.constant = a.ax === 'x' ? w.x : a.ax === 'y' ? w.y : w.z
        a.meshes.forEach((m) => {
          const src = m.userData.mat0 ?? m.material
          let cm = a.cutMats.get(src.uuid)
          if (!cm) { cm = src.clone(); cm.clippingPlanes = [a.plane]; cm.clipShadows = true; cm.side = THREE.DoubleSide; a.cutMats.set(src.uuid, cm) }
          setMat(m, cm)
        })
      }
      if (a.extra) {
        a.extra.forEach((c, j) => { const kk = win(t, a.t0 + j * 0.08, a.t0 + j * 0.08 + 0.5); c.visible = kk > 0; c.position.copy(c.userData.home); c.position.y += (1 - easeOut(kk)) * 1.2 })
        const [tx, ty] = proj(a.tagAt), lp = clamp((p - 0.5) * 2.5)
        a.tag.style.opacity = String(lp); a.tag.style.left = tx + 'px'; a.tag.style.top = ty + 'px'; a.tag.style.transform = `translate(-50%, -100%) scale(${0.8 + 0.2 * back(lp)})`
      }
      if (a.type === 'teardown' && a.tags) {
        // Name tags beside each built layer, alternating sides, with a thin leader to the layer.
        const k = teardownK(t, a)
        kit.parts.forEach((p, s) => {
          if (partAt[s + 1] > t || k <= 0.02) return
          const [px, py] = proj(anchorNow(p)), side = s % 2 ? 1 : -1
          const tx = clamp(px + side * 230, 150, W - 150), ty = py
          const tag = a.tags[s], ln = a.leads[s]
          tag.style.opacity = String(k); tag.style.left = tx + 'px'; tag.style.top = ty + 'px'
          tag.style.transform = `translate(-50%, -50%) scale(${0.85 + 0.15 * k})`
          ln.setAttribute('x1', px); ln.setAttribute('y1', py); ln.setAttribute('x2', tx - side * 40); ln.setAttribute('y2', ty); ln.style.opacity = String(k * 0.9)
        })
      }
      if (a.panel) {
        // One panel at a time: it stays until the next panel item of this line starts.
        const next = panels[panels.indexOf(a) + 1], until = next ? win(t, next.t0 - 0.15, next.t0 + 0.1) : 0
        const v = clamp(p * 1.6) * (1 - until)
        a.panel.style.opacity = String(v)
        a.panel.style.transform = `translate(-50%, 0) scale(${0.9 + 0.1 * easeOut(clamp(p * 1.6))})`
      }
    })
  }

  // ── Part animation ─────────────────────────────────────────────────────
  /** Moves one object in: drop / rise / slide / pop / grow / coat. */
  function enterOne(o, k, type, dist) {
    const u = o.userData, h = u.home
    o.position.copy(h); o.scale.set(1, 1, 1); o.visible = k > 0
    if (k <= 0) return
    switch (type) {
      case 'rise': o.position.y = h.y - (1 - back(k)) * (dist || 2.2); break
      case 'drop': o.position.y = h.y + (1 - easeOut(k)) * (dist || 2.4); break
      case 'slide': o.position.x = h.x + (1 - easeOut(k)) * (dist || 3.2); break
      case 'pop': o.scale.setScalar(Math.max(0.001, back(k))); break
      case 'grow': {
        const s = Math.max(0.001, easeOut(k))
        if (u.dir) {
          // Bars grow from their start point; beads (tubes) draw along their length.
          o.children.forEach((m) => {
            if (m.userData.draw) { const ix = m.geometry.index; m.geometry.setDrawRange(0, Math.floor((ix ? ix.count : 0) * s / 3) * 3); return }
            const h0 = m.userData.home0 || (m.userData.home0 = m.position.clone())
            m.scale.y = s; m.position.copy(h0).addScaledVector(u.dir, -(1 - s) * u.len / 2)
          })
        }
        else if (u.axis) { o.scale[u.axis] = s; o.position[u.axis] = h[u.axis] + (s - 1) * u.len / 2 }
        else { o.scale.y = s; o.position.y = h.y + (s - 1) * (u.len || 0.2) / 2 }
        break
      }
    }
  }
  function enter(p, k) {
    const u = p.userData
    if (u.plane) u.plane.constant = 1e5
    if (u.enter === 'multi') {
      p.position.copy(u.home); p.visible = k > 0
      const n = p.children.length
      p.children.forEach((c, i) => { const a = n > 1 ? (i / (n - 1)) * 0.45 : 0; enter(c, win(k, a, a + 0.55)) })
      return
    }
    if (u.instances) {
      p.position.copy(u.home); p.scale.set(1, 1, 1); p.visible = k > 0
      const n = p.children.length, d = { drop: 1.4, rise: 1.6, slide: 2.4 }[u.enter]
      p.children.forEach((c, i) => { const a = n > 1 ? (i / (n - 1)) * 0.6 : 0; enterOne(c, win(k, a, a + 0.4), u.enter, d) })
      return
    }
    if (u.enter === 'coat') { p.position.copy(u.home); p.scale.set(1, 1, 1); p.visible = k > 0; if (k > 0 && k < 1) u.plane.constant = lerp(u.range[0], u.range[1], easeOut(k)); return }
    if (u.enter === 'stagger') {
      p.position.copy(u.home); p.scale.set(1, 1, 1); p.visible = k > 0
      const n = p.children.length
      p.children.forEach((c, i) => {
        const a = n > 1 ? (i / (n - 1)) * 0.6 : 0, ki = win(k, a, a + 0.4), ch = c.userData.home
        c.visible = ki > 0; c.position.copy(ch); c.scale.set(1, 1, 1)
        if (u.pop) c.scale.setScalar(Math.max(0.001, back(ki)))
        else c.position.y = ch.y + (1 - easeOut(ki)) * (u.dist == null ? 1.2 : u.dist)
      })
      return
    }
    enterOne(p, k, u.enter, u.dist)
  }

  // ── seek(t) ─────────────────────────────────────────────────────────────
  window.seek = function (t) {
    t = clamp(t, 0, DUR)
    const bi = cameraAt(t), beat = beats[bi]

    // The problem, then it sinks away as the build starts.
    const out = easeOut(win(t, firstBuild, firstBuild + 0.8))
    kit.problem.root.visible = out < 1
    kit.problem.root.position.y = (kit.problem.root.userData.y0 ?? (kit.problem.root.userData.y0 = kit.problem.root.position.y)) - out * 2.6
    kit.problem.update(t)
    if (kit.base) { const k = win(t, firstBuild + 0.05, firstBuild + 0.85); kit.base.visible = k > 0; kit.base.position.y = kit.base.userData.home.y - (1 - back(k)) * 2.2 }

    // Parts build up; the recap explodes them apart.
    const ex = easeOut(win(t, recapAt + 0.15, recapAt + 1.3))
    const td = teardownAt(t, bi)
    let tool = null
    kit.parts.forEach((p) => { if (p.userData.tool) p.userData.tool.visible = false })
    kit.parts.forEach((p, s) => {
      const u = p.userData, dur = u.enter === 'stagger' || u.enter === 'multi' ? ENTER * 1.5 : ENTER
      const k = win(t, partAt[s + 1], partAt[s + 1] + dur)
      enter(p, k)
      // A paint roller rides the edge of the coat while it's being applied.
      if (u.tool && k > 0 && k < 1) {
        tool = u.tool
        tool.userData.sleeve.material.color.copy(lin(u.toolColor))
        tool.position.set(Math.sin(k * Math.PI * 7) * 0.85, lerp(u.range[0], u.range[1], easeOut(k)), u.toolZ)
      }
      p.position.x += u.explode[0] * ex; p.position.y += u.explode[1] * ex; p.position.z += u.explode[2] * ex
      // Teardown: wider than the recap's spread, and walls fan out sideways as well as forward.
      // (never far below the floor: a part that moves down only drops a little)
      if (td > 0) { const [x, y, z] = u.explode; p.position.x += (x * 2.4 + z * 1.2) * td; p.position.y += y * (y < 0 ? 0.6 : 2.4) * td; p.position.z += z * 1.6 * td }
    })
    if (tool) tool.visible = true

    // Cast: walk in when they join, walk off when they leave, act out their line.
    for (const id in figures) {
      const f = figures[id], here = beat.cast.find((c) => c.cast === id)
      if (!here) { f.visible = false; continue }
      f.visible = true
      const spot = spotFor(beat, here), side = here.side === 'right' ? 1 : -1, u = t - beat.start
      const enterK = inBeat(bi - 1, id) ? 1 : easeOut(win(t, beat.start, beat.start + 0.9))
      const leaveK = inBeat(bi + 1, id) || bi === beats.length - 1 ? 0 : win(t, beat.end - 0.6, beat.end)
      f.position.copy(spot); f.position.x += side * 2.2 * (1 - enterK) + side * 2.2 * leaveK
      const walking = enterK < 1 || leaveK > 0
      // Face the camera, turned a little toward the model.
      f.rotation.y = walking ? side * (leaveK > 0 ? 1.4 : -1.4) : Math.atan2(camera.position.x - f.position.x, camera.position.z - f.position.z) - side * 0.3
      pose(f, walking ? 'stand' : here.action, u, -side, beat.speaker === id && !walking)
      if (walking) { const sw = Math.sin(t * 11) * 0.5; f.userData.legs[0].rotation.x = sw; f.userData.legs[1].rotation.x = -sw; f.userData.arms[0].rotation.x = -sw * 0.6; f.userData.arms[1].rotation.x = sw * 0.6 }
    }

    // Product turntable.
    for (const id in props) {
      const { ped, spin } = props[id]
      const showing = (i) => i >= 0 && i < beats.length && beats[i].prop === id
      if (!showing(bi)) { ped.visible = false; continue }
      const inK = showing(bi - 1) ? 1 : back(win(t, beat.start, beat.start + 0.7)), outK = showing(bi + 1) ? 0 : win(t, beat.end - 0.4, beat.end)
      ped.visible = true; ped.position.y = -0.9 * (1 - inK) - 0.9 * outK
      spin.rotation.y = t * 0.8
    }

    // Effects.
    const fo = focusOf(bi), rainK = kit.rain ? 1 : fxOn(t, 'rain')
    rain.material.opacity = 0.55 * rainK * (kit.rain ? 1 - win(t, recapAt, recapAt + 0.9) * 0.75 : 1)
    if (rain.material.opacity > 0) {
      const KR = kit.rain, sheetDone = KR ? partAt[KR.sheetStep] + ENTER : firstBuild
      for (let i = 0; i < RN; i++) {
        const [sx, sy, sz] = seeds[i]
        const x = (sx - 0.5) * 7, z = (sz - 0.5) * 6, fall = (t * 7 + sy * 7) % 7
        let y = 6.5 - fall
        const over = KR ? Math.abs(x) < KR.x && Math.abs(z) < KR.z : x > modelBox.min.x && x < modelBox.max.x && z > modelBox.min.z && z < modelBox.max.z
        const top = KR ? KR.top : modelBox.max.y
        if (over && (t > sheetDone || t < firstBuild) && y < top) y = top + ((fall * 3) % 0.15)
        rainPos.set([x, y, z, x - 0.02, y + 0.28, z], i * 6)
      }
      rainGeo.attributes.position.needsUpdate = true
    }
    const dripK = fxOn(t, 'drip')
    fxDrops.forEach((d, i) => { d.visible = dripK > 0.05; if (!d.visible) return; const k = (t * 1.1 + i / fxDrops.length) % 1; d.position.set(fo.target.x + (rand(i) - 0.5) * 0.4, fo.target.y - k * k * Math.max(0.3, fo.target.y), fo.target.z + 0.05) })
    const spk = fxOn(t, 'sparkle')
    sparkle.material.opacity = spk
    if (spk > 0) { const pa = sparkle.geometry.attributes.position; for (let i = 0; i < pa.count; i++) { const r = fo.r * (0.5 + rand(i) * 0.6), a = rand(i + 7) * 6.28 + t * 0.4, y = (rand(i + 3) - 0.3) * fo.r; pa.setXYZ(i, fo.target.x + Math.cos(a) * r, fo.target.y + y + Math.sin(t * 3 + i) * 0.05, fo.target.z + Math.sin(a) * r) } pa.needsUpdate = true; sparkle.material.size = 0.05 + 0.03 * Math.abs(Math.sin(t * 6)) }
    const dk = fxOn(t, 'dust')
    dust.material.opacity = dk * 0.8
    if (dk > 0) { const pa = dust.geometry.attributes.position; for (let i = 0; i < pa.count; i++) { const k = (t * 0.15 + rand(i + 9)) % 1; pa.setXYZ(i, (rand(i) - 0.5) * R * 3, k * 1.6, (rand(i + 5) - 0.5) * R * 3) } pa.needsUpdate = true }
    spot.intensity = fxOn(t, 'spotlight') * 60; spot.target.position.copy(fo.target)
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
    pill.style.opacity = st >= 1 && st <= N && !beat.hasPanel && !beat.noPill ? '1' : '0'
    pillNum.textContent = String(clamp(st, 1, N))
    pillBars.forEach((b, i) => b.classList.toggle('on', i < st))

    // Measuring / counting / equations for this line.
    explainAt(t, bi)

    // Part tags: on once their part is built (the display's until the build starts).
    tags.forEach((tg) => {
      const k = tg.step === 0 ? win(t, 0.35, 0.85) * (1 - win(t, firstBuild - 0.25, firstBuild + 0.15)) : win(t, partAt[tg.step] + 0.7, partAt[tg.step] + 1.2)
      if (k <= 0 || !tg.obj.visible) { tg.e.style.opacity = '0'; return }
      tagBox.setFromObject(tg.obj); tagBox.getCenter(tagTop); tagTop.y = tagBox.max.y
      const q = tagTop.project(camera)
      if (q.z > 1 || Math.abs(q.x) > 0.8 || q.y > 1.05 || q.y < -1.05) { tg.e.style.opacity = '0'; return }
      tg.e.style.opacity = String(easeOut(k))
      // Never up in the caption / step counter area.
      // (the tag sits above its point: keep its top below the cards' band, y 600–760)
      tg.e.style.left = ((q.x + 1) / 2 * W) + 'px'; tg.e.style.top = Math.max(776 + tg.e.offsetHeight, (1 - q.y) / 2 * H) + 'px'
      tg.e.style.transform = `translate(-50%, calc(-100% - 16px)) scale(${0.85 + 0.15 * easeOut(k)})`
    })

    // Spec card (one per run of lines), with a leader line to its part or product.
    // Lines with an equation or counter panel show that instead.
    let led = false
    const run = cards[bi]
    runs.forEach((r) => { if (r !== run) r.e.style.opacity = '0' })
    if (run && beat.hasPanel) run.e.style.opacity = '0'
    else if (run) {
      const b = beats[run.first]
      const p = win(t, run.start + 0.3, run.start + 0.75) * (1 - win(t, run.end - 0.3, run.end))
      const anchorOf = (bb, now) => {
        const pv = bb.step >= 1 && bb.step <= N
        return bb.prop && props[bb.prop] ? pedTop.clone() : pv ? (now ? anchorNow(kit.parts[bb.step - 1]) : anchorHome(kit.parts[bb.step - 1])) : null
      }
      const anchor = anchorOf(beat, true)
      // Which side: decided once per card from where its part sits mid-line (no jumping as the camera moves).
      if (run.side == null) {
        const a0 = anchorOf(b, false)
        if (a0) {
          const c = camFor(run.first, (b.end - b.start) / 2)
          sideCam.position.copy(c.pos); sideCam.lookAt(c.target); sideCam.updateMatrixWorld(true)
          run.side = a0.project(sideCam).x > 0 ? 'left' : 'right'
        } else run.side = 'right'
      }
      const x = run.side === 'left' ? 70 : W - 70 - run.e.offsetWidth
      led = showCard(run.e, p, x, 600, anchor) || led
    }
    if (!led) { lead.line.style.opacity = '0'; lead.dot.style.opacity = '0' }
    const last = beats[beats.length - 1]
    cta.style.opacity = String(beat === last && last.step === RECAP ? easeOut(win(t, last.start + 0.5, last.start + 1.1)) : 0)

    composer.render()
  }

  window.play = function (audio) {
    let raf; const start = performance.now()
    const stopSound = window.REEL_SOUND ? window.REEL_SOUND.play(0) : () => {}
    const tick = () => { const t = audio && !audio.paused ? audio.currentTime + (data.leadSeconds || 0) : (performance.now() - start) / 1000; window.seek(Math.min(t, DUR)); if (t < DUR) raf = requestAnimationFrame(tick) }
    raf = requestAnimationFrame(tick); return () => { cancelAnimationFrame(raf); stopSound() }
  }
  window.seek(0)
  document.documentElement.dataset.ready = '1'
}

Promise.all([document.fonts.load('600 70px Inter'), document.fonts.load('800 70px Inter'), document.fonts.load('700 30px "JetBrains Mono"')])
  .catch(() => {})
  .then(studio3dStart)
