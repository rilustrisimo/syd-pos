// Common, real problems for builders, farms and homes around Talakag,
// Bukidnon — the raw material for story posts ("problem → fix"). Each fix
// points at products the store carries (product_keywords are matched
// against the catalog by the planner). Add new problems here as staff hear
// them from customers.

import type { ContentAudience } from '@/hooks/useContentIdeas'

export type Season = 'rainy' | 'dry' | 'all'

/**
 * The kind of scenario, so a plan spreads across them instead of landing on
 * farms and fences every time: home repairs, renovations, store/business
 * fixes and expansions, construction sites, and farms.
 */
export type Scene = 'home_fix' | 'renovation' | 'business' | 'site' | 'farm'
export const SCENES: Scene[] = ['home_fix', 'renovation', 'business', 'site', 'farm']

export interface Problem {
  id: string
  problem: string
  audience: ContentAudience
  season: Season
  wrong_fix: string
  right_fix: string
  product_keywords: string[]
  scene: Scene
}

export const PROBLEM_BANK: Problem[] = [
  { id: 'roof-leak', problem: 'Tumutulo ang bubong tuwing malakas ang ulan', audience: 'family_build', season: 'rainy',
    wrong_fix: 'tinatapalan lang ng plastic o lumang yero', right_fix: 'palitan ang butas na G.I. sheet, tamang overlap at sealant sa turnilyo', product_keywords: ['G.I. sheet', 'roofing', 'sealant', 'roofing screw'], scene: 'home_fix' },
  { id: 'rusty-roof', problem: 'Kinakalawang at nabubutas na ang yero', audience: 'family_build', season: 'rainy',
    wrong_fix: 'pinipinturahan lang nang walang primer', right_fix: 'bagong pre-painted G.I. sheet, o primer na pang-rust bago pintura', product_keywords: ['G.I. sheet', 'pre-painted', 'primer', 'paint'], scene: 'home_fix' },
  { id: 'pig-pen-fence', problem: 'Nakakatakas ang baboy, sira na ang kulungan', audience: 'business_farm', season: 'all',
    wrong_fix: 'tali-tali ng kawayan at lumang alambre', right_fix: 'G.I. tubes na poste at cyclone wire na bakod', product_keywords: ['cyclone wire', 'G.I. tube', 'G.I. pipe', 'tie wire'], scene: 'farm' },
  { id: 'poultry-house-heat', problem: 'Sobrang init sa poultry house, stressed ang manok', audience: 'business_farm', season: 'dry',
    wrong_fix: 'dagdag electric fan lang', right_fix: 'mas mataas na bubong, tamang yero at bentilasyon gamit ang cyclone wire na dingding', product_keywords: ['G.I. sheet', 'cyclone wire', 'lumber'], scene: 'farm' },
  { id: 'poultry-predators', problem: 'Nakakapasok ang aso o daga sa manukan', audience: 'business_farm', season: 'all',
    wrong_fix: 'net na pang-isda', right_fix: 'chicken wire o cyclone wire na nakabaon sa hollow block na pundasyon', product_keywords: ['chicken wire', 'cyclone wire', 'hollow block'], scene: 'farm' },
  { id: 'cracked-slab', problem: 'May lamat ang bagong buhos na slab', audience: 'contractor', season: 'all',
    wrong_fix: 'sobrang tubig sa halo para madaling ibuhos', right_fix: 'tamang halo ng semento, buhangin at graba, at kuring (basain) ng ilang araw', product_keywords: ['cement', 'sand', 'gravel', 'rebar'], scene: 'site' },
  { id: 'weak-column', problem: 'Nag-aalala sa tibay ng poste at biga', audience: 'contractor', season: 'all',
    wrong_fix: 'tipid sa bakal, maninipis na rebar', right_fix: 'tamang laki ng deformed bar at tie wire ayon sa plano', product_keywords: ['deformed bar', 'rebar', 'tie wire'], scene: 'site' },
  { id: 'flooded-yard', problem: 'Bumabaha sa bakuran tuwing umuulan', audience: 'family_build', season: 'rainy',
    wrong_fix: 'tambak ng lupa na naaanod din', right_fix: 'hollow block na bakod at kanal, PVC drainage pipe', product_keywords: ['hollow block', 'PVC pipe', 'cement'], scene: 'home_fix' },
  { id: 'termite-wood', problem: 'Inaanay ang kahoy na kisame at hamba', audience: 'family_build', season: 'all',
    wrong_fix: 'palit ng kahoy na parehong klase', right_fix: 'steel framing o metal furring at fiber cement board', product_keywords: ['metal furring', 'fiber cement board', 'steel'], scene: 'renovation' },
  { id: 'peeling-paint', problem: 'Nagbabakbak ang pintura sa labas ng bahay', audience: 'family_build', season: 'rainy',
    wrong_fix: 'pinatungan lang ng bagong pintura', right_fix: 'kayurin, primer, tapos weatherproof na pintura', product_keywords: ['paint', 'primer', 'elastomeric'], scene: 'renovation' },
  { id: 'leaking-pipe', problem: 'May tagas ang tubo, mataas ang bayarin sa tubig', audience: 'family_build', season: 'all',
    wrong_fix: 'binalot lang ng goma o tape', right_fix: 'palitan ang sirang PVC/PPR pipe at fittings, gamitan ng tamang solvent', product_keywords: ['PVC pipe', 'PPR pipe', 'fittings', 'solvent cement'], scene: 'home_fix' },
  { id: 'sagging-gate', problem: 'Lumulubog at kumakalampag ang gate', audience: 'family_build', season: 'all',
    wrong_fix: 'tinatalian lang ng alambre', right_fix: 'bagong bisagra, matibay na G.I. pipe na poste na nakabaon sa semento', product_keywords: ['G.I. pipe', 'hinge', 'cement'], scene: 'home_fix' },
  { id: 'material-delay', problem: 'Naantala ang project dahil kulang-kulang ang materyales', audience: 'contractor', season: 'all',
    wrong_fix: 'paisa-isang bili sa iba-ibang tindahan', right_fix: 'isang quote para sa buong materials list, deliver diretso sa site', product_keywords: ['cement', 'hollow block', 'rebar', 'G.I. sheet'], scene: 'site' },
  { id: 'farm-delivery', problem: 'Malayo ang farm, mahirap mag-hakot ng materyales', audience: 'business_farm', season: 'all',
    wrong_fix: 'paisa-isang biyahe gamit ang habal-habal', right_fix: 'isang order, deliver diretso sa farm gate', product_keywords: ['cyclone wire', 'G.I. tube', 'hollow block', 'cement'], scene: 'farm' },
  { id: 'budget-overrun', problem: 'Lumalaki ang gastos sa pagpapagawa ng bahay', audience: 'family_build', season: 'all',
    wrong_fix: 'bili nang walang listahan, sobra-sobra o kulang', right_fix: 'kumpletong materials list at quote bago magsimula', product_keywords: ['cement', 'hollow block', 'G.I. sheet'], scene: 'renovation' },
  { id: 'wet-cement', problem: 'Tumitigas at nasisira ang semento sa imbakan', audience: 'contractor', season: 'rainy',
    wrong_fix: 'iniiwan sa sahig na basa', right_fix: 'iimbak sa tuyo, nakapatong sa pallet, bili lang ng kailangan', product_keywords: ['cement'], scene: 'site' },
  { id: 'rusty-nails', problem: 'Kumakalas ang bubong dahil kinalawang ang pako', audience: 'family_build', season: 'rainy',
    wrong_fix: 'ordinaryong pako sa yero', right_fix: 'roofing screw o umbrella nails na may washer', product_keywords: ['roofing screw', 'umbrella nail', 'nails'], scene: 'home_fix' },
  { id: 'dark-kitchen', problem: 'Madilim at mainit sa kusina', audience: 'family_build', season: 'dry',
    wrong_fix: 'dagdag ilaw kahit tanghali', right_fix: 'translucent roofing panel at bentilasyon', product_keywords: ['polycarbonate', 'translucent', 'roofing'], scene: 'renovation' },
  // More farm cases (Mang Ramon).
  { id: 'muddy-pig-pen', problem: 'Maputik at mabaho ang sahig ng babuyan, nagkakasakit ang baboy', audience: 'business_farm', season: 'rainy',
    wrong_fix: 'dinadagdagan lang ng lupa o ipa', right_fix: 'sementadong sahig na may tamang slope at kanal, washed sand at graba sa halo', product_keywords: ['cement', 'sand', 'gravel', 'PVC pipe'], scene: 'farm' },
  { id: 'farm-road-washout', problem: 'Naaanod ang daan papunta sa farm tuwing malakas ang ulan', audience: 'business_farm', season: 'rainy',
    wrong_fix: 'tinatambakan lang ng bato na naaanod din', right_fix: 'culvert gamit ang malaking PVC pipe at hollow block na gilid, graba sa daan', product_keywords: ['PVC pipe', 'hollow block', 'gravel', 'cement'], scene: 'farm' },
  { id: 'goat-house-rot', problem: 'Nabubulok ang sahig ng kulungan ng kambing', audience: 'business_farm', season: 'rainy',
    wrong_fix: 'kawayan na direkta sa lupa', right_fix: 'nakaangat na sahig: coco lumber na frame sa G.I. pipe na poste, may bubong na yero', product_keywords: ['coco lumber', 'G.I. pipe', 'G.I. sheet', 'nails'], scene: 'farm' },
  { id: 'feed-storage-wet', problem: 'Nababasa at inaamag ang feeds at bigas sa bodega', audience: 'business_farm', season: 'rainy',
    wrong_fix: 'trapal lang na pantakip', right_fix: 'bodegang may maayos na yero, sealant sa butas at nakaangat na pallet', product_keywords: ['G.I. sheet', 'sealant', 'lumber', 'plywood'], scene: 'business' },
  { id: 'broken-water-line', problem: 'Laging sira ang tubo ng tubig papunta sa kulungan', audience: 'business_farm', season: 'all',
    wrong_fix: 'hose na nabubutas sa araw', right_fix: 'PVC o PPR pipe na nakabaon, may gripo sa bawat kulungan', product_keywords: ['PVC pipe', 'PPR pipe', 'faucet', 'fittings'], scene: 'farm' },
  // Fast movers: lumber, boards, walls, tiles, electrical, plumbing, finishing.
  { id: 'coco-lumber-rot', problem: 'Nabubulok at inaanay ang coco lumber sa labas', audience: 'family_build', season: 'rainy',
    wrong_fix: 'diretsong ibinaon sa lupa ang poste na walang proteksyon', right_fix: 'coco lumber pang-loob lang o may preservative at pintura; sa labas G.I. pipe o semento na poste', product_keywords: ['coco lumber', 'lumber', 'paint', 'G.I. pipe'], scene: 'home_fix' },
  { id: 'coco-lumber-grade', problem: 'Bumabaluktot at nabibiyak ang biniling coco lumber', audience: 'contractor', season: 'all',
    wrong_fix: 'pinakamurang basa pa na kahoy ang binili', right_fix: 'tuyong coco lumber, tamang laki (2x2, 2x3, 2x4) para sa trabaho, nakasalansan nang tuwid', product_keywords: ['coco lumber', 'lumber', 'good lumber'], scene: 'site' },
  { id: 'warped-plywood', problem: 'Lumulobo at nababakbak ang plywood sa kisame o cabinet', audience: 'family_build', season: 'rainy',
    wrong_fix: 'ordinaryong plywood sa basang lugar', right_fix: 'marine plywood o fiber cement board (HardiFlex) sa banyo, kusina at labas', product_keywords: ['marine plywood', 'plywood', 'HardiFlex', 'fiber cement'], scene: 'renovation' },
  { id: 'ceiling-stain', problem: 'May mantsa at lumulundo ang kisame', audience: 'family_build', season: 'rainy',
    wrong_fix: 'pinintahan lang ang mantsa', right_fix: 'hanapin ang tagas sa bubong, palitan ng fiber cement o gypsum board sa metal furring', product_keywords: ['HardiFlex', 'gypsum board', 'metal furring', 'sealant'], scene: 'home_fix' },
  { id: 'wall-crack', problem: 'May bitak ang pader ng bahay', audience: 'family_build', season: 'all',
    wrong_fix: 'tinapalan lang ng semento na walang halong buhangin', right_fix: 'tamang mortar mix, skim coat sa ibabaw bago pintura', product_keywords: ['cement', 'sand', 'skim coat', 'paint'], scene: 'home_fix' },
  { id: 'damp-wall', problem: 'Laging basa at may amag ang pader sa tag-ulan', audience: 'family_build', season: 'rainy',
    wrong_fix: 'pintura lang nang pintura', right_fix: 'waterproofing sa labas, elastomeric paint at maayos na kanal', product_keywords: ['elastomeric', 'waterproofing', 'paint', 'PVC pipe'], scene: 'home_fix' },
  { id: 'loose-tiles', problem: 'Kumakalas at umaangat ang tiles sa sahig', audience: 'family_build', season: 'all',
    wrong_fix: 'sementong purong idinikit sa tiles', right_fix: 'tile adhesive at grout, patag na sahig bago maglatag', product_keywords: ['tile', 'tile adhesive', 'grout'], scene: 'renovation' },
  { id: 'slippery-tiles', problem: 'Madulas ang tiles sa banyo, may nadulas na', audience: 'family_build', season: 'all',
    wrong_fix: 'makintab na floor tile sa banyo', right_fix: 'non-slip o matte na floor tiles para sa banyo at labas', product_keywords: ['floor tile', 'tile'], scene: 'renovation' },
  { id: 'tripping-breaker', problem: 'Laging nagti-trip ang breaker, umiinit ang wire', audience: 'family_build', season: 'all',
    wrong_fix: 'pinagdugtong-dugtong na manipis na wire at extension', right_fix: 'tamang laki ng THHN wire, bagong outlet at breaker, ipagawa sa electrician', product_keywords: ['THHN', 'electrical wire', 'breaker', 'outlet'], scene: 'home_fix' },
  { id: 'high-power-bill', problem: 'Mataas ang kuryente kahit kaunti ang ilaw', audience: 'family_build', season: 'all',
    wrong_fix: 'lumang bumbilya na mainit at malakas kumain', right_fix: 'palitan ng LED bulbs, maliit ang konsumo at matagal', product_keywords: ['LED bulb', 'bulb', 'light'], scene: 'home_fix' },
  { id: 'dripping-faucet', problem: 'Tumutulo ang gripo buong gabi', audience: 'family_build', season: 'all',
    wrong_fix: 'hinigpitan nang hinigpitan hanggang masira', right_fix: 'bagong gripo o washer, teflon tape sa thread', product_keywords: ['faucet', 'teflon', 'fittings'], scene: 'home_fix' },
  { id: 'gutter-leak', problem: 'Tumutulo ang alulod at dugtungan ng yero', audience: 'family_build', season: 'rainy',
    wrong_fix: 'idinikit lang ng plastic at goma', right_fix: 'sealant na pang-bubong (Vulcaseal) at tamang overlap ng G.I. sheet', product_keywords: ['sealant', 'Vulcaseal', 'G.I. sheet', 'gutter'], scene: 'home_fix' },
  { id: 'sagging-roof-frame', problem: 'Lumulundo ang bubong, mahina ang tukod', audience: 'contractor', season: 'rainy',
    wrong_fix: 'kahoy na maliit at magkakalayo ang tukod', right_fix: 'C-purlins at tamang spacing, angle bar sa trusses', product_keywords: ['purlin', 'C-purlin', 'angle bar', 'G.I. sheet'], scene: 'site' },
  { id: 'swollen-door', problem: 'Sumasabit at hindi maisara ang pinto tuwing umuulan', audience: 'family_build', season: 'rainy',
    wrong_fix: 'kinakayas lang ang gilid ng pinto', right_fix: 'pintura o sealer sa lahat ng gilid, o bagong flush door na pang-basa', product_keywords: ['door', 'flush door', 'paint', 'sealer'], scene: 'home_fix' },
  { id: 'dirty-sand', problem: 'Mahina ang buhos dahil marumi ang buhangin', audience: 'contractor', season: 'all',
    wrong_fix: 'buhangin na may putik at lupa', right_fix: 'washed sand at tamang laki ng graba (3/4) para sa concrete', product_keywords: ['washed sand', 'sand', 'gravel', 'cement'], scene: 'site' },
  { id: 'paint-streaks', problem: 'May guhit at hindi pantay ang pintura', audience: 'family_build', season: 'all',
    wrong_fix: 'lumang brush at isang patong lang', right_fix: 'paint roller, primer muna, dalawang manipis na patong', product_keywords: ['paint roller', 'paint', 'primer', 'brush'], scene: 'renovation' },
  // Renovations, store/business fixes and expansions (so plans aren't all farms and fences).
  { id: 'kitchen-reno', problem: 'Luma at masikip ang kusina, gustong i-renovate pero takot sa gastos', audience: 'family_build', season: 'all',
    wrong_fix: 'sinimulan nang walang plano, paisa-isang bili ng materyales', right_fix: 'kumpletong materials list: tiles, tile adhesive, plywood o fiber cement para sa cabinet, PVC at gripo, isang quote', product_keywords: ['tile', 'tile adhesive', 'marine plywood', 'faucet', 'PVC pipe'], scene: 'renovation' },
  { id: 'bathroom-reno', problem: 'Lumang CR: kalawangin ang tubo, tumutulo, madulas ang sahig', audience: 'family_build', season: 'all',
    wrong_fix: 'tinapalan lang ang tagas at pininturahan ang tiles', right_fix: 'bagong PPR/PVC na tubo, non-slip tiles, waterproofing bago mag-tiles', product_keywords: ['PPR pipe', 'PVC pipe', 'floor tile', 'waterproofing', 'faucet'], scene: 'renovation' },
  { id: 'extra-room', problem: 'Lumalaki ang pamilya, kailangan ng dagdag na kwarto', audience: 'family_build', season: 'dry',
    wrong_fix: 'dinugtong na kahoy at yero lang, walang tamang pundasyon', right_fix: 'hollow block na dingding na may rebar at tamang footing, G.I. sheet na bubong, isang quote para sa lahat', product_keywords: ['hollow block', 'cement', 'rebar', 'G.I. sheet'], scene: 'renovation' },
  { id: 'second-floor', problem: 'Gustong magdagdag ng second floor sa lumang bahay', audience: 'family_build', season: 'dry',
    wrong_fix: 'nagpatong agad nang hindi tinitingnan ang poste at biga', right_fix: 'ipa-check sa engineer, tamang laki ng rebar at semento sa poste at slab, steel o coco lumber na framing', product_keywords: ['deformed bar', 'cement', 'gravel', 'formwork', 'plywood'], scene: 'renovation' },
  { id: 'repaint-house', problem: 'Mukhang luma na ang bahay, gusto nang pinturahan bago mag-Pasko', audience: 'family_build', season: 'dry',
    wrong_fix: 'binili ang pinakamurang pintura, walang primer', right_fix: 'skim coat sa bitak, primer, tapos weatherproof o elastomeric na pintura sa labas', product_keywords: ['paint', 'primer', 'skim coat', 'elastomeric', 'paint roller'], scene: 'renovation' },
  { id: 'new-ceiling', problem: 'Lumulundo at may butas na ang lumang kisame', audience: 'family_build', season: 'all',
    wrong_fix: 'tinapalan ng karton o manipis na plywood', right_fix: 'metal furring at fiber cement board o gypsum, may tamang spacing', product_keywords: ['metal furring', 'HardiFlex', 'gypsum board', 'fiber cement'], scene: 'renovation' },
  { id: 'carport', problem: 'Nababasa at naiinitan ang motor at sasakyan, walang garahe', audience: 'family_build', season: 'rainy',
    wrong_fix: 'trapal na nakatali sa kawayan', right_fix: 'carport: G.I. pipe na poste, C-purlins at pre-painted G.I. sheet o polycarbonate na bubong', product_keywords: ['G.I. pipe', 'C-purlin', 'G.I. sheet', 'polycarbonate'], scene: 'renovation' },
  { id: 'window-grills', problem: 'Walang grills ang bintana, nag-aalala sa seguridad', audience: 'family_build', season: 'all',
    wrong_fix: 'pinako lang na kahoy sa bintana', right_fix: 'grills mula sa square tube o deformed bar, pininturahan laban sa kalawang', product_keywords: ['square tube', 'deformed bar', 'paint', 'primer'], scene: 'home_fix' },
  { id: 'clogged-drain', problem: 'Barado at mabaho ang kanal sa kusina at CR', audience: 'family_build', season: 'rainy',
    wrong_fix: 'binuhusan lang ng kumukulong tubig', right_fix: 'tamang slope ng PVC drainage, P-trap at floor drain na may takip', product_keywords: ['PVC pipe', 'fittings', 'floor drain'], scene: 'home_fix' },
  { id: 'store-expansion', problem: 'Dumarami ang suki, masikip na ang sari-sari store', audience: 'business_farm', season: 'dry',
    wrong_fix: 'nagdagdag ng tolda sa harap na nililipad ng hangin', right_fix: 'extension na hollow block o metal frame, G.I. sheet na bubong at matibay na estante', product_keywords: ['hollow block', 'G.I. sheet', 'C-purlin', 'plywood'], scene: 'business' },
  { id: 'store-awning', problem: 'Nababasa ang paninda at mga suki sa harap ng tindahan', audience: 'business_farm', season: 'rainy',
    wrong_fix: 'lumang trapal na tumutulo', right_fix: 'awning na angle bar o tubular frame at pre-painted G.I. sheet o polycarbonate', product_keywords: ['angle bar', 'tubular', 'G.I. sheet', 'polycarbonate'], scene: 'business' },
  { id: 'store-shelves', problem: 'Gulo at sira-sira ang estante sa stockroom ng tindahan', audience: 'business_farm', season: 'all',
    wrong_fix: 'nakapatong lang sa sahig ang mga kahon', right_fix: 'matibay na estante: coco lumber o angle bar na frame, plywood na patungan', product_keywords: ['coco lumber', 'angle bar', 'plywood', 'nails'], scene: 'business' },
  { id: 'carinderia-kitchen', problem: 'Mainit, madilim at mamantika ang kusina ng carinderia', audience: 'business_farm', season: 'all',
    wrong_fix: 'electric fan lang at lumang plywood na dingding', right_fix: 'tiles sa dingding at counter, maayos na bentilasyon, LED na ilaw', product_keywords: ['tile', 'tile adhesive', 'LED bulb', 'G.I. sheet'], scene: 'business' },
  { id: 'rental-units', problem: 'Gustong magpatayo ng paupahan (apartment o boarding house) para may dagdag kita', audience: 'business_farm', season: 'dry',
    wrong_fix: 'nagsimula nang walang kumpletong listahan, naubusan sa gitna', right_fix: 'kumpletong materials list at isang quote, delivery sa site para tuloy-tuloy ang trabaho', product_keywords: ['hollow block', 'cement', 'rebar', 'G.I. sheet', 'electrical wire'], scene: 'business' },
  { id: 'warehouse-roof', problem: 'Tumutulo ang bodega, nasisira ang stocks ng negosyo', audience: 'business_farm', season: 'rainy',
    wrong_fix: 'sealant lang nang sealant sa lumang yero', right_fix: 'palitan ng bagong G.I. sheet, tamang overlap, roofing screws na may washer', product_keywords: ['G.I. sheet', 'roofing screw', 'sealant'], scene: 'business' },
  { id: 'store-lighting', problem: 'Madilim ang tindahan sa gabi, kaunti ang pumapasok', audience: 'business_farm', season: 'all',
    wrong_fix: 'isang lumang bumbilya sa gitna', right_fix: 'LED na ilaw sa harap at loob, tamang wire at breaker (ipagawa sa electrician)', product_keywords: ['LED bulb', 'THHN', 'breaker'], scene: 'business' },
]

/** Rainy season in Bukidnon is roughly June to November. */
export function seasonFor(month: number): Season {
  return month >= 6 && month <= 11 ? 'rainy' : 'dry'
}

const tokens = (text: string) => (text.toLowerCase().match(/[a-z0-9.]{3,}/g) ?? []).filter((t) => !STOP.has(t))
const STOP = new Set(['the', 'and', 'for', 'with', 'about', 'usage', 'use', 'uses', 'post', 'posts', 'this', 'week', 'focus', 'new', 'para', 'ang', 'mga', 'sa'])

/** How well a problem matches free text (owner's note / topic): shared words. */
export function problemScore(p: Problem, text: string): number {
  const hay = `${p.id.replace(/-/g, ' ')} ${p.problem} ${p.right_fix} ${p.product_keywords.join(' ')}`.toLowerCase()
  return tokens(text).reduce((n, t) => n + (hay.includes(t) ? 1 : 0), 0)
}

/** Problems that fit this month (rainy/dry). */
export function inSeason(month = new Date().getMonth() + 1): Problem[] {
  const season = seasonFor(month)
  return PROBLEM_BANK.filter((p) => p.season === 'all' || p.season === season)
}

/** How well a problem fits the store's top sellers this month (product names). */
export function productScore(p: Problem, topNames: string[]): number {
  const names = topNames.join(' | ').toLowerCase()
  return p.product_keywords.reduce((n, k) => n + (names.includes(k.toLowerCase()) ? 1 : 0), 0)
}

const line = (p: Problem) => `- [${p.id}] (${p.audience}, ${p.scene}) ${p.problem}. Wrong fix: ${p.wrong_fix}. Right fix: ${p.right_fix}. Products: ${p.product_keywords.join(', ')}.`

/**
 * The problem bank as a prompt block. Shuffled each time (so the first entry
 * isn't always picked), with problems used recently left out, and ones
 * matching the owner's note first.
 */
export function problemsForPrompt(opts: { month?: number; recent?: string[]; note?: string; topNames?: string[] } = {}): string {
  const recent = new Set(opts.recent ?? [])
  const pool = inSeason(opts.month).filter((p) => !recent.has(p.id))
  const shuffled = pool.map((p) => ({ p, r: Math.random() + (opts.note ? problemScore(p, opts.note) * 10 : 0) + productScore(p, opts.topNames ?? []) * 0.6 - (p.scene === 'farm' ? 0.4 : 0) })).sort((a, b) => b.r - a.r).map((x) => x.p)
  return shuffled.map(line).join('\n')
}
