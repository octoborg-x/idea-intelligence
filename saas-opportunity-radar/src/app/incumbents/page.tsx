'use client'

import { useState } from 'react'
import Link from 'next/link'

interface Incumbent {
  id: string
  name: string
  slug: string
  category: string
  pricingUrl: string | null
  homepageUrl: string | null
  githubRepo: string | null
  description: string | null
  tier: number
  isActive: boolean
  createdAt: string
}

export default function IncumbentsPage() {
  const [incumbents, setIncumbents] = useState<Incumbent[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<Incumbent | null>(null)
  const [formData, setFormData] = useState({
    name: '',
    slug: '',
    category: '',
    pricingUrl: '',
    homepageUrl: '',
    githubRepo: '',
    description: '',
    tier: 1,
    isActive: true,
  })
  const [error, setError] = useState('')

  const fetchIncumbents = async () => {
    try {
      const res = await fetch('/api/incumbents')
      const data = await res.json()
      setIncumbents(data)
    } catch (e) {
      setError('Failed to load incumbents')
    } finally {
      setLoading(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    
    try {
      const url = editing ? `/api/incumbents/${editing.id}` : '/api/incumbents'
      const method = editing ? 'PUT' : 'POST'
      
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      })

      if (!res.ok) {
        const data = await res.json()
        setError(data.error || 'Failed to save')
        return
      }

      setShowForm(false)
      setEditing(null)
      setFormData({ name: '', slug: '', category: '', pricingUrl: '', homepageUrl: '', githubRepo: '', description: '', tier: 1, isActive: true })
      fetchIncumbents()
    } catch (e) {
      setError('Connection error')
    }
  }

  const handleEdit = (incumbent: Incumbent) => {
    setEditing(incumbent)
    setFormData({
      name: incumbent.name,
      slug: incumbent.slug,
      category: incumbent.category,
      pricingUrl: incumbent.pricingUrl || '',
      homepageUrl: incumbent.homepageUrl || '',
      githubRepo: incumbent.githubRepo || '',
      description: incumbent.description || '',
      tier: incumbent.tier,
      isActive: incumbent.isActive,
    })
    setShowForm(true)
  }

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this incumbent?')) return
    
    try {
      const res = await fetch(`/api/incumbents/${id}`, { method: 'DELETE' })
      if (res.ok) fetchIncumbents()
    } catch (e) {
      setError('Failed to delete')
    }
  }

  const resetForm = () => {
    setEditing(null)
    setFormData({ name: '', slug: '', category: '', pricingUrl: '', homepageUrl: '', githubRepo: '', description: '', tier: 1, isActive: true })
    setShowForm(false)
  }

  // Fetch on mount
  if (typeof window !== 'undefined') {
    fetchIncumbents()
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
                <Link href="/incumbents" className="text-blue-600 dark:text-blue-400 font-medium">Incumbents</Link>
                <Link href="/runs" className="text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white font-medium">Run Logs</Link>
                <Link href="/settings" className="text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white font-medium">Settings</Link>
              </nav>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex items-center justify-between mb-6">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Tracked Incumbents</h1>
          <button onClick={() => { setEditing(null); setShowForm(true); }} className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors">
            Add Incumbent
          </button>
        </div>

        {error && (
          <div className="mb-6 p-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg text-red-700 dark:text-red-300 text-sm">
            {error}
          </div>
        )}

        {/* Add/Edit Form */}
        {(showForm || editing) && (
          <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6 mb-6">
            <h2 className="text-xl font-semibold text-slate-900 dark:text-white mb-4">{editing ? 'Edit' : 'Add'} Incumbent</h2>
            <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Name *</label>
                <input type="text" name="name" value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})} required className="w-full px-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Slug *</label>
                <input type="text" name="slug" value={formData.slug} onChange={e => setFormData({...formData, slug: e.target.value})} required className="w-full px-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Category *</label>
                <input type="text" name="category" value={formData.category} onChange={e => setFormData({...formData, category: e.target.value})} required className="w-full px-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Tier</label>
                <select name="tier" value={formData.tier} onChange={e => setFormData({...formData, tier: parseInt(e.target.value)})} className="w-full px-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none">
                  <option value={1}>Tier 1</option>
                  <option value={2}>Tier 2</option>
                  <option value={3}>Tier 3</option>
                </select>
              </div>
              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Pricing URL</label>
                <input type="url" name="pricingUrl" value={formData.pricingUrl} onChange={e => setFormData({...formData, pricingUrl: e.target.value})} className="w-full px-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none" />
              </div>
              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Homepage URL</label>
                <input type="url" name="homepageUrl" value={formData.homepageUrl} onChange={e => setFormData({...formData, homepageUrl: e.target.value})} className="w-full px-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none" />
              </div>
              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">GitHub Repo (owner/repo)</label>
                <input type="text" name="githubRepo" value={formData.githubRepo} onChange={e => setFormData({...formData, githubRepo: e.target.value})} className="w-full px-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none" />
              </div>
              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Description</label>
                <textarea name="description" value={formData.description} onChange={e => setFormData({...formData, description: e.target.value})} rows={3} className="w-full px-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none" />
              </div>
              <div className="md:col-span-2 flex items-center gap-2">
                <input type="checkbox" name="isActive" checked={formData.isActive} onChange={e => setFormData({...formData, isActive: e.target.checked})} className="rounded border-slate-300 text-blue-600 focus:ring-blue-500" />
                <label className="text-sm text-slate-700 dark:text-slate-300">Active</label>
              </div>
              <div className="md:col-span-2 flex gap-3">
                <button type="submit" className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors">{editing ? 'Update' : 'Create'}</button>
                <button type="button" onClick={resetForm} className="px-6 py-2 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors">Cancel</button>
              </div>
            </form>
          </div>
        )}

        {/* Incumbents List */}
        <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
          {loading ? (
            <div className="p-8 text-center text-slate-500 dark:text-slate-400">Loading...</div>
          ) : incumbents.length > 0 ? (
            <div className="divide-y divide-slate-200 dark:divide-slate-700">
              {incumbents.map((inc) => (
                <div key={inc.id} className="p-4 hover:bg-slate-50 dark:hover:bg-slate-700/50 flex items-center justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-3">
                      <span className="font-medium text-slate-900 dark:text-white">{inc.name}</span>
                      <span className="px-2 py-0.5 text-xs bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-400 rounded capitalize">{inc.category}</span>
                      <span className="px-2 py-0.5 text-xs bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 rounded">Tier {inc.tier}</span>
                      {!inc.isActive && <span className="px-2 py-0.5 text-xs bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300 rounded">Inactive</span>}
                    </div>
                    {inc.description && <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 line-clamp-1">{inc.description}</p>}
                    <div className="flex items-center gap-4 mt-2 text-xs text-slate-500 dark:text-slate-400">
                      {inc.pricingUrl && <a href={inc.pricingUrl} target="_blank" rel="noopener noreferrer" className="text-blue-600 dark:text-blue-400 hover:underline">Pricing</a>}
                      {inc.homepageUrl && <a href={inc.homepageUrl} target="_blank" rel="noopener noreferrer" className="text-blue-600 dark:text-blue-400 hover:underline">Homepage</a>}
                      {inc.githubRepo && <a href={`https://github.com/${inc.githubRepo}`} target="_blank" rel="noopener noreferrer" className="text-blue-600 dark:text-blue-400 hover:underline">GitHub</a>}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 ml-4">
                    <button onClick={() => handleEdit(inc)} className="px-3 py-1.5 text-sm border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors">Edit</button>
                    <button onClick={() => handleDelete(inc.id)} className="px-3 py-1.5 text-sm border border-red-300 dark:border-red-600 text-red-600 dark:text-red-400 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors">Delete</button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-8 text-center">
              <p className="text-slate-500 dark:text-slate-400 mb-4">No incumbents tracked yet. Click "Add Incumbent" to start.</p>
            </div>
          )}
        </div>
      </main>
    </div>
  )
}