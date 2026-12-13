import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db/client'
import { runLogs } from '@/db/schema'
import { eq } from 'drizzle-orm'

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { runId } = body

    if (!runId) {
      return NextResponse.json({ error: 'runId is required' }, { status: 400 })
    }

    // Update run log to request stop
    await db.update(runLogs)
      .set({ stopRequested: true })
      .where(eq(runLogs.id, runId))

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Stop run error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export async function GET() {
  return NextResponse.json({ message: 'Stop run endpoint. Use POST with runId to stop a running job.' })
}