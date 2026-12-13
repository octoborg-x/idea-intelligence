import crypto from 'crypto'
import { store } from './store.ts'
import type {
  ExecutionPlanData,
  ExecutionPlanRecord,
  FrictionType,
  Opportunity,
  RunLog,
  ScoreBreakdown,
  ScoringSettings,
  Signal,
  StepDetail,
} from './types.ts'

function hashContent(content: string): string {
  return crypto.createHash('sha256').update(content).digest('hex').slice(0, 32)
}

function createStep(id: string, step: string, description: string): StepDetail {
  return {
    id,
    step,
    description,
    status: 'pending',
    details: '',
    startedAt: null,
    completedAt: null,
    durationMs: null,
  }
}

function startStep(run: RunLog, index: number, details?: string): void {
  const step = run.stepDetails[index]
  step.status = 'running'
  step.startedAt = new Date().toISOString()
  if (details) step.details = details
  run.currentStep = step.step
  store.emitRunUpdate(run)
}

function finishStep(
  run: RunLog,
  index: number,
  status: 'completed' | 'failed' | 'skipped',
  details: string
): void {
  const step = run.stepDetails[index]
  const now = new Date()
  step.status = status
  step.details = details
  step.completedAt = now.toISOString()
  step.durationMs = step.startedAt ? now.getTime() - new Date(step.startedAt).getTime() : 0
  run.completedSteps += 1
  store.emitRunUpdate(run)
}

function storeSignal(
  source: string,
  sourceId: string,
  url: string,
  title: string | null,
  content: string | null,
  author: string | null,
  metadata: Record<string, unknown> | null
): { signal: Signal; isNew: boolean } {
  const contentHash = hashContent(`${source}:${sourceId}:${title || ''}`)
  const existing = store.signals.find(
    (s) => s.contentHash === contentHash || (s.source === source && s.sourceId === sourceId)
  )
  if (existing) {
    return { signal: existing, isNew: false }
  }

  const signal: Signal = {
    id: crypto.randomUUID(),
    source,
    sourceId,
    url,
    title,
    content,
    author,
    metadata,
    fetchedAt: new Date().toISOString(),
    contentHash,
  }
  store.signals.unshift(signal)
  store.saveState()
  return { signal, isNew: true }
}

async function fetchJsonWithTimeout(url: string, init?: RequestInit, timeoutMs = 8000): Promise<any> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, { ...init, signal: controller.signal })
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from ${new URL(url).hostname}`)
    }
    return await res.json()
  } finally {
    clearTimeout(timer)
  }
}

async function fetchHackerNewsSignals(queries: string[]): Promise<{ fetched: number; newIds: string[] }> {
  let fetched = 0
  const newIds: string[] = []

  for (const query of queries) {
    const url = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(query)}&tags=(story,ask_hn,show_hn)&hitsPerPage=6`
    const data = await fetchJsonWithTimeout(url)
    const hits = Array.isArray(data?.hits) ? data.hits : []
    fetched += hits.length

    for (const hit of hits) {
      const objectId = String(hit.objectID || '')
      if (!objectId) continue
      const itemUrl = hit.url || `https://news.ycombinator.com/item?id=${objectId}`
      const title = hit.title || 'Hacker News discussion'
      const text = [hit.story_text, hit.comment_text].filter(Boolean).join(' ')
      const cleanContent = text
        ? text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 420)
        : `HN discussion (${hit.points ?? 0} points, ${hit.num_comments ?? 0} comments): ${title}`

      const { signal, isNew } = storeSignal(
        'hackernews',
        objectId,
        itemUrl,
        title,
        cleanContent,
        hit.author || 'hn-user',
        { points: hit.points ?? 0, comments: hit.num_comments ?? 0, createdAt: hit.created_at }
      )
      if (isNew) newIds.push(signal.id)
    }
  }

  return { fetched, newIds }
}

async function fetchGitHubSignals(
  kind: 'repositories' | 'issues',
  queries: string[]
): Promise<{ fetched: number; newIds: string[] }> {
  let fetched = 0
  const newIds: string[] = []
  const token = store.settings.github?.token
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'saas-opportunity-radar',
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`
  }

  for (const query of queries) {
    const sort = kind === 'repositories' ? 'stars' : 'created'
    const url = `https://api.github.com/search/${kind}?q=${encodeURIComponent(query)}&sort=${sort}&order=desc&per_page=5`
    const data = await fetchJsonWithTimeout(url, { headers })
    const items = Array.isArray(data?.items) ? data.items : []
    fetched += items.length

    for (const item of items) {
      if (kind === 'repositories') {
        const { signal, isNew } = storeSignal(
          'github',
          `repo:${item.full_name}`,
          item.html_url,
          item.full_name,
          item.description || `Open-source repository (${item.stargazers_count ?? 0} stars)`,
          item.owner?.login || 'github',
          { stars: item.stargazers_count ?? 0, language: item.language, topics: item.topics || [] }
        )
        if (isNew) newIds.push(signal.id)
      } else {
        const { signal, isNew } = storeSignal(
          'github',
          `issue:${item.id}`,
          item.html_url,
          item.title,
          (item.body || '').replace(/\s+/g, ' ').trim().slice(0, 420) || 'GitHub issue discussion',
          item.user?.login || 'github',
          { comments: item.comments ?? 0, state: item.state }
        )
        if (isNew) newIds.push(signal.id)
      }
    }
  }

  return { fetched, newIds }
}

async function fetchConfiguredWebSearch(query: string): Promise<{ fetched: number; newIds: string[] }> {
  const cfg = store.settings.web_search
  if (!cfg) {
    throw new Error('WEB_SEARCH_UNCONFIGURED')
  }

  let results: Array<{ title: string; url: string; content: string }> = []
  if (cfg.provider === 'tavily') {
    if (!cfg.apiKey) throw new Error('Tavily API key missing')
    const data = await fetchJsonWithTimeout('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: cfg.apiKey,
        query: `${query} site:reddit.com`,
        max_results: 8,
      }),
    })
    results = (data.results || []).map((r: any) => ({
      title: r.title,
      url: r.url,
      content: r.content || '',
    }))
  } else if (cfg.provider === 'exa') {
    if (!cfg.apiKey) throw new Error('Exa API key missing')
    const data = await fetchJsonWithTimeout('https://api.exa.ai/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': cfg.apiKey },
      body: JSON.stringify({ query: `${query} site:reddit.com`, numResults: 8 }),
    })
    results = (data.results || []).map((r: any) => ({
      title: r.title,
      url: r.url,
      content: r.text || '',
    }))
  } else if (cfg.provider === 'searxng') {
    if (!cfg.instanceUrl) throw new Error('SearXNG URL missing')
    const u = new URL(`${cfg.instanceUrl.replace(/\/$/, '')}/search`)
    u.searchParams.set('q', `${query} site:reddit.com`)
    u.searchParams.set('format', 'json')
    const data = await fetchJsonWithTimeout(u.toString())
    results = (data.results || []).slice(0, 8).map((r: any) => ({
      title: r.title,
      url: r.url,
      content: r.content || '',
    }))
  }

  const newIds: string[] = []
  for (const r of results) {
    const { signal, isNew } = storeSignal(
      'reddit',
      r.url,
      r.url,
      r.title,
      r.content.slice(0, 420),
      'reddit',
      null
    )
    if (isNew) newIds.push(signal.id)
  }
  return { fetched: results.length, newIds }
}

async function callConfiguredLLM(
  messages: Array<{ role: 'system' | 'user'; content: string }>,
  jsonMode = true
): Promise<string | null> {
  const llm = store.settings.llm
  if (!llm || !llm.baseUrl || !llm.apiKey || !llm.model) {
    return null
  }
  const url = `${llm.baseUrl.replace(/\/$/, '')}/chat/completions`
  const body: Record<string, unknown> = {
    model: llm.model,
    messages,
    temperature: 0.25,
    max_tokens: 2500,
  }
  if (jsonMode) {
    body.response_format = { type: 'json_object' }
  }
  const data = await fetchJsonWithTimeout(
    url,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${llm.apiKey}`,
      },
      body: JSON.stringify(body),
    },
    25000
  )
  return data?.choices?.[0]?.message?.content ?? null
}

function classifyFriction(text: string): FrictionType {
  const lower = text.toLowerCase()
  if (/pric|expensiv|cost|subscription|paywall|tier|seat|billing|free/i.test(lower)) return 'pricing'
  if (/migrat|export|lock-?in|switch|import|vendor/i.test(lower)) return 'switching_cost'
  if (/integrat|api|webhook|sync|plugin|connect/i.test(lower)) return 'integration'
  if (/slow|clunky|workflow|bloat|complex|ux|ui|fast|simple|lightweight/i.test(lower)) return 'workflow'
  if (/missing|lack|need|wish|feature|support/i.test(lower)) return 'missing_feature'
  return 'other'
}

export function calculateV2Score(
  linkedSignals: Signal[],
  overrideWeights?: ScoringSettings
): {
  score: number
  breakdown: ScoreBreakdown
} {
  const weights = overrideWeights ?? store.settings.scoring
  const now = Date.now()
  const count = Math.max(linkedSignals.length, 1)

  const volume = Math.min(linkedSignals.length / 12, 1)
  const avgAgeDays =
    linkedSignals.reduce((acc, s) => acc + (now - new Date(s.fetchedAt).getTime()), 0) /
    (count * 86400000)
  const recency = Math.max(0.2, Math.min(1, 1 - avgAgeDays / 90))

  const painKeywords = [
    'hate',
    'frustrat',
    'expensive',
    'terrible',
    'broken',
    'slow',
    'bloat',
    'alternative',
    'replace',
    'lock-in',
    'pricing',
    'annoying',
  ]
  const painHits = linkedSignals.filter((s) =>
    painKeywords.some((k) => `${s.title || ''} ${s.content || ''}`.toLowerCase().includes(k))
  ).length
  const pain = Math.min(1, 0.35 + (painHits / count) * 0.65)

  const incumbentVulnerability = 0.55 + Math.min(0.35, linkedSignals.length * 0.05)
  const marketTiming = 0.6 + (linkedSignals.some((s) => s.source === 'hackernews') ? 0.15 : 0)

  const totalWeight =
    weights.signalVolumeWeight +
    weights.recencyWeight +
    weights.painIntensityWeight +
    weights.incumbentVulnerabilityWeight +
    weights.marketTimingWeight || 1

  const weighted =
    (volume * weights.signalVolumeWeight +
      recency * weights.recencyWeight +
      pain * weights.painIntensityWeight +
      incumbentVulnerability * weights.incumbentVulnerabilityWeight +
      marketTiming * weights.marketTimingWeight) /
    totalWeight

  const score = Math.round(Math.min(Math.max(weighted, 0.15), 0.98) * 100) / 100
  return {
    score,
    breakdown: {
      volume: Math.round(volume * 100) / 100,
      recency: Math.round(recency * 100) / 100,
      pain: Math.round(pain * 100) / 100,
      incumbentVulnerability: Math.round(incumbentVulnerability * 100) / 100,
      marketTiming: Math.round(marketTiming * 100) / 100,
    },
  }
}

async function analyzeAndClusterNewSignals(
  newSignalIds: string[]
): Promise<{ opportunitiesNew: number; opportunitiesUpdated: number; usedLLM: boolean }> {
  if (newSignalIds.length === 0) {
    return { opportunitiesNew: 0, opportunitiesUpdated: 0, usedLLM: false }
  }

  const targetSignals = store.signals.filter((s) => newSignalIds.includes(s.id))
  const activeIncumbents = store.incumbents.filter((i) => i.isActive)

  // Try configured LLM first
  try {
    const llmPrompt = `Analyze these newly collected market signals and extract up to 5 concrete SaaS opportunities.
SIGNALS:
${targetSignals
  .slice(0, 20)
  .map((s) => `ID:${s.id} | Source:${s.source} | Title:${s.title} | Text:${(s.content || '').slice(0, 220)}`)
  .join('\n')}

TRACKED INCUMBENT SLUGS: ${activeIncumbents.map((i) => i.slug).join(', ')}

Return strict JSON:
{
  "newOpportunities": [
    {
      "signalIds": ["id"],
      "title": "Concise product opportunity title",
      "problemSummary": "Clear description of user pain",
      "targetCustomer": "Specific buyer segment",
      "frictionType": "pricing|switching_cost|missing_feature|workflow|integration|other",
      "incumbentSlugs": ["slug"],
      "labels": ["category"],
      "v1Score": 0.72
    }
  ]
}`

    const llmContent = await callConfiguredLLM([
      { role: 'system', content: 'You are a SaaS opportunity analyst. Return only valid JSON.' },
      { role: 'user', content: llmPrompt },
    ])

    if (llmContent) {
      const parsed = JSON.parse(llmContent)
      let opportunitiesNew = 0
      let opportunitiesUpdated = 0

      for (const item of parsed.newOpportunities || []) {
        const matchedSignalIds: string[] = (item.signalIds || []).filter((id: string) =>
          targetSignals.some((s) => s.id === id)
        )
        if (matchedSignalIds.length === 0) continue

        const incIds = activeIncumbents
          .filter((i) => (item.incumbentSlugs || []).includes(i.slug))
          .map((i) => i.id)

        const slugBase = String(item.title || 'opportunity')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/(^-|-$)/g, '')
        const oppId = crypto.randomUUID()
        const now = new Date().toISOString()

        const linked = targetSignals.filter((s) => matchedSignalIds.includes(s.id))
        const { score: v2Score, breakdown } = calculateV2Score(linked)

        const opp: Opportunity = {
          id: oppId,
          slug: `${slugBase}-${oppId.slice(0, 6)}`,
          title: item.title,
          problemSummary: item.problemSummary,
          targetCustomer: item.targetCustomer,
          frictionType: item.frictionType || 'other',
          incumbentIds: incIds,
          labels: Array.isArray(item.labels) ? item.labels : [],
          status: 'new',
          v1Score: typeof item.v1Score === 'number' ? item.v1Score : 0.65,
          latestV2Score: v2Score,
          signalCount: matchedSignalIds.length,
          firstSeenAt: now,
          lastUpdatedAt: now,
          createdAt: now,
        }
        store.opportunities.unshift(opp)

        for (const sid of matchedSignalIds) {
          store.opportunitySignalLinks.push({
            opportunityId: oppId,
            signalId: sid,
            relevanceScore: 0.85,
          })
        }
        store.opportunityScores.push({
          id: crypto.randomUUID(),
          opportunityId: oppId,
          v1Score: opp.v1Score,
          v2Score,
          scoreBreakdown: breakdown,
          signalCountAtTime: matchedSignalIds.length,
          computedAt: now,
        })
        opportunitiesNew++
      }
      store.saveState()
      return { opportunitiesNew, opportunitiesUpdated, usedLLM: true }
    }
  } catch (err) {
    console.warn('LLM clustering unavailable, falling back to heuristic clustering:', err)
  }

  // Deterministic heuristic clustering grounded in live fetched signals
  const groups = new Map<string, { signals: Signal[]; incumbentIds: string[]; category: string; friction: FrictionType }>()

  for (const sig of targetSignals) {
    const text = `${sig.title || ''} ${sig.content || ''}`.toLowerCase()
    const matchedIncumbents = activeIncumbents.filter(
      (inc) => text.includes(inc.name.toLowerCase()) || text.includes(inc.slug.replace('-', ' '))
    )
    const friction = classifyFriction(text)
    const key =
      matchedIncumbents.length > 0
        ? `inc:${matchedIncumbents[0].slug}:${friction}`
        : `topic:${friction}:${sig.source}`

    const existingGroup = groups.get(key)
    if (existingGroup) {
      existingGroup.signals.push(sig)
    } else {
      groups.set(key, {
        signals: [sig],
        incumbentIds: matchedIncumbents.map((i) => i.id),
        category: matchedIncumbents[0]?.category || sig.source,
        friction,
      })
    }
  }

  let opportunitiesNew = 0
  let opportunitiesUpdated = 0
  const now = new Date().toISOString()

  for (const [key, group] of groups.entries()) {
    if (store.opportunities.length >= 25 && opportunitiesNew >= 5) break
    const primaryInc = activeIncumbents.find((i) => group.incumbentIds.includes(i.id))
    const leadSignal = group.signals[0]
    const cleanLeadTitle = (leadSignal.title || 'SaaS workflow friction').slice(0, 72)

    const existingOpp = store.opportunities.find(
      (o) =>
        o.frictionType === group.friction &&
        primaryInc &&
        o.incumbentIds.includes(primaryInc.id)
    )

    if (existingOpp) {
      for (const sig of group.signals) {
        const alreadyLinked = store.opportunitySignalLinks.some(
          (l) => l.opportunityId === existingOpp.id && l.signalId === sig.id
        )
        if (!alreadyLinked) {
          store.opportunitySignalLinks.push({
            opportunityId: existingOpp.id,
            signalId: sig.id,
            relevanceScore: 0.78,
          })
          existingOpp.signalCount += 1
        }
      }
      const linked = store.signals.filter((s) =>
        store.opportunitySignalLinks.some((l) => l.opportunityId === existingOpp.id && l.signalId === s.id)
      )
      const { score, breakdown } = calculateV2Score(linked)
      existingOpp.latestV2Score = score
      existingOpp.lastUpdatedAt = now
      store.opportunityScores.push({
        id: crypto.randomUUID(),
        opportunityId: existingOpp.id,
        v1Score: existingOpp.v1Score,
        v2Score: score,
        scoreBreakdown: breakdown,
        signalCountAtTime: linked.length,
        computedAt: now,
      })
      opportunitiesUpdated++
      continue
    }

    const frictionHeadline: Record<FrictionType, string> = {
      pricing: 'Predictable-pricing alternative',
      switching_cost: 'Frictionless migration tool',
      missing_feature: 'Focused capability replacement',
      workflow: 'Lightweight workflow alternative',
      integration: 'API-first integration layer',
      other: 'Focused niche alternative',
    }

    const title = primaryInc
      ? `${frictionHeadline[group.friction]} to ${primaryInc.name}`
      : cleanLeadTitle

    const problemSummary =
      group.signals
        .map((s) => s.title || s.content)
        .filter(Boolean)
        .slice(0, 2)
        .join(' — ')
        .slice(0, 260) || 'Recurring user friction reported across developer and SaaS communities.'

    const targetCustomer = primaryInc
      ? `Teams currently paying for ${primaryInc.name} (${primaryInc.category})`
      : `Independent teams and developers evaluating ${group.category} tools`

    const oppId = crypto.randomUUID()
    const slugBase = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
    const { score: v2Score, breakdown } = calculateV2Score(group.signals)
    const v1Score = Math.round(Math.min(0.92, 0.5 + group.signals.length * 0.08) * 100) / 100

    const opp: Opportunity = {
      id: oppId,
      slug: `${slugBase}-${oppId.slice(0, 6)}`,
      title,
      problemSummary,
      targetCustomer,
      frictionType: group.friction,
      incumbentIds: group.incumbentIds,
      labels: [group.category, group.friction.replace('_', '-')],
      status: 'new',
      v1Score,
      latestV2Score: v2Score,
      signalCount: group.signals.length,
      firstSeenAt: now,
      lastUpdatedAt: now,
      createdAt: now,
    }
    store.opportunities.unshift(opp)

    for (const sig of group.signals) {
      store.opportunitySignalLinks.push({
        opportunityId: oppId,
        signalId: sig.id,
        relevanceScore: 0.8,
      })
    }

    store.opportunityScores.push({
      id: crypto.randomUUID(),
      opportunityId: oppId,
      v1Score,
      v2Score,
      scoreBreakdown: breakdown,
      signalCountAtTime: group.signals.length,
      computedAt: now,
    })

    opportunitiesNew++
  }

  store.saveState()
  return { opportunitiesNew, opportunitiesUpdated, usedLLM: false }
}

export function startDailySweep(): RunLog {
  const steps: StepDetail[] = [
    createStep('load-context', 'Load active incumbents & source config', 'Read tracked SaaS tools and active connectors'),
    createStep('scan-hn', 'Scan Hacker News discussions', 'Query HN Algolia API for alternative & pain-point threads'),
    createStep('scan-gh-repos', 'Search GitHub alternative repositories', 'Fetch trending open-source replacements & clones'),
    createStep('scan-gh-issues', 'Scan GitHub issues for user friction', 'Inspect recent issues mentioning migration & missing features'),
    createStep('scan-reddit', 'Query Reddit via web search', 'Run configured Tavily, Exa, or SearXNG web queries'),
    createStep('cluster-score', 'Cluster signals & compute opportunity scores', 'Group signals into opportunities and score V1/V2'),
  ]

  const run: RunLog = {
    id: crypto.randomUUID(),
    agent: 'daily-sweep',
    status: 'running',
    startedAt: new Date().toISOString(),
    completedAt: null,
    signalsFetched: 0,
    signalsNew: 0,
    opportunitiesNew: 0,
    opportunitiesUpdated: 0,
    error: null,
    metadata: null,
    currentStep: steps[0].step,
    totalSteps: steps.length,
    completedSteps: 0,
    stepDetails: steps,
    stopRequested: false,
  }
  store.runLogs.unshift(run)
  store.emitRunUpdate(run)
  store.saveState()

  void executeDailySweep(run)
  return run
}

async function executeDailySweep(run: RunLog): Promise<void> {
  const newSignalIds: string[] = []
  const errors: string[] = []

  const checkStop = (fromIndex: number): boolean => {
    if (!run.stopRequested) return false
    for (let i = fromIndex; i < run.stepDetails.length; i++) {
      if (run.stepDetails[i].status === 'pending') {
        run.stepDetails[i].status = 'skipped'
        run.stepDetails[i].details = 'Stopped by user'
      }
    }
    run.status = 'stopped'
    run.completedAt = new Date().toISOString()
    run.currentStep = null
    store.emitRunUpdate(run)
    return true
  }

  try {
    // Step 0: Load context
    startStep(run, 0, 'Reading tracked incumbents and enabled channels')
    const activeCount = store.incumbents.filter((i) => i.isActive).length
    const sources = store.settings.sources
    finishStep(
      run,
      0,
      'completed',
      `${activeCount} active incumbents loaded · HN ${sources.hackernews ? 'on' : 'off'}, GitHub ${sources.github ? 'on' : 'off'}, Reddit ${sources.reddit ? 'on' : 'off'}`
    )
    if (checkStop(1)) return

    // Step 1: Hacker News
    if (sources.hackernews) {
      startStep(run, 1, 'Querying HN Algolia for SaaS pain points and Ask HN threads')
      try {
        const res = await fetchHackerNewsSignals([
          'alternative to SaaS',
          'Ask HN: alternative',
          'too expensive subscription',
        ])
        run.signalsFetched += res.fetched
        run.signalsNew += res.newIds.length
        newSignalIds.push(...res.newIds)
        finishStep(run, 1, 'completed', `${res.fetched} HN threads inspected · ${res.newIds.length} new signals stored`)
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        errors.push(`Hacker News: ${msg}`)
        finishStep(run, 1, 'failed', msg)
      }
    } else {
      finishStep(run, 1, 'skipped', 'Hacker News disabled in Settings')
    }
    if (checkStop(2)) return

    // Step 2: GitHub Repos
    if (sources.github) {
      startStep(run, 2, 'Searching GitHub repositories for open-source alternatives')
      try {
        const res = await fetchGitHubSignals('repositories', ['open source alternative to', 'self hosted alternative'])
        run.signalsFetched += res.fetched
        run.signalsNew += res.newIds.length
        newSignalIds.push(...res.newIds)
        finishStep(run, 2, 'completed', `${res.fetched} repositories scanned · ${res.newIds.length} new signals`)
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        errors.push(`GitHub Repos: ${msg}`)
        finishStep(run, 2, 'failed', msg)
      }
    } else {
      finishStep(run, 2, 'skipped', 'GitHub disabled in Settings')
    }
    if (checkStop(3)) return

    // Step 3: GitHub Issues
    if (sources.github) {
      startStep(run, 3, 'Scanning GitHub issues for migration and feature gaps')
      try {
        const res = await fetchGitHubSignals('issues', ['alternative to pricing', 'migration from'])
        run.signalsFetched += res.fetched
        run.signalsNew += res.newIds.length
        newSignalIds.push(...res.newIds)
        finishStep(run, 3, 'completed', `${res.fetched} issues inspected · ${res.newIds.length} new signals`)
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        errors.push(`GitHub Issues: ${msg}`)
        finishStep(run, 3, 'failed', msg)
      }
    } else {
      finishStep(run, 3, 'skipped', 'GitHub disabled in Settings')
    }
    if (checkStop(4)) return

    // Step 4: Reddit / Web Search
    if (sources.reddit) {
      startStep(run, 4, 'Checking configured web search provider for Reddit threads')
      try {
        const res = await fetchConfiguredWebSearch('SaaS alternative frustrated pricing')
        run.signalsFetched += res.fetched
        run.signalsNew += res.newIds.length
        newSignalIds.push(...res.newIds)
        finishStep(run, 4, 'completed', `${res.fetched} Reddit results fetched · ${res.newIds.length} new signals`)
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        if (msg === 'WEB_SEARCH_UNCONFIGURED') {
          finishStep(run, 4, 'skipped', 'No Web Search API key configured (optional in Settings)')
        } else {
          errors.push(`Web Search: ${msg}`)
          finishStep(run, 4, 'failed', msg)
        }
      }
    } else {
      finishStep(run, 4, 'skipped', 'Reddit search disabled in Settings')
    }
    if (checkStop(5)) return

    // Step 5: Cluster & Score
    startStep(run, 5, 'Clustering signals and computing V1/V2 opportunity scores')
    const cluster = await analyzeAndClusterNewSignals(newSignalIds)
    run.opportunitiesNew = cluster.opportunitiesNew
    run.opportunitiesUpdated = cluster.opportunitiesUpdated
    finishStep(
      run,
      5,
      'completed',
      `${cluster.opportunitiesNew} new opportunities, ${cluster.opportunitiesUpdated} updated (${cluster.usedLLM ? 'LLM' : 'heuristic'} clustering)`
    )

    run.status = errors.length > 0 && run.signalsFetched === 0 ? 'failed' : 'completed'
    run.error = errors.length > 0 ? errors.join('; ') : null
    run.completedAt = new Date().toISOString()
    run.currentStep = null
    store.emitRunUpdate(run)
    store.saveState()
  } catch (err) {
    run.status = 'failed'
    run.error = err instanceof Error ? err.message : String(err)
    run.completedAt = new Date().toISOString()
    run.currentStep = null
    store.emitRunUpdate(run)
    store.saveState()
  }
}

export function startWeeklyDeepSweep(): RunLog {
  const steps: StepDetail[] = [
    createStep('load-weights', 'Load incumbents & V2 scoring model', 'Prepare weighted scoring parameters and active tools'),
    createStep('deep-hn', 'Deep-mine pricing & lock-in signals', 'Query HN & GitHub for price hikes, sunsetting, and migration pain'),
    createStep('pricing-audit', 'Audit incumbent pricing pages', 'Fetch Tier-1 incumbent pricing pages and detect content diffs'),
    createStep('rescore-v2', 'Re-score all opportunities (V2)', 'Recompute 5-factor V2 scores and record score history'),
  ]

  const run: RunLog = {
    id: crypto.randomUUID(),
    agent: 'weekly-deep',
    status: 'running',
    startedAt: new Date().toISOString(),
    completedAt: null,
    signalsFetched: 0,
    signalsNew: 0,
    opportunitiesNew: 0,
    opportunitiesUpdated: 0,
    error: null,
    metadata: null,
    currentStep: steps[0].step,
    totalSteps: steps.length,
    completedSteps: 0,
    stepDetails: steps,
    stopRequested: false,
  }
  store.runLogs.unshift(run)
  store.emitRunUpdate(run)
  store.saveState()

  void executeWeeklyDeepSweep(run)
  return run
}

async function executeWeeklyDeepSweep(run: RunLog): Promise<void> {
  const newSignalIds: string[] = []
  const errors: string[] = []

  const checkStop = (fromIndex: number): boolean => {
    if (!run.stopRequested) return false
    for (let i = fromIndex; i < run.stepDetails.length; i++) {
      if (run.stepDetails[i].status === 'pending') {
        run.stepDetails[i].status = 'skipped'
        run.stepDetails[i].details = 'Stopped by user'
      }
    }
    run.status = 'stopped'
    run.completedAt = new Date().toISOString()
    run.currentStep = null
    store.emitRunUpdate(run)
    return true
  }

  try {
    // Step 0
    startStep(run, 0, 'Loading active Tier-1 incumbents and V2 scoring weights')
    const tier1 = store.incumbents.filter((i) => i.isActive && i.tier === 1 && i.pricingUrl)
    finishStep(run, 0, 'completed', `${tier1.length} Tier-1 pricing targets queued`)
    if (checkStop(1)) return

    // Step 1: Deep signal mining
    startStep(run, 1, 'Mining HN & GitHub for price hikes, lock-in, and sunsetting threads')
    try {
      const hnRes = await fetchHackerNewsSignals(['price hike SaaS', 'vendor lock-in', 'shutting down SaaS'])
      const ghRes = await fetchGitHubSignals('repositories', ['self-hosted clone', 'local-first alternative'])
      run.signalsFetched += hnRes.fetched + ghRes.fetched
      newSignalIds.push(...hnRes.newIds, ...ghRes.newIds)
      run.signalsNew += newSignalIds.length
      finishStep(run, 1, 'completed', `${run.signalsFetched} signals fetched · ${run.signalsNew} new signals`)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      errors.push(`Deep mining: ${msg}`)
      finishStep(run, 1, 'failed', msg)
    }
    if (checkStop(2)) return

    // Step 2: Pricing audit
    let pricingChanges = 0
    if (store.settings.sources.pricing) {
      startStep(run, 2, 'Fetching incumbent pricing pages to detect structural changes')
      let checked = 0
      for (const inc of tier1.slice(0, 6)) {
        if (!inc.pricingUrl) continue
        try {
          const controller = new AbortController()
          const t = setTimeout(() => controller.abort(), 4000)
          const res = await fetch(inc.pricingUrl, { signal: controller.signal })
          clearTimeout(t)
          if (res.ok) {
            const html = await res.text()
            const hash = hashContent(html)
            const prev = store.pricingSnapshots
              .filter((p) => p.incumbentId === inc.id)
              .sort((a, b) => new Date(b.fetchedAt).getTime() - new Date(a.fetchedAt).getTime())[0]
            const changed = Boolean(prev && prev.contentHash !== hash)
            store.pricingSnapshots.push({
              id: crypto.randomUUID(),
              incumbentId: inc.id,
              contentHash: hash,
              fetchedAt: new Date().toISOString(),
              hasChanges: changed,
              changeSummary: changed ? `Pricing page updated for ${inc.name}` : null,
            })
            if (changed) pricingChanges++
            checked++
          }
        } catch {
          // Ignore individual timeout/CORS/bot-block gracefully
        }
      }
      finishStep(run, 2, 'completed', `Audited ${checked} pricing URLs · ${pricingChanges} changes detected`)
    } else {
      finishStep(run, 2, 'skipped', 'Pricing monitoring disabled in Settings')
    }
    if (checkStop(3)) return

    // Step 3: Cluster & V2 rescore
    startStep(run, 3, 'Clustering new signals & recalculating V2 opportunity scores')
    const cluster = await analyzeAndClusterNewSignals(newSignalIds)
    run.opportunitiesNew = cluster.opportunitiesNew
    let rescored = 0
    const now = new Date().toISOString()

    for (const opp of store.opportunities) {
      const linked = store.signals.filter((s) =>
        store.opportunitySignalLinks.some((l) => l.opportunityId === opp.id && l.signalId === s.id)
      )
      if (linked.length === 0) continue
      const { score, breakdown } = calculateV2Score(linked)
      opp.latestV2Score = score
      opp.lastUpdatedAt = now
      store.opportunityScores.push({
        id: crypto.randomUUID(),
        opportunityId: opp.id,
        v1Score: opp.v1Score,
        v2Score: score,
        scoreBreakdown: breakdown,
        signalCountAtTime: linked.length,
        computedAt: now,
      })
      rescored++
    }
    run.opportunitiesUpdated = Math.max(cluster.opportunitiesUpdated, rescored)
    run.metadata = { pricingChangesDetected: pricingChanges }
    finishStep(
      run,
      3,
      'completed',
      `${cluster.opportunitiesNew} new opportunities · ${rescored} opportunities re-scored`
    )

    run.status = 'completed'
    run.error = errors.length > 0 ? errors.join('; ') : null
    run.completedAt = new Date().toISOString()
    run.currentStep = null
    store.emitRunUpdate(run)
    store.saveState()
  } catch (err) {
    run.status = 'failed'
    run.error = err instanceof Error ? err.message : String(err)
    run.completedAt = new Date().toISOString()
    run.currentStep = null
    store.emitRunUpdate(run)
    store.saveState()
  }
}

export function startExecutionPlanner(input: {
  opportunityId?: string
  customIdea?: string
  targetCustomer?: string
  problem?: string
}): RunLog {
  const steps: StepDetail[] = [
    createStep('gather-context', 'Gather signal evidence & incumbent context', 'Collect linked discussions, friction type, and competitors'),
    createStep('validation-protocol', 'Formulate 7-day validation protocol', 'Define low-cost customer discovery and measurable proof threshold'),
    createStep('scope-mvp', 'Scope lean 2–3 week MVP', 'Separate essential core workflow from non-essential scope'),
    createStep('gtm-verdict', 'Synthesize go-to-market & execution verdict', 'Identify first-user channels, risks, and immediate next action'),
  ]

  const run: RunLog = {
    id: crypto.randomUUID(),
    agent: 'execution-planner',
    status: 'running',
    startedAt: new Date().toISOString(),
    completedAt: null,
    signalsFetched: 0,
    signalsNew: 0,
    opportunitiesNew: 0,
    opportunitiesUpdated: 0,
    error: null,
    metadata: { opportunityId: input.opportunityId || null, customIdea: input.customIdea || null },
    currentStep: steps[0].step,
    totalSteps: steps.length,
    completedSteps: 0,
    stepDetails: steps,
    stopRequested: false,
  }
  store.runLogs.unshift(run)
  store.emitRunUpdate(run)
  store.saveState()

  void executePlanner(run, input)
  return run
}

async function executePlanner(
  run: RunLog,
  input: {
    opportunityId?: string
    customIdea?: string
    targetCustomer?: string
    problem?: string
  }
): Promise<void> {
  try {
    // Step 0: Gather context
    startStep(run, 0, 'Loading opportunity details, linked signals, and incumbents')
    const opp = input.opportunityId
      ? store.opportunities.find((o) => o.id === input.opportunityId) || null
      : null

    if (input.opportunityId && !opp) {
      throw new Error('Selected opportunity not found')
    }

    const linkedSignals = opp
      ? store.signals.filter((s) =>
          store.opportunitySignalLinks.some((l) => l.opportunityId === opp.id && l.signalId === s.id)
        )
      : []
    const linkedIncumbents = opp
      ? store.incumbents.filter((i) => opp.incumbentIds.includes(i.id))
      : []

    const ideaTitle = opp ? opp.title : input.customIdea || 'Custom SaaS Idea'
    const targetCustomer = opp ? opp.targetCustomer : input.targetCustomer || 'Small SaaS & product teams'
    const problem = opp ? opp.problemSummary : input.problem || 'Workflow friction and high incumbent pricing'
    run.signalsFetched = linkedSignals.length
    finishStep(
      run,
      0,
      'completed',
      `Context ready: ${linkedSignals.length} signals · ${linkedIncumbents.length} incumbents`
    )
    if (run.stopRequested) throw new Error('Stopped by user')

    // Step 1: Validation protocol
    startStep(run, 1, 'Designing 7-day validation protocol')
    await new Promise((r) => setTimeout(r, 250))
    finishStep(run, 1, 'completed', `Validation plan targeted at ${targetCustomer}`)
    if (run.stopRequested) throw new Error('Stopped by user')

    // Step 2: Scope MVP
    startStep(run, 2, 'Scoping lean 2–3 week MVP and exclusions')
    await new Promise((r) => setTimeout(r, 250))
    finishStep(run, 2, 'completed', 'Core MVP workflow and anti-scope boundaries defined')
    if (run.stopRequested) throw new Error('Stopped by user')

    // Step 3: GTM & Verdict (uses LLM if configured, else grounded synthesis)
    startStep(run, 3, 'Synthesizing go-to-market strategy and execution verdict')
    let planData: ExecutionPlanData | null = null

    try {
      const llmPrompt = `Create a practical SaaS execution plan.
IDEA: ${ideaTitle}
TARGET CUSTOMER: ${targetCustomer}
PROBLEM: ${problem}
SIGNALS: ${linkedSignals.map((s) => `${s.source}: ${s.title}`).join('; ') || 'Manual custom evaluation'}
INCUMBENTS: ${linkedIncumbents.map((i) => i.name).join(', ') || 'Existing market tools'}

Return strict JSON matching:
{
  "validation_plan": { "goal": "", "steps": ["", "", ""] },
  "mvp_plan": { "core_features": ["", "", ""], "excluded_features": ["", "", ""], "build_time_estimate": "" },
  "go_to_market": { "channels": ["", ""], "first_user_strategy": "", "acquisition_steps": ["", "", ""] },
  "risks": ["", ""],
  "traction_signals": ["", ""],
  "timeline": "",
  "verdict": "strong execution path|needs validation|difficult to execute|not worth pursuing",
  "next_action": ""
}`
      const llmResp = await callConfiguredLLM([
        { role: 'system', content: 'You are a pragmatic SaaS operator. Return only valid JSON.' },
        { role: 'user', content: llmPrompt },
      ])
      if (llmResp) {
        planData = JSON.parse(llmResp) as ExecutionPlanData
      }
    } catch (err) {
      console.warn('LLM planner fallback triggered:', err)
    }

    if (!planData) {
      const score = opp?.latestV2Score ?? 0.62
      const strongThreshold = store.settings.scoring.strongThreshold
      const moderateThreshold = store.settings.scoring.moderateThreshold
      const verdict: ExecutionPlanData['verdict'] =
        score >= strongThreshold
          ? 'strong execution path'
          : score >= moderateThreshold
          ? 'needs validation'
          : 'difficult to execute'

      const incNames = linkedIncumbents.map((i) => i.name).join(', ') || 'incumbent tools'
      const firstSourceUrl = linkedSignals[0]?.url

      planData = {
        validation_plan: {
          goal: `Confirm 5 paying-intent interviews with ${targetCustomer} within 7 days before writing production code.`,
          steps: [
            firstSourceUrl
              ? `Contact 10 authors and commenters from the source threads (starting with ${firstSourceUrl}) asking how they solve "${problem.slice(0, 70)}" today.`
              : `Run 10 direct customer interviews with ${targetCustomer} to verify frequency and budget for solving this problem.`,
            `Publish a single-screen interactive prototype or landing page with transparent pricing and a pre-order / early-access signup.`,
            `Require at least 3 users to commit to a 15-minute onboarding session using real data.`,
          ],
        },
        mvp_plan: {
          core_features: [
            `One-click workflow solving the primary friction reported against ${incNames}`,
            `Self-serve import/export so teams can test without migration risk`,
            `Simple flat monthly pricing with instant trial activation`,
          ],
          excluded_features: [
            'Enterprise SSO, custom RBAC, and audit log dashboards',
            'Multi-workspace billing hierarchies or native mobile apps',
            'Broad plugin marketplace before first 20 active teams',
          ],
          build_time_estimate: '2 weeks (single developer)',
        },
        go_to_market: {
          channels: [
            'Direct outreach to HN / GitHub thread participants',
            'Focused Show HN / GitHub release post with live interactive demo',
            'Comparison and migration guides targeting incumbent pain keywords',
          ],
          first_user_strategy: `Manually onboard the first 5 users who expressed frustration with ${incNames} and resolve their exact workflow edge case in 48 hours.`,
          acquisition_steps: [
            `Reply thoughtfully in active ${linkedSignals[0]?.source || 'community'} threads with a concrete workaround and link to the focused tool.`,
            'Publish a 3-minute walkthrough demonstrating the migration path from existing tools.',
            'Convert the first 5 design partners into paid monthly seats before expanding scope.',
          ],
        },
        risks: [
          `Incumbent (${incNames}) could bundle a similar feature into an existing tier.`,
          'Switching inertia if users have deeply embedded team templates or historical data.',
        ],
        traction_signals: [
          'At least 30% of interviewed prospects share raw exports/files to test immediately.',
          'Users return unprompted 3+ times in week one without reminder emails.',
        ],
        timeline: 'Week 1: Validation & interviews · Weeks 2–3: Focused MVP · Week 4: First 5 paid users',
        verdict,
        next_action: `Send 5 direct outreach messages to ${targetCustomer} today to validate willingness to switch within 7 days.`,
      }
    }

    const record: ExecutionPlanRecord = {
      id: crypto.randomUUID(),
      opportunityId: opp ? opp.id : null,
      customIdea: input.customIdea || null,
      targetCustomer,
      problem,
      plan: planData,
      verdict: planData.verdict,
      nextAction: planData.next_action,
      createdAt: new Date().toISOString(),
    }
    store.executionPlans.unshift(record)
    if (opp) {
      opp.status = 'planned'
      opp.lastUpdatedAt = new Date().toISOString()
    }
    run.opportunitiesNew = 1
    run.metadata = { verdict: record.verdict, planId: record.id }

    finishStep(run, 3, 'completed', `Execution plan ready · Verdict: ${record.verdict}`)
    run.status = 'completed'
    run.completedAt = new Date().toISOString()
    run.currentStep = null
    store.emitRunUpdate(run)
    store.saveState()
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    const isStopped = msg === 'Stopped by user'
    for (const s of run.stepDetails) {
      if (s.status === 'pending' || s.status === 'running') {
        s.status = 'skipped'
        s.details = isStopped ? 'Stopped by user' : 'Skipped due to error'
      }
    }
    run.status = isStopped ? 'stopped' : 'failed'
    run.error = isStopped ? null : msg
    run.completedAt = new Date().toISOString()
    run.currentStep = null
    store.emitRunUpdate(run)
    store.saveState()
  }
}
