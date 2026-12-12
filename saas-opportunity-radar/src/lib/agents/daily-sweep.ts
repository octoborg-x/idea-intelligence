import { db } from '@/db/client'
import { signals, opportunities, opportunitySignals, opportunityScores, incumbents, runLogs, appSettings } from '@/db/schema'
import { eq, and, inArray, desc, sql } from 'drizzle-orm'
import { callLLMWithRetry } from '@/lib/llm'
import { webSearch, searchReddit, searchHackerNews } from '@/lib/web-search'
import { searchGitHubRepos, searchGitHubIssues } from '@/lib/github'
import crypto from 'crypto'

export interface DailySweepResult {
  signalsFetched: number
  signalsNew: number
  opportunitiesNew: number
  opportunitiesUpdated: number
  errors: string[]
}

const REDDIT_QUERIES = [
  'SaaS alternative to',
  'looking for alternative to',
  'any good alternatives to',
  'better than',
  'hate paying for',
  'too expensive',
  'frustrated with',
  'missing feature',
  'workaround for',
  'switch from',
  'replacing',
  'migrating from',
]

const HN_QUERIES = [
  'Show HN:',
  'Ask HN: alternative',
  'Ask HN: replacing',
  'Ask HN: better than',
  'Ask HN: frustrating',
  'Ask HN: expensive',
]

const GITHUB_QUERIES = [
  'alternative to',
  'better than',
  'replacement for',
  'clone of',
  'open source alternative',
]

function hashContent(content: string): string {
  return crypto.createHash('sha256').update(content).digest('hex').slice(0, 32)
}

async function getEnabledSources(): Promise<{ reddit: boolean; hackernews: boolean; github: boolean }> {
  const settings = await db.select().from(appSettings).where(eq(appSettings.key, 'sources'))
  if (settings.length === 0 || !settings[0].value) {
    return { reddit: true, hackernews: true, github: true }
  }
  return settings[0].value as { reddit: boolean; hackernews: boolean; github: boolean }
}

async function getIncumbentSlugs(): Promise<string[]> {
  const incs = await db.select({ slug: incumbents.slug }).from(incumbents).where(eq(incumbents.isActive, true))
  return incs.map(i => i.slug)
}

async function storeSignal(source: string, sourceId: string, url: string, title: string | null, content: string | null, author: string | null, metadata: Record<string, unknown> | null): Promise<{ id: string; isNew: boolean }> {
  const contentHash = hashContent(`${source}:${sourceId}:${content || ''}`)
  
  // Check if already exists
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

function extractSignalsFromReddit(results: any[]): Array<{ sourceId: string; url: string; title: string; content: string; author: string }> {
  return results.map(r => ({
    sourceId: r.url.split('/comments/')[1]?.split('/')[0] || r.url,
    url: r.url,
    title: r.title,
    content: r.content || '',
    author: 'reddit',
  }))
}

function extractSignalsFromHN(results: any[]): Array<{ sourceId: string; url: string; title: string; content: string; author: string }> {
  return results.map(r => ({
    sourceId: r.url.split('/item/')[1]?.split('?')[0] || r.url,
    url: r.url,
    title: r.title,
    content: r.content || '',
    author: 'hackernews',
  }))
}

function extractSignalsFromGitHubRepos(results: any[]): Array<{ sourceId: string; url: string; title: string; content: string; author: string; metadata: Record<string, unknown> }> {
  return results.map(r => ({
    sourceId: `repo:${r.fullName}`,
    url: r.htmlUrl,
    title: r.name,
    content: r.description || '',
    author: 'github',
    metadata: {
      stars: r.stargazersCount,
      forks: r.forksCount,
      language: r.language,
      topics: r.topics,
    },
  }))
}

function extractSignalsFromGitHubIssues(results: any[]): Array<{ sourceId: string; url: string; title: string; content: string; author: string; metadata: Record<string, unknown> }> {
  return results.map(r => ({
    sourceId: `issue:${r.url.split('/issues/')[1]}`,
    url: r.htmlUrl,
    title: r.title,
    content: r.body || '',
    author: r.user.login,
    metadata: {
      labels: r.labels.map((l: any) => l.name),
      comments: r.comments,
      state: r.state,
    },
  }))
}

async function analyzeAndClusterSignals(newSignalIds: string[]): Promise<{ opportunitiesNew: number; opportunitiesUpdated: number }> {
  if (newSignalIds.length === 0) return { opportunitiesNew: 0, opportunitiesUpdated: 0 }

  // Get the new signals with their content
  const newSignals = await db.select().from(signals).where(inArray(signals.id, newSignalIds))
  
  // Get existing opportunities to check for clustering
  const existingOpportunities = await db.select().from(opportunities).where(eq(opportunities.status, 'new'))
  
  // Use LLM to analyze signals and identify opportunities
  const signalsText = newSignals.map(s => 
    `Signal ID: ${s.id}\nSource: ${s.source}\nTitle: ${s.title}\nContent: ${s.content}\nURL: ${s.url}`
  ).join('\n---\n')

  const opportunitiesText = existingOpportunities.map(o =>
    `Opportunity ID: ${o.id}\nTitle: ${o.title}\nProblem: ${o.problemSummary}\nCustomer: ${o.targetCustomer}\nFriction: ${o.frictionType}\nIncumbents: ${o.incumbentIds.join(', ')}`
  ).join('\n---\n')

  const prompt = `You are a SaaS opportunity analyst. Analyze the new signals and determine:
1. Which signals represent NEW opportunities (not covered by existing opportunities)
2. Which signals should be linked to EXISTING opportunities
3. For new opportunities, create a title, problem summary, target customer, friction type, and relevant incumbent slugs

NEW SIGNALS:
${signalsText}

EXISTING OPPORTUNITIES (only 'new' status):
${opportunitiesText || 'None'}

INCUMBENT SLUGS AVAILABLE: ${(await getIncumbentSlugs()).join(', ')}

Return JSON:
{
  "newOpportunities": [
    {
      "signalIds": ["signal-id-1", "signal-id-2"],
      "title": "Short descriptive title",
      "problemSummary": "What problem users are facing",
      "targetCustomer": "Who has this problem",
      "frictionType": "switching_cost|missing_feature|pricing|workflow|integration|other",
      "incumbentSlugs": ["slug1", "slug2"],
      "labels": ["label1", "label2"],
      "v1Score": 0.75
    }
  ],
  "linksToExisting": [
    { "signalId": "signal-id-3", "opportunityId": "opp-id-1", "relevanceScore": 0.8 }
  ]
}`

  try {
    const response = await callLLMWithRetry([
      { role: 'system', content: 'You are a SaaS opportunity analyst. Return only valid JSON.' },
      { role: 'user', content: prompt }
    ], { responseFormat: 'json_object', temperature: 0.2 })

    const analysis = JSON.parse(response.content)
    let opportunitiesNew = 0
    let opportunitiesUpdated = 0

    // Create new opportunities
    for (const newOpp of analysis.newOpportunities || []) {
      // Resolve incumbent slugs to IDs
      const incs = await db.select({ id: incumbents.id, slug: incumbents.slug })
        .from(incumbents)
        .where(inArray(incumbents.slug, newOpp.incumbentSlugs))
      
      const incumbentIds = incs.map(i => i.id)
      const slug = newOpp.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') + '-' + crypto.randomBytes(4).toString('hex')

      const inserted = await db.insert(opportunities).values({
        slug,
        title: newOpp.title,
        problemSummary: newOpp.problemSummary,
        targetCustomer: newOpp.targetCustomer,
        frictionType: newOpp.frictionType,
        incumbentIds,
        labels: newOpp.labels || [],
        v1Score: newOpp.v1Score || 0.5,
        signalCount: newOpp.signalIds.length,
      }).returning({ id: opportunities.id })

      const opportunityId = inserted[0].id

      // Link signals to opportunity
      for (const signalId of newOpp.signalIds) {
        await db.insert(opportunitySignals).values({
          opportunityId,
          signalId,
          relevanceScore: 0.8,
        }).onConflictDoNothing()
      }

      // Create initial score record
      await db.insert(opportunityScores).values({
        opportunityId,
        v1Score: newOpp.v1Score || 0.5,
        signalCountAtTime: newOpp.signalIds.length,
      })

      opportunitiesNew++
    }

    // Link signals to existing opportunities
    for (const link of analysis.linksToExisting || []) {
      await db.insert(opportunitySignals).values({
        opportunityId: link.opportunityId,
        signalId: link.signalId,
        relevanceScore: link.relevanceScore,
      }).onConflictDoNothing()

      // Update opportunity signal count and lastUpdatedAt
      await db.update(opportunities)
        .set({ 
          signalCount: sql`${opportunities.signalCount} + 1`,
          lastUpdatedAt: new Date(),
        })
        .where(eq(opportunities.id, link.opportunityId))

      opportunitiesUpdated++
    }

    return { opportunitiesNew, opportunitiesUpdated }
  } catch (error) {
    console.error('Error analyzing signals:', error)
    return { opportunitiesNew: 0, opportunitiesUpdated: 0 }
  }
}

export async function runDailySweep(): Promise<DailySweepResult> {
  const runLog = await db.insert(runLogs).values({
    agent: 'daily-sweep',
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

    // 1. Reddit via web search
    if (sources.reddit) {
      for (const query of REDDIT_QUERIES) {
        try {
          const results = await searchReddit(query)
          signalsFetched += results.length
          for (const r of extractSignalsFromReddit(results)) {
            const { id, isNew } = await storeSignal('reddit', r.sourceId, r.url, r.title, r.content, r.author, null)
            if (isNew) {
              signalsNew++
              newSignalIds.push(id)
            }
          }
        } catch (e) {
          errors.push(`Reddit query "${query}": ${e instanceof Error ? e.message : String(e)}`)
        }
      }
    }

    // 2. Hacker News via web search
    if (sources.hackernews) {
      for (const query of HN_QUERIES) {
        try {
          const results = await searchHackerNews(query)
          signalsFetched += results.length
          for (const r of extractSignalsFromHN(results)) {
            const { id, isNew } = await storeSignal('hackernews', r.sourceId, r.url, r.title, r.content, r.author, null)
            if (isNew) {
              signalsNew++
              newSignalIds.push(id)
            }
          }
        } catch (e) {
          errors.push(`HN query "${query}": ${e instanceof Error ? e.message : String(e)}`)
        }
      }
    }

    // 3. GitHub repos and issues
    if (sources.github) {
      for (const query of GITHUB_QUERIES) {
        try {
          const repos = await searchGitHubRepos(query, 10)
          signalsFetched += repos.length
          for (const r of extractSignalsFromGitHubRepos(repos)) {
            const { id, isNew } = await storeSignal('github', r.sourceId, r.url, r.title, r.content, r.author, r.metadata)
            if (isNew) {
              signalsNew++
              newSignalIds.push(id)
            }
          }
        } catch (e) {
          errors.push(`GitHub repos query "${query}": ${e instanceof Error ? e.message : String(e)}`)
        }

        try {
          const issues = await searchGitHubIssues(query, 10)
          signalsFetched += issues.length
          for (const r of extractSignalsFromGitHubIssues(issues)) {
            const { id, isNew } = await storeSignal('github', r.sourceId, r.url, r.title, r.content, r.author, r.metadata)
            if (isNew) {
              signalsNew++
              newSignalIds.push(id)
            }
          }
        } catch (e) {
          errors.push(`GitHub issues query "${query}": ${e instanceof Error ? e.message : String(e)}`)
        }
      }
    }

    // 4. Analyze and cluster new signals into opportunities
    const { opportunitiesNew, opportunitiesUpdated } = await analyzeAndClusterSignals(newSignalIds)

    // Update run log
    await db.update(runLogs)
      .set({
        status: 'completed',
        completedAt: new Date(),
        signalsFetched,
        signalsNew,
        opportunitiesNew,
        opportunitiesUpdated,
        error: errors.length > 0 ? errors.join('; ') : null,
      })
      .where(eq(runLogs.id, runLogId))

    return { signalsFetched, signalsNew, opportunitiesNew, opportunitiesUpdated, errors }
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

    return { signalsFetched, signalsNew, opportunitiesNew: 0, opportunitiesUpdated: 0, errors }
  }
}