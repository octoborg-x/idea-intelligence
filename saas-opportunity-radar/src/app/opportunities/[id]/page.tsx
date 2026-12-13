import { db } from '@/db/client'
import { opportunities, signals, opportunitySignals, incumbents, opportunityScores, executionPlans } from '@/db/schema'
import { eq, desc, inArray, and } from 'drizzle-orm'
import Link from 'next/link'
import { notFound } from 'next/navigation'

interface PageProps {
  params: Promise<{ id: string }>
}

interface ExecutionPlanData {
  validation_plan?: { goal: string; steps: string[] }
  mvp_plan?: { core_features: string[]; excluded_features: string[]; build_time_estimate: string }
  go_to_market?: { first_user_strategy: string; channels: string[]; acquisition_steps: string[] }
  risks?: string[]
  traction_signals?: string[]
  timeline?: string
}

async function getOpportunityData(id: string) {
  const opp = await db.select().from(opportunities).where(eq(opportunities.id, id)).limit(1)
  if (opp.length === 0) return null

  const opportunity = opp[0]

  // Get linked signals
  const linkedSignals = await db.select({ signal: signals })
    .from(opportunitySignals)
    .innerJoin(signals, eq(opportunitySignals.signalId, signals.id))
    .where(eq(opportunitySignals.opportunityId, id))
    .orderBy(desc(signals.fetchedAt))

  // Get incumbents - handle empty array case
  const incumbentIds = opportunity.incumbentIds ?? []
  const incumbentData = incumbentIds.length > 0
    ? await db.select().from(incumbents).where(inArray(incumbents.id, incumbentIds))
    : []

  // Get score history
  const scoreHistory = await db.select().from(opportunityScores)
    .where(eq(opportunityScores.opportunityId, id))
    .orderBy(desc(opportunityScores.computedAt))

  // Get execution plan if exists
  const plan = await db.select().from(executionPlans)
    .where(eq(executionPlans.opportunityId, id))
    .orderBy(desc(executionPlans.createdAt))
    .limit(1)

  return {
    opportunity,
    signals: linkedSignals.map(l => ({ ...l.signal, relevanceScore: 0.8 })), // TODO: add relevanceScore to select
    incumbents: incumbentData,
    scoreHistory,
    executionPlan: plan[0] ? { ...plan[0], plan: plan[0].plan as ExecutionPlanData } : null,
  }
}

function getScoreColor(score: number | null) {
  if (score === null) return 'text-slate-400'
  if (score >= 0.7) return 'text-green-600 dark:text-green-400 bg-green-100 dark:bg-green-900/30'
  if (score >= 0.4) return 'text-yellow-600 dark:text-yellow-400 bg-yellow-100 dark:bg-yellow-900/30'
  return 'text-red-600 dark:text-red-400 bg-red-100 dark:bg-red-900/30'
}

function formatDate(date: Date | string | null | undefined) {
  if (!date) return 'Unknown date'
  const d = new Date(date)
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function getVerdictStyle(verdict: string | null | undefined) {
  if (!verdict) return 'bg-slate-100 text-slate-800 dark:bg-slate-700 dark:text-slate-300'
  const styles: Record<string, string> = {
    'strong execution path': 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400',
    'needs validation': 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-400',
    'difficult to execute': 'bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-400',
    'not worth pursuing': 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400',
  }
  return styles[verdict] || 'bg-slate-100 text-slate-800 dark:bg-slate-700 dark:text-slate-300'
}

export default async function OpportunityDetailPage({ params }: PageProps) {
  const { id } = await params
  const data = await getOpportunityData(id)

  if (!data) notFound()

  const { opportunity, signals, incumbents, scoreHistory, executionPlan } = data

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-900">
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800/50 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-8">
              <Link href="/" className="text-xl font-bold text-slate-900 dark:text-white">
                SaaS Opportunity Radar
              </Link>
              <nav className="hidden md:flex items-center gap-6">
                <Link href="/" className="text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white font-medium">Overview</Link>
                <Link href="/opportunities" className="text-blue-600 dark:text-blue-400 font-medium">Opportunities</Link>
                <Link href="/incumbents" className="text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white font-medium">Incumbents</Link>
                <Link href="/runs" className="text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white font-medium">Run Logs</Link>
                <Link href="/settings" className="text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white font-medium">Settings</Link>
              </nav>
            </div>
            <Link href="/opportunities" className="text-sm text-blue-600 dark:text-blue-400 hover:underline">← Back</Link>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-start justify-between gap-4 mb-4">
            <div className="flex-1">
              <h1 className="text-3xl font-bold text-slate-900 dark:text-white">{opportunity.title}</h1>
              <div className="flex items-center gap-4 mt-2 flex-wrap">
                <span className={`px-3 py-1 rounded-full text-sm font-medium ${getScoreColor(opportunity.latestV2Score ?? 0)}`}>
                  V2 Score: {((opportunity.latestV2Score ?? 0) * 100).toFixed(0)}
                </span>
                {opportunity.v1Score && (
                  <span className="px-3 py-1 rounded-full text-sm text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-700">
                    V1 Score: {(opportunity.v1Score * 100).toFixed(0)}
                  </span>
                )}
                <span className="px-3 py-1 rounded-full text-sm bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-400 capitalize">
                  {opportunity.frictionType?.replace('_', ' ') || 'Unknown'}
                </span>
                <span className="px-3 py-1 rounded-full text-sm bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300">
                  {opportunity.signalCount ?? 0} signals
                </span>
              </div>
            </div>
            {!executionPlan && (
              <button
                onClick={() => fetch('/api/agents/execution-plan', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ opportunityId: opportunity.id })
                }).then(r => r.json()).then(data => window.location.reload())}
                className="px-6 py-3 bg-blue-600 text-white font-medium rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap"
              >
                Plan This
              </button>
            )}
          </div>

          <div className="prose dark:prose-invert max-w-none text-slate-600 dark:text-slate-400">
            <p><strong>Problem:</strong> {opportunity.problemSummary ?? 'Not specified'}</p>
            <p><strong>Target Customer:</strong> {opportunity.targetCustomer ?? 'Not specified'}</p>
          </div>

          {(opportunity.labels ?? []).length > 0 && (
            <div className="flex flex-wrap gap-2 mt-4">
              {(opportunity.labels ?? []).map(label => (
                <span key={label} className="px-2 py-1 bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 text-sm rounded-full">{label}</span>
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Main Content */}
          <div className="lg:col-span-2 space-y-8">
            {/* Execution Plan */}
            {executionPlan && (
              <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6">
                <div className="flex items-center justify-between mb-6">
                  <h2 className="text-xl font-semibold text-slate-900 dark:text-white">Execution Plan</h2>
                  <span className={`px-3 py-1 rounded-full text-sm font-medium ${getVerdictStyle(executionPlan.verdict)}`}>
                    {executionPlan.verdict}
                  </span>
                </div>

                <div className="space-y-6">
                  <PlanSection title="Validation Plan (≤7 days)" icon="🔬">
                    <p className="text-slate-600 dark:text-slate-400 mb-3"><strong>Goal:</strong> {executionPlan.plan.validation_plan?.goal || 'Not specified'}</p>
                    <ul className="list-disc list-inside space-y-2 text-slate-600 dark:text-slate-400">
                      {executionPlan.plan.validation_plan?.steps?.map((step: string, i: number) => (
                        <li key={i}>{step}</li>
                      ))}
                    </ul>
                  </PlanSection>

                  <PlanSection title="MVP Plan (2-3 weeks)" icon="🚀">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <div>
                        <h4 className="font-medium text-slate-900 dark:text-white mb-2">Core Features</h4>
                        <ul className="list-disc list-inside space-y-1 text-slate-600 dark:text-slate-400">
                          {executionPlan.plan.mvp_plan?.core_features?.map((f: string, i: number) => (
                            <li key={i}>{f}</li>
                          ))}
                        </ul>
                      </div>
                      <div>
                        <h4 className="font-medium text-slate-900 dark:text-white mb-2">Excluded Features</h4>
                        <ul className="list-disc list-inside space-y-1 text-slate-600 dark:text-slate-400">
                          {executionPlan.plan.mvp_plan?.excluded_features?.map((f: string, i: number) => (
                            <li key={i}>{f}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                    <p className="text-slate-600 dark:text-slate-400"><strong>Build Time:</strong> {executionPlan.plan.mvp_plan?.build_time_estimate || 'Not specified'}</p>
                  </PlanSection>

                  <PlanSection title="Go-to-Market" icon="📈">
                    <p className="text-slate-600 dark:text-slate-400 mb-3"><strong>First User Strategy:</strong> {executionPlan.plan.go_to_market?.first_user_strategy || 'Not specified'}</p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <div>
                        <h4 className="font-medium text-slate-900 dark:text-white mb-2">Channels</h4>
                        <ul className="list-disc list-inside space-y-1 text-slate-600 dark:text-slate-400">
                          {executionPlan.plan.go_to_market?.channels?.map((c: string, i: number) => (
                            <li key={i}>{c}</li>
                          ))}
                        </ul>
                      </div>
                      <div>
                        <h4 className="font-medium text-slate-900 dark:text-white mb-2">Acquisition Steps</h4>
                        <ul className="list-disc list-inside space-y-1 text-slate-600 dark:text-slate-400">
                          {executionPlan.plan.go_to_market?.acquisition_steps?.map((s: string, i: number) => (
                            <li key={i}>{s}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </PlanSection>

                  <PlanSection title="Risks" icon="⚠️">
                    <ul className="list-disc list-inside space-y-1 text-slate-600 dark:text-slate-400">
                      {executionPlan.plan.risks?.map((r: string, i: number) => (
                        <li key={i}>{r}</li>
                      ))}
                    </ul>
                  </PlanSection>

                  <PlanSection title="Traction Signals to Watch" icon="📊">
                    <ul className="list-disc list-inside space-y-1 text-slate-600 dark:text-slate-400">
                      {executionPlan.plan.traction_signals?.map((s: string, i: number) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>
                  </PlanSection>

                  <div className="p-4 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg">
                    <h4 className="font-medium text-blue-900 dark:text-blue-300 mb-2">Timeline</h4>
                    <p className="text-blue-800 dark:text-blue-200">{executionPlan.plan.timeline || 'Not specified'}</p>
                    <h4 className="font-medium text-blue-900 dark:text-blue-300 mt-4 mb-2">Next Action</h4>
                    <p className="text-blue-800 dark:text-blue-200 font-medium">{executionPlan.nextAction || 'Not specified'}</p>
                  </div>
                </div>
              </div>
            )}

            {/* Score Evolution */}
            {scoreHistory.length > 0 && (
              <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6">
                <h2 className="text-xl font-semibold text-slate-900 dark:text-white mb-6">Score Evolution</h2>
                <div className="space-y-3">
                  {scoreHistory.map((score) => {
                    const breakdown = score.scoreBreakdown as Record<string, number> | null
                    const breakdownEntries = breakdown ? Object.entries(breakdown) : []
                    return (
                      <div key={score.id} className="flex items-center justify-between p-4 bg-slate-50 dark:bg-slate-700/50 rounded-lg">
                        <div className="flex items-center gap-4">
                          <div className={`px-3 py-1 rounded-full text-sm font-medium ${getScoreColor(score.v2Score ?? 0)}`}>
                            {((score.v2Score ?? 0) * 100).toFixed(0)}
                          </div>
                          <div className="text-sm text-slate-500 dark:text-slate-400">
                            {formatDate(score.computedAt)} • {score.signalCountAtTime ?? 0} signals
                          </div>
                        </div>
                        {breakdownEntries.length > 0 && (
                          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                            {breakdownEntries.map(([k, v]) => (
                              <span key={k} className="px-2 py-0.5 bg-slate-100 dark:bg-slate-700 rounded">{k}: {(v * 100).toFixed(0)}%</span>
                            ))}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {/* Raw Signals */}
            <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6">
              <h2 className="text-xl font-semibold text-slate-900 dark:text-white mb-6">Raw Signals ({signals.length})</h2>
              <div className="space-y-4 max-h-96 overflow-y-auto">
                {signals.map((signal) => (
                  <div key={signal.id} className="p-4 bg-slate-50 dark:bg-slate-700/50 rounded-lg border border-slate-200 dark:border-slate-600">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-3 mb-2">
                          <span className="font-medium text-slate-900 dark:text-white capitalize">{signal.source}</span>
                          <span className="text-xs text-slate-500 dark:text-slate-400">{formatDate(signal.fetchedAt)}</span>
                        </div>
                        {signal.title && <h4 className="font-medium text-slate-900 dark:text-white mb-2">{signal.title}</h4>}
                        <p className="text-sm text-slate-600 dark:text-slate-400 line-clamp-3">{signal.content ?? 'No content available'}</p>
                      </div>
                      <a href={signal.url} target="_blank" rel="noopener noreferrer" className="text-sm text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap">View →</a>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Sidebar */}
          <div className="space-y-6">
            {/* Incumbents */}
            <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6">
              <h3 className="font-semibold text-slate-900 dark:text-white mb-4">Incumbents ({incumbents.length})</h3>
              <div className="space-y-3">
                {incumbents.map(inc => (
                  <div key={inc.id} className="p-3 bg-slate-50 dark:bg-slate-700/50 rounded-lg">
                    <div className="font-medium text-slate-900 dark:text-white">{inc.name}</div>
                    <div className="text-sm text-slate-500 dark:text-slate-400 capitalize">{inc.category}</div>
                    {inc.pricingUrl && (
                      <a href={inc.pricingUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-blue-600 dark:text-blue-400 hover:underline mt-1 block">Pricing</a>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Metadata */}
            <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6">
              <h3 className="font-semibold text-slate-900 dark:text-white mb-4">Metadata</h3>
              <dl className="space-y-3 text-sm">
                <div className="flex justify-between">
                  <dt className="text-slate-500 dark:text-slate-400">Status</dt>
                  <dd className="font-medium text-slate-900 dark:text-white capitalize">{opportunity.status ?? 'Unknown'}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500 dark:text-slate-400">First Seen</dt>
                  <dd className="font-medium text-slate-900 dark:text-white">{formatDate(opportunity.firstSeenAt)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500 dark:text-slate-400">Last Updated</dt>
                  <dd className="font-medium text-slate-900 dark:text-white">{formatDate(opportunity.lastUpdatedAt)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500 dark:text-slate-400">Signal Count</dt>
                  <dd className="font-medium text-slate-900 dark:text-white">{opportunity.signalCount ?? 0}</dd>
                </div>
              </dl>
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}

function PlanSection({ title, icon, children }: { title: string; icon: string; children: React.ReactNode }) {
  return (
    <div className="border-l-4 border-blue-500 pl-4">
      <h3 className="flex items-center gap-2 font-medium text-slate-900 dark:text-white mb-3">
        <span className="text-xl">{icon}</span>
        {title}
      </h3>
      {children}
    </div>
  )
}