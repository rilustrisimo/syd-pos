// Year in Review: the yearly slide report built from the Insights bundle.
// Investments are left out on purpose (owner's choice): profit and stock are
// the store's full figures, with no investor share, investor-funded stock or
// investor payouts shown anywhere, and the AI is told not to mention them.

import { BUSINESS_CONTEXT } from '@/lib/marketing/brand'
import { buildMarkdown } from './report'
import type { InsightsBundle } from './bundle'
import type { RawInsights } from './types'

/** Slides that carry an AI story (key → what the slide shows). */
export const STORY_SLIDES = {
  numbers: 'the year in numbers: sales, gross profit, net profit, margin, number of sales, average sale, customers',
  months: 'month-by-month sales and net profit: growth, best and weakest months, the trend',
  calendar: 'daily sales calendar heatmap, busiest days, weekday and payday patterns, busiest hours',
  categories: 'which categories bring the sales and the profit (margin per category)',
  products: 'top products by sales and by profit; star product',
  customers: 'customer segments, new customers per month, top customers and their share',
  winback: 'regular customers who slowed down or stopped (slipping / at risk) and their value',
  channels: 'payment methods, credit (utang) and unpaid balances, deliveries by distance and top places',
  inventory: 'stock on hand, slow / dead stock, sales lost to empty shelves, suppliers',
  cash: 'sales → cost of goods → expenses → net profit → loan principal repaid → cash really left; biggest expenses; loans',
  forecast: '2027 sales forecast by month with the expected range and seasonality',
} as const

export type StorySlideKey = keyof typeof STORY_SLIDES

export interface SlideStory {
  headline: string
  story: string
  takeaway: string
  /** What the slide's character says in a speech bubble */
  bubble: string
}

export interface YearStory {
  title: string
  subtitle: string
  slides: Record<StorySlideKey, SlideStory>
  wins: string[]
  lessons: string[]
  plan: { title: string; detail: string }[]
  closing: string
  lang?: 'english' | 'taglish'
  year?: number
}

const slideSchema = {
  type: 'OBJECT',
  properties: { headline: { type: 'STRING' }, story: { type: 'STRING' }, takeaway: { type: 'STRING' }, bubble: { type: 'STRING' } },
  required: ['headline', 'story', 'takeaway', 'bubble'],
}

export const YEAR_STORY_SCHEMA = {
  type: 'OBJECT',
  properties: {
    title: { type: 'STRING' },
    subtitle: { type: 'STRING' },
    slides: {
      type: 'OBJECT',
      properties: Object.fromEntries(Object.keys(STORY_SLIDES).map((k) => [k, slideSchema])),
      required: Object.keys(STORY_SLIDES),
    },
    wins: { type: 'ARRAY', items: { type: 'STRING' } },
    lessons: { type: 'ARRAY', items: { type: 'STRING' } },
    plan: { type: 'ARRAY', items: { type: 'OBJECT', properties: { title: { type: 'STRING' }, detail: { type: 'STRING' } }, required: ['title', 'detail'] } },
    closing: { type: 'STRING' },
  },
  required: ['title', 'subtitle', 'slides', 'wins', 'lessons', 'plan', 'closing'],
}

export function yearStorySystem(lang: 'english' | 'taglish') {
  return `You are the storyteller for a hardware store's year-end report deck.
${BUSINESS_CONTEXT}

You receive the store's Insights report for one calendar year. Write the words
for each slide so the owner and the team understand the year at a glance.

Style: ${lang === 'taglish' ? 'natural Taglish (simple Filipino + English), warm and clear; no Bisaya' : 'plain, warm English; short sentences'}.
Numbers: use ONLY numbers that appear in the report, rounded (₱1.2M, ₱245k, 28.6%).
Never invent figures, customers or products.
Per slide:
- headline: ≤ 8 words, the one thing to remember.
- story: 2–3 sentences explaining what the chart shows and why it matters.
- takeaway: one action or lesson (≤ 18 words).
- bubble: what a friendly store character says about it (≤ 14 words, fun, no numbers needed).
wins: 4–5 best results of the year. lessons: 3–4 things that went wrong or to watch.
plan: 5 concrete moves for next year (title ≤ 6 words, detail ≤ 25 words).
closing: one thankful, motivating line for the team.
Do NOT mention investors, investments, investor shares or investor-funded stock.
Do NOT mention quotations / quotes or quote conversion (not tracked properly this year).`
}

/** The report text for the AI, without any investment lines. */
export function yearStoryPrompt(b: InsightsBundle, year: number, loans?: { principal: number; interest: number }) {
  const report = buildMarkdown(b, { compact: true })
    .replace(/\s*Quotation → sale conversion:[^\n]*?quoted value\)\./g, '')
    .split('\n').filter((l) => !/invest|quot/i.test(l)).join('\n')
  const months = b.sales.months.filter((m) => m.month.startsWith(String(year)))
  const table = months.map((m) => `${m.month}: sales ₱${Math.round(m.revenue)}, gross profit ₱${Math.round(m.grossProfit)}, net ₱${Math.round(m.netProfit)}, ${m.sales} sales, ${m.newCustomers} new customers`).join('\n')
  const cash = loans && loans.principal > 0
    ? `\n\nLoans this year: principal repaid ₱${Math.round(loans.principal)} (interest ₱${Math.round(loans.interest)} is already inside expenses). Net profit ₱${Math.round(b.overview.current.netProfit)} minus principal = cash really left ₱${Math.round(b.overview.current.netProfit - loans.principal)}. The "cash" slide must explain this cash really left.`
    : ''
  return `Year: ${year} (${b.meta.from} to ${b.meta.to}).\n\nMonthly results:\n${table}${cash}\n\nInsights report:\n${report}`
}

/** Expense totals by category for the year (the bundle only has totals). */
export function expenseCategories(raw: RawInsights, from: string, to: string) {
  const by = new Map<string, number>()
  for (const e of raw.expensesAll) {
    if (e.ph_date < from || e.ph_date > to) continue
    by.set(e.category_name || 'Other', (by.get(e.category_name || 'Other') ?? 0) + Number(e.total_amount))
  }
  return [...by.entries()].map(([category, total]) => ({ category, total })).sort((a, b) => b.total - a.total)
}

/** Loan repayments made in the range, split into principal and interest. */
export function loanPaid(raw: RawInsights, from: string, to: string) {
  const rows = raw.debts.paid.filter((p) => p.ph_date >= from && p.ph_date <= to)
  return { principal: rows.reduce((a, p) => a + Number(p.principal), 0), interest: rows.reduce((a, p) => a + Number(p.interest), 0) }
}

/** Drops investment figures from the bundle sent to the Year in Review page. */
export function withoutInvestments(b: InsightsBundle): InsightsBundle {
  return {
    ...b,
    overview: { ...b.overview, cash: { ...b.overview.cash, investorValue: 0 } },
    inventory: { ...b.inventory, reorder: b.inventory.reorder.map((r) => ({ ...r, investorQty: 0 })) },
  }
}
