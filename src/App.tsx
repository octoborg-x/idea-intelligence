import { useCallback, useEffect, useRef, useState } from 'react'
import { Moon, Play, Sparkles, Sun, Telescope } from 'lucide-react'
import { AgenticProgressPanel } from './components/AgenticProgressPanel'
import { CustomPlanModal } from './components/CustomPlanModal'
import { ErrorBoundary } from './components/ErrorBoundary'
import { IncumbentsWorkspace } from './components/IncumbentsWorkspace'
import { OpportunitiesWorkspace } from './components/OpportunitiesWorkspace'
import { RunsWorkspace } from './components/RunsWorkspace'
import { SettingsWorkspace } from './components/SettingsWorkspace'
import { normalizeSettings } from './defaults'
import type {
  OpportunityStatus,
  RunLog,
  WorkspaceSnapshot,
} from './types'

type ActiveView = 'opportunities' | 'incumbents' | 'runs' | 'settings'

export function App() {
  const [view, setView] = useState<ActiveView>('opportunities')
  const [workspace, setWorkspace] = useState<WorkspaceSnapshot | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selectedOppId, setSelectedOppId] = useState<string | null>(null)
  const [activeRun, setActiveRun] = useState<RunLog | null>(null)
  const [customPlanOpen, setCustomPlanOpen] = useState(false)
  const [darkMode, setDarkMode] = useState(() => {
    if (typeof window === 'undefined') return false
    return localStorage.getItem('radar-theme') === 'dark'
  })

  const eventSourceRef = useRef<EventSource | null>(null)

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode)
    localStorage.setItem('radar-theme', darkMode ? 'dark' : 'light')
  }, [darkMode])

  const loadWorkspace = useCallback(async () => {
    try {
      const res = await fetch('/api/workspace')
      if (!res.ok) throw new Error('Failed to load workspace data')
      const data = (await res.json()) as WorkspaceSnapshot
      const opportunities = Array.isArray(data.opportunities) ? data.opportunities : []
      setWorkspace({
        ...data,
        stats: data.stats ?? { opportunities: 0, signals: 0, incumbents: 0, newToday: 0, plansCreated: 0 },
        opportunities,
        incumbents: Array.isArray(data.incumbents) ? data.incumbents : [],
        runs: Array.isArray(data.runs) ? data.runs : [],
        customPlans: Array.isArray(data.customPlans) ? data.customPlans : [],
        settings: normalizeSettings(data.settings),
      })
      setSelectedOppId((prev) => prev ?? opportunities[0]?.id ?? null)
      setActiveRun((prev) => (prev ? data.runs.find((r) => r.id === prev.id) ?? prev : prev))
      setError('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach server')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadWorkspace()
    return () => {
      eventSourceRef.current?.close()
    }
  }, [loadWorkspace])

  const subscribeToRun = useCallback(
    (initialRun: RunLog) => {
      eventSourceRef.current?.close()
      setActiveRun(initialRun)

      const es = new EventSource(`/api/runs/${initialRun.id}/stream`)
      eventSourceRef.current = es

      es.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data) as { type: 'update' | 'done'; run: RunLog }
          setActiveRun(payload.run)
          setWorkspace((prev) => {
            if (!prev) return prev
            const exists = prev.runs.some((r) => r.id === payload.run.id)
            const runs = exists
              ? prev.runs.map((r) => (r.id === payload.run.id ? payload.run : r))
              : [payload.run, ...prev.runs]
            return { ...prev, runs }
          })

          if (payload.type === 'done') {
            es.close()
            eventSourceRef.current = null
            void loadWorkspace()
          }
        } catch {
          // Ignore malformed keepalive frames
        }
      }

      es.onerror = () => {
        es.close()
        eventSourceRef.current = null
        // Resync from the server: the stream may drop on restarts/proxy timeouts.
        void loadWorkspace()
      }
    },
    [loadWorkspace]
  )

  const triggerAgent = async (
    endpoint: '/api/agents/daily-sweep' | '/api/agents/weekly-deep' | '/api/agents/execution-plan',
    body?: Record<string, unknown>
  ) => {
    setError('')
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      })
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}))
        throw new Error(errData.error || 'Failed to launch agent workflow')
      }
      const data = (await res.json()) as { run: RunLog }
      subscribeToRun(data.run)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start agent run')
    }
  }

  const handleStopRun = async (runId: string) => {
    try {
      await fetch('/api/agents/stop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ runId }),
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to stop run')
    }
  }

  const handleUpdateOpportunityStatus = async (id: string, status: OpportunityStatus) => {
    const res = await fetch(`/api/opportunities/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    })
    if (res.ok) {
      await loadWorkspace()
    }
  }

  const isAgentRunning = activeRun?.status === 'running'

  const navItems: Array<{ id: ActiveView; label: string }> = [
    { id: 'opportunities', label: 'Opportunities' },
    { id: 'incumbents', label: 'Incumbents' },
    { id: 'runs', label: 'Run History' },
    { id: 'settings', label: 'Settings' },
  ]

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur-sm">
        <div className="max-w-[1320px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-element Brand Wordmark */}
          <button
            type="button"
            onClick={() => setView('opportunities')}
            className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Opportunity Radar
          </button>

          {/* Zone 2: 4 Clean Single-Line Nav Links */}
          <nav
            aria-label="Primary workspace navigation"
            className="hidden md:flex items-center gap-6"
          >
            {navItems.map((item) => {
              const active = view === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setView(item.id)}
                  className={`text-sm font-medium py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-blue-600 text-slate-900 dark:text-slate-100'
                      : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              )
            })}
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => void triggerAgent('/api/agents/daily-sweep')}
              disabled={isAgentRunning}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              Run Daily Sweep
            </button>
          </div>
        </div>

        {/* Mobile navigation strip */}
        <div className="md:hidden border-t border-slate-100 dark:border-slate-800 px-4 py-2 flex items-center gap-2 overflow-x-auto">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setView(item.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
                view === item.id
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      <main className="max-w-[1320px] mx-auto px-6 py-6 space-y-6">
        {/* Workspace Toolbar */}
        <div key="toolbar" className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
              SaaS Opportunity Discovery
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              Single-page intelligence workspace tracking incumbent friction across Hacker News,
              GitHub, and pricing pages.
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              onClick={() => void triggerAgent('/api/agents/weekly-deep')}
              disabled={isAgentRunning}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Telescope className="h-3.5 w-3.5" />
              Weekly Deep Audit
            </button>

            <button
              type="button"
              onClick={() => setCustomPlanOpen(true)}
              disabled={isAgentRunning}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Plan Custom Idea
            </button>

            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {error && (
          <div key="error-banner" className="p-3.5 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-sm text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {/* Live Agentic Progress Panel */}
        {activeRun && (
          <AgenticProgressPanel
            key="run-progress"
            run={activeRun}
            onStop={handleStopRun}
            onDismiss={() => setActiveRun(null)}
          />
        )}

        {/* 4-Column Flat KPI Strip */}
        {workspace && (
          <div key="kpi-strip" className="grid grid-cols-2 lg:grid-cols-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
            <div className="px-5 py-4">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Opportunities
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                {workspace.stats.opportunities}
              </div>
            </div>
            <div className="px-5 py-4">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Signals Collected
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                {workspace.stats.signals}
              </div>
            </div>
            <div className="px-5 py-4">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Active Incumbents
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                {workspace.stats.incumbents}
              </div>
            </div>
            <div className="px-5 py-4">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Execution Plans
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                {workspace.stats.plansCreated}
              </div>
            </div>
          </div>
        )}

        {/* Main View Area */}
        <div key="workspace-view">
        {loading || !workspace ? (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 space-y-3">
            {!loading && (
              <div className="flex flex-wrap items-center justify-between gap-3 pb-1">
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Workspace data could not be loaded.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setLoading(true)
                    void loadWorkspace()
                  }}
                  className="px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors"
                >
                  Retry
                </button>
              </div>
            )}
            <div className="h-5 w-48 bg-slate-100 dark:bg-slate-800 rounded animate-pulse" />
            <div className="h-12 w-full bg-slate-100 dark:bg-slate-800 rounded animate-pulse" />
            <div className="h-12 w-full bg-slate-100 dark:bg-slate-800 rounded animate-pulse" />
          </div>
        ) : (
        <ErrorBoundary key={view}>
        {view === 'opportunities' ? (
          <OpportunitiesWorkspace
            opportunities={workspace.opportunities}
            customPlans={workspace.customPlans}
            selectedId={selectedOppId}
            onSelect={setSelectedOppId}
            onUpdateStatus={handleUpdateOpportunityStatus}
            onGeneratePlan={(opportunityId) =>
              triggerAgent('/api/agents/execution-plan', { opportunityId })
            }
            onRunDailySweep={() => triggerAgent('/api/agents/daily-sweep')}
            isAgentRunning={Boolean(isAgentRunning)}
          />
        ) : view === 'incumbents' ? (
          <IncumbentsWorkspace
            incumbents={workspace.incumbents}
            onRefresh={loadWorkspace}
          />
        ) : view === 'runs' ? (
          <RunsWorkspace
            runs={workspace.runs}
            onStopRun={handleStopRun}
            onSelectRunForTrace={(run) => subscribeToRun(run)}
          />
        ) : (
          <SettingsWorkspace settings={workspace.settings} onRefresh={loadWorkspace} />
        )}
        </ErrorBoundary>
        )}
        </div>
      </main>

      <CustomPlanModal
        open={customPlanOpen}
        onClose={() => setCustomPlanOpen(false)}
        onSubmit={async (payload) => {
          await triggerAgent('/api/agents/execution-plan', payload)
          setView('opportunities')
        }}
      />
    </div>
  )
}

export default App
