import 'dotenv/config'
import express from 'express'
import path from 'path'
import fs from 'fs'
import crypto from 'crypto'
import { fileURLToPath } from 'url'
import { store } from './server/store.ts'
import {
  calculateV2Score,
  startDailySweep,
  startExecutionPlanner,
  startWeeklyDeepSweep,
} from './server/agents.ts'
import type { OpportunityStatus, ScoringSettings, Signal } from './server/types.ts'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const app = express()
app.use(express.json())

// Restore persisted state (Railway volume) before serving; no-op on serverless.
store.loadState()

// Unified workspace snapshot endpoint
app.get('/api/workspace', (_req, res) => {
  res.json({
    stats: store.getDashboardStats(),
    opportunities: store.getEnrichedOpportunities(),
    incumbents: store.incumbents,
    runs: store.runLogs.slice(0, 50),
    customPlans: store.executionPlans.filter((p) => !p.opportunityId),
    settings: store.settings,
  })
})

// Opportunities CRUD / status updates
app.get('/api/opportunities', (_req, res) => {
  res.json(store.getEnrichedOpportunities())
})

app.patch('/api/opportunities/:id', (req, res) => {
  const opp = store.opportunities.find((o) => o.id === req.params.id)
  if (!opp) {
    res.status(404).json({ error: 'Opportunity not found' })
    return
  }
  const { status } = req.body as { status?: OpportunityStatus }
  if (status && ['new', 'triaged', 'validating', 'planned', 'archived'].includes(status)) {
    opp.status = status
    opp.lastUpdatedAt = new Date().toISOString()
    store.saveState()
  }
  res.json(store.enrichOpportunity(opp))
})

// Incumbents CRUD
app.get('/api/incumbents', (_req, res) => {
  res.json(store.incumbents)
})

app.post('/api/incumbents', (req, res) => {
  const { name, slug, category, pricingUrl, homepageUrl, githubRepo, description, tier, isActive } =
    req.body || {}
  if (!name || !slug || !category) {
    res.status(400).json({ error: 'Name, slug, and category are required' })
    return
  }
  const now = new Date().toISOString()
  const created = {
    id: crypto.randomUUID(),
    name: String(name).trim(),
    slug: String(slug).trim(),
    category: String(category).trim(),
    pricingUrl: pricingUrl || null,
    homepageUrl: homepageUrl || null,
    githubRepo: githubRepo || null,
    description: description || null,
    tier: Number(tier) || 1,
    isActive: isActive !== false,
    createdAt: now,
    updatedAt: now,
  }
  store.incumbents.unshift(created)
  store.saveState()
  res.json(created)
})

app.put('/api/incumbents/:id', (req, res) => {
  const idx = store.incumbents.findIndex((i) => i.id === req.params.id)
  if (idx === -1) {
    res.status(404).json({ error: 'Incumbent not found' })
    return
  }
  const { name, slug, category, pricingUrl, homepageUrl, githubRepo, description, tier, isActive } =
    req.body || {}
  if (!name || !slug || !category) {
    res.status(400).json({ error: 'Name, slug, and category are required' })
    return
  }
  store.incumbents[idx] = {
    ...store.incumbents[idx],
    name: String(name).trim(),
    slug: String(slug).trim(),
    category: String(category).trim(),
    pricingUrl: pricingUrl || null,
    homepageUrl: homepageUrl || null,
    githubRepo: githubRepo || null,
    description: description || null,
    tier: Number(tier) || 1,
    isActive: isActive !== false,
    updatedAt: new Date().toISOString(),
  }
  store.saveState()
  res.json(store.incumbents[idx])
})

app.delete('/api/incumbents/:id', (req, res) => {
  const idx = store.incumbents.findIndex((i) => i.id === req.params.id)
  if (idx === -1) {
    res.status(404).json({ error: 'Incumbent not found' })
    return
  }
  store.incumbents.splice(idx, 1)
  store.saveState()
  res.json({ success: true })
})

// Settings
app.get('/api/settings', (_req, res) => {
  res.json(store.settings)
})

app.post('/api/settings', (req, res) => {
  const { key, value } = req.body || {}
  if (!['llm', 'web_search', 'github', 'sources', 'scoring'].includes(key)) {
    res.status(400).json({ error: 'Invalid settings key' })
    return
  }
  ;(store.settings as any)[key] = value
  store.saveState()
  res.json({ success: true, settings: store.settings })
})

function verdictForScore(score: number, scoring: ScoringSettings): string {
  if (score >= scoring.strongThreshold) return 'strong execution path'
  if (score >= scoring.moderateThreshold) return 'needs validation'
  return 'difficult to execute'
}

const BENCHMARK_CASES: Array<{ id: string; title: string; signals: Signal[] }> = [
  {
    id: 'bench-pain',
    title: 'Benchmark: Acute Pricing Backlash (4 recent pain signals)',
    signals: Array.from({ length: 4 }, (_, i) => ({
      id: `bench-p-${i}`,
      source: 'hackernews',
      sourceId: `bp-${i}`,
      url: 'https://news.ycombinator.com',
      title: 'Hate the new pricing tier, looking for alternative',
      content: 'Too expensive and frustrating lock-in; teams want to replace it.',
      author: 'founder',
      metadata: null,
      fetchedAt: new Date(Date.now() - i * 2 * 86400000).toISOString(),
      contentHash: `bp-${i}`,
    })),
  },
  {
    id: 'bench-volume',
    title: 'Benchmark: High-Volume Steady Demand (12 signals over 45 days)',
    signals: Array.from({ length: 12 }, (_, i) => ({
      id: `bench-v-${i}`,
      source: i % 2 === 0 ? 'github' : 'hackernews',
      sourceId: `bv-${i}`,
      url: 'https://github.com',
      title: 'Open source alternative for team workflow',
      content: 'Steady workflow improvement requests from engineering teams.',
      author: 'dev',
      metadata: null,
      fetchedAt: new Date(Date.now() - i * 4 * 86400000).toISOString(),
      contentHash: `bv-${i}`,
    })),
  },
  {
    id: 'bench-early',
    title: 'Benchmark: Fresh Emerging Signal (2 signals today)',
    signals: Array.from({ length: 2 }, (_, i) => ({
      id: `bench-e-${i}`,
      source: 'hackernews',
      sourceId: `be-${i}`,
      url: 'https://news.ycombinator.com',
      title: 'Ask HN: simpler replacement for legacy PDF workflow?',
      content: 'Current tool feels slow and bloated.',
      author: 'user',
      metadata: null,
      fetchedAt: new Date().toISOString(),
      contentHash: `be-${i}`,
    })),
  },
]

app.post('/api/scoring/verify', (req, res) => {
  const candidate = (req.body?.scoring || store.settings.scoring) as ScoringSettings
  const weightSum =
    Number(candidate.signalVolumeWeight || 0) +
    Number(candidate.recencyWeight || 0) +
    Number(candidate.painIntensityWeight || 0) +
    Number(candidate.incumbentVulnerabilityWeight || 0) +
    Number(candidate.marketTimingWeight || 0)

  if (weightSum <= 0) {
    res.status(400).json({ error: 'At least one weight must be greater than 0.' })
    return
  }

  const hasRealOpps = store.opportunities.length > 0
  const results = hasRealOpps
    ? store.opportunities.slice(0, 6).map((opp) => {
        const linked = store.signals.filter((s) =>
          store.opportunitySignalLinks.some((l) => l.opportunityId === opp.id && l.signalId === s.id)
        )
        const simulated = calculateV2Score(linked, candidate)
        return {
          id: opp.id,
          title: opp.title,
          signalCount: linked.length,
          currentScore: opp.latestV2Score,
          simulatedScore: simulated.score,
          verdict: verdictForScore(simulated.score, candidate),
          breakdown: simulated.breakdown,
        }
      })
    : BENCHMARK_CASES.map((sample) => {
        const baseline = calculateV2Score(sample.signals, store.settings.scoring)
        const simulated = calculateV2Score(sample.signals, candidate)
        return {
          id: sample.id,
          title: sample.title,
          signalCount: sample.signals.length,
          currentScore: baseline.score,
          simulatedScore: simulated.score,
          verdict: verdictForScore(simulated.score, candidate),
          breakdown: simulated.breakdown,
        }
      })

  res.json({
    valid: true,
    isBenchmark: !hasRealOpps,
    weightSum: Math.round(weightSum * 100) / 100,
    results,
  })
})

app.post('/api/scoring/rescore', (req, res) => {
  const candidate = req.body?.scoring as ScoringSettings | undefined
  if (!candidate) {
    res.status(400).json({ error: 'Scoring configuration is required' })
    return
  }
  const weightSum =
    Number(candidate.signalVolumeWeight || 0) +
    Number(candidate.recencyWeight || 0) +
    Number(candidate.painIntensityWeight || 0) +
    Number(candidate.incumbentVulnerabilityWeight || 0) +
    Number(candidate.marketTimingWeight || 0)

  if (weightSum <= 0) {
    res.status(400).json({ error: 'At least one weight must be greater than 0.' })
    return
  }

  store.settings.scoring = candidate
  const now = new Date().toISOString()
  let updated = 0

  for (const opp of store.opportunities) {
    const linked = store.signals.filter((s) =>
      store.opportunitySignalLinks.some((l) => l.opportunityId === opp.id && l.signalId === s.id)
    )
    if (linked.length === 0) continue
    const { score, breakdown } = calculateV2Score(linked, candidate)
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
    updated++
  }

  store.saveState()
  res.json({ success: true, updated, settings: store.settings })
})

// Multi-function Agent Runners + Live Progress Stream
app.post('/api/agents/daily-sweep', (_req, res) => {
  const run = startDailySweep()
  res.json({ runId: run.id, run })
})

app.post('/api/agents/weekly-deep', (_req, res) => {
  const run = startWeeklyDeepSweep()
  res.json({ runId: run.id, run })
})

app.post('/api/agents/execution-plan', (req, res) => {
  const { opportunityId, customIdea, targetCustomer, problem } = req.body || {}
  if (!opportunityId && !customIdea) {
    res.status(400).json({ error: 'Either opportunityId or customIdea must be provided' })
    return
  }
  const run = startExecutionPlanner({ opportunityId, customIdea, targetCustomer, problem })
  res.json({ runId: run.id, run })
})

app.post('/api/agents/stop', (req, res) => {
  const { runId } = req.body || {}
  if (!runId) {
    res.status(400).json({ error: 'runId is required' })
    return
  }
  const run = store.runLogs.find((r) => r.id === runId)
  if (!run) {
    res.status(404).json({ error: 'Run not found' })
    return
  }
  run.stopRequested = true
  store.emitRunUpdate(run)
  store.saveState()
  res.json({ success: true })
})

app.get('/api/runs', (_req, res) => {
  res.json(store.runLogs.slice(0, 50))
})

app.get('/api/runs/:id', (req, res) => {
  const run = store.runLogs.find((r) => r.id === req.params.id)
  if (!run) {
    res.status(404).json({ error: 'Run not found' })
    return
  }
  res.json(run)
})

// Real-time Server-Sent Events stream for agentic UI progress
app.get('/api/runs/:id/stream', (req, res) => {
  const run = store.runLogs.find((r) => r.id === req.params.id)
  if (!run) {
    res.status(404).json({ error: 'Run not found' })
    return
  }

  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache, no-transform')
  res.setHeader('Connection', 'keep-alive')
  res.flushHeaders?.()

  const send = (payload: unknown) => {
    res.write(`data: ${JSON.stringify(payload)}\n\n`)
  }

  send({ type: 'update', run })
  if (run.status !== 'running') {
    send({ type: 'done', run })
    res.end()
    return
  }

  const unsubscribe = store.subscribeRun(run.id, (updated) => {
    send({ type: 'update', run: updated })
    if (updated.status !== 'running') {
      send({ type: 'done', run: updated })
      unsubscribe()
      res.end()
    }
  })

  req.on('close', () => {
    unsubscribe()
  })
})

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production'
  const distDir = path.resolve(__dirname, 'dist')

  if (!isProd || !fs.existsSync(distDir)) {
    const { createServer: createViteServer } = await import('vite')
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    })
    app.use(vite.middlewares)
  } else {
    app.use(express.static(distDir))
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'))
    })
  }

  const port = Number(process.env.PORT) || 3000
  app.listen(port, '0.0.0.0', () => {
    console.log(`SaaS Opportunity Radar running at http://0.0.0.0:${port}`)
  })
}

// Skip the listener when running as a serverless function (Vercel/AWS Lambda).
const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME)

if (!isServerless) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err)
    process.exit(1)
  })
}

export { app }
