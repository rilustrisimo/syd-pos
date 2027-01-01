// Flat, friendly SVG characters for the Year in Review slides: the SYD crew
// (Boss J, Mang Mario the mason, Aling Nena the homeowner, Joy at the
// counter). Plain SVG so they print sharp and export with html-to-image.
// Boss J is never given a gender: neutral face, hair hidden by the hard hat.

export type CastId = 'boss' | 'mario' | 'nena' | 'joy'
export type Pose = 'stand' | 'wave' | 'point' | 'cheer' | 'think' | 'present' | 'clipboard' | 'thumbs'
export type Mood = 'happy' | 'excited' | 'thinking' | 'worried'

interface Look {
  skin: string; shirt: string; shirtDark: string; pants: string; shoes: string
  hat?: string; hair?: string; name: string
}

const LOOKS: Record<CastId, Look> = {
  boss: { name: 'Boss J', skin: '#C68642', shirt: '#0F172A', shirtDark: '#020617', pants: '#334155', shoes: '#1E293B', hat: '#FFC107' },
  mario: { name: 'Mang Mario', skin: '#A86B3C', shirt: '#F97316', shirtDark: '#C2410C', pants: '#475569', shoes: '#3F2A1D', hat: '#FACC15', hair: '#27272A' },
  nena: { name: 'Aling Nena', skin: '#D9A066', shirt: '#EC4899', shirtDark: '#BE185D', pants: '#7C3AED', shoes: '#4C1D95', hair: '#3F3F46' },
  joy: { name: 'Joy', skin: '#E0AC69', shirt: '#16A34A', shirtDark: '#15803D', pants: '#1E3A8A', shoes: '#0F172A', hair: '#1C1917', hat: '#FFC107' },
}

export const castName = (c: CastId) => LOOKS[c].name

// Arm joints from the shoulders: [elbow, hand] for right (viewer's right) and left.
const ARMS: Record<Pose, { r: [number, number, number, number]; l: [number, number, number, number] }> = {
  stand: { r: [150, 198, 152, 240], l: [50, 198, 48, 240] },
  wave: { r: [168, 128, 178, 84], l: [50, 198, 48, 240] },
  point: { r: [168, 160, 204, 140], l: [50, 198, 48, 240] },
  cheer: { r: [164, 116, 176, 72], l: [36, 116, 24, 72] },
  think: { r: [152, 196, 118, 132], l: [52, 196, 92, 206] },
  present: { r: [170, 176, 198, 166], l: [30, 176, 2, 166] },
  clipboard: { r: [150, 198, 120, 206], l: [50, 198, 80, 206] },
  thumbs: { r: [166, 170, 170, 134], l: [50, 198, 48, 240] },
}

function Face({ mood, look, cast }: { mood: Mood; look: Look; cast: CastId }) {
  const mouth = {
    happy: <path d="M88 96 Q100 108 112 96" stroke="#3B1F12" strokeWidth="4" fill="none" strokeLinecap="round" />,
    excited: <path d="M86 94 Q100 116 114 94 Z" fill="#7F1D1D" stroke="#3B1F12" strokeWidth="3" strokeLinejoin="round" />,
    thinking: <path d="M90 100 L110 97" stroke="#3B1F12" strokeWidth="4" strokeLinecap="round" />,
    worried: <path d="M88 103 Q100 93 112 103" stroke="#3B1F12" strokeWidth="4" fill="none" strokeLinecap="round" />,
  }[mood]
  const brows = mood === 'worried'
    ? <><path d="M80 66 L92 70" stroke="#27272A" strokeWidth="4" strokeLinecap="round" /><path d="M120 66 L108 70" stroke="#27272A" strokeWidth="4" strokeLinecap="round" /></>
    : mood === 'thinking'
      ? <><path d="M80 68 L92 66" stroke="#27272A" strokeWidth="4" strokeLinecap="round" /><path d="M108 62 L120 64" stroke="#27272A" strokeWidth="4" strokeLinecap="round" /></>
      : null
  return (
    <g>
      <circle cx="100" cy="80" r="38" fill={look.skin} />
      <circle cx="62" cy="84" r="7" fill={look.skin} />
      <circle cx="138" cy="84" r="7" fill={look.skin} />
      {brows}
      {mood === 'excited'
        ? <><path d="M80 80 Q87 72 94 80" stroke="#1C1917" strokeWidth="4" fill="none" strokeLinecap="round" /><path d="M106 80 Q113 72 120 80" stroke="#1C1917" strokeWidth="4" fill="none" strokeLinecap="round" /></>
        : <><circle cx="87" cy="79" r="4.5" fill="#1C1917" /><circle cx="113" cy="79" r="4.5" fill="#1C1917" /></>}
      <circle cx="78" cy="94" r="6" fill="#F87171" opacity="0.35" />
      <circle cx="122" cy="94" r="6" fill="#F87171" opacity="0.35" />
      {cast === 'mario' && <path d="M86 90 Q100 84 114 90 Q100 94 86 90 Z" fill="#27272A" />}
      {mouth}
    </g>
  )
}

function Headwear({ cast, look }: { cast: CastId; look: Look }) {
  if (cast === 'boss' || cast === 'mario') {
    return (
      <g>
        <path d="M58 64 Q60 26 100 24 Q140 26 142 64 Z" fill={look.hat} />
        <rect x="50" y="60" width="100" height="10" rx="5" fill={look.hat} />
        <path d="M100 26 L100 60" stroke="#00000022" strokeWidth="6" />
        {cast === 'boss' && <text x="100" y="53" textAnchor="middle" fontFamily="SYD Print, Arial" fontWeight="900" fontSize="14" fill="#0F172A">SYD</text>}
      </g>
    )
  }
  if (cast === 'joy') {
    return (
      <g>
        <path d="M64 70 Q62 30 100 30 Q138 30 136 70 Q132 56 100 52 Q68 56 64 70 Z" fill={look.hair} />
        <path d="M136 62 Q160 80 150 118" stroke={look.hair} strokeWidth="14" fill="none" strokeLinecap="round" />
        <path d="M64 56 Q66 28 100 28 Q134 28 136 56 Z" fill={look.hat} />
        <path d="M60 56 L150 56 Q146 64 124 62" fill={look.hat} />
      </g>
    )
  }
  // nena: hair with a bun
  return (
    <g>
      <circle cx="100" cy="36" r="16" fill={look.hair} />
      <path d="M62 80 Q58 40 100 40 Q142 40 138 80 Q132 58 100 56 Q68 58 62 80 Z" fill={look.hair} />
      <path d="M86 36 L114 36" stroke="#F472B6" strokeWidth="4" />
    </g>
  )
}

function Prop({ pose }: { pose: Pose }) {
  if (pose === 'clipboard') {
    return (
      <g>
        <rect x="70" y="170" width="60" height="76" rx="6" fill="#92400E" />
        <rect x="76" y="180" width="48" height="60" rx="3" fill="#FFFFFF" />
        <rect x="88" y="165" width="24" height="12" rx="3" fill="#94A3B8" />
        {[192, 204, 216, 228].map((y) => <path key={y} d={`M82 ${y} L118 ${y}`} stroke="#CBD5E1" strokeWidth="3" />)}
        <path d="M82 192 L86 196 L94 186" stroke="#16A34A" strokeWidth="3" fill="none" />
      </g>
    )
  }
  return null
}

export function Character({ cast, pose = 'stand', mood = 'happy', size = 220, flip = false }: { cast: CastId; pose?: Pose; mood?: Mood; size?: number; flip?: boolean }) {
  const look = LOOKS[cast]
  const a = ARMS[pose]
  const arm = (sx: number, [ex, ey, hx, hy]: [number, number, number, number], key: string) => (
    <g key={key}>
      <path d={`M${sx} 150 L${ex} ${ey} L${hx} ${hy}`} stroke={look.shirt} strokeWidth="20" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <path d={`M${ex} ${ey} L${hx} ${hy}`} stroke={look.skin} strokeWidth="14" fill="none" strokeLinecap="round" />
      <circle cx={hx} cy={hy} r="10" fill={look.skin} />
      {pose === 'thumbs' && key === 'r' && <rect x={hx - 4} y={hy - 22} width="8" height="16" rx="4" fill={look.skin} />}
    </g>
  )
  return (
    <svg viewBox="-10 0 220 330" width={size} height={size * 1.5} style={{ display: 'block', overflow: 'visible', transform: flip ? 'scaleX(-1)' : undefined }}>
      <ellipse cx="100" cy="318" rx="62" ry="9" fill="#0F172A" opacity="0.15" />
      {/* legs */}
      <path d="M84 250 L80 306" stroke={look.pants} strokeWidth="22" strokeLinecap="round" />
      <path d="M116 250 L120 306" stroke={look.pants} strokeWidth="22" strokeLinecap="round" />
      <ellipse cx="74" cy="310" rx="18" ry="8" fill={look.shoes} />
      <ellipse cx="126" cy="310" rx="18" ry="8" fill={look.shoes} />
      {/* body */}
      <path d="M62 146 Q62 130 80 128 L120 128 Q138 130 138 146 L134 256 L66 256 Z" fill={look.shirt} />
      <path d="M90 128 L100 146 L110 128" fill={look.shirtDark} />
      {cast === 'boss' && <text x="100" y="196" textAnchor="middle" fontFamily="SYD Print, Arial" fontWeight="900" fontSize="20" fill="#FFC107">SYD</text>}
      {cast === 'joy' && <rect x="74" y="180" width="52" height="70" rx="8" fill="#FEF3C7" opacity="0.9" />}
      {cast === 'mario' && <path d="M66 140 Q84 150 96 136 L90 168 Q74 160 66 140 Z" fill="#F8FAFC" />}
      {cast === 'nena' && [[84, 170], [112, 190], [90, 220], [118, 232]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="6" fill="#FDF2F8" />)}
      {/* neck + head */}
      <rect x="90" y="110" width="20" height="22" fill={look.skin} />
      <Face mood={mood} look={look} cast={cast} />
      <Headwear cast={cast} look={look} />
      <Prop pose={pose} />
      {arm(138, a.r, 'r')}
      {arm(62, a.l, 'l')}
    </svg>
  )
}

/** Speech bubble; the tail points down-left or down-right toward the character. */
export function Bubble({ text, tail = 'left', width = 300, color = '#FFFFFF', ink = '#0F172A' }: { text: string; tail?: 'left' | 'right'; width?: number; color?: string; ink?: string }) {
  if (!text) return null
  return (
    <div style={{ position: 'relative', width, background: color, color: ink, borderRadius: 22, padding: '14px 18px', boxShadow: '0 6px 18px rgba(15,23,42,.18)', border: '3px solid #0F172A', fontFamily: 'SYD Print, Arial', fontWeight: 800, fontSize: 19, lineHeight: 1.25 }}>
      {text}
      <svg width="34" height="26" viewBox="0 0 34 26" style={{ position: 'absolute', bottom: -23, [tail]: 34 }}>
        <path d={tail === 'left' ? 'M2 0 L6 24 L30 0' : 'M4 0 L28 24 L32 0'} fill={color} stroke="#0F172A" strokeWidth="3" strokeLinejoin="round" />
        <rect x="0" y="0" width="34" height="3" fill={color} />
      </svg>
    </div>
  )
}
