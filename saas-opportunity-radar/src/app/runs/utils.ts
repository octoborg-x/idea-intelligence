export function getStatusBadge(status: string) {
  const styles: Record<string, string> = {
    running: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-400',
    completed: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400',
    failed: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400',
    stopped: 'bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-400',
  }
  return styles[status] || 'bg-slate-100 text-slate-800 dark:bg-slate-700 dark:text-slate-300'
}

export function formatDate(date: Date | string | null) {
  if (!date) return '-'
  const d = new Date(date)
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function formatDuration(startedAt: Date | string | null, completedAt: Date | string | null) {
  if (!startedAt) return '-'
  const start = new Date(startedAt).getTime()
  const end = completedAt ? new Date(completedAt).getTime() : Date.now()
  const diff = end - start
  const seconds = Math.floor(diff / 1000)
  const minutes = Math.floor(seconds / 60)
  const hours = Math.floor(minutes / 60)
  
  if (hours > 0) return `${hours}h ${minutes % 60}m`
  if (minutes > 0) return `${minutes}m ${seconds % 60}s`
  return `${seconds}s`
}

export function getStatusColor(status: string) {
  switch (status) {
    case 'completed': return 'text-green-600 dark:text-green-400'
    case 'running': return 'text-blue-600 dark:text-blue-400'
    case 'failed': return 'text-red-600 dark:text-red-400'
    case 'skipped': return 'text-slate-400'
    case 'pending': return 'text-slate-400'
    default: return 'text-slate-400'
  }
}