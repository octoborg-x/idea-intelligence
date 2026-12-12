import { NextRequest, NextResponse } from 'next/server'
import { runWeeklyDeepSweep } from '@/lib/agents/weekly-deep'

export async function POST(request: NextRequest) {
  try {
    // Verify cron secret for automated runs
    const authHeader = request.headers.get('authorization')
    const cronSecret = process.env.CRON_SECRET
    
    if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
      // Allow manual runs from the dashboard (no auth header)
      const isManual = !authHeader
      if (!isManual) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
      }
    }

    const result = await runWeeklyDeepSweep()
    return NextResponse.json(result)
  } catch (error) {
    console.error('Weekly deep sweep error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export async function GET() {
  return NextResponse.json({ message: 'Weekly deep sweep endpoint. Use POST to trigger.' })
}