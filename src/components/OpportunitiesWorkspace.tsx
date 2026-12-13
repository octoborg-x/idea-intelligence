import { useMemo, useState } from 'react'
import { ExternalLink, Play, Search } from 'lucide-react'
import type {
  EnrichedOpportunity,
  ExecutionPlanRecord,
  OpportunityStatus,
} from '../types'

interface OpportunitiesWorkspaceProps {
  opportunities: EnrichedOpportunity[]
  customPlans: ExecutionPlanRecord[]
  selectedId: string | null
  onSelect: (id: string) => void
  onUpdateStatus: (id: string, status: OpportunityStatus) => Promise<void>
  onGeneratePlan: (opportunityId: string) => Promise<void>
  onRunDailySweep: () => Promise<void>
  isAgentRunning: boolean
}

const STATUS_OPTIONS: Array<{ value: 'all' | OpportunityStatus; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'new', label: 'New' },
  { value: 'triaged', label: 'Triaged' },
  { value: 'validating', label: 'Validating' },
  { value: 'planned', label: 'Planned' },
  { value: 'archived', label: 'Archived' },
]

function formatScore(score: number | null): string {
  if (score === null || Number.isNaN(score)) return '—'
  return String(Math.round(score * 100))
}

function getScoreTone(score: number | null): string {
  if (score === null) return 'text-slate-400 dark:text-slate-500'
  if (score >= 0.7) return 'text-emerald-700 dark:text-emerald-400'
  if (score >= 0.4) return 'text-amber-700 dark:text-amber-400'
  return 'text-red-700 dark:text-red-400'
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function formatFriction(friction: string): string {
  return friction.replace(/_/g, ' ')
}

export function OpportunitiesWorkspace({
  opportunities,
  customPlans,
  selectedId,
  onSelect,
  onUpdateStatus,
  onGeneratePlan,
  onRunDailySweep,
  isAgentRunning,
}: OpportunitiesWorkspaceProps) {
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | OpportunityStatus>('all')
  const [frictionFilter, setFrictionFilter] = useState<string>('all')
  const [sortBy, setSortBy] = useState<'v2' | 'v1' | 'signals' | 'recent'>('v2')
  const [updatingStatus, setUpdatingStatus] = useState(false)

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = opportunities.filter((opp) => {
      if (statusFilter !== 'all' && opp.status !== statusFilter) return false
      if (frictionFilter !== 'all' && opp.frictionType !== frictionFilter) return false
      if (!q) return true
      return (
        (opp.title || '').toLowerCase().includes(q) ||
        (opp.problemSummary || '').toLowerCase().includes(q) ||
        (opp.targetCustomer || '').toLowerCase().includes(q) ||
        (opp.incumbents || []).some((i) => (i.name || '').toLowerCase().includes(q))
      )
    })

    return [...list].sort((a, b) => {
      if (sortBy === 'v1') return (b.v1Score ?? 0) - (a.v1Score ?? 0)
      if (sortBy === 'signals') return (b.signalCount ?? 0) - (a.signalCount ?? 0)
      if (sortBy === 'recent') {
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      }
      return (b.latestV2Score ?? 0) - (a.latestV2Score ?? 0)
    })
  }, [opportunities, search, statusFilter, frictionFilter, sortBy])

  const selected =
    filtered.find((o) => o.id === selectedId) ??
    opportunities.find((o) => o.id === selectedId) ??
    filtered[0] ??
    null

  const latestScoreBreakdown = selected?.scoreHistory?.[0]?.scoreBreakdown ?? null

  const handleStatusChange = async (status: OpportunityStatus) => {
    if (!selected) return
    setUpdatingStatus(true)
    try {
      await onUpdateStatus(selected.id, status)
    } finally {
      setUpdatingStatus(false)
    }
  }

  return (
    <div className="space-y-5">
      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto">
          {STATUS_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setStatusFilter(opt.value)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === opt.value
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 flex-1 justify-end min-w-[260px]">
          <div className="relative flex-1 max-w-xs min-w-[180px]">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search opportunities or incumbents..."
              aria-label="Search opportunities"
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <select
            value={frictionFilter}
            onChange={(e) => setFrictionFilter(e.target.value)}
            aria-label="Filter by friction type"
            className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="all">All friction types</option>
            <option value="pricing">Pricing</option>
            <option value="switching_cost">Switching cost</option>
            <option value="missing_feature">Missing feature</option>
            <option value="workflow">Workflow</option>
            <option value="integration">Integration</option>
            <option value="other">Other</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'v2' | 'v1' | 'signals' | 'recent')}
            aria-label="Sort opportunities"
            className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="v2">Sort: V2 Score</option>
            <option value="v1">Sort: V1 Score</option>
            <option value="signals">Sort: Signal Count</option>
            <option value="recent">Sort: Most Recent</option>
          </select>
        </div>
      </div>

      {/* Master-Detail Workspace */}
      {opportunities.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-6 py-14 text-center">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            No opportunities collected yet
          </h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-2">
            Launch a live sweep to scan Hacker News discussions, GitHub repositories, and issue
            threads for user friction against tracked SaaS incumbents.
          </p>
          <button
            type="button"
            onClick={onRunDailySweep}
            disabled={isAgentRunning}
            className="mt-5 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 transition-colors"
          >
            <Play className="h-4 w-4" />
            Run Daily Sweep
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Opportunities List */}
          <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                {filtered.length} {filtered.length === 1 ? 'opportunity' : 'opportunities'}
              </span>
              <span className="text-xs text-slate-400 dark:text-slate-500">
                Select row to inspect signals & execution plan
              </span>
            </div>

            {filtered.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                No opportunities match the active filters.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((opp) => {
                  const active = selected?.id === opp.id
                  return (
                    <button
                      key={opp.id}
                      type="button"
                      onClick={() => onSelect(opp.id)}
                      className={`w-full text-left px-5 py-4 flex items-start justify-between gap-4 transition-colors ${
                        active
                          ? 'bg-blue-50/70 dark:bg-blue-950/30'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {opp.title}
                        </div>
                        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 line-clamp-2">
                          {opp.problemSummary}
                        </p>
                        <div className="flex items-center gap-2 mt-2 text-xs text-slate-500 dark:text-slate-400 flex-wrap">
                          <span className="capitalize">{formatFriction(opp.frictionType)}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{opp.signalCount} signals</span>
                          <span aria-hidden="true">·</span>
                          <span className="capitalize">{opp.status}</span>
                          {(opp.incumbents?.length ?? 0) > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="truncate">
                                {opp.incumbents.map((i) => i.name).join(', ')}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div
                          className={`text-lg font-bold font-mono tabular-nums ${getScoreTone(
                            opp.latestV2Score
                          )}`}
                        >
                          {formatScore(opp.latestV2Score)}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500">
                          V1 {formatScore(opp.v1Score)}
                        </div>
                      </div>
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          {/* Right: Opportunity Inspector */}
          <div className="lg:col-span-5 lg:sticky lg:top-20 space-y-5">
            {selected ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-6">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-xs text-slate-500 dark:text-slate-400 capitalize">
                      {formatFriction(selected.frictionType)} · {selected.signalCount} signals ·{' '}
                      {formatDate(selected.firstSeenAt)}
                    </div>
                    <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 mt-1">
                      {selected.title}
                    </h2>
                  </div>
                  <div className="text-right shrink-0">
                    <div
                      className={`text-2xl font-bold font-mono tabular-nums ${getScoreTone(
                        selected.latestV2Score
                      )}`}
                    >
                      {formatScore(selected.latestV2Score)}
                    </div>
                    <div className="text-xs text-slate-400 dark:text-slate-500">V2 score</div>
                  </div>
                </div>

                <div className="space-y-3 text-sm border-t border-slate-100 dark:border-slate-800 pt-4">
                  <div>
                    <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Problem Summary
                    </div>
                    <p className="text-slate-700 dark:text-slate-300 mt-1 leading-relaxed">
                      {selected.problemSummary}
                    </p>
                  </div>
                  <div>
                    <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Target Customer
                    </div>
                    <p className="text-slate-700 dark:text-slate-300 mt-1">
                      {selected.targetCustomer}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 border-t border-slate-100 dark:border-slate-800 pt-4">
                  <div className="flex items-center gap-2">
                    <label
                      htmlFor="opp-status-select"
                      className="text-xs font-medium text-slate-500 dark:text-slate-400"
                    >
                      Stage
                    </label>
                    <select
                      id="opp-status-select"
                      value={selected.status}
                      disabled={updatingStatus}
                      onChange={(e) => handleStatusChange(e.target.value as OpportunityStatus)}
                      className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="new">New</option>
                      <option value="triaged">Triaged</option>
                      <option value="validating">Validating</option>
                      <option value="planned">Planned</option>
                      <option value="archived">Archived</option>
                    </select>
                  </div>

                  <button
                    type="button"
                    onClick={() => onGeneratePlan(selected.id)}
                    disabled={isAgentRunning}
                    className="px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                  >
                    {selected.executionPlan ? 'Regenerate Plan' : 'Generate Execution Plan'}
                  </button>
                </div>

                {latestScoreBreakdown && (
                  <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-2.5">
                    <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      V2 Score Components
                    </div>
                    <div className="space-y-2">
                      {(
                        [
                          ['Signal volume', latestScoreBreakdown.volume],
                          ['Recency', latestScoreBreakdown.recency],
                          ['Pain intensity', latestScoreBreakdown.pain],
                          ['Incumbent vulnerability', latestScoreBreakdown.incumbentVulnerability],
                          ['Market timing', latestScoreBreakdown.marketTiming],
                        ] as const
                      ).map(([label, val]) => (
                        <div key={label} className="flex items-center gap-3 text-xs">
                          <span className="w-36 text-slate-600 dark:text-slate-400 shrink-0">
                            {label}
                          </span>
                          <div className="flex-1 h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-blue-600"
                              style={{ width: `${Math.round(val * 100)}%` }}
                            />
                          </div>
                          <span className="w-9 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {Math.round(val * 100)}%
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {selected.executionPlan && (
                  <ExecutionPlanCard record={selected.executionPlan} />
                )}

                <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-3">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                    Source Signals ({selected.signals?.length ?? 0})
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
                    {(selected.signals ?? []).map((sig) => (
                      <div key={sig.id} className="py-3 first:pt-0 last:pb-0">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-xs text-slate-400 dark:text-slate-500 capitalize">
                              {sig.source} · {formatDate(sig.fetchedAt)}
                            </div>
                            <div className="text-sm font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                              {sig.title || 'Untitled signal'}
                            </div>
                            {sig.content && (
                              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 line-clamp-2">
                                {sig.content}
                              </p>
                            )}
                          </div>
                          <a
                            href={sig.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Open ${sig.source} signal`}
                            className="p-1.5 rounded-md text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 shrink-0"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-sm text-slate-500 dark:text-slate-400">
                Select an opportunity from the list to inspect linked signals and build a validation
                plan.
              </div>
            )}
          </div>
        </div>
      )}

      {customPlans.length > 0 && (
        <section className="space-y-3 pt-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Custom Idea Execution Plans ({customPlans.length})
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {customPlans.map((plan) => (
              <div
                key={plan.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
              >
                <div>
                  <div className="text-xs text-slate-400 dark:text-slate-500">
                    Custom Idea · {formatDate(plan.createdAt)}
                  </div>
                  <h4 className="text-base font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    {plan.customIdea}
                  </h4>
                  {plan.targetCustomer && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Customer: {plan.targetCustomer}
                    </p>
                  )}
                </div>
                <ExecutionPlanCard record={plan} />
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

function ExecutionPlanCard({ record }: { record: ExecutionPlanRecord }) {
  const verdictTone =
    record.verdict === 'strong execution path'
      ? 'text-emerald-700 dark:text-emerald-400'
      : record.verdict === 'needs validation'
      ? 'text-amber-700 dark:text-amber-400'
      : 'text-red-700 dark:text-red-400'

  return (
    <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Execution Plan
        </span>
        <span className={`text-xs font-semibold capitalize ${verdictTone}`}>
          {record.verdict}
        </span>
      </div>

      <div className="space-y-3 text-xs text-slate-600 dark:text-slate-400">
        <div>
          <div className="font-semibold text-slate-900 dark:text-slate-100">
            7-Day Validation Goal
          </div>
          <p className="mt-1">{record.plan?.validation_plan?.goal}</p>
          <ul className="list-disc list-inside mt-1.5 space-y-1">
            {(record.plan?.validation_plan?.steps ?? []).map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div>
            <div className="font-semibold text-slate-900 dark:text-slate-100">
              MVP Core ({record.plan?.mvp_plan?.build_time_estimate})
            </div>
            <ul className="list-disc list-inside mt-1 space-y-1">
              {(record.plan?.mvp_plan?.core_features ?? []).map((f, i) => (
                <li key={i}>{f}</li>
              ))}
            </ul>
          </div>
          <div>
            <div className="font-semibold text-slate-900 dark:text-slate-100">
              Explicitly Excluded
            </div>
            <ul className="list-disc list-inside mt-1 space-y-1">
              {(record.plan?.mvp_plan?.excluded_features ?? []).map((f, i) => (
                <li key={i}>{f}</li>
              ))}
            </ul>
          </div>
        </div>

        <div className="pt-1">
          <div className="font-semibold text-slate-900 dark:text-slate-100">
            First-User Go-to-Market
          </div>
          <p className="mt-1">{record.plan?.go_to_market?.first_user_strategy}</p>
        </div>

        <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
          <div className="font-semibold text-slate-900 dark:text-slate-100">
            Immediate Next Action
          </div>
          <p className="text-slate-700 dark:text-slate-300 mt-0.5">{record.nextAction}</p>
        </div>
      </div>
    </div>
  )
}
