export async function stopRun(runId: string) {
  const response = await fetch('/api/agents/stop', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ runId }),
  })
  
  if (!response.ok) {
    throw new Error('Failed to stop run')
  }
  
  return response.json()
}

export async function getRunDetail(runId: string) {
  const response = await fetch(`/api/runs/${runId}`)
  
  if (!response.ok) {
    throw new Error('Failed to fetch run detail')
  }
  
  return response.json()
}