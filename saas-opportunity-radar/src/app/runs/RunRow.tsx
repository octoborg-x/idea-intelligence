'use client'

import { useState } from 'react'
import { formatDate, formatDuration, getStatusBadge } from './utils'
import { stopRun } from '@/lib/api'
import type { RunData } from './RunDetailModal'

interface RunRowProps {
  run: RunData
}

export function RunRow({ run }: RunRowProps) {
  const [isStopping, setIsStopping] = useState(false)
  const [showDetail, setShowDetail] = useState(false)

  const progress = run.totalSteps ? Math.round(((run.completedSteps ?? 0) / run.totalSteps) * 100) : 0
  const isRunning = run.status === 'running'

  const handleStop = async () => {
    setIsStopping(true)
    try {
      await stopRun(run.id)
      setShowDetail(true)
    } catch (e) {
      console.error('Failed to stop run:', e)
    } finally {
      setIsStopping(false)
    }
  }

  return (
    <div className="px-6 py-4 grid grid-cols-1 md:grid-cols-7 gap-4 items-center hover:bg-slate-50 dark:hover:bg-slate-700/50 cursor-pointer" onClick={() => setShowDetail(true)}>
      <div className="font-medium text-slate-900 dark:text-white capitalize">{run.agent.replace('-', ' ')}</div>
      <div>
        <span className={`px-2 py-1 text-xs rounded-full ${getStatusBadge(run.status)}`}>
          {run.status}
        </span>
      </div>
      <div className="text-sm text-slate-600 dark:text-slate-400">{formatDate(run.startedAt)}</div>
      <div className="text-sm text-slate-600 dark:text-slate-400">{formatDuration(run.startedAt, run.completedAt)}</div>
      <div className="text-sm text-slate-600 dark:text-slate-400">
        {run.signalsFetched ?? 0} fetched, {run.signalsNew ?? 0} new
      </div>
      <div className="text-sm text-slate-600 dark:text-slate-400">
        {run.opportunitiesNew ?? 0} new, {run.opportunitiesUpdated ?? 0} updated
      </div>
      <div className="flex items-center gap-3">
        <div className="flex-1 min-w-0">
          <div className="h-2 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
            <div 
              className="h-full bg-blue-600 transition-all duration-300" 
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 text-right">
            {run.completedSteps ?? 0} / {run.totalSteps ?? 0} steps
          </div>
        </div>
        {isRunning && (
          <button
            onClick={(e) => { e.stopPropagation(); handleStop(); }}
            disabled={isStopping}
            className="px-3 py-1.5 text-xs bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400 rounded hover:bg-red-200 dark:hover:bg-red-900/50 disabled:opacity-50 transition-colors"
          >
            {isStopping ? 'Stopping...' : 'Stop'}
          </button>
        )}
        {run.currentStep && (
          <span className="text-xs text-slate-500 dark:text-slate-400 max-w-[200px] truncate block md:hidden">
            {run.currentStep}
          </span>
        )}
      </div>
    </div>
  )
}