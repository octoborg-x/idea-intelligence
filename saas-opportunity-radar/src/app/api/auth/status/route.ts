import { NextResponse } from 'next/server'
import { db } from '@/db/client'
import { authSettings } from '@/db/schema'

export async function GET() {
  try {
    const settings = await db.select().from(authSettings).limit(1)
    const hasPassword = settings.length > 0 && !!settings[0].passwordHash
    
    // Check database connection
    let databaseConnected = false
    try {
      await db.select().from(authSettings).limit(1)
      databaseConnected = true
    } catch {}

    // Check if CRON_SECRET is set
    const cronSecretSet = !!process.env.CRON_SECRET

    return NextResponse.json({
      hasPassword,
      databaseConnected,
      cronSecretSet,
    })
  } catch (error) {
    console.error('Auth status error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}