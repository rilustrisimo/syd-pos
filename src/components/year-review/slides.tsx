'use client'

// Year in Review slides (1280 × 720 each). Charts are recharts with
// animation off so a slide can be captured for the PDF at any time; the
// heat calendar, waterfall, funnel and roadmap are plain SVG/HTML. Every
// slide pairs its chart with a short story (AI, or written from the data
// when there's no AI story yet) and one of the SYD characters.
// Investments are never shown (see lib/insights/year-review.ts).

import type { ReactNode } from 'react'
import {
  Area, Bar, BarChart, CartesianGrid, Cell, ComposedChart, LabelList, Line, Pie, PieChart, XAxis, YAxis,
} from 'recharts'
import { Award, Banknote, CalendarDays, Lightbulb, Package, Receipt, ShoppingCart, Sparkles, TrendingUp, Trophy, Truck, Users, Wallet } from 'lucide-react'
import type { InsightsBundle } from '@/lib/insights/bundle'
import type { SlideStory, StorySlideKey, YearStory } from '@/lib/insights/year-review'
import { Bubble, Character, type CastId, type Mood, type Pose } from './characters'

export const SLIDE_W = 1280
export const SLIDE_H = 720

const NAVY = '#0F172A'
const YEL = '#FFC107'
const CREAM = '#FFFBEB'
const INK = '#1E293B'
const MUTED = '#64748B'
const PALETTE = ['#F59E0B', '#0EA5E9', '#22C55E', '#EF4444', '#8B5CF6', '#EC4899', '#14B8A6', '#F97316', '#64748B', '#84CC16']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export const pesoShort = (n: number) => {
  const a = Math.abs(n)
  const s = a >= 1e6 ? `${(a / 1e6).toFixed(a >= 1e7 ? 1 : 2)}M` : a >= 1e3 ? `${Math.round(a / 1e3)}k` : `${Math.round(a)}`
  return `${n < 0 ? '−' : ''}₱${s}`
}
const peso = (n: number) => `${n < 0 ? '−' : ''}₱${Math.round(Math.abs(n)).toLocaleString('en-PH')}`
const pct = (n: number | null | undefined, d = 1) => (n == null || !isFinite(n) ? '–' : `${n.toFixed(d)}%`)
const num = (n: number) => Math.round(n).toLocaleString('en-PH')
const dayLabel = (iso: string) => (iso ? `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}` : '')
const monthLabel = (m: string) => MONTHS[Number(m.slice(5, 7)) - 1] ?? m

export interface YearData {
  year: number
  b: InsightsBundle
  expenses: { category: string; total: number }[]
  /** Loan repayments made during the year (interest is already inside expenses). */
  loanPaid?: { principal: number; interest: number }
  story: YearStory | null
}

// ---------- derived data ----------

export function deriveYear(d: YearData) {
  const { b, year } = d
  const y = String(year)
  const cur = b.overview.current
  const months = MONTHS.map((label, i) => {
    const key = `${y}-${String(i + 1).padStart(2, '0')}`
    const m = b.sales.months.find((x) => x.month.slice(0, 7) === key)
    return { label, month: key, revenue: m?.revenue ?? 0, grossProfit: m?.grossProfit ?? 0, netProfit: m?.netProfit ?? 0, sales: m?.sales ?? 0, newCustomers: m?.newCustomers ?? 0, marginPct: m?.marginPct ?? 0 }
  })
  const traded = months.filter((m) => m.revenue > 0)
  const best = traded.reduce((a, m) => (m.revenue > a.revenue ? m : a), traded[0] ?? months[0])
  const worst = traded.reduce((a, m) => (m.revenue < a.revenue ? m : a), traded[0] ?? months[0])
  const half = (from: number, to: number) => months.slice(from, to).reduce((a, m) => a + m.revenue, 0)
  const h1 = half(0, 6)
  const h2 = half(6, 12)
  const daily = b.sales.daily
  const bestDay = daily.reduce((a, x) => (x.revenue > a.revenue ? x : a), daily[0] ?? { date: '', revenue: 0, profit: 0, sales: 0 })
  const weekday = b.sales.patterns.weekday
  const topWeekday = weekday.reduce((a, w) => (w.avg > a.avg ? w : a), weekday[0] ?? { label: '', avg: 0 })
  const hours = Array.from({ length: 24 }, (_, h) => ({ hour: h, revenue: b.sales.hourly.filter((r) => r.hour === h).reduce((a, r) => a + r.revenue, 0) }))
    .filter((h) => h.hour >= 6 && h.hour <= 19)
  const peakHour = hours.reduce((a, h) => (h.revenue > a.revenue ? h : a), hours[0] ?? { hour: 0, revenue: 0 })
  const categories = [...b.products.categories].sort((a, b2) => b2.revenue - a.revenue).filter((c) => c.revenue > 0)
  const top = [...b.products.top].sort((a, b2) => b2.revenue - a.revenue)
  const topProfit = [...b.products.top].sort((a, b2) => b2.profit - a.profit)
  const segments = b.customers.segments.filter((s) => s.count > 0)
  const expensesTotal = d.expenses.reduce((a, e) => a + e.total, 0)
  const forecast = b.forecast.total12.filter((m) => m.month.startsWith(String(year + 1)))
  const forecastTotal = forecast.reduce((a, m) => a + m.revenue, 0)
  return { cur, months, traded, best, worst, h1, h2, daily, bestDay, weekday, topWeekday, hours, peakHour, categories, top, topProfit, segments, expensesTotal, forecast, forecastTotal }
}

type Derived = ReturnType<typeof deriveYear>

/** Stories written from the data, used until (or instead of) the AI story. */
export function autoStory(d: YearData, x: Derived): YearStory {
  const { cur } = x
  const principal = d.loanPaid?.principal ?? 0
  const cashLeft = cur.netProfit - principal
  const s = (headline: string, story: string, takeaway: string, bubble: string): SlideStory => ({ headline, story, takeaway, bubble })
  const growthH = x.h1 > 0 ? ((x.h2 / x.h1 - 1) * 100) : null
  const slip = d.b.customers.slipping
  const slipValue = slip.reduce((a, c) => a + c.revenue, 0)
  const topCat = x.categories[0]
  const bestMarginCat = [...x.categories].filter((c) => c.revenue > cur.revenue * 0.02).sort((a, b) => b.marginPct - a.marginPct)[0]
  return {
    title: `SYD ${d.year} Year in Review`,
    subtitle: 'How our store grew this year, in pictures',
    slides: {
      numbers: s(`${pesoShort(cur.revenue)} in sales this year`, `We made ${num(cur.sales)} sales with an average of ${peso(cur.avgTicket)} each. After the cost of goods and all expenses, the store kept ${pesoShort(cur.netProfit)} in net profit at a ${pct(cur.marginPct)} gross margin.`, 'Protect the margin while growing the number of sales.', 'Salamat sa lahat ng suki natin!'),
      months: s(`${x.best.label} was our best month`, `Sales peaked in ${x.best.label} at ${pesoShort(x.best.revenue)}; the slowest trading month was ${x.worst.label} at ${pesoShort(x.worst.revenue)}.${growthH != null ? ` The second half sold ${pct(growthH, 0)} ${growthH >= 0 ? 'more' : 'less'} than the first.` : ''}`, 'Stock up before the busy months so shelves never run empty.', 'Tuloy-tuloy ang akyat!'),
      calendar: s(`${x.topWeekday.label} is our busiest day`, `Each square is one day: darker means more sales. Our biggest day was ${dayLabel(x.bestDay.date)} with ${pesoShort(x.bestDay.revenue)}, and most buying happens around ${x.peakHour.hour}:00. Paydays lift sales by ${pct(d.b.sales.patterns.paydayLift, 0)}.`, 'Staff and stock up for the busy days and hours.', 'Dami ng tao tuwing payday!'),
      categories: s(`${topCat?.category ?? 'Top category'} leads our sales`, `${topCat ? `${topCat.category} brought ${pesoShort(topCat.revenue)}.` : ''} ${bestMarginCat ? `${bestMarginCat.category} earns the best margin at ${pct(bestMarginCat.marginPct)}.` : ''} The bars show sales; the label shows the margin we keep.`, 'Grow the high-margin categories, keep the best sellers in stock.', 'Alam na natin kung saan ang kita!'),
      products: s(`${x.top[0]?.name ?? 'Our top product'} is our star`, `These ten products brought the most sales this year. ${x.topProfit[0] ? `${x.topProfit[0].name} earned the most profit at ${pesoShort(x.topProfit[0].profit)}.` : ''}`, 'Never run out of the top ten.', 'Ito ang mga bida natin!'),
      customers: s(`${num(d.b.customers.count)} customers bought from us`, `New customers kept coming in every month. The donut shows how much each type of customer spends with us; champions and loyal regulars carry the store.`, 'Thank the regulars and turn new buyers into suki.', 'Welcome sa mga bagong suki!'),
      winback: s(`${slip.length} regulars are slowing down`, `These customers used to buy often but are now late or spending less. Together they bought ${pesoShort(slipValue)} this year.`, 'Call the top ones this month with a friendly offer.', 'Tawagan natin sila ulit!'),
      channels: s('How customers pay and get their orders', `Cash still leads, with credit (utang) to watch. Deliveries reach customers farther away — the top places show where our trucks go most.`, 'Collect old balances and group deliveries by area.', 'Hatid namin hanggang site!'),
      inventory: s(`${pesoShort(d.b.overview.cash.inventoryValue)} of stock on the shelves`, [
        d.b.inventory.lostSales90 > 0 ? `We lost about ${pesoShort(d.b.inventory.lostSales90)} of sales in the last 90 days to empty shelves.` : 'Fast movers stayed in stock over the last 90 days.',
        (d.b.inventory.dead.buckets[1]?.value ?? 0) > 0 ? `${pesoShort(d.b.inventory.dead.buckets[1].value)} of stock hasn't sold in 90+ days.` : 'Almost no stock sat unsold for 90+ days.',
      ].join(' '), 'Reorder fast movers early; clear the slow stock.', 'Ayusin natin ang bodega!'),
      cash: principal > 0
        ? s(`${pesoShort(cashLeft)} really left after loans`, `From ${pesoShort(cur.revenue)} in sales we paid ${pesoShort(cur.cogs)} for goods and ${pesoShort(cur.expenses)} in expenses (loan interest included), leaving ${pesoShort(cur.netProfit)} net profit. After repaying ${pesoShort(principal)} of loan principal, ${pesoShort(cashLeft)} is the cash really left.`, cashLeft < 0 ? 'Loan payments are bigger than profit — grow profit or stretch the loan term.' : 'Keep expenses and loan payments below what the store earns.', 'Bawat piso, binibilang!')
        : s(`${pesoShort(cur.netProfit)} left after all costs`, `From ${pesoShort(cur.revenue)} in sales we paid ${pesoShort(cur.cogs)} for goods and ${pesoShort(cur.expenses)} in expenses.`, 'Keep expenses in check as sales grow.', 'Bawat piso, binibilang!'),
      forecast: s(`${pesoShort(x.forecastTotal)} expected in ${d.year + 1}`, `The forecast follows this year's months and the usual construction seasons, with a range for good and slow months.`, 'Plan stock and cash for the busy season early.', 'Mas malaki pa next year!'),
    },
    wins: [
      `${pesoShort(cur.revenue)} in sales and ${pesoShort(cur.netProfit)} net profit`,
      `${x.best.label} was the best month at ${pesoShort(x.best.revenue)}`,
      `${num(cur.sales)} sales to ${num(d.b.customers.count)} customers`,
      topCat ? `${topCat.category} became our biggest category` : 'Steady growth month after month',
    ],
    lessons: [
      d.b.inventory.lostSales90 > 0 ? `About ${pesoShort(d.b.inventory.lostSales90)} of sales lost to empty shelves (last 90 days)` : '',
      slip.length ? `${slip.length} regular customers slowing down` : '',
      x.worst.revenue > 0 ? `${x.worst.label} was the slowest month at ${pesoShort(x.worst.revenue)}` : '',
    ].filter(Boolean),
    plan: [
      { title: 'Never run out of fast movers', detail: 'Use the demand forecast and order list every week.' },
      { title: 'Win back slipping regulars', detail: 'Call the top slipping customers each month.' },
      { title: 'Collect unpaid balances', detail: 'Follow up old utang before giving new credit.' },
      { title: 'Grow high-margin lines', detail: 'Push the categories that keep the most profit.' },
      { title: 'Clear slow stock', detail: 'Bundle or discount items unsold for 90+ days.' },
    ],
    closing: 'Salamat, team SYD — on to a bigger year!',
  }
}

// ---------- building blocks ----------

const FONT = 'SYD Print, Arial, sans-serif'
const BODY = 'SYD Body, Arial, sans-serif'

function Blobs({ dark = false }: { dark?: boolean }) {
  return (
    <svg width={SLIDE_W} height={SLIDE_H} style={{ position: 'absolute', inset: 0 }}>
      <circle cx={1210} cy={70} r={150} fill={dark ? '#1E293B' : '#FEF3C7'} />
      <circle cx={40} cy={690} r={110} fill={dark ? '#1E293B' : '#FDE68A'} opacity={0.6} />
      <path d={`M0 ${SLIDE_H - 14} L${SLIDE_W} ${SLIDE_H - 14}`} stroke={YEL} strokeWidth={28} strokeDasharray="40 24" opacity={0.9} />
    </svg>
  )
}

export function SlideShell({ children, dark = false }: { children: ReactNode; dark?: boolean }) {
  return (
    <div style={{ width: SLIDE_W, height: SLIDE_H, position: 'relative', overflow: 'hidden', background: dark ? NAVY : CREAM, color: dark ? '#fff' : INK, fontFamily: BODY }}>
      <Blobs dark={dark} />
      <div style={{ position: 'absolute', inset: 0 }}>{children}</div>
    </div>
  )
}

interface FrameProps {
  n: number
  total: number
  year: number
  kicker: string
  icon: ReactNode
  story: SlideStory
  cast: CastId
  pose: Pose
  mood?: Mood
  children: ReactNode
}

/** Standard slide: title, chart area (left), story (right), character + bubble (bottom right). */
function Frame({ n, total, year, kicker, icon, story, cast, pose, mood = 'happy', children }: FrameProps) {
  return (
    <SlideShell>
      <div style={{ position: 'absolute', left: 48, top: 34, right: 48, display: 'flex', alignItems: 'center', gap: 12 }}>
        <div style={{ width: 44, height: 44, borderRadius: 12, background: NAVY, color: YEL, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{icon}</div>
        <div>
          <div style={{ fontFamily: FONT, fontWeight: 800, fontSize: 14, letterSpacing: '0.12em', color: '#B45309', textTransform: 'uppercase' }}>{kicker}</div>
          <div style={{ fontFamily: FONT, fontWeight: 900, fontSize: 32, color: NAVY, lineHeight: 1.05 }}>{story.headline}</div>
        </div>
      </div>
      <div style={{ position: 'absolute', left: 48, top: 120, width: 800, height: 540 }}>{children}</div>
      <div style={{ position: 'absolute', left: 880, top: 124, width: 352 }}>
        <p style={{ margin: 0, fontSize: 18, lineHeight: 1.5, color: INK }}>{story.story}</p>
        <div style={{ marginTop: 16, background: '#fff', borderLeft: `6px solid ${YEL}`, borderRadius: 10, padding: '10px 14px', boxShadow: '0 2px 8px rgba(15,23,42,.08)' }}>
          <div style={{ fontFamily: FONT, fontWeight: 800, fontSize: 12, color: '#B45309', letterSpacing: '0.1em' }}>WHAT TO DO</div>
          <div style={{ fontSize: 16, fontWeight: 700, color: NAVY, lineHeight: 1.35 }}>{story.takeaway}</div>
        </div>
      </div>
      <div style={{ position: 'absolute', right: 160, bottom: 130 }}><Bubble text={story.bubble} width={250} tail="right" /></div>
      <div style={{ position: 'absolute', right: 30, bottom: 20 }}><Character cast={cast} pose={pose} mood={mood} size={130} /></div>
      <div style={{ position: 'absolute', left: 48, bottom: 34, fontFamily: FONT, fontWeight: 700, fontSize: 12, color: MUTED }}>SYD Construction Supplies · {year} Year in Review · {n}/{total}</div>
    </SlideShell>
  )
}

function Tile({ icon, label, value, note, color = YEL }: { icon: ReactNode; label: string; value: string; note?: string; color?: string }) {
  return (
    <div style={{ background: '#fff', borderRadius: 18, padding: '18px 20px', boxShadow: '0 4px 14px rgba(15,23,42,.08)', borderTop: `6px solid ${color}`, display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: MUTED, fontFamily: FONT, fontWeight: 800, fontSize: 13, letterSpacing: '0.06em', textTransform: 'uppercase' }}>{icon}{label}</div>
      <div style={{ fontFamily: FONT, fontWeight: 900, fontSize: 38, color: NAVY, lineHeight: 1 }}>{value}</div>
      {note && <div style={{ fontSize: 14, color: MUTED }}>{note}</div>}
    </div>
  )
}

const axis = { fontSize: 13, fontFamily: BODY, fill: MUTED }

// ---------- slides ----------

function Cover({ d, x, story }: { d: YearData; x: Derived; story: YearStory }) {
  return (
    <SlideShell dark>
      {/* confetti */}
      <svg width={SLIDE_W} height={SLIDE_H} style={{ position: 'absolute', inset: 0 }}>
        {Array.from({ length: 46 }, (_, i) => {
          const cx = (i * 283) % SLIDE_W, cy = (i * 157) % 420 + 10
          return <rect key={i} x={cx} y={cy} width={10} height={18} rx={3} fill={PALETTE[i % PALETTE.length]} transform={`rotate(${(i * 47) % 180} ${cx} ${cy})`} opacity={0.85} />
        })}
      </svg>
      <div style={{ position: 'absolute', left: 80, top: 110 }}>
        <div style={{ display: 'inline-flex', background: '#fff', borderRadius: 14, padding: '10px 18px' }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/syd-logo-mark.png" alt="SYD" style={{ height: 54 }} />
        </div>
        <div style={{ fontFamily: FONT, fontWeight: 800, fontSize: 22, color: YEL, letterSpacing: '0.2em', marginTop: 28 }}>YEAR IN REVIEW</div>
        <div style={{ fontFamily: FONT, fontWeight: 900, fontSize: 150, lineHeight: 0.95, color: '#fff' }}>{d.year}</div>
        <div style={{ fontFamily: FONT, fontWeight: 800, fontSize: 30, color: '#fff', marginTop: 10, maxWidth: 640 }}>{story.title}</div>
        <div style={{ fontSize: 20, color: '#CBD5E1', marginTop: 8, maxWidth: 620 }}>{story.subtitle}</div>
        <div style={{ display: 'flex', gap: 14, marginTop: 34 }}>
          {[['Sales', pesoShort(x.cur.revenue)], ['Net profit', pesoShort(x.cur.netProfit)], ['Sales made', num(x.cur.sales)]].map(([k, v]) => (
            <div key={k} style={{ background: '#1E293B', borderRadius: 14, padding: '12px 18px', border: '2px solid #334155' }}>
              <div style={{ fontSize: 13, color: '#94A3B8', fontFamily: FONT, fontWeight: 800, letterSpacing: '0.08em' }}>{k.toUpperCase()}</div>
              <div style={{ fontFamily: FONT, fontWeight: 900, fontSize: 30, color: YEL }}>{v}</div>
            </div>
          ))}
        </div>
      </div>
      <div style={{ position: 'absolute', right: 60, bottom: 30, display: 'flex', alignItems: 'flex-end', gap: 0 }}>
        <Character cast="nena" pose="wave" size={150} />
        <Character cast="boss" pose="cheer" mood="excited" size={190} />
        <Character cast="mario" pose="thumbs" size={160} />
        <Character cast="joy" pose="wave" size={150} flip />
      </div>
    </SlideShell>
  )
}

function Numbers({ d, x, s, n, total }: SlideArgs) {
  const c = x.cur
  return (
    <Frame n={n} total={total} year={d.year} kicker="The year in numbers" icon={<Trophy size={24} />} story={s.slides.numbers} cast="boss" pose="cheer" mood="excited">
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16 }}>
        <Tile icon={<Banknote size={16} />} label="Sales" value={pesoShort(c.revenue)} note={`${pesoShort(c.revenuePerDay)} per trading day`} />
        <Tile icon={<TrendingUp size={16} />} label="Gross profit" value={pesoShort(c.grossProfit)} note={`${pct(c.marginPct)} margin`} color="#22C55E" />
        <Tile icon={<Wallet size={16} />} label="Net profit" value={pesoShort(c.netProfit)} note="after all expenses" color="#0EA5E9" />
        <Tile icon={<ShoppingCart size={16} />} label="Sales made" value={num(c.sales)} note={`${c.tradingDays} trading days`} color="#8B5CF6" />
        <Tile icon={<Receipt size={16} />} label="Average sale" value={peso(c.avgTicket)} note={`${c.linesPerSale.toFixed(1)} items per sale`} color="#EC4899" />
        <Tile icon={<Users size={16} />} label="Customers" value={num(d.b.customers.count)} note={`${num(c.newCustomers)} new this year`} color="#F97316" />
        <Tile icon={<Truck size={16} />} label="Deliveries" value={num(c.deliveries)} note={`${pct(c.deliveryShare, 0)} of sales`} color="#14B8A6" />
        <Tile icon={<Award size={16} />} label="Government sales" value={pesoShort(c.govRevenue)} note="schools & offices" color="#EF4444" />
        <Tile icon={<CalendarDays size={16} />} label="Best month" value={x.best.label} note={pesoShort(x.best.revenue)} color={YEL} />
      </div>
    </Frame>
  )
}

function Months({ d, x, s, n, total }: SlideArgs) {
  return (
    <Frame n={n} total={total} year={d.year} kicker="Month by month" icon={<TrendingUp size={24} />} story={s.slides.months} cast="mario" pose="point">
      <ComposedChart width={800} height={500} data={x.months} margin={{ top: 30, right: 20, left: 10, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="#E2E8F0" />
        <XAxis dataKey="label" tick={axis} axisLine={false} tickLine={false} />
        <YAxis tickFormatter={(v) => pesoShort(Number(v))} tick={axis} axisLine={false} tickLine={false} width={70} />
        <Bar dataKey="revenue" name="Sales" radius={[8, 8, 0, 0]} isAnimationActive={false}>
          {x.months.map((m) => <Cell key={m.month} fill={m.month === x.best.month ? '#F59E0B' : '#FCD34D'} />)}
          <LabelList dataKey="revenue" position="top" formatter={(v) => (Number(v) > 0 ? pesoShort(Number(v)) : '')} style={{ fontSize: 12, fontWeight: 700, fill: INK }} />
        </Bar>
        <Line dataKey="netProfit" name="Net profit" stroke={NAVY} strokeWidth={4} dot={{ r: 5, fill: NAVY }} isAnimationActive={false} />
      </ComposedChart>
      <div style={{ display: 'flex', gap: 20, marginLeft: 80, fontSize: 14, color: MUTED, fontWeight: 700 }}>
        <span><span style={{ display: 'inline-block', width: 14, height: 14, background: '#FCD34D', borderRadius: 3, marginRight: 6, verticalAlign: -2 }} />Sales</span>
        <span><span style={{ display: 'inline-block', width: 20, height: 4, background: NAVY, marginRight: 6, verticalAlign: 3 }} />Net profit</span>
        <span>★ Best month: {x.best.label}</span>
      </div>
    </Frame>
  )
}

function Calendar({ d, x, s, n, total }: SlideArgs) {
  const days = x.daily
  const vals = days.map((v) => v.revenue).filter((v) => v > 0).sort((a, b) => a - b)
  const q = (p: number) => vals[Math.floor(p * (vals.length - 1))] ?? 0
  const cuts = [q(0.2), q(0.4), q(0.6), q(0.8)]
  const shades = ['#FEF3C7', '#FDE68A', '#FBBF24', '#F59E0B', '#B45309']
  const color = (v: number) => (v <= 0 ? '#E2E8F0' : shades[cuts.filter((c) => v > c).length])
  const first = new Date(`${d.year}-01-01T00:00:00`)
  const offset = first.getDay()
  const cell = 12.5, gap = 2.2
  return (
    <Frame n={n} total={total} year={d.year} kicker="Every day of the year" icon={<CalendarDays size={24} />} story={s.slides.calendar} cast="joy" pose="present">
      <svg width={800} height={150}>
        {MONTHS.map((m, i) => {
          const dayIdx = Math.round((new Date(d.year, i, 1).getTime() - first.getTime()) / 864e5)
          return <text key={m} x={28 + Math.floor((dayIdx + offset) / 7) * (cell + gap)} y={12} fontSize={12} fill={MUTED} fontFamily={BODY} fontWeight={700}>{m}</text>
        })}
        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((w, i) => <text key={i} x={6} y={30 + i * (cell + gap) + 9} fontSize={10} fill={MUTED} fontFamily={BODY}>{w}</text>)}
        {days.map((v, i) => {
          const k = i + offset
          return <rect key={v.date} x={28 + Math.floor(k / 7) * (cell + gap)} y={20 + (k % 7) * (cell + gap)} width={cell} height={cell} rx={2.5} fill={color(v.revenue)} stroke={v.date === x.bestDay.date ? NAVY : 'none'} strokeWidth={2} />
        })}
      </svg>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: MUTED, marginLeft: 28, marginBottom: 14 }}>
        Less {shades.map((c) => <span key={c} style={{ width: 12, height: 12, background: c, borderRadius: 2, display: 'inline-block' }} />)} More · outlined = best day
      </div>
      <div style={{ display: 'flex', gap: 24 }}>
        <div>
          <div style={{ fontFamily: FONT, fontWeight: 800, fontSize: 15, color: NAVY, marginBottom: 4 }}>Average sales by weekday</div>
          <BarChart width={380} height={300} data={x.weekday} margin={{ top: 24, right: 0, left: 0, bottom: 0 }}>
            <XAxis dataKey="label" tick={axis} axisLine={false} tickLine={false} />
            <Bar dataKey="avg" radius={[6, 6, 0, 0]} isAnimationActive={false}>
              {x.weekday.map((w) => <Cell key={w.label} fill={w.label === x.topWeekday.label ? '#F59E0B' : '#93C5FD'} />)}
              <LabelList dataKey="avg" position="top" formatter={(v) => pesoShort(Number(v))} style={{ fontSize: 11, fontWeight: 700, fill: INK }} />
            </Bar>
          </BarChart>
        </div>
        <div>
          <div style={{ fontFamily: FONT, fontWeight: 800, fontSize: 15, color: NAVY, marginBottom: 4 }}>Sales by hour of day</div>
          <BarChart width={390} height={300} data={x.hours} margin={{ top: 24, right: 0, left: 0, bottom: 0 }}>
            <XAxis dataKey="hour" tickFormatter={(h) => `${Number(h) > 12 ? Number(h) - 12 : h}${Number(h) >= 12 ? 'p' : 'a'}`} tick={axis} axisLine={false} tickLine={false} interval={1} />
            <Bar dataKey="revenue" radius={[6, 6, 0, 0]} isAnimationActive={false}>
              {x.hours.map((h) => <Cell key={h.hour} fill={h.hour === x.peakHour.hour ? '#F59E0B' : '#A7F3D0'} />)}
            </Bar>
          </BarChart>
        </div>
      </div>
    </Frame>
  )
}

function Categories({ d, x, s, n, total }: SlideArgs) {
  const rows = x.categories.slice(0, 9).map((c) => ({ ...c, label: c.category.length > 22 ? c.category.slice(0, 21) + '…' : c.category }))
  const maxM = Math.max(...rows.map((r) => r.marginPct), 1)
  return (
    <Frame n={n} total={total} year={d.year} kicker="Where the money comes from" icon={<Package size={24} />} story={s.slides.categories} cast="boss" pose="clipboard" mood="thinking">
      <BarChart width={800} height={520} data={rows} layout="vertical" margin={{ top: 0, right: 150, left: 10, bottom: 0 }}>
        <XAxis type="number" hide />
        <YAxis type="category" dataKey="label" width={190} tick={{ ...axis, fontSize: 14, fill: INK, fontWeight: 700 }} axisLine={false} tickLine={false} />
        <Bar dataKey="revenue" radius={[0, 10, 10, 0]} barSize={34} isAnimationActive={false}>
          {rows.map((r, i) => <Cell key={r.category} fill={PALETTE[i % PALETTE.length]} />)}
          <LabelList dataKey="revenue" position="right" content={(p) => {
            const { x: lx, y: ly, width, height, index } = p as { x: number; y: number; width: number; height: number; index: number }
            const r = rows[index]
            const mc = r.marginPct >= maxM * 0.8 ? '#15803D' : r.marginPct < 15 ? '#B91C1C' : MUTED
            return <text x={Number(lx) + Number(width) + 8} y={Number(ly) + Number(height) / 2 + 5} fontSize={14} fontFamily={BODY} fontWeight={700}><tspan fill={INK}>{pesoShort(r.revenue)}</tspan><tspan fill={mc}>{`  ${pct(r.marginPct, 0)} margin`}</tspan></text>
          }} />
        </Bar>
      </BarChart>
    </Frame>
  )
}

function Products({ d, x, s, n, total }: SlideArgs) {
  const rows = x.top.slice(0, 10).map((p, i) => ({ ...p, rank: i + 1, label: p.name.length > 30 ? p.name.slice(0, 29) + '…' : p.name }))
  const star = x.topProfit[0]
  return (
    <Frame n={n} total={total} year={d.year} kicker="Our best sellers" icon={<Sparkles size={24} />} story={s.slides.products} cast="mario" pose="thumbs">
      <div style={{ display: 'flex', gap: 18 }}>
        <BarChart width={560} height={520} data={rows} layout="vertical" margin={{ top: 0, right: 70, left: 0, bottom: 0 }}>
          <XAxis type="number" hide />
          <YAxis type="category" dataKey="label" width={230} tick={{ ...axis, fontSize: 13, fill: INK, fontWeight: 700 }} axisLine={false} tickLine={false} />
          <Bar dataKey="revenue" radius={[0, 8, 8, 0]} barSize={28} isAnimationActive={false}>
            {rows.map((r) => <Cell key={r.product_id} fill={r.rank <= 3 ? '#F59E0B' : '#FCD34D'} />)}
            <LabelList dataKey="revenue" position="right" formatter={(v) => pesoShort(Number(v))} style={{ fontSize: 13, fontWeight: 700, fill: INK }} />
          </Bar>
        </BarChart>
        {star && (
          <div style={{ width: 220, alignSelf: 'center', background: NAVY, color: '#fff', borderRadius: 20, padding: 20, textAlign: 'center', boxShadow: '0 8px 24px rgba(15,23,42,.25)' }}>
            <div style={{ fontSize: 46 }}>⭐</div>
            <div style={{ fontFamily: FONT, fontWeight: 800, fontSize: 13, color: YEL, letterSpacing: '0.1em' }}>MOST PROFIT</div>
            <div style={{ fontFamily: FONT, fontWeight: 900, fontSize: 20, lineHeight: 1.15, margin: '8px 0' }}>{star.name}</div>
            <div style={{ fontFamily: FONT, fontWeight: 900, fontSize: 32, color: YEL }}>{pesoShort(star.profit)}</div>
            <div style={{ fontSize: 13, color: '#CBD5E1' }}>{pct(star.marginPct, 0)} margin · {num(star.orders)} orders</div>
          </div>
        )}
      </div>
    </Frame>
  )
}

function Customers({ d, x, s, n, total }: SlideArgs) {
  const segs = x.segments.map((sg, i) => ({ ...sg, fill: PALETTE[i % PALETTE.length] }))
  const top = d.b.customers.top.filter((c) => !c.is_walkin).slice(0, 5)
  return (
    <Frame n={n} total={total} year={d.year} kicker="Our customers" icon={<Users size={24} />} story={s.slides.customers} cast="nena" pose="wave">
      <div style={{ display: 'flex', gap: 10 }}>
        <div style={{ width: 380 }}>
          <div style={{ fontFamily: FONT, fontWeight: 800, fontSize: 15, color: NAVY }}>Sales by customer type</div>
          <PieChart width={380} height={250}>
            <Pie data={segs} dataKey="revenue" nameKey="segment" innerRadius={62} outerRadius={108} paddingAngle={2} isAnimationActive={false} label={false}>
              {segs.map((sg) => <Cell key={sg.segment} fill={sg.fill} />)}
            </Pie>
          </PieChart>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px 12px', fontSize: 13 }}>
            {segs.map((sg) => <div key={sg.segment}><span style={{ display: 'inline-block', width: 10, height: 10, background: sg.fill, borderRadius: 2, marginRight: 6 }} />{sg.segment} · {num(sg.count)}</div>)}
          </div>
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ fontFamily: FONT, fontWeight: 800, fontSize: 15, color: NAVY }}>New customers each month</div>
          <BarChart width={410} height={200} data={x.months} margin={{ top: 20, right: 0, left: 0, bottom: 0 }}>
            <XAxis dataKey="label" tick={{ ...axis, fontSize: 11 }} axisLine={false} tickLine={false} interval={0} />
            <Bar dataKey="newCustomers" fill="#8B5CF6" radius={[5, 5, 0, 0]} isAnimationActive={false}>
              <LabelList dataKey="newCustomers" position="top" formatter={(v) => (Number(v) > 0 ? String(v) : '')} style={{ fontSize: 11, fontWeight: 700, fill: INK }} />
            </Bar>
          </BarChart>
          <div style={{ fontFamily: FONT, fontWeight: 800, fontSize: 15, color: NAVY, margin: '12px 0 6px' }}>Top customers</div>
          {top.map((c, i) => (
            <div key={c.customer_id} style={{ display: 'flex', alignItems: 'center', gap: 10, background: '#fff', borderRadius: 10, padding: '6px 10px', marginBottom: 5, boxShadow: '0 1px 4px rgba(15,23,42,.06)' }}>
              <span style={{ fontFamily: FONT, fontWeight: 900, color: '#B45309', width: 18 }}>{i + 1}</span>
              <span style={{ flex: 1, fontWeight: 700, fontSize: 14, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.name}</span>
              <span style={{ fontFamily: FONT, fontWeight: 800, fontSize: 14 }}>{pesoShort(c.revenue)}</span>
            </div>
          ))}
        </div>
      </div>
    </Frame>
  )
}

function Winback({ d, s, n, total }: SlideArgs) {
  const list = d.b.customers.slipping.slice(0, 8)
  return (
    <Frame n={n} total={total} year={d.year} kicker="Customers to call back" icon={<Users size={24} />} story={s.slides.winback} cast="joy" pose="think" mood="thinking">
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        {list.map((c) => (
          <div key={c.customer_id} style={{ background: '#fff', borderRadius: 14, padding: '12px 14px', boxShadow: '0 2px 8px rgba(15,23,42,.08)', borderLeft: `6px solid ${c.segment === 'At risk' ? '#EF4444' : '#F59E0B'}` }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <span style={{ fontFamily: FONT, fontWeight: 800, fontSize: 16, color: NAVY, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.name}</span>
              <span style={{ fontSize: 12, fontWeight: 800, color: c.segment === 'At risk' ? '#B91C1C' : '#B45309' }}>{c.segment.toUpperCase()}</span>
            </div>
            <div style={{ display: 'flex', gap: 14, marginTop: 6, fontSize: 14, color: MUTED }}>
              <span>Bought <b style={{ color: INK }}>{pesoShort(c.revenue)}</b></span>
              <span>Last visit <b style={{ color: INK }}>{c.recencyDays}d</b> ago</span>
              {c.trendPct != null && <span style={{ color: c.trendPct < 0 ? '#B91C1C' : '#15803D', fontWeight: 700 }}>{c.trendPct > 0 ? '▲' : '▼'} {Math.abs(c.trendPct).toFixed(0)}%</span>}
            </div>
          </div>
        ))}
        {!list.length && <div style={{ fontSize: 20, color: MUTED }}>No regulars slipping — great job!</div>}
      </div>
    </Frame>
  )
}

function Channels({ d, s, n, total }: SlideArgs) {
  const pay = d.b.sales.paymentMix.filter((p) => p.amount > 0).map((p, i) => ({ ...p, label: p.method.replace(/_/g, ' '), fill: PALETTE[i % PALETTE.length] }))
  const bands = d.b.sales.deliveries.bands
  const places = d.b.sales.deliveries.places.slice(0, 5)
  const ar = d.b.customers.ar.buckets
  return (
    <Frame n={n} total={total} year={d.year} kicker="Payments, credit & delivery" icon={<Truck size={24} />} story={s.slides.channels} cast="mario" pose="present">
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
        <div style={{ background: '#fff', borderRadius: 16, padding: 12 }}>
          <div style={{ fontFamily: FONT, fontWeight: 800, fontSize: 14, color: NAVY }}>How customers pay</div>
          <div style={{ display: 'flex', alignItems: 'center' }}>
            <PieChart width={170} height={170}>
              <Pie data={pay} dataKey="amount" nameKey="label" outerRadius={75} innerRadius={38} isAnimationActive={false}>{pay.map((p) => <Cell key={p.method} fill={p.fill} />)}</Pie>
            </PieChart>
            <div style={{ fontSize: 13, lineHeight: 1.6 }}>{pay.slice(0, 5).map((p) => <div key={p.method} style={{ textTransform: 'capitalize' }}><span style={{ display: 'inline-block', width: 10, height: 10, background: p.fill, borderRadius: 2, marginRight: 6 }} />{p.label} · {pesoShort(p.amount)}</div>)}</div>
          </div>
        </div>
        <div style={{ background: '#fff', borderRadius: 16, padding: 12 }}>
          <div style={{ fontFamily: FONT, fontWeight: 800, fontSize: 14, color: NAVY }}>Unpaid balances (utang) by age</div>
          <BarChart width={360} height={170} data={ar.map((a) => ({ ...a, short: a.label.replace(/\s*\(.*\)/, '') }))} margin={{ top: 20, right: 0, left: 0, bottom: 0 }}>
            <XAxis dataKey="short" tick={{ ...axis, fontSize: 11 }} axisLine={false} tickLine={false} interval={0} />
            <Bar dataKey="amount" radius={[5, 5, 0, 0]} isAnimationActive={false}>
              {ar.map((a, i) => <Cell key={a.label} fill={['#22C55E', '#FBBF24', '#F97316', '#EF4444', '#991B1B'][i] ?? '#EF4444'} />)}
              <LabelList dataKey="amount" position="top" formatter={(v) => pesoShort(Number(v))} style={{ fontSize: 11, fontWeight: 700, fill: INK }} />
            </Bar>
          </BarChart>
        </div>
        <div style={{ background: '#fff', borderRadius: 16, padding: 12 }}>
          <div style={{ fontFamily: FONT, fontWeight: 800, fontSize: 14, color: NAVY }}>Deliveries by distance</div>
          <BarChart width={360} height={190} data={bands} margin={{ top: 20, right: 0, left: 0, bottom: 0 }}>
            <XAxis dataKey="label" tick={{ ...axis, fontSize: 12 }} axisLine={false} tickLine={false} />
            <Bar dataKey="revenue" fill="#0EA5E9" radius={[5, 5, 0, 0]} isAnimationActive={false}>
              <LabelList dataKey="count" position="top" formatter={(v) => `${v} trips`} style={{ fontSize: 11, fontWeight: 700, fill: INK }} />
            </Bar>
          </BarChart>
        </div>
        <div style={{ background: '#fff', borderRadius: 16, padding: 12 }}>
          <div style={{ fontFamily: FONT, fontWeight: 800, fontSize: 14, color: NAVY, marginBottom: 6 }}>Top delivery places</div>
          {places.map((pl, i) => (
            <div key={pl.place} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0', borderBottom: '1px solid #F1F5F9', fontSize: 13 }}>
              <span style={{ width: 22, height: 22, borderRadius: 11, background: PALETTE[i], color: '#fff', fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11 }}>{i + 1}</span>
              <span style={{ flex: 1, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{pl.place}</span>
              <span style={{ color: MUTED }}>{pl.count} trips</span>
              <span style={{ fontFamily: FONT, fontWeight: 800 }}>{pesoShort(pl.revenue)}</span>
            </div>
          ))}
          {!places.length && <div style={{ fontSize: 13, color: MUTED }}>No deliveries recorded.</div>}
        </div>
      </div>
    </Frame>
  )
}

function Inventory({ d, s, n, total }: SlideArgs) {
  const inv = d.b.inventory
  const buckets = inv.dead.buckets.map((b) => ({ label: `${b.days}+ days`, value: b.value, items: b.items }))
  const suppliers = [...inv.suppliers].sort((a, b) => b.total - a.total).slice(0, 5)
  return (
    <Frame n={n} total={total} year={d.year} kicker="Stock & suppliers" icon={<Package size={24} />} story={s.slides.inventory} cast="mario" pose="clipboard" mood="thinking">
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 14, marginBottom: 16 }}>
        <Tile icon={<Package size={16} />} label="Stock at cost" value={pesoShort(d.b.overview.cash.inventoryValue)} note={`turns ${d.b.overview.cash.turns.toFixed(1)}× a year`} />
        <Tile icon={<ShoppingCart size={16} />} label="Lost to empty shelves" value={pesoShort(inv.lostSales90)} note="last 90 days" color="#EF4444" />
        <Tile icon={<CalendarDays size={16} />} label="Slow stock (90+ days)" value={pesoShort(inv.dead.buckets[1]?.value ?? 0)} note={`${num(inv.dead.buckets[1]?.items ?? 0)} items`} color="#8B5CF6" />
      </div>
      <div style={{ display: 'flex', gap: 16 }}>
        <div style={{ background: '#fff', borderRadius: 16, padding: 12 }}>
          <div style={{ fontFamily: FONT, fontWeight: 800, fontSize: 14, color: NAVY }}>Stock not sold for…</div>
          <BarChart width={360} height={260} data={buckets} margin={{ top: 24, right: 0, left: 0, bottom: 0 }}>
            <XAxis dataKey="label" tick={axis} axisLine={false} tickLine={false} />
            <Bar dataKey="value" radius={[6, 6, 0, 0]} isAnimationActive={false}>
              {buckets.map((b, i) => <Cell key={b.label} fill={['#FBBF24', '#F97316', '#EF4444', '#991B1B'][i] ?? '#991B1B'} />)}
              <LabelList dataKey="value" position="top" formatter={(v) => pesoShort(Number(v))} style={{ fontSize: 12, fontWeight: 700, fill: INK }} />
            </Bar>
          </BarChart>
        </div>
        <div style={{ flex: 1, background: '#fff', borderRadius: 16, padding: 12 }}>
          <div style={{ fontFamily: FONT, fontWeight: 800, fontSize: 14, color: NAVY, marginBottom: 8 }}>Top suppliers this year</div>
          {suppliers.map((sp, i) => (
            <div key={sp.supplier} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 0', borderBottom: '1px solid #F1F5F9' }}>
              <span style={{ width: 26, height: 26, borderRadius: 13, background: PALETTE[i], color: '#fff', fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13 }}>{i + 1}</span>
              <span style={{ flex: 1, fontWeight: 700, fontSize: 14, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{sp.supplier}</span>
              <span style={{ fontSize: 13, color: MUTED }}>{sp.pos} POs</span>
              <span style={{ fontFamily: FONT, fontWeight: 800, fontSize: 14 }}>{pesoShort(sp.total)}</span>
            </div>
          ))}
        </div>
      </div>
    </Frame>
  )
}

function Cash({ d, x, s, n, total }: SlideArgs) {
  const c = x.cur
  const principal = d.loanPaid?.principal ?? 0
  const cashLeft = c.netProfit - principal
  const net = Math.max(0, c.netProfit)
  const steps = [
    { name: 'Sales', base: 0, val: c.revenue, fill: '#22C55E', label: pesoShort(c.revenue) },
    { name: 'Cost of goods', base: Math.max(0, c.revenue - c.cogs), val: c.cogs, fill: '#F97316', label: `−${pesoShort(c.cogs)}` },
    { name: 'Expenses', base: net, val: c.expenses, fill: '#EF4444', label: `−${pesoShort(c.expenses)}` },
    { name: 'Net profit', base: 0, val: net, fill: '#0EA5E9', label: pesoShort(c.netProfit) },
    ...(principal > 0 ? [
      { name: 'Loan principal', base: Math.max(0, cashLeft), val: net - Math.max(0, cashLeft), fill: '#8B5CF6', label: `−${pesoShort(principal)}` },
      { name: 'Cash left', base: 0, val: Math.max(0, cashLeft), fill: cashLeft >= 0 ? '#15803D' : '#B91C1C', label: pesoShort(cashLeft) },
    ] : []),
  ]
  const exp = d.expenses.slice(0, 6)
  const loans = d.b.debts.totals
  return (
    <Frame n={n} total={total} year={d.year} kicker="Where every peso went" icon={<Wallet size={24} />} story={s.slides.cash} cast="boss" pose="think" mood="thinking">
      <div style={{ display: 'flex', gap: 14 }}>
        <BarChart width={principal > 0 ? 480 : 430} height={360} data={steps} margin={{ top: 28, right: 0, left: 0, bottom: 0 }}>
          <XAxis dataKey="name" tick={{ ...axis, fontSize: 11, fill: INK, fontWeight: 700 }} axisLine={false} tickLine={false} interval={0} />
          <Bar dataKey="base" stackId="w" fill="#000" fillOpacity={0} isAnimationActive={false} />
          <Bar dataKey="val" stackId="w" radius={[6, 6, 0, 0]} isAnimationActive={false}>
            {steps.map((st) => <Cell key={st.name} fill={st.fill} />)}
            <LabelList dataKey="label" position="top" style={{ fontSize: 13, fontWeight: 800, fill: INK }} />
          </Bar>
        </BarChart>
        <div style={{ flex: 1, background: '#fff', borderRadius: 16, padding: 12 }}>
          <div style={{ fontFamily: FONT, fontWeight: 800, fontSize: 14, color: NAVY, marginBottom: 6 }}>Biggest expenses</div>
          {exp.map((e, i) => (
            <div key={e.category} style={{ marginBottom: 7 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, fontWeight: 700 }}><span>{e.category}</span><span>{pesoShort(e.total)}</span></div>
              <div style={{ height: 8, background: '#F1F5F9', borderRadius: 4 }}><div style={{ width: `${(e.total / (exp[0]?.total || 1)) * 100}%`, height: 8, background: PALETTE[(i + 3) % PALETTE.length], borderRadius: 4 }} /></div>
            </div>
          ))}
          {!exp.length && <div style={{ fontSize: 13, color: MUTED }}>No expenses recorded.</div>}
        </div>
      </div>
      {(loans.count > 0 || principal > 0) && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginTop: 14 }}>
          <Tile icon={<Wallet size={16} />} label="Cash really left" value={pesoShort(cashLeft)} note="net profit − loan principal" color={cashLeft >= 0 ? '#15803D' : '#B91C1C'} />
          <Tile icon={<Banknote size={16} />} label="Principal repaid" value={pesoShort(principal)} note={`interest ${pesoShort(d.loanPaid?.interest ?? 0)} is in expenses`} color="#8B5CF6" />
          {loans.count > 0
            ? <Tile icon={<CalendarDays size={16} />} label="Loans now" value={pesoShort(loans.balance)} note={`${loans.count} active · ${pesoShort(loans.monthlyNow)} a month`} color="#EC4899" />
            : <Tile icon={<CalendarDays size={16} />} label="Loans now" value="None" note="all paid off" color="#EC4899" />}
        </div>
      )}
    </Frame>
  )
}

function Forecast({ d, x, s, n, total }: SlideArgs) {
  const data = MONTHS.map((label, i) => {
    const f = x.forecast[i]
    return { label, actual: x.months[i]?.revenue ?? 0, forecast: f?.revenue ?? null, lo: f?.lo ?? null, hi: f?.hi ?? null }
  })
  return (
    <Frame n={n} total={total} year={d.year} kicker={`Looking ahead to ${d.year + 1}`} icon={<TrendingUp size={24} />} story={s.slides.forecast} cast="joy" pose="cheer" mood="excited">
      <ComposedChart width={800} height={480} data={data} margin={{ top: 20, right: 20, left: 10, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="#E2E8F0" />
        <XAxis dataKey="label" tick={axis} axisLine={false} tickLine={false} />
        <YAxis tickFormatter={(v) => pesoShort(Number(v))} tick={axis} axisLine={false} tickLine={false} width={70} />
        <Bar dataKey="actual" name={`${d.year} actual`} fill="#CBD5E1" radius={[6, 6, 0, 0]} isAnimationActive={false} />
        <Area dataKey="hi" stroke="none" fill="#FDE68A" fillOpacity={0.9} isAnimationActive={false} />
        <Area dataKey="lo" stroke="none" fill={CREAM} fillOpacity={1} isAnimationActive={false} />
        <Line dataKey="forecast" stroke="#D97706" strokeWidth={4} dot={{ r: 5, fill: '#D97706' }} isAnimationActive={false} />
      </ComposedChart>
      <div style={{ display: 'flex', gap: 20, marginLeft: 80, fontSize: 14, color: MUTED, fontWeight: 700 }}>
        <span><span style={{ display: 'inline-block', width: 14, height: 14, background: '#CBD5E1', borderRadius: 3, marginRight: 6, verticalAlign: -2 }} />{d.year} actual</span>
        <span><span style={{ display: 'inline-block', width: 20, height: 4, background: '#D97706', marginRight: 6, verticalAlign: 3 }} />{d.year + 1} forecast</span>
        <span><span style={{ display: 'inline-block', width: 14, height: 14, background: '#FDE68A', borderRadius: 3, marginRight: 6, verticalAlign: -2 }} />likely range</span>
        <span style={{ color: NAVY }}>Total ≈ {pesoShort(x.forecastTotal)}</span>
      </div>
    </Frame>
  )
}

function WinsLessons({ d, s, n, total }: SlideArgs) {
  return (
    <SlideShell>
      <div style={{ position: 'absolute', left: 48, top: 40, fontFamily: FONT, fontWeight: 900, fontSize: 38, color: NAVY }}>Our wins & lessons</div>
      <div style={{ position: 'absolute', left: 48, top: 110, width: 520 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontFamily: FONT, fontWeight: 900, fontSize: 22, color: '#15803D', marginBottom: 12 }}><Trophy /> Wins</div>
        {s.wins.slice(0, 5).map((w, i) => (
          <div key={i} style={{ display: 'flex', gap: 12, alignItems: 'flex-start', background: '#fff', borderRadius: 14, padding: '12px 14px', marginBottom: 10, boxShadow: '0 2px 8px rgba(15,23,42,.07)' }}>
            <span style={{ fontSize: 22 }}>🏆</span><span style={{ fontSize: 17, fontWeight: 700, lineHeight: 1.35 }}>{w}</span>
          </div>
        ))}
      </div>
      <div style={{ position: 'absolute', left: 600, top: 110, width: 420 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontFamily: FONT, fontWeight: 900, fontSize: 22, color: '#B45309', marginBottom: 12 }}><Lightbulb /> Lessons</div>
        {s.lessons.slice(0, 4).map((w, i) => (
          <div key={i} style={{ display: 'flex', gap: 12, alignItems: 'flex-start', background: '#fff', borderRadius: 14, padding: '12px 14px', marginBottom: 10, boxShadow: '0 2px 8px rgba(15,23,42,.07)' }}>
            <span style={{ fontSize: 22 }}>💡</span><span style={{ fontSize: 17, fontWeight: 700, lineHeight: 1.35 }}>{w}</span>
          </div>
        ))}
      </div>
      <div style={{ position: 'absolute', right: 30, bottom: 20 }}><Character cast="nena" pose="thumbs" size={140} /></div>
      <div style={{ position: 'absolute', left: 48, bottom: 34, fontFamily: FONT, fontWeight: 700, fontSize: 12, color: MUTED }}>SYD Construction Supplies · {d.year} Year in Review · {n}/{total}</div>
    </SlideShell>
  )
}

function Plan({ d, s, n, total }: SlideArgs) {
  const steps = s.plan.slice(0, 5)
  return (
    <SlideShell>
      <div style={{ position: 'absolute', left: 48, top: 40, fontFamily: FONT, fontWeight: 900, fontSize: 38, color: NAVY }}>Our game plan for {d.year + 1}</div>
      <svg width={SLIDE_W} height={SLIDE_H} style={{ position: 'absolute', inset: 0 }}>
        <path d="M90 560 C 300 560, 300 420, 500 420 S 760 300, 900 280 S 1100 200, 1180 150" stroke={NAVY} strokeWidth={26} fill="none" strokeLinecap="round" />
        <path d="M90 560 C 300 560, 300 420, 500 420 S 760 300, 900 280 S 1100 200, 1180 150" stroke={YEL} strokeWidth={4} strokeDasharray="22 18" fill="none" />
        <text x={1150} y={120} fontSize={48}>🏁</text>
      </svg>
      {steps.map((st, i) => {
        const pos = [[70, 390], [330, 250], [560, 130], [790, 320], [990, 470]][i]
        return (
          <div key={i} style={{ position: 'absolute', left: pos[0], top: pos[1], width: 240, background: '#fff', borderRadius: 16, padding: '12px 14px', boxShadow: '0 6px 18px rgba(15,23,42,.14)', borderTop: `6px solid ${PALETTE[i]}` }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ width: 30, height: 30, borderRadius: 15, background: PALETTE[i], color: '#fff', fontFamily: FONT, fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{i + 1}</span>
              <span style={{ fontFamily: FONT, fontWeight: 900, fontSize: 17, color: NAVY, lineHeight: 1.15 }}>{st.title}</span>
            </div>
            <div style={{ fontSize: 14, color: INK, marginTop: 6, lineHeight: 1.4 }}>{st.detail}</div>
          </div>
        )
      })}
      <div style={{ position: 'absolute', left: 40, bottom: 20 }}><Character cast="boss" pose="point" size={130} /></div>
      <div style={{ position: 'absolute', right: 48, bottom: 34, fontFamily: FONT, fontWeight: 700, fontSize: 12, color: MUTED }}>{n}/{total}</div>
    </SlideShell>
  )
}

function Closing({ d, s }: SlideArgs) {
  return (
    <SlideShell dark>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 130, textAlign: 'center' }}>
        <div style={{ fontFamily: FONT, fontWeight: 900, fontSize: 84, color: YEL }}>Salamat!</div>
        <div style={{ fontFamily: FONT, fontWeight: 800, fontSize: 30, color: '#fff', marginTop: 10, padding: '0 160px' }}>{s.closing}</div>
        <div style={{ fontSize: 18, color: '#94A3B8', marginTop: 14 }}>SYD Construction Supplies · Talakag, Bukidnon · {d.year} Year in Review</div>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 24, display: 'flex', justifyContent: 'center', alignItems: 'flex-end' }}>
        <Character cast="joy" pose="cheer" mood="excited" size={140} />
        <Character cast="mario" pose="wave" size={150} />
        <Character cast="boss" pose="cheer" mood="excited" size={170} />
        <Character cast="nena" pose="cheer" mood="excited" size={140} flip />
      </div>
    </SlideShell>
  )
}

interface SlideArgs { d: YearData; x: Derived; s: YearStory; n: number; total: number }

/** All slides in order, each as a rendered element. */
export function buildSlides(d: YearData): { key: string; title: string; el: ReactNode }[] {
  const x = deriveYear(d)
  const auto = autoStory(d, x)
  // AI story fills in; anything missing falls back to the data-written text.
  const ai = d.story
  const s: YearStory = ai ? {
    ...auto, ...ai,
    slides: Object.fromEntries((Object.keys(auto.slides) as StorySlideKey[]).map((k) => [k, { ...auto.slides[k], ...(ai.slides?.[k] ?? {}) }])) as YearStory['slides'],
    wins: ai.wins?.length ? ai.wins : auto.wins,
    lessons: ai.lessons?.length ? ai.lessons : auto.lessons,
    plan: ai.plan?.length ? ai.plan : auto.plan,
  } : auto
  const list: { key: string; title: string; render: (a: SlideArgs) => ReactNode }[] = [
    { key: 'cover', title: 'Cover', render: (a) => <Cover d={a.d} x={a.x} story={a.s} /> },
    { key: 'numbers', title: 'The year in numbers', render: (a) => <Numbers {...a} /> },
    { key: 'months', title: 'Month by month', render: (a) => <Months {...a} /> },
    { key: 'calendar', title: 'Every day of the year', render: (a) => <Calendar {...a} /> },
    { key: 'categories', title: 'Categories', render: (a) => <Categories {...a} /> },
    { key: 'products', title: 'Best sellers', render: (a) => <Products {...a} /> },
    { key: 'customers', title: 'Customers', render: (a) => <Customers {...a} /> },
    { key: 'winback', title: 'Customers to call back', render: (a) => <Winback {...a} /> },
    { key: 'channels', title: 'Payments, credit & delivery', render: (a) => <Channels {...a} /> },
    { key: 'inventory', title: 'Stock & suppliers', render: (a) => <Inventory {...a} /> },
    { key: 'cash', title: 'Where every peso went', render: (a) => <Cash {...a} /> },
    { key: 'forecast', title: 'Next year forecast', render: (a) => <Forecast {...a} /> },
    { key: 'wins', title: 'Wins & lessons', render: (a) => <WinsLessons {...a} /> },
    { key: 'plan', title: 'Game plan', render: (a) => <Plan {...a} /> },
    { key: 'closing', title: 'Salamat', render: (a) => <Closing {...a} /> },
  ]
  return list.map((l, i) => ({ key: l.key, title: l.title, el: l.render({ d, x, s, n: i + 1, total: list.length }) }))
}

export { monthLabel }
