import { db } from '@/db/client'
import { opportunities, runLogs, incumbents, signals } from '@/db/schema'
import { eq, desc, count, sql, gte } from 'drizzle-orm'
import Link from 'next/link'

async function getDashboardData() {
  // Get latest run logs for each agent
  const runLogsData = await db.select().from(runLogs).orderBy(desc(runLogs.startedAt)).limit(10)
  
  // Get top 5 opportunities by V2 score
  const topOpportunities = await db.select().from(opportunities)
    .where(eq(opportunities.status, 'new'))
    .orderBy(desc(opportunities.latestV2Score))
    .limit(5)

  // Get counts
  const [oppsCount, signalsCount, incumbentsCount] = await Promise.all([
    db.select({ count: count() }).from(opportunities),
    db.select({ count: count() }).from(signals),
    db.select({ count: count() }).from(incumbents).where(eq(incumbents.isActive, true)),
  ])

  // Get new opportunities today
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const newToday = await db.select({ count: count() })
    .from(opportunities)
    .where(gte(opportunities.createdAt, today))

  return {
    runLogs: runLogsData,
    topOpportunities,
    stats: {
      opportunities: oppsCount[0]?.count || 0,
      signals: signalsCount[0]?.count || 0,
      incumbents: incumbentsCount[0]?.count || 0,
      newToday: newToday[0]?.count || 0,
    },
  }
}

function formatDate(date: Date | string) {
  const d = new Date(date)
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function getStatusBadge(status: string) {
  const styles: Record<string, string> = {
    running: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-400',
    completed: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400',
    failed: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400',
  }
  return styles[status] || 'bg-slate-100 text-slate-800 dark:bg-slate-700 dark:text-slate-300'
}

function getScoreColor(score: number | null) {
  if (score === null) return 'text-slate-400'
  if (score >= 0.7) return 'text-green-600 dark:text-green-400'
  if (score >= 0.4) return 'text-yellow-600 dark:text-yellow-400'
  return 'text-red-600 dark:text-red-400'
}

export default async function DashboardPage() {
  const data = await getDashboardData()

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-900">
      {/* Header */}
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800/50 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-8">
              <Link href="/" className="text-xl font-bold text-slate-900 dark:text-white">
                SaaS Opportunity Radar
              </Link>
              <nav className="hidden md:flex items-center gap-6">
                <Link href="/" className="text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white font-medium">Overview</Link>
                <Link href="/opportunities" className="text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white font-medium">Opportunities</Link>
                <Link href="/incumbents" className="text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white font-medium">Incumbents</Link>
                <Link href="/runs" className="text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white font-medium">Run Logs</Link>
                <Link href="/settings" className="text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white font-medium">Settings</Link>
              </nav>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Stats Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
          <StatCard title="Opportunities" value={data.stats.opportunities} icon="🎯" />
          <StatCard title="Signals Collected" value={data.stats.signals} icon="📡" />
          <StatCard title="Incumbents Tracked" value={data.stats.incumbents} icon="🏢" />
          <StatCard title="New Today" value={data.stats.newToday} icon="✨" variant="highlight" />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Recent Runs */}
          <div className="lg:col-span-1 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white mb-4">Recent Agent Runs</h2>
            <div className="space-y-3">
              {data.runLogs.map((run) => (
                <div key={run.id} className="flex items-center justify-between p-3 bg-slate-50 dark:bg-slate-700/50 rounded-lg">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-slate-900 dark:text-white capitalize">{run.agent.replace('-', ' ')}</span>
                      <span className={`px-2 py-0.5 text-xs rounded-full ${getStatusBadge(run.status)}`}>{run.status}</span>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      {formatDate(run.startedAt)} • {run.signalsNew} new signals • {run.opportunitiesNew} new opps
                    </div>
                  </div>
                </div>
              ))}
              {data.runLogs.length === 0 && (
                <p className="text-slate-500 dark:text-slate-400 text-center py-4">No runs yet. Click "Run Now" below to start.</p>
              )}
            </div>
          </div>

          {/* Top Opportunities + Actions */}
          <div className="lg:col-span-2 space-y-6">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Top Opportunities</h2>
              <Link href="/opportunities" className="text-sm text-blue-600 dark:text-blue-400 hover:underline">View all →</Link>
            </div>

            <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
              {data.topOpportunities.length > 0 ? (
                <div className="divide-y divide-slate-200 dark:divide-slate-700">
                  {data.topOpportunities.map((opp) => (
                    <Link
                      key={opp.id}
                      href={`/opportunities/${opp.id}`}
                      className="flex items-center justify-between p-4 hover:bg-slate-50 dark:hover:bg-slate-700/50 transition-colors"
                    >
                      <div className="flex-1 min-w-0">
                        <h3 className="font-medium text-slate-900 dark:text-white truncate">{opp.title}</h3>
                        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 truncate">{opp.problemSummary}</p>
                        <div className="flex items-center gap-3 mt-2 text-xs text-slate-500 dark:text-slate-400">
                          <span className="px-2 py-0.5 bg-slate-100 dark:bg-slate-700 rounded">{opp.frictionType.replace('_', ' ')}</span>
                          <span>•</span>
                          <span>{opp.signalCount} signals</span>
                        </div>
                      </div>
                      <div className="text-right ml-4">
                        <div className={`text-xl font-bold ${getScoreColor(opp.latestV2Score ?? 0)}`}>
                          {((opp.latestV2Score ?? 0) * 100).toFixed(0)}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">V2 Score</div>
                      </div>
                    </Link>
                  ))}
                </div>
              ) : (
                <div className="p-8 text-center">
                  <p className="text-slate-500 dark:text-slate-400 mb-4">No opportunities yet. Run a sweep to start discovering.</p>
                </div>
              )}
            </div>

            {/* Manual Run Buttons */}
            <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6">
              <h3 className="text-lg font-semibold text-slate-900 dark:text-white mb-4">Manual Runs</h3>
              <div className="flex flex-wrap gap-4">
                <RunButton agent="daily-sweep" label="Run Daily Sweep" description="Shallow scan: Reddit, HN, GitHub (last 7-30 days)" />
                <RunButton agent="weekly-deep" label="Run Weekly Deep Sweep" description="Deep scan + pricing checks + V2 re-scoring (90 days)" />
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}

// Client components for interactive buttons
function StatCard({ title, value, icon, variant }: { title: string; value: number; icon: string; variant?: 'highlight' }) {
  return (
    <div className={`bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6 ${variant === 'highlight' ? 'border-blue-500 dark:border-blue-500' : ''}`}>
      <div className="flex items-start justify-between">
        <div>
          <p className="text-sm text-slate-500 dark:text-slate-400">{title}</p>
          <p className="text-3xl font-bold text-slate-900 dark:text-white mt-1">{value.toLocaleString()}</p>
        </div>
        <span className="text-3xl">{icon}</span>
      </div>
    </div>
  )
}

function RunButton({ agent, label, description }: { agent: string; label: string; description: string }) {
  return (
    <form action={`/api/agents/${agent}`} method="POST" className="flex-1 min-w-[200px]">
      <button type="submit" className="w-full p-4 text-left bg-slate-50 dark:bg-slate-700/50 border border-slate-200 dark:border-slate-600 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors">
        <div className="font-medium text-slate-900 dark:text-white">{label}</div>
        <div className="text-sm text-slate-500 dark:text-slate-400 mt-1">{description}</div>
      </button>
    </form>
  )
}