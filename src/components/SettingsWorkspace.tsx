import { useEffect, useMemo, useState } from 'react'
import { normalizeSettings } from '../defaults'
import type { AppSettingsMap } from '../types'

interface SettingsWorkspaceProps {
  settings: AppSettingsMap
  onRefresh: () => Promise<void>
}

type SettingsTab = 'llm' | 'web_search' | 'github' | 'sources' | 'scoring'
type ScoringConfig = AppSettingsMap['scoring']

interface ScoringPreset {
  id: string
  name: string
  description: string
  values: ScoringConfig
}

const SCORING_PRESETS: ScoringPreset[] = [
  {
    id: 'default',
    name: 'Default (Balanced)',
    description: 'Balanced baseline across signal volume, recency, and user pain.',
    values: {
      signalVolumeWeight: 0.25,
      recencyWeight: 0.2,
      painIntensityWeight: 0.25,
      incumbentVulnerabilityWeight: 0.15,
      marketTimingWeight: 0.15,
      strongThreshold: 0.7,
      moderateThreshold: 0.4,
    },
  },
  {
    id: 'pain-first',
    name: 'Pain-First',
    description: 'Prioritizes acute frustration and willingness-to-switch complaints.',
    values: {
      signalVolumeWeight: 0.15,
      recencyWeight: 0.15,
      painIntensityWeight: 0.4,
      incumbentVulnerabilityWeight: 0.2,
      marketTimingWeight: 0.1,
      strongThreshold: 0.65,
      moderateThreshold: 0.4,
    },
  },
  {
    id: 'momentum',
    name: 'Momentum & Recency',
    description: 'Highlights fast-moving recent threads and market timing shifts.',
    values: {
      signalVolumeWeight: 0.2,
      recencyWeight: 0.35,
      painIntensityWeight: 0.15,
      incumbentVulnerabilityWeight: 0.1,
      marketTimingWeight: 0.2,
      strongThreshold: 0.7,
      moderateThreshold: 0.45,
    },
  },
  {
    id: 'disruption',
    name: 'Incumbent Disruption',
    description: 'Targets price hikes, lock-in backlash, and vulnerable incumbents.',
    values: {
      signalVolumeWeight: 0.15,
      recencyWeight: 0.15,
      painIntensityWeight: 0.25,
      incumbentVulnerabilityWeight: 0.35,
      marketTimingWeight: 0.1,
      strongThreshold: 0.68,
      moderateThreshold: 0.4,
    },
  },
  {
    id: 'high-volume',
    name: 'High-Signal Volume',
    description: 'Favors deeply corroborated opportunities with high recurring volume.',
    values: {
      signalVolumeWeight: 0.4,
      recencyWeight: 0.2,
      painIntensityWeight: 0.2,
      incumbentVulnerabilityWeight: 0.1,
      marketTimingWeight: 0.1,
      strongThreshold: 0.75,
      moderateThreshold: 0.45,
    },
  },
]

function matchesPreset(current: ScoringConfig, preset: ScoringConfig): boolean {
  const keys: Array<keyof ScoringConfig> = [
    'signalVolumeWeight',
    'recencyWeight',
    'painIntensityWeight',
    'incumbentVulnerabilityWeight',
    'marketTimingWeight',
    'strongThreshold',
    'moderateThreshold',
  ]
  return keys.every((k) => Math.abs(current[k] - preset[k]) < 0.001)
}

interface VerifyResultRow {
  id: string
  title: string
  signalCount: number
  currentScore: number | null
  simulatedScore: number
  verdict: string
}

interface VerifyResponse {
  valid: boolean
  isBenchmark: boolean
  weightSum: number
  results: VerifyResultRow[]
}

export function SettingsWorkspace({ settings: rawSettings, onRefresh }: SettingsWorkspaceProps) {
  const settings = useMemo(() => normalizeSettings(rawSettings), [rawSettings])
  const [tab, setTab] = useState<SettingsTab>('llm')
  const [saving, setSaving] = useState(false)
  const [verifying, setVerifying] = useState(false)
  const [verifyReport, setVerifyReport] = useState<VerifyResponse | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const [llmForm, setLlmForm] = useState({
    baseUrl: settings.llm?.baseUrl || '',
    apiKey: settings.llm?.apiKey || '',
    model: settings.llm?.model || '',
  })

  const [searchForm, setSearchForm] = useState({
    provider: settings.web_search?.provider || ('tavily' as 'tavily' | 'exa' | 'searxng'),
    apiKey: settings.web_search?.apiKey || '',
    instanceUrl: settings.web_search?.instanceUrl || '',
  })

  const [githubToken, setGithubToken] = useState(settings.github?.token || '')
  const [sourcesForm, setSourcesForm] = useState(settings.sources)
  const [scoringForm, setScoringForm] = useState(settings.scoring)

  useEffect(() => {
    setLlmForm({
      baseUrl: settings.llm?.baseUrl || '',
      apiKey: settings.llm?.apiKey || '',
      model: settings.llm?.model || '',
    })
    setSearchForm({
      provider: settings.web_search?.provider || 'tavily',
      apiKey: settings.web_search?.apiKey || '',
      instanceUrl: settings.web_search?.instanceUrl || '',
    })
    setGithubToken(settings.github?.token || '')
    setSourcesForm(settings.sources)
    setScoringForm(settings.scoring)
  }, [settings])

  const saveKey = async (key: SettingsTab, value: unknown) => {
    setSaving(true)
    setMessage('')
    setError('')
    try {
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, value }),
      })
      if (!res.ok) throw new Error('Failed to save settings')
      await onRefresh()
      setMessage('Settings saved.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings')
    } finally {
      setSaving(false)
    }
  }

  const tabs: Array<{ id: SettingsTab; label: string }> = [
    { id: 'llm', label: 'LLM Endpoint' },
    { id: 'web_search', label: 'Web Search' },
    { id: 'github', label: 'GitHub Token' },
    { id: 'sources', label: 'Signal Sources' },
    { id: 'scoring', label: 'Scoring Weights' },
  ]

  const weightSum =
    scoringForm.signalVolumeWeight +
    scoringForm.recencyWeight +
    scoringForm.painIntensityWeight +
    scoringForm.incumbentVulnerabilityWeight +
    scoringForm.marketTimingWeight

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <nav
        aria-label="Settings sections"
        className="lg:col-span-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2 space-y-1"
      >
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setTab(item.id)
              setMessage('')
              setError('')
            }}
            className={`w-full text-left px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors ${
              tab === item.id
                ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/50 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            {item.label}
          </button>
        ))}
      </nav>

      <div className="lg:col-span-9 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
        {message && (
          <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 text-sm text-emerald-700 dark:text-emerald-300">
            {message}
          </div>
        )}
        {error && (
          <div className="p-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-sm text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {tab === 'llm' && (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void saveKey('llm', llmForm)
            }}
            className="space-y-4 max-w-xl"
          >
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                OpenAI-Compatible LLM Connection
              </h3>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                Optional. When configured, sweeps and execution plans use your model endpoint.
                Without one, built-in heuristic clustering and synthesis run automatically.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Base URL
              </label>
              <input
                type="text"
                value={llmForm.baseUrl}
                onChange={(e) => setLlmForm({ ...llmForm, baseUrl: e.target.value })}
                placeholder="https://api.openai.com/v1 or http://localhost:11434/v1"
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                API Key
              </label>
              <input
                type="password"
                value={llmForm.apiKey}
                onChange={(e) => setLlmForm({ ...llmForm, apiKey: e.target.value })}
                placeholder="sk-... or local"
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Model Name
              </label>
              <input
                type="text"
                value={llmForm.model}
                onChange={(e) => setLlmForm({ ...llmForm, model: e.target.value })}
                placeholder="gpt-4o-mini, llama3.1, etc."
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save LLM Settings'}
            </button>
          </form>
        )}

        {tab === 'web_search' && (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void saveKey('web_search', searchForm)
            }}
            className="space-y-4 max-w-xl"
          >
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Web & Reddit Search Provider
              </h3>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                Optional provider for querying Reddit threads during sweeps.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Provider
              </label>
              <select
                value={searchForm.provider}
                onChange={(e) =>
                  setSearchForm({
                    ...searchForm,
                    provider: e.target.value as 'tavily' | 'exa' | 'searxng',
                  })
                }
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="tavily">Tavily</option>
                <option value="exa">Exa</option>
                <option value="searxng">SearXNG (self-hosted)</option>
              </select>
            </div>

            {searchForm.provider === 'searxng' ? (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Instance URL
                </label>
                <input
                  type="url"
                  value={searchForm.instanceUrl}
                  onChange={(e) => setSearchForm({ ...searchForm, instanceUrl: e.target.value })}
                  placeholder="https://searx.example.com"
                  className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  API Key
                </label>
                <input
                  type="password"
                  value={searchForm.apiKey}
                  onChange={(e) => setSearchForm({ ...searchForm, apiKey: e.target.value })}
                  placeholder="Enter provider API key"
                  className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Search Settings'}
            </button>
          </form>
        )}

        {tab === 'github' && (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void saveKey('github', { token: githubToken })
            }}
            className="space-y-4 max-w-xl"
          >
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                GitHub Personal Access Token
              </h3>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                Optional token to raise GitHub Search API rate limits from 60/hr to 5,000/hr.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Token
              </label>
              <input
                type="password"
                value={githubToken}
                onChange={(e) => setGithubToken(e.target.value)}
                placeholder="ghp_..."
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save GitHub Token'}
            </button>
          </form>
        )}

        {tab === 'sources' && (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void saveKey('sources', sourcesForm)
            }}
            className="space-y-4 max-w-xl"
          >
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Active Signal Channels
              </h3>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                Choose which backend functions run during Daily and Weekly sweeps.
              </p>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
              {(
                [
                  ['hackernews', 'Hacker News (Algolia API)', 'Public threads, Ask HN, and Show HN'],
                  ['github', 'GitHub Repositories & Issues', 'Open-source alternatives and issue pain points'],
                  ['reddit', 'Reddit via Web Search', 'Requires Tavily, Exa, or SearXNG key'],
                  ['pricing', 'Incumbent Pricing Audit', 'Checks Tier-1 pricing URLs during weekly deep audit'],
                ] as const
              ).map(([key, title, desc]) => (
                <label
                  key={key}
                  className="flex items-center justify-between gap-4 p-4 cursor-pointer hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                >
                  <div>
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {title}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">{desc}</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={sourcesForm[key]}
                    onChange={(e) =>
                      setSourcesForm({ ...sourcesForm, [key]: e.target.checked })
                    }
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                </label>
              ))}
            </div>

            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Source Preferences'}
            </button>
          </form>
        )}

        {tab === 'scoring' && (
          <ScoringTabPanel
            scoringForm={scoringForm}
            setScoringForm={setScoringForm}
            weightSum={weightSum}
            saving={saving}
            verifying={verifying}
            verifyReport={verifyReport}
            onClearVerify={() => setVerifyReport(null)}
            onSave={() => void saveKey('scoring', scoringForm)}
            onVerify={async () => {
              setVerifying(true)
              setError('')
              setMessage('')
              try {
                const res = await fetch('/api/scoring/verify', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ scoring: scoringForm }),
                })
                const data = await res.json()
                if (!res.ok) throw new Error(data.error || 'Verification failed')
                setVerifyReport(data as VerifyResponse)
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Verification failed')
              } finally {
                setVerifying(false)
              }
            }}
            onSaveAndRescore={async () => {
              setSaving(true)
              setError('')
              setMessage('')
              try {
                const res = await fetch('/api/scoring/rescore', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ scoring: scoringForm }),
                })
                const data = await res.json()
                if (!res.ok) throw new Error(data.error || 'Failed to save and re-score')
                await onRefresh()
                setMessage(
                  `Scoring saved${data.updated > 0 ? ` and ${data.updated} opportunities re-scored.` : '.'}`
                )
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Failed to save and re-score')
              } finally {
                setSaving(false)
              }
            }}
          />
        )}
      </div>
    </div>
  )
}

interface ScoringTabPanelProps {
  scoringForm: ScoringConfig
  setScoringForm: (next: ScoringConfig) => void
  weightSum: number
  saving: boolean
  verifying: boolean
  verifyReport: VerifyResponse | null
  onClearVerify: () => void
  onSave: () => void
  onVerify: () => Promise<void>
  onSaveAndRescore: () => Promise<void>
}

function clampUnit(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(1, Math.max(0, Math.round(value * 1000) / 1000))
}

function ScoringTabPanel({
  scoringForm,
  setScoringForm,
  weightSum,
  saving,
  verifying,
  verifyReport,
  onClearVerify,
  onSave,
  onVerify,
  onSaveAndRescore,
}: ScoringTabPanelProps) {
  const activePreset = useMemo(
    () => SCORING_PRESETS.find((preset) => matchesPreset(scoringForm, preset.values)) ?? null,
    [scoringForm]
  )

  const defaultPreset = SCORING_PRESETS[0]
  const isDefault = activePreset?.id === defaultPreset.id
  const needsNormalization = weightSum > 0 && Math.abs(weightSum - 1) >= 0.005
  const thresholdWarning = scoringForm.moderateThreshold >= scoringForm.strongThreshold

  const updateField = (key: keyof ScoringConfig, rawValue: string) => {
    const parsed = rawValue.trim() === '' ? 0 : Number.parseFloat(rawValue)
    onClearVerify()
    setScoringForm({
      ...scoringForm,
      [key]: clampUnit(parsed),
    })
  }

  const loadPreset = (preset: ScoringPreset) => {
    onClearVerify()
    setScoringForm({ ...preset.values })
  }

  const normalizeWeights = () => {
    if (weightSum <= 0) return
    onClearVerify()
    const keys = [
      'signalVolumeWeight',
      'recencyWeight',
      'painIntensityWeight',
      'incumbentVulnerabilityWeight',
      'marketTimingWeight',
    ] as const
    const scaled = keys.map((k) => Math.round((scoringForm[k] / weightSum) * 100) / 100)
    const roundedSum = scaled.reduce((acc, v) => acc + v, 0)
    const diff = Math.round((1 - roundedSum) * 100) / 100
    const maxIdx = scaled.reduce((best, val, idx, arr) => (val > arr[best] ? idx : best), 0)
    scaled[maxIdx] = Math.round((scaled[maxIdx] + diff) * 100) / 100

    setScoringForm({
      ...scoringForm,
      signalVolumeWeight: scaled[0],
      recencyWeight: scaled[1],
      painIntensityWeight: scaled[2],
      incumbentVulnerabilityWeight: scaled[3],
      marketTimingWeight: scaled[4],
    })
  }

  const weightFields: Array<[keyof ScoringConfig, string, string]> = [
    ['signalVolumeWeight', 'Signal Volume', 'Breadth of distinct mentions across channels'],
    ['recencyWeight', 'Recency', 'Freshness of signals within the past 7-30 days'],
    ['painIntensityWeight', 'Pain Intensity', 'Severity of frustration and switching language'],
    ['incumbentVulnerabilityWeight', 'Incumbent Vulnerability', 'Pricing backlash, lock-in, or churn cues'],
    ['marketTimingWeight', 'Market Timing', 'External shifts creating a window for disruption'],
  ]

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        onSave()
      }}
      className="space-y-6 max-w-3xl"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            V2 Opportunity Scoring Weights
          </h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Load a known preset or adjust any weight and verdict threshold freely, then verify
            simulated scores before saving.
          </p>
        </div>
        {!isDefault && (
          <button
            type="button"
            onClick={() => loadPreset(defaultPreset)}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            Reset to Default
          </button>
        )}
      </div>

      {/* Presets */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Known Scoring Presets
          </span>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {activePreset ? `Active: ${activePreset.name}` : 'Custom configuration (modified)'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {SCORING_PRESETS.map((preset) => {
            const isSelected = activePreset?.id === preset.id
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => loadPreset(preset)}
                className={`text-left p-3 rounded-lg border transition-colors ${
                  isSelected
                    ? 'border-blue-600 dark:border-blue-500 bg-blue-50/70 dark:bg-blue-950/30'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 hover:bg-slate-50/60 dark:hover:bg-slate-800/30'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`text-sm font-medium ${
                      isSelected
                        ? 'text-blue-700 dark:text-blue-300'
                        : 'text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {preset.name}
                  </span>
                  {preset.id === 'default' && (
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Baseline
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                  {preset.description}
                </p>
              </button>
            )
          })}
        </div>
      </div>

      {/* Weight Fields */}
      <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Component Weights (0.00 - 1.00)
          </span>
          <div className="flex items-center gap-3 text-xs">
            <span
              className={`font-mono tabular-nums ${
                weightSum <= 0
                  ? 'text-red-600 dark:text-red-400'
                  : needsNormalization
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              Sum: {weightSum.toFixed(2)}
            </span>
            {needsNormalization && (
              <button
                type="button"
                onClick={normalizeWeights}
                className="text-blue-600 dark:text-blue-400 hover:underline font-medium whitespace-nowrap shrink-0"
              >
                Normalize to 1.00
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {weightFields.map(([key, label, helper]) => (
            <div
              key={key}
              className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/30"
            >
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label
                  htmlFor={`weight-${key}`}
                  className="text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  {label}
                </label>
                <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {weightSum > 0
                    ? `${Math.round((scoringForm[key] / weightSum) * 100)}% share`
                    : '0% share'}
                </span>
              </div>
              <input
                id={`weight-${key}`}
                type="number"
                step="0.01"
                min="0"
                max="1"
                value={scoringForm[key]}
                onChange={(e) => updateField(key, e.target.value)}
                className="w-full px-3 py-1.5 text-sm font-mono tabular-nums rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">{helper}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Verdict Thresholds */}
      <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Verdict Thresholds
          </span>
          {thresholdWarning && (
            <span className="text-xs text-amber-600 dark:text-amber-400">
              Moderate threshold should stay below Strong threshold.
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label
              htmlFor="threshold-strong"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Strong Verdict Threshold
            </label>
            <input
              id="threshold-strong"
              type="number"
              step="0.01"
              min="0"
              max="1"
              value={scoringForm.strongThreshold}
              onChange={(e) => updateField('strongThreshold', e.target.value)}
              className="w-full px-3.5 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label
              htmlFor="threshold-moderate"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Moderate Verdict Threshold
            </label>
            <input
              id="threshold-moderate"
              type="number"
              step="0.01"
              min="0"
              max="1"
              value={scoringForm.moderateThreshold}
              onChange={(e) => updateField('moderateThreshold', e.target.value)}
              className="w-full px-3.5 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>
      </div>

      {/* Actions */}
      <div className="flex flex-wrap items-center gap-3 pt-2">
        <button
          type="button"
          onClick={() => void onVerify()}
          disabled={verifying || weightSum <= 0}
          className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {verifying ? 'Verifying...' : 'Verify Weights'}
        </button>

        <button
          type="submit"
          disabled={saving || weightSum <= 0}
          className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {saving ? 'Saving...' : 'Save Scoring Weights'}
        </button>

        <button
          type="button"
          onClick={() => void onSaveAndRescore()}
          disabled={saving || weightSum <= 0}
          className="px-4 py-2 text-sm font-medium rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {saving ? 'Applying...' : 'Save & Re-score Opportunities'}
        </button>
      </div>

      {/* Verification Preview */}
      {verifyReport && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Verification Results
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {verifyReport.isBenchmark
                  ? 'Evaluated against 3 benchmark profiles (run a sweep to test against live opportunities)'
                  : `Evaluated against ${verifyReport.results.length} tracked opportunities`}
              </div>
            </div>
            <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
              Effective sum: {verifyReport.weightSum.toFixed(2)}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/50 dark:bg-slate-900 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Opportunity / Sample</th>
                  <th className="py-2.5 px-3 font-medium text-right">Signals</th>
                  <th className="py-2.5 px-3 font-medium text-right">Current</th>
                  <th className="py-2.5 px-3 font-medium text-right">Simulated</th>
                  <th className="py-2.5 px-4 font-medium">Verdict</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {verifyReport.results.map((row) => {
                  const delta =
                    row.currentScore !== null ? row.simulatedScore - row.currentScore : null
                  const verdictTone =
                    row.verdict.startsWith('strong')
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : row.verdict.startsWith('moderate')
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-slate-600 dark:text-slate-400'

                  return (
                    <tr key={row.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                      <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100 max-w-xs truncate">
                        {row.title}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {row.signalCount}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {row.currentScore !== null ? row.currentScore.toFixed(2) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                        {row.simulatedScore.toFixed(2)}
                        {delta !== null && Math.abs(delta) >= 0.005 && (
                          <span
                            className={`ml-1.5 text-[11px] font-normal ${
                              delta > 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-red-600 dark:text-red-400'
                            }`}
                          >
                            ({delta > 0 ? '+' : ''}
                            {delta.toFixed(2)})
                          </span>
                        )}
                      </td>
                      <td className={`py-2.5 px-4 font-medium capitalize ${verdictTone}`}>
                        {row.verdict}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </form>
  )
}

