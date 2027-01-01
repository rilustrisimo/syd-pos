/**
 * GET  /api/insights/year?year=2026          → { bundle, expenses, story, storyAt }
 * POST /api/insights/year { year, lang }     → { story, storyAt }   (Gemini, free tier)
 *
 * Admin only. Data for the Year in Review slide report: the Insights bundle
 * for Jan 1 – Dec 31 (or to today for the current year), expenses by
 * category, and the cached AI story (insights_briefs kind 'yearly').
 * Investments are left out (see year-review.ts).
 */

import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getTodayPH } from '@/lib/utils/datetime'
import { requireAdmin } from '@/lib/insights/auth'
import { loadRawInsights } from '@/lib/insights/data'
import { buildBundle, slimForPage } from '@/lib/insights/bundle'
import { YEAR_STORY_SCHEMA, expenseCategories, loanPaid, withoutInvestments, yearStoryPrompt, yearStorySystem, type YearStory } from '@/lib/insights/year-review'
import { geminiJson, GeminiError } from '@/lib/marketing/gemini'

export const maxDuration = 60

function yearRange(yearParam: unknown, today: string) {
  const thisYear = Number(today.slice(0, 4))
  const y = Number(yearParam)
  const year = Number.isInteger(y) && y >= 2020 && y <= thisYear ? y : thisYear - 1
  const to = `${year}-12-31` < today ? `${year}-12-31` : today
  return { year, from: `${year}-01-01`, to }
}

async function latestStory(db: any, year: number) {
  const { data } = await db.from('insights_briefs').select('payload, created_at')
    .eq('kind', 'yearly').eq('period_start', `${year}-01-01`).order('created_at', { ascending: false }).limit(1)
  return data?.[0] ?? null
}

export async function GET(req: Request) {
  try {
    const supabase = await createClient()
    const auth = await requireAdmin(supabase as any)
    if (auth.error) return auth.error
    const today = getTodayPH()
    const { year, from, to } = yearRange(new URL(req.url).searchParams.get('year'), today)
    const raw = await loadRawInsights(supabase as any, { from, to, today, branchId: null })
    const bundle = withoutInvestments(buildBundle(raw))
    const cached = await latestStory(supabase, year).catch(() => null)
    return NextResponse.json({
      year, bundle: slimForPage(bundle), expenses: expenseCategories(raw, from, to), loanPaid: loanPaid(raw, from, to),
      story: cached?.payload ?? null, storyAt: cached?.created_at ?? null,
    })
  } catch (err: any) {
    console.error('[insights/year]', err)
    return NextResponse.json({ error: err?.message || 'Failed to build the year report' }, { status: 500 })
  }
}

export async function POST(req: Request) {
  try {
    const supabase = await createClient()
    const auth = await requireAdmin(supabase as any)
    if (auth.error) return auth.error
    const body = await req.json().catch(() => ({}))
    const lang: 'english' | 'taglish' = body.lang === 'taglish' ? 'taglish' : 'english'
    const today = getTodayPH()
    const { year, from, to } = yearRange(body.year, today)
    const raw = await loadRawInsights(supabase as any, { from, to, today, branchId: null })
    const bundle = withoutInvestments(buildBundle(raw))

    const story = await geminiJson<YearStory>({
      feature: 'insights-year-story',
      system: yearStorySystem(lang),
      prompt: yearStoryPrompt(bundle, year, loanPaid(raw, from, to)),
      schema: YEAR_STORY_SCHEMA,
      maxOutputTokens: 6000,
      temperature: 0.6,
    })
    const payload: YearStory = { ...story, lang, year }
    const { data, error } = await (supabase as any).from('insights_briefs')
      .insert({ kind: 'yearly', period_start: from, period_end: to, payload, created_by: auth.userId })
      .select('created_at').single()
    if (error) {
      // Still show the story; it just isn't saved until migration 00129 is run.
      console.warn('[insights/year] story not saved:', error.message)
      return NextResponse.json({ story: payload, storyAt: null, warning: /check/i.test(error.message) ? 'Run migration 00129_insights_yearly_story.sql to save the AI story.' : error.message })
    }
    return NextResponse.json({ story: payload, storyAt: data.created_at })
  } catch (err: any) {
    if (err instanceof GeminiError) return NextResponse.json({ error: err.message }, { status: 502 })
    console.error('[insights/year POST]', err)
    return NextResponse.json({ error: err?.message || 'AI story failed' }, { status: 500 })
  }
}
