import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db/client'
import { appSettings } from '@/db/schema'
import { eq, inArray } from 'drizzle-orm'

const SETTINGS_KEYS = [
  'llm',
  'web_search',
  'github',
  'sources',
  'scoring',
] as const

type SettingsKey = typeof SETTINGS_KEYS[number]

export async function GET() {
  try {
    const settings = await db.select().from(appSettings).where(inArray(appSettings.key, SETTINGS_KEYS))
    const result: Record<string, any> = {}
    for (const key of SETTINGS_KEYS) {
      const setting = settings.find(s => s.key === key)
      result[key] = setting?.value || null
    }
    return NextResponse.json(result)
  } catch (error) {
    console.error('Settings GET error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { key, value } = body

    if (!SETTINGS_KEYS.includes(key as SettingsKey)) {
      return NextResponse.json({ error: 'Invalid settings key' }, { status: 400 })
    }

    await db.insert(appSettings).values({
      key,
      value,
      description: `Configuration for ${key}`,
    }).onConflictDoUpdate({
      target: appSettings.key,
      set: { value, updatedAt: new Date() },
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Settings POST error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}