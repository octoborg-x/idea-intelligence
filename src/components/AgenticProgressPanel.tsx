import { useEffect, useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Loader2,
  MinusCircle,
  Square,
  X,
} from 'lucide-react'
import type { RunLog, StepDetail } from '../types'

interface AgenticProgressPanelProps {
  run: RunLog
  onStop: (runId: string) => void
  onDismiss: () => void
}

const AGENT_TITLES: Record<RunLog['agent'], string> = {
  'daily-sweep': 'Daily Signal Sweep',
  'weekly-deep': 'Weekly Deep Audit',
  'execution-planner': 'Execution Plan Synthesis',
}

function formatDurationMs(ms: number | null): string {
  if (ms == null || ms < 0) return '—'
  if (ms < 1000) return `${ms}ms`
  return `${(ms / 1000).toFixed(1)}s`
}

function StepIcon({ status }: { status: StepDetail['status'] }) {
  if (status === 'completed') {
    return <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
  }
  if (status === 'running') {
    return <Loader2 className="h-4 w-4 text-blue-600 dark:text-blue-400 animate-spin shrink-0" />
  }
  if (status === 'failed') {
    return <AlertCircle className="h-4 w-4 text-red-600 dark:text-red-400 shrink-0" />
  }
  if (status === 'skipped') {
    return <MinusCircle className="h-4 w-4 text-slate-400 dark:text-slate-500 shrink-0" />
  }
  return <Clock className="h-4 w-4 text-slate-300 dark:text-slate-600 shrink-0" />
}

export function AgenticProgressPanel({ run, onStop, onDismiss }: AgenticProgressPanelProps) {
  const [expanded, setExpanded] = useState(true)
  const [elapsedMs, setElapsedMs] = useState(0)

  useEffect(() => {
    const start = new Date(run.startedAt).getTime()
    if (run.status !== 'running') {
      const end = run.completedAt ? new Date(run.completedAt).getTime() : Date.now()
      setElapsedMs(Math.max(0, end - start))
      return
    }

    const update = () => setElapsedMs(Math.max(0, Date.now() - start))
    update()
    const id = setInterval(update, 150)
    return () => clearInterval(id)
  }, [run.startedAt, run.completedAt, run.status])

  const progress =
    run.totalSteps > 0 ? Math.round((run.completedSteps / run.totalSteps) * 100) : 0
  const isRunning = run.status === 'running'

  const statusTone =
    run.status === 'completed'
      ? 'text-emerald-700 dark:text-emerald-400'
      : run.status === 'failed'
      ? 'text-red-700 dark:text-red-400'
      : run.status === 'stopped'
      ? 'text-amber-700 dark:text-amber-400'
      : 'text-blue-700 dark:text-blue-400'

  const barTone =
    run.status === 'completed'
      ? 'bg-emerald-600'
      : run.status === 'failed'
      ? 'bg-red-600'
      : run.status === 'stopped'
      ? 'bg-amber-500'
      : 'bg-blue-600'

  return (
    <section
      aria-label="Live agent workflow progress"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
    >
      <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-3 min-w-0">
          {isRunning ? (
            <Loader2 className="h-4 w-4 text-blue-600 dark:text-blue-400 animate-spin shrink-0" />
          ) : run.status === 'completed' ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          ) : run.status === 'failed' ? (
            <AlertCircle className="h-4 w-4 text-red-600 dark:text-red-400 shrink-0" />
          ) : (
            <MinusCircle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {AGENT_TITLES[run.agent] ?? 'Agent Run'}
              </h2>
              <span className={`text-xs font-medium capitalize ${statusTone}`}>
                {run.status}
              </span>
              <span className="text-xs text-slate-400" aria-hidden="true">
                ·
              </span>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {run.completedSteps}/{run.totalSteps} steps · {(elapsedMs / 1000).toFixed(1)}s
              </span>
            </div>
            {run.currentStep && isRunning && (
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 truncate">
                Currently executing: {run.currentStep}
              </p>
            )}
            {!isRunning && (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                {run.signalsFetched} signals inspected · {run.signalsNew} new signals ·{' '}
                {run.opportunitiesNew} new opportunities · {run.opportunitiesUpdated} updated
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="hidden sm:flex items-center gap-2.5 mr-2">
            <div className="w-32 h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-200 ${barTone}`}
                style={{ width: `${progress}%` }}
              />
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 w-9 text-right">
              {progress}%
            </span>
          </div>

          {isRunning && (
            <button
              type="button"
              onClick={() => onStop(run.id)}
              disabled={run.stopRequested}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Square className="h-3 w-3 fill-current" />
              {run.stopRequested ? 'Stopping' : 'Stop'}
            </button>
          )}

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-label={expanded ? 'Collapse steps' : 'Expand steps'}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>

          {!isRunning && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Dismiss progress panel"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {expanded && (
        <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
          {(run.stepDetails ?? []).map((step, index) => (
            <div
              key={step.id}
              className={`px-5 py-3 flex items-start justify-between gap-4 transition-colors ${
                step.status === 'running'
                  ? 'bg-blue-50/50 dark:bg-blue-950/20'
                  : 'bg-transparent'
              }`}
            >
              <div className="flex items-start gap-3 min-w-0">
                <span className="text-xs font-mono tabular-nums text-slate-400 dark:text-slate-500 pt-0.5 w-5 shrink-0">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <div className="pt-0.5">
                  <StepIcon status={step.status} />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`text-sm font-medium ${
                        step.status === 'pending'
                          ? 'text-slate-400 dark:text-slate-500'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {step.step}
                    </span>
                    <span className="text-xs text-slate-400 dark:text-slate-500">
                      {step.description}
                    </span>
                  </div>
                  {step.details && (
                    <p
                      className={`text-xs mt-1 ${
                        step.status === 'failed'
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {step.details}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-3 shrink-0 text-xs font-mono tabular-nums text-slate-400 dark:text-slate-500 pt-0.5">
                <span className="capitalize">{step.status}</span>
                <span>{formatDurationMs(step.durationMs)}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
