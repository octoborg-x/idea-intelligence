'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'

interface Settings {
  llm: { baseUrl: string; apiKey: string; model: string } | null
  web_search: { provider: string; apiKey?: string; instanceUrl?: string } | null
  github: { token: string } | null
  sources: { reddit: boolean; hackernews: boolean; github: boolean; pricing: boolean } | null
  scoring: Record<string, number> | null
}

interface AuthStatus {
  hasPassword: boolean
  databaseConnected: boolean
  cronSecretSet: boolean
}

export default function SettingsPage() {
  const [settings, setSettings] = useState<Settings>({
    llm: null,
    web_search: null,
    github: null,
    sources: null,
    scoring: null,
  })
  const [authStatus, setAuthStatus] = useState<AuthStatus>({
    hasPassword: false,
    databaseConnected: false,
    cronSecretSet: false,
  })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [activeTab, setActiveTab] = useState<'llm' | 'search' | 'github' | 'sources' | 'scoring' | 'account' | 'platform'>('llm')
  const [passwordData, setPasswordData] = useState({ current: '', new: '', confirm: '' })

  useEffect(() => {
    loadSettings()
    loadAuthStatus()
  }, [])

  const loadSettings = async () => {
    try {
      const res = await fetch('/api/settings')
      const data = await res.json()
      setSettings(data)
    } catch (e) {
      setError('Failed to load settings')
    } finally {
      setLoading(false)
    }
  }

  const loadAuthStatus = async () => {
    try {
      const res = await fetch('/api/auth/status')
      const data = await res.json()
      setAuthStatus(data)
    } catch (e) {
      console.error('Failed to load auth status')
    }
  }

  const saveSetting = async (key: string, value: any) => {
    setSaving(key)
    setError('')
    setSuccess('')
    try {
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, value }),
      })
      if (!res.ok) throw new Error('Failed to save')
      setSettings(prev => ({ ...prev, [key]: value }))
      setSuccess(`${key} saved successfully`)
    } catch (e) {
      setError(`Failed to save ${key}`)
    } finally {
      setSaving(null)
    }
  }

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setSuccess('')
    if (passwordData.new !== passwordData.confirm) {
      setError('New passwords do not match')
      return
    }
    if (passwordData.new.length < 8) {
      setError('Password must be at least 8 characters')
      return
    }
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ current: passwordData.current, new: passwordData.new }),
      })
      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error || 'Failed to change password')
      }
      setPasswordData({ current: '', new: '', confirm: '' })
      setSuccess('Password changed successfully')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to change password')
    }
  }

  const tabs = [
    { id: 'llm', label: 'LLM Connection', icon: '🤖' },
    { id: 'search', label: 'Web Search', icon: '🔍' },
    { id: 'github', label: 'GitHub', icon: '🐙' },
    { id: 'sources', label: 'Sources', icon: '📡' },
    { id: 'scoring', label: 'Scoring', icon: '📊' },
    { id: 'account', label: 'Account', icon: '🔐' },
    { id: 'platform', label: 'Platform', icon: '☁️' },
  ]

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-900 flex items-center justify-center">
        <div className="text-slate-500 dark:text-slate-400">Loading settings...</div>
      </div>
    )
  }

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
                <Link href="/runs" className="text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white font-medium">Run Logs</Link>
                <Link href="/settings" className="text-blue-600 dark:text-blue-400 font-medium">Settings</Link>
              </nav>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white mb-8">Settings</h1>

        {error && <div className="mb-6 p-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg text-red-700 dark:text-red-300 text-sm">{error}</div>}
        {success && <div className="mb-6 p-4 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-lg text-green-700 dark:text-green-300 text-sm">{success}</div>}

        <div className="flex flex-col lg:flex-row gap-8">
          {/* Sidebar Tabs */}
          <div className="lg:w-56 flex-shrink-0">
            <nav className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-2 space-y-1">
              {tabs.map(tab => (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id as any)}
                  className={`w-full text-left px-4 py-3 rounded-lg transition-colors flex items-center gap-3 ${
                    activeTab === tab.id
                      ? 'bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300 font-medium'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700/50'
                  }`}
                >
                  <span className="text-lg">{tab.icon}</span>
                  <span>{tab.label}</span>
                </button>
              ))}
            </nav>
          </div>

          {/* Tab Content */}
          <div className="flex-1 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6">
            {activeTab === 'llm' && (
              <LLMSettings settings={settings.llm} onSave={saveSetting} saving={saving === 'llm'} />
            )}
            {activeTab === 'search' && (
              <SearchSettings settings={settings.web_search} onSave={saveSetting} saving={saving === 'web_search'} />
            )}
            {activeTab === 'github' && (
              <GitHubSettings settings={settings.github} onSave={saveSetting} saving={saving === 'github'} />
            )}
            {activeTab === 'sources' && (
              <SourcesSettings settings={settings.sources} onSave={saveSetting} saving={saving === 'sources'} />
            )}
            {activeTab === 'scoring' && (
              <ScoringSettings settings={settings.scoring} onSave={saveSetting} saving={saving === 'scoring'} />
            )}
            {activeTab === 'account' && (
              <AccountSettings onChangePassword={changePassword} passwordData={passwordData} setPasswordData={setPasswordData} hasPassword={authStatus.hasPassword} />
            )}
            {activeTab === 'platform' && (
              <PlatformSettings authStatus={authStatus} />
            )}
          </div>
        </div>
      </main>
    </div>
  )
}

function LLMSettings({ settings, onSave, saving }: { settings: any; onSave: (key: string, value: any) => void; saving: boolean }) {
  const [form, setForm] = useState({
    baseUrl: settings?.baseUrl || '',
    apiKey: settings?.apiKey || '',
    model: settings?.model || '',
  })

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    onSave('llm', form)
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6 max-w-2xl">
      <h2 className="text-xl font-semibold text-slate-900 dark:text-white">LLM Connection</h2>
      <p className="text-slate-500 dark:text-slate-400">
        Configure your OpenAI-compatible LLM endpoint. This can be a local model (via Ollama, LM Studio, etc.), 
        a self-hosted model, or any provider with an OpenAI-compatible API.
      </p>

      <div>
        <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Base URL *</label>
        <input
          type="text"
          value={form.baseUrl}
          onChange={e => setForm({ ...form, baseUrl: e.target.value })}
          placeholder="https://api.openai.com/v1 or http://localhost:11434/v1"
          required
          className="w-full px-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
        />
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Include /v1 suffix if required by your provider</p>
      </div>

      <div>
        <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">API Key *</label>
        <input
          type="password"
          value={form.apiKey}
          onChange={e => setForm({ ...form, apiKey: e.target.value })}
          placeholder="sk-... or your local API key"
          required
          className="w-full px-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
        />
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">For local models, this can be any string (e.g., "local")</p>
      </div>

      <div>
        <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Model Name *</label>
        <input
          type="text"
          value={form.model}
          onChange={e => setForm({ ...form, model: e.target.value })}
          placeholder="gpt-4o, llama3.1, mistral, etc."
          required
          className="w-full px-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
        />
      </div>

      <button type="submit" disabled={saving} className="px-6 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors">
        {saving ? 'Saving...' : 'Save LLM Settings'}
      </button>
    </form>
  )
}

function SearchSettings({ settings, onSave, saving }: { settings: any; onSave: (key: string, value: any) => void; saving: boolean }) {
  const [form, setForm] = useState({
    provider: settings?.provider || 'tavily',
    apiKey: settings?.apiKey || '',
    instanceUrl: settings?.instanceUrl || '',
  })

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    onSave('web_search', form)
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6 max-w-2xl">
      <h2 className="text-xl font-semibold text-slate-900 dark:text-white">Web Search Tool</h2>
      <p className="text-slate-500 dark:text-slate-400">
        Configure the search provider for Reddit and web searches. Tavily and Exa offer free tiers; SearXNG is self-hosted with no quota.
      </p>

      <div>
        <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Provider *</label>
        <select
          value={form.provider}
          onChange={e => setForm({ ...form, provider: e.target.value })}
          className="w-full px-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
        >
          <option value="tavily">Tavily (free tier available)</option>
          <option value="exa">Exa (free tier available)</option>
          <option value="searxng">SearXNG (self-hosted, no quota)</option>
        </select>
      </div>

      {(form.provider === 'tavily' || form.provider === 'exa') && (
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">API Key *</label>
          <input
            type="password"
            value={form.apiKey}
            onChange={e => setForm({ ...form, apiKey: e.target.value })}
            placeholder="Your API key"
            required
            className="w-full px-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
          />
        </div>
      )}

      {form.provider === 'searxng' && (
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Instance URL *</label>
          <input
            type="url"
            value={form.instanceUrl}
            onChange={e => setForm({ ...form, instanceUrl: e.target.value })}
            placeholder="https://searx.example.com"
            required
            className="w-full px-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
          />
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Your self-hosted SearXNG instance URL</p>
        </div>
      )}

      <button type="submit" disabled={saving} className="px-6 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors">
        {saving ? 'Saving...' : 'Save Search Settings'}
      </button>
    </form>
  )
}

function GitHubSettings({ settings, onSave, saving }: { settings: any; onSave: (key: string, value: any) => void; saving: boolean }) {
  const [form, setForm] = useState({
    token: settings?.token || '',
  })

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    onSave('github', form)
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6 max-w-2xl">
      <h2 className="text-xl font-semibold text-slate-900 dark:text-white">GitHub</h2>
      <p className="text-slate-500 dark:text-slate-400">
        Optional: Add a GitHub Personal Access Token to increase API rate limits from 60/hr to 5000/hr.
        Create one at <a href="https://github.com/settings/tokens" target="_blank" rel="noopener noreferrer" className="text-blue-600 dark:text-blue-400 underline">GitHub Settings → Developer settings → Personal access tokens</a>.
      </p>

      <div>
        <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Personal Access Token</label>
        <input
          type="password"
          value={form.token}
          onChange={e => setForm({ ...form, token: e.target.value })}
          placeholder="ghp_... (optional)"
          className="w-full px-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
        />
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Requires <code>public_repo</code> scope for public repos</p>
      </div>

      <button type="submit" disabled={saving} className="px-6 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors">
        {saving ? 'Saving...' : 'Save GitHub Settings'}
      </button>
    </form>
  )
}

function SourcesSettings({ settings, onSave, saving }: { settings: any; onSave: (key: string, value: any) => void; saving: boolean }) {
  const [form, setForm] = useState({
    reddit: settings?.reddit ?? true,
    hackernews: settings?.hackernews ?? true,
    github: settings?.github ?? true,
    pricing: settings?.pricing ?? true,
  })

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    onSave('sources', form)
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6 max-w-2xl">
      <h2 className="text-xl font-semibold text-slate-900 dark:text-white">Signal Sources</h2>
      <p className="text-slate-500 dark:text-slate-400">Enable or disable individual signal sources for the daily and weekly sweeps.</p>

      <div className="space-y-4">
        {[
          { key: 'reddit', label: 'Reddit (via web search)', description: 'Searches Reddit for SaaS pain points and alternative requests' },
          { key: 'hackernews', label: 'Hacker News', description: 'Searches HN for Show HN, Ask HN about alternatives and frustrations' },
          { key: 'github', label: 'GitHub', description: 'Searches GitHub for alternative repos, clones, and issues' },
          { key: 'pricing', label: 'Pricing Page Monitoring', description: 'Checks incumbent pricing pages for changes (weekly deep sweep only)' },
        ].map(source => (
          <div key={source.key} className="flex items-center justify-between p-4 bg-slate-50 dark:bg-slate-700/50 rounded-lg">
            <div>
              <label className="font-medium text-slate-900 dark:text-white">{source.label}</label>
              <p className="text-sm text-slate-500 dark:text-slate-400">{source.description}</p>
            </div>
            <input
              type="checkbox"
              checked={form[source.key as keyof typeof form]}
              onChange={e => setForm({ ...form, [source.key]: e.target.checked })}
              className="w-5 h-5 text-blue-600 border-slate-300 rounded focus:ring-blue-500"
            />
          </div>
        ))}
      </div>

      <button type="submit" disabled={saving} className="px-6 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors">
        {saving ? 'Saving...' : 'Save Source Settings'}
      </button>
    </form>
  )
}

function ScoringSettings({ settings, onSave, saving }: { settings: any; onSave: (key: string, value: any) => void; saving: boolean }) {
  const [form, setForm] = useState({
    signalVolumeWeight: settings?.signalVolumeWeight ?? 0.25,
    recencyWeight: settings?.recencyWeight ?? 0.20,
    painIntensityWeight: settings?.painIntensityWeight ?? 0.25,
    incumbentVulnerabilityWeight: settings?.incumbentVulnerabilityWeight ?? 0.15,
    marketTimingWeight: settings?.marketTimingWeight ?? 0.15,
    strongThreshold: settings?.strongThreshold ?? 0.7,
    moderateThreshold: settings?.moderateThreshold ?? 0.4,
  })

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    onSave('scoring', form)
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6 max-w-2xl">
      <h2 className="text-xl font-semibold text-slate-900 dark:text-white">Scoring Thresholds</h2>
      <p className="text-slate-500 dark:text-slate-400">Adjust the weights and thresholds used by the Weekly Deep Sweep to calculate V2 scores.</p>

      <div className="space-y-4">
        <h3 className="font-medium text-slate-900 dark:text-white">V2 Score Weights (must sum to ~1.0)</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[
            { key: 'signalVolumeWeight', label: 'Signal Volume', min: 0, max: 1, step: 0.05 },
            { key: 'recencyWeight', label: 'Recency', min: 0, max: 1, step: 0.05 },
            { key: 'painIntensityWeight', label: 'Pain Intensity', min: 0, max: 1, step: 0.05 },
            { key: 'incumbentVulnerabilityWeight', label: 'Incumbent Vulnerability', min: 0, max: 1, step: 0.05 },
            { key: 'marketTimingWeight', label: 'Market Timing', min: 0, max: 1, step: 0.05 },
          ].map(w => (
            <div key={w.key}>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">{w.label}</label>
              <input
                type="number"
                min={w.min}
                max={w.max}
                step={w.step}
                value={form[w.key as keyof typeof form]}
                onChange={e => setForm({ ...form, [w.key]: parseFloat(e.target.value) })}
                className="w-full px-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
              />
            </div>
          ))}
        </div>
        <div className="text-sm text-slate-500 dark:text-slate-400">
          Sum: {(form.signalVolumeWeight + form.recencyWeight + form.painIntensityWeight + form.incumbentVulnerabilityWeight + form.marketTimingWeight).toFixed(2)}
        </div>
      </div>

      <div className="space-y-4">
        <h3 className="font-medium text-slate-900 dark:text-white">Score Thresholds</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Strong Threshold (≥)</label>
            <input
              type="number"
              min={0}
              max={1}
              step={0.05}
              value={form.strongThreshold}
              onChange={e => setForm({ ...form, strongThreshold: parseFloat(e.target.value) })}
              className="w-full px-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
            />
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Above this = "Strong execution path"</p>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Moderate Threshold (≥)</label>
            <input
              type="number"
              min={0}
              max={1}
              step={0.05}
              value={form.moderateThreshold}
              onChange={e => setForm({ ...form, moderateThreshold: parseFloat(e.target.value) })}
              className="w-full px-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
            />
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Above this = "Needs validation", below = "Difficult/Not worth"</p>
          </div>
        </div>
      </div>

      <button type="submit" disabled={saving} className="px-6 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors">
        {saving ? 'Saving...' : 'Save Scoring Settings'}
      </button>
    </form>
  )
}

function AccountSettings({ onChangePassword, passwordData, setPasswordData, hasPassword }: { onChangePassword: (e: React.FormEvent) => void; passwordData: any; setPasswordData: any; hasPassword: boolean }) {
  return (
    <form onSubmit={onChangePassword} className="space-y-6 max-w-xl">
      <h2 className="text-xl font-semibold text-slate-900 dark:text-white">Account</h2>
      <p className="text-slate-500 dark:text-slate-400">Change your login password.</p>

      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Current Password</label>
          <input
            type="password"
            value={passwordData.current}
            onChange={e => setPasswordData({ ...passwordData, current: e.target.value })}
            className="w-full px-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
            required
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">New Password</label>
          <input
            type="password"
            value={passwordData.new}
            onChange={e => setPasswordData({ ...passwordData, new: e.target.value })}
            className="w-full px-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
            required
            minLength={8}
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Confirm New Password</label>
          <input
            type="password"
            value={passwordData.confirm}
            onChange={e => setPasswordData({ ...passwordData, confirm: e.target.value })}
            className="w-full px-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
            required
            minLength={8}
          />
        </div>
      </div>

      <button type="submit" className="px-6 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors">
        Change Password
      </button>
    </form>
  )
}

function PlatformSettings({ authStatus }: { authStatus: any }) {
  return (
    <div className="space-y-6 max-w-2xl">
      <h2 className="text-xl font-semibold text-slate-900 dark:text-white">Platform (Read-Only)</h2>
      <p className="text-slate-500 dark:text-slate-400">
        These values are managed by Vercel and cannot be edited from the app. They're shown here for visibility.
      </p>

      <div className="space-y-4">
        <div className="p-4 bg-slate-50 dark:bg-slate-700/50 rounded-lg">
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Database Connection</label>
          <div className="flex items-center gap-3">
            <span className={`w-3 h-3 rounded-full ${authStatus.databaseConnected ? 'bg-green-500' : 'bg-red-500'}`}></span>
            <span className={authStatus.databaseConnected ? 'text-green-700 dark:text-green-300' : 'text-red-700 dark:text-red-300'}>
              {authStatus.databaseConnected ? 'Connected' : 'Not Connected'}
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Managed via DATABASE_URL environment variable in Vercel</p>
        </div>

        <div className="p-4 bg-slate-50 dark:bg-slate-700/50 rounded-lg">
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Cron Secret</label>
          <div className="flex items-center gap-3">
            <span className={`w-3 h-3 rounded-full ${authStatus.cronSecretSet ? 'bg-green-500' : 'bg-red-500'}`}></span>
            <span className={authStatus.cronSecretSet ? 'text-green-700 dark:text-green-300' : 'text-red-700 dark:text-red-300'}>
              {authStatus.cronSecretSet ? 'Configured' : 'Not Set'}
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Managed via CRON_SECRET environment variable in Vercel. Used to authenticate automated cron runs.</p>
        </div>
      </div>

      <div className="p-4 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg">
        <h4 className="font-medium text-blue-900 dark:text-blue-300 mb-2">Environment Variables Required</h4>
        <pre className="text-sm text-blue-800 dark:text-blue-200 whitespace-pre-wrap font-mono">DATABASE_URL=postgresql://...
CRON_SECRET=your-random-secret-string</pre>
      </div>
    </div>
  )
}

