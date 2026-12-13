import { db } from '@/db/client'
import { signals, opportunities, opportunitySignals, opportunityScores, incumbents, runLogs, appSettings } from '@/db/schema'
import { eq, and, inArray, desc, sql } from 'drizzle-orm'
import { callLLMWithRetry } from '@/lib/llm'
import { webSearch, searchReddit, searchHackerNews } from '@/lib/web-search'
import { searchGitHubRepos, searchGitHubIssues } from '@/lib/github'
import crypto from 'crypto'

// Progress tracking types
interface StepDetail {
  step: string
  status: 'pending' | 'running' | 'completed' | 'failed' | 'skipped'
  details: string
  startedAt: string | null
  completedAt: string | null
}

async function updateRunProgress(runLogId: string, currentStep: string, totalSteps: number, completedSteps: number, stepDetails: StepDetail[], stopRequested: boolean = false) {
  await db.update(runLogs)
    .set({
      currentStep,
      totalSteps,
      completedSteps,
      stepDetails,
      stopRequested,
    })
    .where(eq(runLogs.id, runLogId))
}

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

async function getEnabledSources(): Promise<{ 
  reddit: boolean; 
  hackernews: boolean; 
  github: boolean; 
  r2: boolean;
  twitter: boolean;
  producthunt: boolean;
  indiehackers: boolean;
  devto: boolean;
  linkedin: boolean;
}> {
  const settings = await db.select().from(appSettings).where(eq(appSettings.key, 'sources'))
  if (settings.length === 0 || !settings[0].value) {
    return { 
      reddit: true, 
      hackernews: true, 
      github: true,
      r2: true,
      twitter: false,
      producthunt: false,
      indiehackers: false,
      devto: false,
      linkedin: false,
    }
  }
  return settings[0].value as { 
    reddit: boolean; 
    hackernews: boolean; 
    github: boolean;
    r2: boolean;
    twitter: boolean;
    producthunt: boolean;
    indiehackers: boolean;
    devto: boolean;
    linkedin: boolean;
  }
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

// New source extractors
function extractSignalsFromTwitter(results: any[]): Array<{ sourceId: string; url: string; title: string; content: string; author: string; metadata: Record<string, unknown> }> {
  return results.map(r => ({
    sourceId: `tweet:${r.id}`,
    url: `https://twitter.com/${r.author_id}/status/${r.id}`,
    title: r.text.slice(0, 100),
    content: r.text,
    author: r.author_id,
    metadata: {
      likeCount: r.public_metrics?.like_count,
      retweetCount: r.public_metrics?.retweet_count,
      replyCount: r.public_metrics?.reply_count,
      hashtags: r.entities?.hashtags?.map((h: any) => h.tag) || [],
    },
  }))
}

function extractSignalsFromProductHunt(results: any[]): Array<{ sourceId: string; url: string; title: string; content: string; author: string; metadata: Record<string, unknown> }> {
  return results.map(r => ({
    sourceId: `ph:${r.id}`,
    url: r.url,
    title: r.name,
    content: r.tagline + ' ' + (r.description || ''),
    author: r.maker?.name || 'producthunt',
    metadata: {
      votes: r.votesCount,
      topics: r.topics?.map((t: any) => t.name) || [],
      website: r.website,
    },
  }))
}

function extractSignalsFromIndieHackers(results: any[]): Array<{ sourceId: string; url: string; title: string; content: string; author: string; metadata: Record<string, unknown> }> {
  return results.map(r => ({
    sourceId: `ih:${r.id || r.url}`,
    url: r.url,
    title: r.title,
    content: r.content || '',
    author: r.author || 'indiehackers',
    metadata: {
      upvotes: r.upvotes,
      comments: r.commentsCount,
      tags: r.tags || [],
    },
  }))
}

function extractSignalsFromDevTo(results: any[]): Array<{ sourceId: string; url: string; title: string; content: string; author: string; metadata: Record<string, unknown> }> {
  return results.map(r => ({
    sourceId: `devto:${r.id}`,
    url: r.url,
    title: r.title,
    content: r.body_markdown || r.description || '',
    author: r.user?.username || 'devto',
    metadata: {
      reactions: r.positive_reactions_count,
      comments: r.comments_count,
      tags: r.tags || [],
      publishedAt: r.published_at,
    },
  }))
}

function extractSignalsFromLinkedIn(results: any[]): Array<{ sourceId: string; url: string; title: string; content: string; author: string; metadata: Record<string, unknown> }> {
  return results.map(r => ({
    sourceId: `li:${r.id}`,
    url: r.url,
    title: r.text?.slice(0, 100) || 'LinkedIn Post',
    content: r.text || '',
    author: r.author?.name || 'linkedin',
    metadata: {
      likes: r.likesCount,
      comments: r.commentsCount,
      shares: r.sharesCount,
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

  // Build steps dynamically based on enabled sources
  const sources = await getEnabledSources()
  const stepList: StepDetail[] = []
  let stepIndex = 0

  // Reddit steps (web search)
  if (sources.reddit) {
    for (const query of REDDIT_QUERIES) {
      stepList.push({ step: `Reddit: "${query}"`, status: 'pending', details: '', startedAt: null, completedAt: null })
    }
  }
  // R2 (Reddit API) steps
  if (sources.r2) {
    stepList.push({ step: 'R2: Fetch Subreddit Posts', status: 'pending', details: '', startedAt: null, completedAt: null })
    stepList.push({ step: 'R2: Fetch Comments', status: 'pending', details: '', startedAt: null, completedAt: null })
  }
  // HN steps
  if (sources.hackernews) {
    for (const query of HN_QUERIES) {
      stepList.push({ step: `Hacker News: "${query}"`, status: 'pending', details: '', startedAt: null, completedAt: null })
    }
  }
  // GitHub steps
  if (sources.github) {
    for (const query of GITHUB_QUERIES) {
      stepList.push({ step: `GitHub Repos: "${query}"`, status: 'pending', details: '', startedAt: null, completedAt: null })
      stepList.push({ step: `GitHub Issues: "${query}"`, status: 'pending', details: '', startedAt: null, completedAt: null })
    }
  }
  // Twitter steps
  if (sources.twitter) {
    stepList.push({ step: 'Twitter: Search SaaS Complaints', status: 'pending', details: '', startedAt: null, completedAt: null })
    stepList.push({ step: 'Twitter: Search Alternatives', status: 'pending', details: '', startedAt: null, completedAt: null })
  }
  // Product Hunt steps
  if (sources.producthunt) {
    stepList.push({ step: 'Product Hunt: New Launches', status: 'pending', details: '', startedAt: null, completedAt: null })
    stepList.push({ step: 'Product Hunt: Discussions', status: 'pending', details: '', startedAt: null, completedAt: null })
  }
  // Indie Hackers steps
  if (sources.indiehackers) {
    stepList.push({ step: 'Indie Hackers: Revenue Reports', status: 'pending', details: '', startedAt: null, completedAt: null })
    stepList.push({ step: 'Indie Hackers: Pain Points', status: 'pending', details: '', startedAt: null, completedAt: null })
  }
  // DEV.to steps
  if (sources.devto) {
    stepList.push({ step: 'DEV.to: Migration Articles', status: 'pending', details: '', startedAt: null, completedAt: null })
    stepList.push({ step: 'DEV.to: Frustration Posts', status: 'pending', details: '', startedAt: null, completedAt: null })
  }
  // LinkedIn steps
  if (sources.linkedin) {
    stepList.push({ step: 'LinkedIn: B2B Switching Stories', status: 'pending', details: '', startedAt: null, completedAt: null })
  }
  // Analysis step
  stepList.push({ step: 'Analyze & Cluster Signals', status: 'pending', details: '', startedAt: null, completedAt: null })

  const totalSteps = stepList.length
  let completedSteps = 0

  // Helper to check stop request
  async function checkStop(): Promise<boolean> {
    const run = await db.select({ stopRequested: runLogs.stopRequested }).from(runLogs).where(eq(runLogs.id, runLogId)).limit(1)
    return run[0]?.stopRequested === true
  }

  try {
    // 1. Reddit via web search
    if (sources.reddit) {
      for (const query of REDDIT_QUERIES) {
        if (await checkStop()) throw new Error('Stop requested by user')
        
        stepList[stepIndex].status = 'running'
        stepList[stepIndex].startedAt = new Date().toISOString()
        await updateRunProgress(runLogId, stepList[stepIndex].step, totalSteps, completedSteps, stepList)
        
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
          stepList[stepIndex].details = `Found ${results.length} results, ${signalsNew} new signals`
          stepList[stepIndex].status = 'completed'
        } catch (e) {
          stepList[stepIndex].status = 'failed'
          stepList[stepIndex].details = e instanceof Error ? e.message : String(e)
          errors.push(`Reddit query "${query}": ${e instanceof Error ? e.message : String(e)}`)
        }
        stepList[stepIndex].completedAt = new Date().toISOString()
        completedSteps++
        await updateRunProgress(runLogId, stepList[stepIndex].step, totalSteps, completedSteps, stepList)
        stepIndex++
      }
    }

    // 2. Hacker News via web search
    if (sources.hackernews) {
      for (const query of HN_QUERIES) {
        if (await checkStop()) throw new Error('Stop requested by user')
        
        stepList[stepIndex].status = 'running'
        stepList[stepIndex].startedAt = new Date().toISOString()
        await updateRunProgress(runLogId, stepList[stepIndex].step, totalSteps, completedSteps, stepList)
        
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
          stepList[stepIndex].details = `Found ${results.length} results, ${signalsNew} new signals`
          stepList[stepIndex].status = 'completed'
        } catch (e) {
          stepList[stepIndex].status = 'failed'
          stepList[stepIndex].details = e instanceof Error ? e.message : String(e)
          errors.push(`HN query "${query}": ${e instanceof Error ? e.message : String(e)}`)
        }
        stepList[stepIndex].completedAt = new Date().toISOString()
        completedSteps++
        await updateRunProgress(runLogId, stepList[stepIndex].step, totalSteps, completedSteps, stepList)
        stepIndex++
      }
    }

    // 3. GitHub repos and issues
    if (sources.github) {
      for (const query of GITHUB_QUERIES) {
        // GitHub Repos
        if (await checkStop()) throw new Error('Stop requested by user')
        
        stepList[stepIndex].status = 'running'
        stepList[stepIndex].startedAt = new Date().toISOString()
        await updateRunProgress(runLogId, stepList[stepIndex].step, totalSteps, completedSteps, stepList)
        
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
          stepList[stepIndex].details = `Found ${repos.length} repos, ${signalsNew} new signals`
          stepList[stepIndex].status = 'completed'
        } catch (e) {
          stepList[stepIndex].status = 'failed'
          stepList[stepIndex].details = e instanceof Error ? e.message : String(e)
          errors.push(`GitHub repos query "${query}": ${e instanceof Error ? e.message : String(e)}`)
        }
        stepList[stepIndex].completedAt = new Date().toISOString()
        completedSteps++
        await updateRunProgress(runLogId, stepList[stepIndex].step, totalSteps, completedSteps, stepList)
        stepIndex++

        // GitHub Issues
        if (await checkStop()) throw new Error('Stop requested by user')
        
        stepList[stepIndex].status = 'running'
        stepList[stepIndex].startedAt = new Date().toISOString()
        await updateRunProgress(runLogId, stepList[stepIndex].step, totalSteps, completedSteps, stepList)
        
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
          stepList[stepIndex].details = `Found ${issues.length} issues, ${signalsNew} new signals`
          stepList[stepIndex].status = 'completed'
        } catch (e) {
          stepList[stepIndex].status = 'failed'
          stepList[stepIndex].details = e instanceof Error ? e.message : String(e)
          errors.push(`GitHub issues query "${query}": ${e instanceof Error ? e.message : String(e)}`)
        }
        stepList[stepIndex].completedAt = new Date().toISOString()
        completedSteps++
        await updateRunProgress(runLogId, stepList[stepIndex].step, totalSteps, completedSteps, stepList)
        stepIndex++
      }
    }

    // R2 (Reddit API) - placeholder for future implementation
    if (sources.r2) {
      // R2: Fetch Subreddit Posts
      if (await checkStop()) throw new Error('Stop requested by user')
      
      stepList[stepIndex].status = 'running'
      stepList[stepIndex].startedAt = new Date().toISOString()
      await updateRunProgress(runLogId, stepList[stepIndex].step, totalSteps, completedSteps, stepList)
      
      try {
        // TODO: Implement R2 Reddit API calls
        // const results = await searchR2Subreddits(['SaaS', 'startups', 'entrepreneur'])
        // for (const r of extractSignalsFromR2(results)) { ... }
        stepList[stepIndex].details = 'R2 Reddit API not yet implemented'
        stepList[stepIndex].status = 'skipped'
      } catch (e) {
        stepList[stepIndex].status = 'failed'
        stepList[stepIndex].details = e instanceof Error ? e.message : String(e)
        errors.push(`R2: ${e instanceof Error ? e.message : String(e)}`)
      }
      stepList[stepIndex].completedAt = new Date().toISOString()
      completedSteps++
      await updateRunProgress(runLogId, stepList[stepIndex].step, totalSteps, completedSteps, stepList)
      stepIndex++

      // R2: Fetch Comments
      if (await checkStop()) throw new Error('Stop requested by user')
      
      stepList[stepIndex].status = 'running'
      stepList[stepIndex].startedAt = new Date().toISOString()
      await updateRunProgress(runLogId, stepList[stepIndex].step, totalSteps, completedSteps, stepList)
      
      try {
        // TODO: Implement R2 Reddit API comment fetching
        stepList[stepIndex].details = 'R2 Reddit API not yet implemented'
        stepList[stepIndex].status = 'skipped'
      } catch (e) {
        stepList[stepIndex].status = 'failed'
        stepList[stepIndex].details = e instanceof Error ? e.message : String(e)
        errors.push(`R2 Comments: ${e instanceof Error ? e.message : String(e)}`)
      }
      stepList[stepIndex].completedAt = new Date().toISOString()
      completedSteps++
      await updateRunProgress(runLogId, stepList[stepIndex].step, totalSteps, completedSteps, stepList)
      stepIndex++
    }

    // Twitter - placeholder
    if (sources.twitter) {
      // Twitter: Search SaaS Complaints
      if (await checkStop()) throw new Error('Stop requested by user')
      
      stepList[stepIndex].status = 'running'
      stepList[stepIndex].startedAt = new Date().toISOString()
      await updateRunProgress(runLogId, stepList[stepIndex].step, totalSteps, completedSteps, stepList)
      
      try {
        // TODO: Implement Twitter API v2 search
        // const results = await searchTwitter('SaaS alternative OR "hate paying for" OR "too expensive"')
        // for (const r of extractSignalsFromTwitter(results)) { ... }
        stepList[stepIndex].details = 'Twitter API not yet configured'
        stepList[stepIndex].status = 'skipped'
      } catch (e) {
        stepList[stepIndex].status = 'failed'
        stepList[stepIndex].details = e instanceof Error ? e.message : String(e)
        errors.push(`Twitter: ${e instanceof Error ? e.message : String(e)}`)
      }
      stepList[stepIndex].completedAt = new Date().toISOString()
      completedSteps++
      await updateRunProgress(runLogId, stepList[stepIndex].step, totalSteps, completedSteps, stepList)
      stepIndex++

      // Twitter: Search Alternatives
      if (await checkStop()) throw new Error('Stop requested by user')
      
      stepList[stepIndex].status = 'running'
      stepList[stepIndex].startedAt = new Date().toISOString()
      await updateRunProgress(runLogId, stepList[stepIndex].step, totalSteps, completedSteps, stepList)
      
      try {
        stepList[stepIndex].details = 'Twitter API not yet configured'
        stepList[stepIndex].status = 'skipped'
      } catch (e) {
        stepList[stepIndex].status = 'failed'
        stepList[stepIndex].details = e instanceof Error ? e.message : String(e)
        errors.push(`Twitter: ${e instanceof Error ? e.message : String(e)}`)
      }
      stepList[stepIndex].completedAt = new Date().toISOString()
      completedSteps++
      await updateRunProgress(runLogId, stepList[stepIndex].step, totalSteps, completedSteps, stepList)
      stepIndex++
    }

    // Product Hunt - placeholder
    if (sources.producthunt) {
      // Product Hunt: New Launches
      if (await checkStop()) throw new Error('Stop requested by user')
      
      stepList[stepIndex].status = 'running'
      stepList[stepIndex].startedAt = new Date().toISOString()
      await updateRunProgress(runLogId, stepList[stepIndex].step, totalSteps, completedSteps, stepList)
      
      try {
        // TODO: Implement Product Hunt API
        stepList[stepIndex].details = 'Product Hunt API not yet configured'
        stepList[stepIndex].status = 'skipped'
      } catch (e) {
        stepList[stepIndex].status = 'failed'
        stepList[stepIndex].details = e instanceof Error ? e.message : String(e)
        errors.push(`Product Hunt: ${e instanceof Error ? e.message : String(e)}`)
      }
      stepList[stepIndex].completedAt = new Date().toISOString()
      completedSteps++
      await updateRunProgress(runLogId, stepList[stepIndex].step, totalSteps, completedSteps, stepList)
      stepIndex++

      // Product Hunt: Discussions
      if (await checkStop()) throw new Error('Stop requested by user')
      
      stepList[stepIndex].status = 'running'
      stepList[stepIndex].startedAt = new Date().toISOString()
      await updateRunProgress(runLogId, stepList[stepIndex].step, totalSteps, completedSteps, stepList)
      
      try {
        stepList[stepIndex].details = 'Product Hunt API not yet configured'
        stepList[stepIndex].status = 'skipped'
      } catch (e) {
        stepList[stepIndex].status = 'failed'
        stepList[stepIndex].details = e instanceof Error ? e.message : String(e)
        errors.push(`Product Hunt: ${e instanceof Error ? e.message : String(e)}`)
      }
      stepList[stepIndex].completedAt = new Date().toISOString()
      completedSteps++
      await updateRunProgress(runLogId, stepList[stepIndex].step, totalSteps, completedSteps, stepList)
      stepIndex++
    }

    // Indie Hackers - placeholder
    if (sources.indiehackers) {
      // Indie Hackers: Revenue Reports
      if (await checkStop()) throw new Error('Stop requested by user')
      
      stepList[stepIndex].status = 'running'
      stepList[stepIndex].startedAt = new Date().toISOString()
      await updateRunProgress(runLogId, stepList[stepIndex].step, totalSteps, completedSteps, stepList)
      
      try {
        // TODO: Implement Indie Hackers scraping/API
        stepList[stepIndex].details = 'Indie Hackers API not yet configured'
        stepList[stepIndex].status = 'skipped'
      } catch (e) {
        stepList[stepIndex].status = 'failed'
        stepList[stepIndex].details = e instanceof Error ? e.message : String(e)
        errors.push(`Indie Hackers: ${e instanceof Error ? e.message : String(e)}`)
      }
      stepList[stepIndex].completedAt = new Date().toISOString()
      completedSteps++
      await updateRunProgress(runLogId, stepList[stepIndex].step, totalSteps, completedSteps, stepList)
      stepIndex++

      // Indie Hackers: Pain Points
      if (await checkStop()) throw new Error('Stop requested by user')
      
      stepList[stepIndex].status = 'running'
      stepList[stepIndex].startedAt = new Date().toISOString()
      await updateRunProgress(runLogId, stepList[stepIndex].step, totalSteps, completedSteps, stepList)
      
      try {
        stepList[stepIndex].details = 'Indie Hackers API not yet configured'
        stepList[stepIndex].status = 'skipped'
      } catch (e) {
        stepList[stepIndex].status = 'failed'
        stepList[stepIndex].details = e instanceof Error ? e.message : String(e)
        errors.push(`Indie Hackers: ${e instanceof Error ? e.message : String(e)}`)
      }
      stepList[stepIndex].completedAt = new Date().toISOString()
      completedSteps++
      await updateRunProgress(runLogId, stepList[stepIndex].step, totalSteps, completedSteps, stepList)
      stepIndex++
    }

    // DEV.to - placeholder
    if (sources.devto) {
      // DEV.to: Migration Articles
      if (await checkStop()) throw new Error('Stop requested by user')
      
      stepList[stepIndex].status = 'running'
      stepList[stepIndex].startedAt = new Date().toISOString()
      await updateRunProgress(runLogId, stepList[stepIndex].step, totalSteps, completedSteps, stepList)
      
      try {
        // TODO: Implement DEV.to API
        stepList[stepIndex].details = 'DEV.to API not yet configured'
        stepList[stepIndex].status = 'skipped'
      } catch (e) {
        stepList[stepIndex].status = 'failed'
        stepList[stepIndex].details = e instanceof Error ? e.message : String(e)
        errors.push(`DEV.to: ${e instanceof Error ? e.message : String(e)}`)
      }
      stepList[stepIndex].completedAt = new Date().toISOString()
      completedSteps++
      await updateRunProgress(runLogId, stepList[stepIndex].step, totalSteps, completedSteps, stepList)
      stepIndex++

      // DEV.to: Frustration Posts
      if (await checkStop()) throw new Error('Stop requested by user')
      
      stepList[stepIndex].status = 'running'
      stepList[stepIndex].startedAt = new Date().toISOString()
      await updateRunProgress(runLogId, stepList[stepIndex].step, totalSteps, completedSteps, stepList)
      
      try {
        stepList[stepIndex].details = 'DEV.to API not yet configured'
        stepList[stepIndex].status = 'skipped'
      } catch (e) {
        stepList[stepIndex].status = 'failed'
        stepList[stepIndex].details = e instanceof Error ? e.message : String(e)
        errors.push(`DEV.to: ${e instanceof Error ? e.message : String(e)}`)
      }
      stepList[stepIndex].completedAt = new Date().toISOString()
      completedSteps++
      await updateRunProgress(runLogId, stepList[stepIndex].step, totalSteps, completedSteps, stepList)
      stepIndex++
    }

    // LinkedIn - placeholder
    if (sources.linkedin) {
      // LinkedIn: B2B Switching Stories
      if (await checkStop()) throw new Error('Stop requested by user')
      
      stepList[stepIndex].status = 'running'
      stepList[stepIndex].startedAt = new Date().toISOString()
      await updateRunProgress(runLogId, stepList[stepIndex].step, totalSteps, completedSteps, stepList)
      
      try {
        // TODO: Implement LinkedIn API
        stepList[stepIndex].details = 'LinkedIn API not yet configured'
        stepList[stepIndex].status = 'skipped'
      } catch (e) {
        stepList[stepIndex].status = 'failed'
        stepList[stepIndex].details = e instanceof Error ? e.message : String(e)
        errors.push(`LinkedIn: ${e instanceof Error ? e.message : String(e)}`)
      }
      stepList[stepIndex].completedAt = new Date().toISOString()
      completedSteps++
      await updateRunProgress(runLogId, stepList[stepIndex].step, totalSteps, completedSteps, stepList)
      stepIndex++
    }

    // 4. Analyze and cluster new signals into opportunities
    if (await checkStop()) throw new Error('Stop requested by user')
    
    stepList[stepIndex].status = 'running'
    stepList[stepIndex].startedAt = new Date().toISOString()
    await updateRunProgress(runLogId, stepList[stepIndex].step, totalSteps, completedSteps, stepList)
    
    try {
      const { opportunitiesNew, opportunitiesUpdated } = await analyzeAndClusterSignals(newSignalIds)
      stepList[stepIndex].details = `Created ${opportunitiesNew} new, linked ${opportunitiesUpdated} existing`
      stepList[stepIndex].status = 'completed'
    } catch (e) {
      stepList[stepIndex].status = 'failed'
      stepList[stepIndex].details = e instanceof Error ? e.message : String(e)
      errors.push(`Analysis: ${e instanceof Error ? e.message : String(e)}`)
    }
    stepList[stepIndex].completedAt = new Date().toISOString()
    completedSteps++
    await updateRunProgress(runLogId, stepList[stepIndex].step, totalSteps, completedSteps, stepList)

    const finalStatus = errors.length > 0 && signalsNew === 0 ? 'failed' : 'completed'

    // Update run log
    await db.update(runLogs)
      .set({
        status: finalStatus,
        completedAt: new Date(),
        signalsFetched,
        signalsNew,
        opportunitiesNew: stepList.find(s => s.step === 'Analyze & Cluster Signals') ? 0 : 0, // will be updated below
        opportunitiesUpdated: 0,
        error: errors.length > 0 ? errors.join('; ') : null,
        currentStep: null,
        totalSteps,
        completedSteps,
        stepDetails: stepList,
        stopRequested: false,
      })
      .where(eq(runLogs.id, runLogId))

    // Get the actual opportunities counts from the analysis
    // We need to re-read the analysis results
    const analysisResult = await analyzeAndClusterSignals(newSignalIds)
    
    await db.update(runLogs)
      .set({
        opportunitiesNew: analysisResult.opportunitiesNew,
        opportunitiesUpdated: analysisResult.opportunitiesUpdated,
      })
      .where(eq(runLogs.id, runLogId))

    return { signalsFetched, signalsNew, opportunitiesNew: analysisResult.opportunitiesNew, opportunitiesUpdated: analysisResult.opportunitiesUpdated, errors }
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error)
    errors.push(errorMsg)
    
    // Check if it was a stop request
    const isStopped = errorMsg === 'Stop requested by user'
    
    // Mark remaining steps as skipped
    for (let i = stepIndex; i < stepList.length; i++) {
      if (stepList[i].status === 'pending') {
        stepList[i].status = 'skipped'
        stepList[i].details = isStopped ? 'Stopped by user' : 'Skipped due to error'
      }
    }

    await db.update(runLogs)
      .set({
        status: isStopped ? 'stopped' : 'failed',
        completedAt: new Date(),
        signalsFetched,
        signalsNew,
        opportunitiesNew: 0,
        opportunitiesUpdated: 0,
        error: errors.join('; '),
        currentStep: null,
        totalSteps,
        completedSteps,
        stepDetails: stepList,
        stopRequested: false,
      })
      .where(eq(runLogs.id, runLogId))

    return { signalsFetched, signalsNew, opportunitiesNew: 0, opportunitiesUpdated: 0, errors }
  }
}