import { NextRequest, NextResponse } from 'next/server'
import { runExecutionPlanner } from '@/lib/agents/execution-planner'

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { opportunityId, customIdea, targetCustomer, problem } = body

    if (!opportunityId && !customIdea) {
      return NextResponse.json({ error: 'Either opportunityId or customIdea must be provided' }, { status: 400 })
    }

    const result = await runExecutionPlanner({ opportunityId, customIdea, targetCustomer, problem })
    return NextResponse.json(result)
  } catch (error) {
    console.error('Execution planner error:', error)
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Internal server error' }, { status: 500 })
  }
}

export async function GET() {
  return NextResponse.json({ message: 'Execution planner endpoint. Use POST with { opportunityId } or { customIdea, targetCustomer, problem }.' })
}