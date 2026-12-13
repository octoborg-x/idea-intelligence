import { useState } from 'react'
import { AlertCircle, CheckCircle2, Loader2, MinusCircle, Square } from 'lucide-react'
import type { RunLog } from '../types'

interface RunsWorkspaceProps {
  runs: RunLog[]
  onStopRun: (runId: string) => void
  onSelectRunForTrace: (run: RunLog) => void
}

const AGENT_LABELS: Record<RunLog['agent'], string> = {
  'daily-sweep': 'Daily Signal Sweep',
  'weekly-deep': 'Weekly Deep Audit',
  'execution-planner': 'Execution Plan Synthesis',
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

function formatDuration(startedAt: string, completedAt: string | null): string {
  const start = new Date(startedAt).getTime()
  const end = completedAt ? new Date(completedAt).getTime() : Date.now()
  const diff = Math.max(0, end - start)
  if (diff < 1000) return `${diff}ms`
  return `${(diff / 1000).toFixed(1)}s`
}

export function RunsWorkspace({
  runs,
  onStopRun,
  onSelectRunForTrace,
}: RunsWorkspaceProps) {
  const [expandedRunId, setExpandedRunId] = useState<string | null>(runs?.[0]?.id ?? null)

  if (!runs || runs.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center">
        <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          No agent runs recorded yet
        </h3>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Start a Daily Sweep, Weekly Deep Audit, or Execution Plan to watch each backend step run
          live.
        </p>
      </div>
    )
  }

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
      <div className="divide-y divide-slate-100 dark:divide-slate-800">
        {runs.map((run) => {
          const isExpanded = expandedRunId === run.id
          const isRunning = run.status === 'running'
          const progress =
            run.totalSteps > 0 ? Math.round((run.completedSteps / run.totalSteps) * 100) : 0

          return (
            <div key={run.id} className="transition-colors">
              <div
                onClick={() => setExpandedRunId(isExpanded ? null : run.id)}
                className="px-5 py-4 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {isRunning ? (
                    <Loader2 className="h-4 w-4 text-blue-600 animate-spin shrink-0" />
                  ) : run.status === 'completed' ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  ) : run.status === 'failed' ? (
                    <AlertCircle className="h-4 w-4 text-red-600 dark:text-red-400 shrink-0" />
                  ) : (
                    <MinusCircle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  )}

                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {AGENT_LABELS[run.agent] ?? 'Agent Run'}
                      </span>
                      <span className="text-xs capitalize text-slate-500 dark:text-slate-400">
                        {run.status}
                      </span>
                    </div>
                    <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                      {formatDate(run.startedAt)} · {formatDuration(run.startedAt, run.completedAt)} ·{' '}
                      {run.signalsFetched} inspected / {run.signalsNew} new · {run.opportunitiesNew}{' '}
                      opps
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <div className="hidden sm:flex items-center gap-2">
                    <div className="w-24 h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div className="h-full bg-blue-600" style={{ width: `${progress}%` }} />
                    </div>
                    <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {run.completedSteps}/{run.totalSteps}
                    </span>
                  </div>

                  {isRunning && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        onStopRun(run.id)
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/50"
                    >
                      <Square className="h-3 w-3 fill-current" />
                      Stop
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      onSelectRunForTrace(run)
                    }}
                    className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                  >
                    Pin Live Trace
                  </button>
                </div>
              </div>

              {isExpanded && (
                <div className="px-5 pb-4 pt-1 bg-slate-50/50 dark:bg-slate-950/40 border-t border-slate-100 dark:border-slate-800/80 space-y-2">
                  {(run.stepDetails ?? []).map((s, idx) => (
                    <div
                      key={s.id}
                      className="flex items-start justify-between gap-4 py-1.5 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-mono tabular-nums text-slate-400 mr-2">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span className="font-medium text-slate-800 dark:text-slate-200">
                          {s.step}
                        </span>
                        {s.details && (
                          <span className="text-slate-500 dark:text-slate-400 ml-2">
                            — {s.details}
                          </span>
                        )}
                      </div>
                      <span className="font-mono tabular-nums text-slate-400 shrink-0 capitalize">
                        {s.status}
                        {s.durationMs !== null ? ` · ${s.durationMs}ms` : ''}
                      </span>
                    </div>
                  ))}
                  {run.error && (
                    <div className="mt-2 p-2.5 rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
                      {run.error}
                    </div>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
