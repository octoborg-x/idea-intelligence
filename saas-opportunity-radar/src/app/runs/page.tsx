import { db } from '@/db/client'
import { runLogs } from '@/db/schema'
import { desc } from 'drizzle-orm'
import Link from 'next/link'

async function getRuns() {
  return db.select().from(runLogs).orderBy(desc(runLogs.startedAt)).limit(100)
}

function getStatusBadge(status: string) {
  const styles: Record<string, string> = {
    running: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-400',
    completed: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400',
    failed: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400',
  }
  return styles[status] || 'bg-slate-100 text-slate-800 dark:bg-slate-700 dark:text-slate-300'
}

function formatDate(date: Date | string) {
  const d = new Date(date)
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function formatDuration(startedAt: Date | string, completedAt: Date | string | null) {
  const start = new Date(startedAt).getTime()
  const end = completedAt ? new Date(completedAt).getTime() : Date.now()
  const diff = end - start
  const seconds = Math.floor(diff / 1000)
  const minutes = Math.floor(seconds / 60)
  const hours = Math.floor(minutes / 60)
  
  if (hours > 0) return `${hours}h ${minutes % 60}m`
  if (minutes > 0) return `${minutes}m ${seconds % 60}s`
  return `${seconds}s`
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
              <div className="px-6 py-4 font-medium text-slate-500 dark:text-slate-400 grid grid-cols-1 md:grid-cols-6 gap-4">
                <span>Agent</span>
                <span>Status</span>
                <span>Started</span>
                <span>Duration</span>
                <span>Signals</span>
                <span>Opportunities</span>
              </div>
              
              {runs.map((run) => (
                <div key={run.id} className="px-6 py-4 grid grid-cols-1 md:grid-cols-6 gap-4 items-center hover:bg-slate-50 dark:hover:bg-slate-700/50">
                  <div className="font-medium text-slate-900 dark:text-white capitalize">{run.agent.replace('-', ' ')}</div>
                  <div>
                    <span className={`px-2 py-1 text-xs rounded-full ${getStatusBadge(run.status)}`}>{run.status}</span>
                  </div>
                  <div className="text-sm text-slate-600 dark:text-slate-400">{formatDate(run.startedAt)}</div>
                  <div className="text-sm text-slate-600 dark:text-slate-400">{formatDuration(run.startedAt, run.completedAt)}</div>
                  <div className="text-sm text-slate-600 dark:text-slate-400">
                    {run.signalsFetched} fetched, {run.signalsNew} new
                  </div>
                  <div className="text-sm text-slate-600 dark:text-slate-400">
                    {run.opportunitiesNew} new, {run.opportunitiesUpdated} updated
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-8 text-center">
              <p className="text-slate-500 dark:text-slate-400">No runs recorded yet.</p>
            </div>
          )}
        </div>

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