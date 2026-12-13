import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db/client'
import { runLogs } from '@/db/schema'
import { eq } from 'drizzle-orm'

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    
    const run = await db.select().from(runLogs).where(eq(runLogs.id, id)).limit(1)
    
    if (run.length === 0) {
      return NextResponse.json({ error: 'Run not found' }, { status: 404 })
    }
    
    return NextResponse.json(run[0])
  } catch (error) {
    console.error('Get run detail error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}