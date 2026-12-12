import { db } from '@/db/client'
import { signals, opportunities, opportunityScores, opportunitySignals, incumbents, pricingSnapshots, runLogs, appSettings } from '@/db/schema'
import { eq, and, inArray, desc, sql, gte, lt } from 'drizzle-orm'
import { callLLMWithRetry } from '@/lib/llm'
import { webSearch } from '@/lib/web-search'
import crypto from 'crypto'

export interface WeeklyDeepResult {
  signalsFetched: number
  signalsNew: number
  opportunitiesUpdated: number
  pricingChangesDetected: number
  errors: string[]
}

const DEEP_REDDIT_QUERIES = [
  'SaaS pricing increased',
  'price hike',
  'grandfathered pricing',
  'plan changes',
  'feature removed',
  'downgraded plan',
  'migration path',
  'export data from',
  'vendor lock-in',
  'API changes breaking',
  'deprecated feature',
  'sunsetting',
]

const PRICING_CHECK_QUERIES = [
  'pricing',
  'pricing changes',
  'new pricing',
  'price update',
]

function hashContent(content: string): string {
  return crypto.createHash('sha256').update(content).digest('hex').slice(0, 32)
}

async function getEnabledSources(): Promise<{ reddit: boolean; hackernews: boolean; github: boolean; pricing: boolean }> {
  const settings = await db.select().from(appSettings).where(eq(appSettings.key, 'sources'))
  if (settings.length === 0 || !settings[0].value) {
    return { reddit: true, hackernews: true, github: true, pricing: true }
  }
  return settings[0].value as { reddit: boolean; hackernews: boolean; github: boolean; pricing: boolean }
}

async function getScoringThresholds(): Promise<Record<string, number>> {
  const settings = await db.select().from(appSettings).where(eq(appSettings.key, 'scoring'))
  if (settings.length === 0 || !settings[0].value) {
    return {
      signalVolumeWeight: 0.25,
      recencyWeight: 0.20,
      painIntensityWeight: 0.25,
      incumbentVulnerabilityWeight: 0.15,
      marketTimingWeight: 0.15,
      strongThreshold: 0.7,
      moderateThreshold: 0.4,
    }
  }
  return settings[0].value as Record<string, number>
}

async function storeSignal(source: string, sourceId: string, url: string, title: string | null, content: string | null, author: string | null, metadata: Record<string, unknown> | null): Promise<{ id: string; isNew: boolean }> {
  const contentHash = hashContent(`${source}:${sourceId}:${content || ''}`)
  
  const existing = await db.select({ id: signals.id }).from(signals).where(eq(signals.contentHash, contentHash)).limit(1)
  if (existing.length > 0) {
    return { id: existing[0].id, isNew: false }
  }

  const inserted = await db.insert(signals).values({
    source,
    sourceId,
    url,
    title,
    content,
    author,
    metadata,
    contentHash,
  }).returning({ id: signals.id })

  return { id: inserted[0].id, isNew: true }
}

async function fetchPricingSnapshots(): Promise<number> {
  const incs = await db.select().from(incumbents).where(eq(incumbents.isActive, true))
  let changesDetected = 0

  for (const incumbent of incs) {
    if (!incumbent.pricingUrl) continue

    try {
      const response = await fetch(incumbent.pricingUrl)
      if (!response.ok) continue

      const html = await response.text()
      const snapshot = { html, fetchedAt: new Date().toISOString(), url: incumbent.pricingUrl }
      const contentHash = hashContent(html)

      // Get last snapshot
      const lastSnapshot = await db.select()
        .from(pricingSnapshots)
        .where(eq(pricingSnapshots.incumbentId, incumbent.id))
        .orderBy(desc(pricingSnapshots.fetchedAt))
        .limit(1)

      const hasChanges = lastSnapshot.length > 0 && lastSnapshot[0].hasChanges === false
      let changeSummary = ''

      if (lastSnapshot.length > 0) {
        // Simple diff - in production you'd want a more sophisticated diff
        const lastSnap = lastSnapshot[0].snapshot as Record<string, unknown>
        const lastHash = hashContent(lastSnap.html as string || '')
        if (lastHash !== contentHash) {
          changeSummary = 'Pricing page content changed'
        }
      }

      await db.insert(pricingSnapshots).values({
        incumbentId: incumbent.id,
        snapshot,
        hasChanges: lastSnapshot.length > 0 && hashContent((lastSnapshot[0].snapshot as Record<string, unknown>).html as string || '') !== contentHash,
        changeSummary: changeSummary || null,
      })

      if (changeSummary) changesDetected++
    } catch (e) {
      console.error(`Failed to fetch pricing for ${incumbent.name}:`, e)
    }
  }

  return changesDetected
}

function calculateV2Score(opportunity: any, signals: any[], thresholds: Record<string, number>): { score: number; breakdown: Record<string, number> } {
  const now = Date.now()
  const signalCount = signals.length
  
  // Signal volume (normalized, cap at 50 signals)
  const volumeScore = Math.min(signalCount / 50, 1)
  
  // Recency - average age of signals in days
  const avgAgeDays = signals.reduce((sum, s) => sum + (now - new Date(s.fetchedAt).getTime()), 0) / (signalCount * 86400000)
  const recencyScore = Math.max(0, 1 - avgAgeDays / 90) // Decay over 90 days
  
  // Pain intensity - from signal content analysis (simplified)
  const painKeywords = ['hate', 'frustrat', 'expensive', 'terrible', 'awful', 'broken', 'unusable', 'nightmare', 'rip off', 'scam']
  const painSignals = signals.filter(s => 
    painKeywords.some(k => (s.content || '').toLowerCase().includes(k) || (s.title || '').toLowerCase().includes(k))
  ).length
  const painScore = Math.min(painSignals / Math.max(signalCount, 1) * 2, 1)
  
  // Incumbent vulnerability - based on pricing changes, negative sentiment
  const incumbentVulnScore = 0.5 // Placeholder - would analyze pricing changes, sentiment
  
  // Market timing - based on trend (simplified)
  const marketTimingScore = 0.5 // Placeholder

  const score = 
    volumeScore * thresholds.signalVolumeWeight +
    recencyScore * thresholds.recencyWeight +
    painScore * thresholds.painIntensityWeight +
    incumbentVulnScore * thresholds.incumbentVulnerabilityWeight +
    marketTimingScore * thresholds.marketTimingWeight

  return {
    score: Math.min(Math.max(score, 0), 1),
    breakdown: {
      volume: volumeScore,
      recency: recencyScore,
      pain: painScore,
      incumbentVulnerability: incumbentVulnScore,
      marketTiming: marketTimingScore,
    }
  }
}

async function updateOpportunityScores(): Promise<number> {
  const thresholds = await getScoringThresholds()
  const opps = await db.select().from(opportunities).where(eq(opportunities.status, 'new'))
  let updated = 0

  for (const opp of opps) {
    const linkedSignals = await db.select({ signal: signals })
      .from(opportunitySignals)
      .innerJoin(signals, eq(opportunitySignals.signalId, signals.id))
      .where(eq(opportunitySignals.opportunityId, opp.id))

    const signalData = linkedSignals.map(l => l.signal)
    const { score, breakdown } = calculateV2Score(opp, signalData, thresholds)

    // Update opportunity
    await db.update(opportunities)
      .set({ latestV2Score: score, lastUpdatedAt: new Date() })
      .where(eq(opportunities.id, opp.id))

    // Store score history
    await db.insert(opportunityScores).values({
      opportunityId: opp.id,
      v1Score: opp.v1Score,
      v2Score: score,
      scoreBreakdown: breakdown,
      signalCountAtTime: signalData.length,
    })

    updated++
  }

  return updated
}

export async function runWeeklyDeepSweep(): Promise<WeeklyDeepResult> {
  const runLog = await db.insert(runLogs).values({
    agent: 'weekly-deep',
    status: 'running',
    startedAt: new Date(),
  }).returning({ id: runLogs.id })

  const runLogId = runLog[0].id
  const errors: string[] = []
  let signalsFetched = 0
  let signalsNew = 0
  let newSignalIds: string[] = []

  try {
    const sources = await getEnabledSources()

    // 1. Deep Reddit search for pricing/pain signals
    if (sources.reddit) {
      for (const query of DEEP_REDDIT_QUERIES) {
        try {
          const results = await webSearch(`${query} site:reddit.com`)
          signalsFetched += results.length
          for (const r of results) {
            const sourceId = r.url.split('/comments/')[1]?.split('/')[0] || r.url
            const { id, isNew } = await storeSignal('reddit', sourceId, r.url, r.title, r.content, 'reddit', { publishedAt: r.publishedAt })
            if (isNew) {
              signalsNew++
              newSignalIds.push(id)
            }
          }
        } catch (e) {
          errors.push(`Deep Reddit query "${query}": ${e instanceof Error ? e.message : String(e)}`)
        }
      }
    }

    // 2. Check pricing pages for changes
    let pricingChanges = 0
    if (sources.pricing) {
      try {
        pricingChanges = await fetchPricingSnapshots()
      } catch (e) {
        errors.push(`Pricing check: ${e instanceof Error ? e.message : String(e)}`)
      }
    }

    // 3. Re-analyze all opportunities with updated signals and V2 scoring
    const opportunitiesUpdated = await updateOpportunityScores()

    // Update run log
    await db.update(runLogs)
      .set({
        status: 'completed',
        completedAt: new Date(),
        signalsFetched,
        signalsNew,
        opportunitiesUpdated,
        error: errors.length > 0 ? errors.join('; ') : null,
        metadata: { pricingChangesDetected: pricingChanges },
      })
      .where(eq(runLogs.id, runLogId))

    return { signalsFetched, signalsNew, opportunitiesUpdated, pricingChangesDetected: pricingChanges, errors }
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error)
    errors.push(errorMsg)
    
    await db.update(runLogs)
      .set({
        status: 'failed',
        completedAt: new Date(),
        signalsFetched,
        signalsNew,
        error: errors.join('; '),
      })
      .where(eq(runLogs.id, runLogId))

    return { signalsFetched, signalsNew, opportunitiesUpdated: 0, pricingChangesDetected: 0, errors }
  }
}