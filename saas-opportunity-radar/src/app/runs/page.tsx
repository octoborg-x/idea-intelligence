import { db } from '@/db/client'
import { runLogs } from '@/db/schema'
import { desc } from 'drizzle-orm'
import Link from 'next/link'
import RunDetailModal, { RunData, StepDetail } from './RunDetailModal'
import { RunRow } from './RunRow'
import { formatDate } from './utils'

async function getRuns(): Promise<RunData[]> {
  const rawRuns = await db.select().from(runLogs).orderBy(desc(runLogs.startedAt)).limit(100)
  
  // Cast to RunData type
  return rawRuns.map(run => ({
    ...run,
    stepDetails: (run.stepDetails as unknown as StepDetail[]) || [],
  }))
}

export default async function RunsPage() {
  const runs = await getRuns()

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
                <Link href="/opportunities" className="text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white font-medium">Opportunities</Link>
                <Link href="/incumbents" className="text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white font-medium">Incumbents</Link>
                <Link href="/runs" className="text-blue-600 dark:text-blue-400 font-medium">Run Logs</Link>
                <Link href="/settings" className="text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white font-medium">Settings</Link>
              </nav>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white mb-6">Run Logs</h1>

        <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
          {runs.length > 0 ? (
            <div className="divide-y divide-slate-200 dark:divide-slate-700">
              {/* Header */}
              <div className="px-6 py-4 font-medium text-slate-500 dark:text-slate-400 grid grid-cols-1 md:grid-cols-7 gap-4">
                <span>Agent</span>
                <span>Status</span>
                <span>Started</span>
                <span>Duration</span>
                <span>Signals</span>
                <span>Opportunities</span>
                <span>Progress</span>
              </div>
              
              {runs.map((run) => (
                <RunRow key={run.id} run={run} />
              ))}
            </div>
          ) : (
            <div className="p-8 text-center">
              <p className="text-slate-500 dark:text-slate-400">No runs recorded yet.</p>
            </div>
          )}
        </div>

        <RunDetailModal runs={runs} />

        {runs.some(r => r.error) && (
          <div className="mt-6 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white mb-4">Recent Errors</h2>
            <div className="space-y-3">
              {runs.filter(r => r.error).slice(0, 10).map((run) => (
                <div key={run.id} className="p-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg">
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-medium text-red-800 dark:text-red-300 capitalize">{run.agent.replace('-', ' ')}</span>
                    <span className="text-xs text-red-600 dark:text-red-400">{formatDate(run.startedAt)}</span>
                  </div>
                  <pre className="text-sm text-red-700 dark:text-red-300 whitespace-pre-wrap">{run.error}</pre>
                  {run.metadata != null && (
                    <details className="mt-2">
                      <summary className="text-xs text-red-500 dark:text-red-400 cursor-pointer">Metadata</summary>
                      <pre className="text-xs text-red-600 dark:text-red-400 mt-2 whitespace-pre-wrap">{JSON.stringify(run.metadata as Record<string, unknown>, null, 2)}</pre>
                    </details>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  )
}

