'use client'

import { useState, useEffect } from 'react'
import { X, ChevronDown, ChevronUp, Play, Pause, StopCircle, CheckCircle, AlertCircle, Clock, Loader2, Zap, BarChart2, GitBranch, MessageSquare, Code, Globe, DollarSign, TrendingUp, TrendingDown } from 'lucide-react'
import { getStatusBadge, getStatusColor, formatDate, formatDuration } from './utils'

interface StepDetail {
  step: string
  status: 'pending' | 'running' | 'completed' | 'failed' | 'skipped'
  details: string
  startedAt: string | null
  completedAt: string | null
}

// For database compatibility
export type StepDetailDB = StepDetail[]
export type { StepDetail }

export interface RunData {
  id: string
  agent: string
  status: string
  startedAt: string | Date
  completedAt: string | Date | null
  signalsFetched: number | null
  signalsNew: number | null
  opportunitiesNew: number | null
  opportunitiesUpdated: number | null
  error: string | null
  metadata: any
  currentStep: string | null
  totalSteps: number | null
  completedSteps: number | null
  stepDetails: StepDetail[]
}

interface RunDetailModalProps {
  runs: RunData[]
}

const SOURCE_CONFIG: Record<string, { icon: string; color: string; bgColor: string; name: string }> = {
  reddit: { icon: '🔴', color: 'text-orange-600', bgColor: 'bg-orange-100 dark:bg-orange-900/30', name: 'Reddit' },
  hackernews: { icon: '🟠', color: 'text-orange-500', bgColor: 'bg-orange-100 dark:bg-orange-900/30', name: 'Hacker News' },
  github: { icon: '🐙', color: 'text-slate-700 dark:text-slate-300', bgColor: 'bg-slate-100 dark:bg-slate-800', name: 'GitHub' },
  pricing: { icon: '💰', color: 'text-green-600', bgColor: 'bg-green-100 dark:bg-green-900/30', name: 'Pricing' },
  web: { icon: '🌐', color: 'text-blue-600', bgColor: 'bg-blue-100 dark:bg-blue-900/30', name: 'Web Search' },
}

function getStepIcon(step: string) {
  if (step.includes('Reddit')) return MessageSquare
  if (step.includes('Hacker News') || step.includes('HN')) return Zap
  if (step.includes('GitHub Repos')) return GitBranch
  if (step.includes('GitHub Issues')) return Code
  if (step.includes('Pricing')) return DollarSign
  if (step.includes('Analyze') || step.includes('Re-score') || step.includes('Cluster')) return BarChart2
  return Globe
}

function getStatusIcon(status: string) {
  switch (status) {
    case 'completed': return CheckCircle
    case 'running': return Loader2
    case 'failed': return AlertCircle
    case 'skipped': return Clock
    case 'pending': return Clock
    default: return Clock
  }
}

function getSourceFromStep(step: string): string {
  if (step.includes('Reddit')) return 'reddit'
  if (step.includes('Hacker News') || step.includes('HN')) return 'hackernews'
  if (step.includes('GitHub')) return 'github'
  if (step.includes('Pricing')) return 'pricing'
  if (step.includes('Analyze') || step.includes('Re-score') || step.includes('Cluster')) return 'web'
  return 'web'
}

export default function RunDetailModal({ runs }: RunDetailModalProps) {
  const [selectedRun, setSelectedRun] = useState<RunData | null>(null)
  const [isOpen, setIsOpen] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)

  // Check for running runs to auto-refresh
  useEffect(() => {
    const runningRun = runs.find(r => r.status === 'running')
    if (runningRun) {
      const interval = setInterval(() => {
        setRefreshKey(k => k + 1)
      }, 3000)
      return () => clearInterval(interval)
    }
  }, [runs])

  const handleRowClick = (run: RunData) => {
    setSelectedRun(run)
    setIsOpen(true)
  }

  if (!isOpen || !selectedRun) return null

  const progress = selectedRun.totalSteps ? Math.round((selectedRun.completedSteps || 0) / selectedRun.totalSteps * 100) : 0
  const isRunning = selectedRun.status === 'running'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={() => setIsOpen(false)}>
      <div 
        className="w-full max-w-4xl max-h-[90vh] bg-white dark:bg-slate-900 rounded-xl shadow-2xl overflow-hidden flex flex-col"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50">
          <div className="flex items-center gap-4">
            <div className="p-2 bg-blue-100 dark:bg-blue-900/30 rounded-lg">
              <span className="text-2xl">📊</span>
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white capitalize">
                {selectedRun.agent.replace('-', ' ')} Run
              </h2>
              <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
                <span className={`px-2 py-0.5 text-xs rounded-full ${getStatusBadge(selectedRun.status)}`}>
                  {selectedRun.status}
                </span>
                <span>•</span>
                <span>{new Date(selectedRun.startedAt ?? Date.now()).toLocaleString()}</span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {/* Progress bar in header */}
            <div className="hidden md:block w-48">
              <div className="h-2 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                <div 
                  className={`h-full transition-all duration-300 ${
                    selectedRun.status === 'completed' ? 'bg-green-600' :
                    selectedRun.status === 'failed' ? 'bg-red-600' :
                    selectedRun.status === 'stopped' ? 'bg-orange-600' :
                    'bg-blue-600'
                  }`} 
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
            <button 
              onClick={() => setIsOpen(false)}
              className="p-2 text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-6">
          {/* Summary Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <SummaryCard 
              title="Signals Fetched" 
              value={(selectedRun.signalsFetched ?? 0).toLocaleString()} 
              icon={<Zap className="w-6 h-6 text-yellow-500" />}
              color="yellow"
            />
            <SummaryCard 
              title="New Signals" 
              value={(selectedRun.signalsNew ?? 0).toLocaleString()} 
              icon={<MessageSquare className="w-6 h-6 text-green-500" />}
              color="green"
            />
            <SummaryCard 
              title="New Opportunities" 
              value={(selectedRun.opportunitiesNew ?? 0).toLocaleString()} 
              icon={<TrendingUp className="w-6 h-6 text-blue-500" />}
              color="blue"
            />
            <SummaryCard 
              title="Updated Opportunities" 
              value={(selectedRun.opportunitiesUpdated ?? 0).toLocaleString()} 
              icon={<TrendingDown className="w-6 h-6 text-purple-500" />}
              color="purple"
            />
          </div>

          {/* Progress Overview */}
          <div className="bg-slate-50 dark:bg-slate-800/50 rounded-xl p-4 border border-slate-200 dark:border-slate-700">
            <h3 className="font-semibold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
              <BarChart2 className="w-5 h-5 text-blue-600" />
              Step Progress
            </h3>
            
            <div className="mb-4">
              <div className="flex justify-between text-sm mb-2">
                <span className="text-slate-600 dark:text-slate-400">Overall Progress</span>
                <span className="font-medium text-slate-900 dark:text-white">{progress}%</span>
              </div>
              <div className="h-3 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                <div 
                  className={`h-full transition-all duration-500 ${
                    selectedRun.status === 'completed' ? 'bg-green-600' :
                    selectedRun.status === 'failed' ? 'bg-red-600' :
                    selectedRun.status === 'stopped' ? 'bg-orange-600' :
                    'bg-blue-600'
                  }`} 
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-4 text-sm">
              <div className="text-center p-3 bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
                <div className="text-2xl font-bold text-blue-600 dark:text-blue-400">{selectedRun.completedSteps || 0}</div>
                <div className="text-slate-500 dark:text-slate-400">Completed</div>
              </div>
              <div className="text-center p-3 bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
                <div className="text-2xl font-bold text-slate-500 dark:text-slate-400">{selectedRun.totalSteps || 0}</div>
                <div className="text-slate-500 dark:text-slate-400">Total Steps</div>
              </div>
              <div className="text-center p-3 bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
                <div className="text-2xl font-bold text-slate-500 dark:text-slate-400">
                  {(selectedRun.totalSteps || 0) - (selectedRun.completedSteps || 0)}
                </div>
                <div className="text-slate-500 dark:text-slate-400">Remaining</div>
              </div>
            </div>
          </div>

          {/* Step Details - Notebook Style */}
          <div className="space-y-3">
            <h3 className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <GitBranch className="w-5 h-5 text-blue-600" />
              Execution Steps (Notebook View)
            </h3>
            
            {selectedRun.stepDetails && selectedRun.stepDetails.length > 0 ? (
              selectedRun.stepDetails.map((step, index) => {
                const StepIcon = getStepIcon(step.step)
                const sourceConfig = SOURCE_CONFIG[getSourceFromStep(step.step)]
                const StatusIcon = getStatusIcon(step.status)
                
                return (
                  <StepNotebookCell 
                    key={index}
                    index={index + 1}
                    step={step}
                    StepIcon={StepIcon}
                    StatusIcon={StatusIcon}
                    sourceConfig={sourceConfig}
                    isCurrent={step.status === 'running'}
                  />
                )
              })
            ) : (
              <div className="text-center py-8 text-slate-500 dark:text-slate-400">
                <p>No step details available for this run.</p>
                <p className="text-sm mt-1">This run may have been created before step tracking was enabled.</p>
              </div>
            )}
          </div>

          {/* Error Display */}
          {selectedRun.error && (
            <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl p-4">
              <h3 className="font-semibold text-red-800 dark:text-red-300 mb-2 flex items-center gap-2">
                <AlertCircle className="w-5 h-5" />
                Error Details
              </h3>
              <pre className="text-sm text-red-700 dark:text-red-300 whitespace-pre-wrap bg-red-50/50 dark:bg-red-900/10 p-3 rounded-lg overflow-x-auto">
                {selectedRun.error}
              </pre>
            </div>
          )}

          {/* Metadata */}
          {selectedRun.metadata && Object.keys(selectedRun.metadata).length > 0 && (
            <details className="group">
              <summary className="font-medium text-slate-700 dark:text-slate-300 cursor-pointer flex items-center gap-2 p-3 bg-slate-50 dark:bg-slate-800/50 rounded-lg border border-slate-200 dark:border-slate-700">
                <Code className="w-5 h-5" />
                Raw Metadata
                <ChevronDown className="w-4 h-4 ml-auto transition-transform group-open:rotate-180" />
              </summary>
              <pre className="mt-3 p-3 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap overflow-x-auto">
                {JSON.stringify(selectedRun.metadata, null, 2)}
              </pre>
            </details>
          )}
        </div>

        {/* Footer Actions */}
        <div className="p-4 border-t border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 flex justify-end gap-3">
          <button 
            onClick={() => setIsOpen(false)}
            className="px-4 py-2 text-slate-700 dark:text-slate-300 font-medium rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
          >
            Close
          </button>
          {isRunning && (
            <button 
              onClick={async () => {
                try {
                  await fetch('/api/agents/stop', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ runId: selectedRun.id }),
                  })
                  setRefreshKey(k => k + 1)
                } catch (e) {
                  console.error('Failed to stop:', e)
                }
              }}
              className="px-4 py-2 text-red-700 dark:text-red-300 font-medium rounded-lg bg-red-100 dark:bg-red-900/30 hover:bg-red-200 dark:hover:bg-red-900/50 transition-colors flex items-center gap-2"
            >
              <StopCircle className="w-4 h-4" />
              Stop Run
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

function SummaryCard({ title, value, icon, color }: { title: string; value: string; icon: React.ReactNode; color: string }) {
  const colorMap: Record<string, string> = {
    yellow: 'bg-yellow-100 dark:bg-yellow-900/30 text-yellow-800 dark:text-yellow-300',
    green: 'bg-green-100 dark:bg-green-900/30 text-green-800 dark:text-green-300',
    blue: 'bg-blue-100 dark:bg-blue-900/30 text-blue-800 dark:text-blue-300',
    purple: 'bg-purple-100 dark:bg-purple-900/30 text-purple-800 dark:text-purple-300',
  }
  
  return (
    <div className={`p-4 rounded-xl border border-slate-200 dark:border-slate-700 ${colorMap[color]} bg-white/50 dark:bg-slate-800/50`}>
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-medium text-slate-600 dark:text-slate-400">{title}</p>
          <p className="text-2xl font-bold mt-1">{value}</p>
        </div>
        <div className="p-2 bg-white/50 dark:bg-slate-800/50 rounded-lg">{icon}</div>
      </div>
    </div>
  )
}

function StepNotebookCell({ 
  index, 
  step, 
  StepIcon, 
  StatusIcon, 
  sourceConfig,
  isCurrent 
}: { 
  index: number
  step: StepDetail
  StepIcon: React.ComponentType<{ className?: string }>
  StatusIcon: React.ComponentType<{ className?: string }>
  sourceConfig: { icon: string; color: string; bgColor: string; name: string }
  isCurrent: boolean
}) {
  const duration = formatDuration(step.startedAt, step.completedAt)
  
  return (
    <div className={`relative bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden ${isCurrent ? 'ring-2 ring-blue-500/50 animate-pulse' : ''}`}>
      {/* Left colored bar */}
      <div className="absolute left-0 top-0 bottom-0 w-1" style={{ backgroundColor: sourceConfig.color.replace('text-', '') }} />
      
      <div className="p-4 pl-6">
        {/* Step Header */}
        <div className="flex items-start gap-4 mb-3">
          {/* Step number and source chip */}
          <div className="flex items-center gap-3 flex-shrink-0">
            <span className="text-xs font-mono text-slate-400 dark:text-slate-500 w-6 text-right">#{index}</span>
            <StepIcon className="w-5 h-5 text-slate-500" />
            <span className={`px-2 py-0.5 text-xs font-medium rounded-full ${sourceConfig.bgColor} ${sourceConfig.color}`}>
              {sourceConfig.icon} {sourceConfig.name}
            </span>
          </div>
          
          {/* Step title */}
          <div className="flex-1 min-w-0">
            <h4 className="font-medium text-slate-900 dark:text-white truncate">{step.step}</h4>
            {step.details && (
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 truncate">{step.details}</p>
            )}
          </div>
          
          {/* Status and timing */}
          <div className="flex items-center gap-3 flex-shrink-0">
            <div className="flex items-center gap-1.5" style={{ color: getStatusColor(step.status).split(' ')[0] }}>
              <StatusIcon className={`w-4 h-4 ${getStatusColor(step.status)}`} />
              <span className="text-sm font-medium capitalize">{step.status}</span>
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 font-mono whitespace-nowrap">
              {duration}
            </div>
          </div>
        </div>
        
        {/* Progress bar for current step */}
        {isCurrent && (
          <div className="h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
            <div className="h-full bg-blue-600 animate-pulse" style={{ width: '100%' }} />
          </div>
        )}
        
        {/* Timestamps */}
        <div className="flex items-center gap-4 mt-3 pt-3 border-t border-slate-100 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400">
          {step.startedAt && (
            <span className="flex items-center gap-1">
              <Clock className="w-3 h-3" />
              Started: {new Date(step.startedAt).toLocaleTimeString()}
            </span>
          )}
          {step.completedAt && (
            <span className="flex items-center gap-1">
              <CheckCircle className="w-3 h-3" />
              Completed: {new Date(step.completedAt).toLocaleTimeString()}
            </span>
          )}
          {!step.startedAt && step.status === 'pending' && (
            <span className="flex items-center gap-1 text-slate-400">
              <Clock className="w-3 h-3" />
              Not started yet
            </span>
          )}
        </div>
      </div>
    </div>
  )
}