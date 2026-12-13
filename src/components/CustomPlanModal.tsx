import { useState } from 'react'
import { X } from 'lucide-react'

interface CustomPlanModalProps {
  open: boolean
  onClose: () => void
  onSubmit: (payload: {
    customIdea: string
    targetCustomer: string
    problem: string
  }) => Promise<void>
}

export function CustomPlanModal({ open, onClose, onSubmit }: CustomPlanModalProps) {
  const [customIdea, setCustomIdea] = useState('')
  const [targetCustomer, setTargetCustomer] = useState('')
  const [problem, setProblem] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  if (!open) return null

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!customIdea.trim()) {
      setError('Please describe the SaaS idea you want to plan.')
      return
    }
    setError('')
    setSubmitting(true)
    try {
      await onSubmit({
        customIdea: customIdea.trim(),
        targetCustomer: targetCustomer.trim(),
        problem: problem.trim(),
      })
      setCustomIdea('')
      setTargetCustomer('')
      setProblem('')
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start execution planner')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="custom-plan-title"
    >
      <div
        className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <h2
              id="custom-plan-title"
              className="text-lg font-semibold text-slate-900 dark:text-slate-100"
            >
              Evaluate Custom SaaS Idea
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              Runs the 4-step execution planner to generate a 7-day validation and MVP roadmap.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-sm text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="custom-idea-input"
              className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Idea Summary *
            </label>
            <input
              id="custom-idea-input"
              type="text"
              value={customIdea}
              onChange={(e) => setCustomIdea(e.target.value)}
              placeholder="e.g. Lightweight PDF redaction API without Adobe seat pricing"
              required
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label
              htmlFor="target-customer-input"
              className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Target Customer
            </label>
            <input
              id="target-customer-input"
              type="text"
              value={targetCustomer}
              onChange={(e) => setTargetCustomer(e.target.value)}
              placeholder="e.g. Legal ops & compliance engineering teams"
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label
              htmlFor="problem-input"
              className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Core Friction / Problem
            </label>
            <textarea
              id="problem-input"
              rows={3}
              value={problem}
              onChange={(e) => setProblem(e.target.value)}
              placeholder="What makes existing tools painful, expensive, or slow?"
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 transition-colors"
            >
              {submitting ? 'Starting Planner...' : 'Run Execution Planner'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
