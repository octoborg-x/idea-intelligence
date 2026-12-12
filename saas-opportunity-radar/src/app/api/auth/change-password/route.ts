import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db/client'
import { authSettings } from '@/db/schema'
import { eq } from 'drizzle-orm'
import { createHash } from 'crypto'
import { SignJWT } from 'jose'

const SESSION_COOKIE_NAME = 'session'
const SESSION_DURATION = 60 * 60 * 24 * 30 // 30 days

async function getSessionSecret(): Promise<string> {
  const settings = await db.select().from(authSettings).limit(1)
  if (settings.length === 0 || !settings[0].sessionSecret) {
    throw new Error('Session secret not found')
  }
  return settings[0].sessionSecret
}

function hashPassword(password: string): string {
  return createHash('sha256').update(password).digest('hex')
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { current, new: newPassword } = body

    if (!current || !newPassword) {
      return NextResponse.json({ error: 'Current and new password are required' }, { status: 400 })
    }

    if (newPassword.length < 8) {
      return NextResponse.json({ error: 'New password must be at least 8 characters' }, { status: 400 })
    }

    const settings = await db.select().from(authSettings).limit(1)
    if (settings.length === 0 || !settings[0].passwordHash) {
      return NextResponse.json({ error: 'No password set' }, { status: 400 })
    }

    const isValid = hashPassword(current) === settings[0].passwordHash
    if (!isValid) {
      return NextResponse.json({ error: 'Current password is incorrect' }, { status: 401 })
    }

    const newHash = hashPassword(newPassword)
    await db.update(authSettings).set({ passwordHash: newHash }).where(eq(authSettings.id, settings[0].id))

    // Create new session with updated secret
    const secret = await getSessionSecret()
    const token = await new SignJWT({ authenticated: true })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt()
      .setExpirationTime(`${SESSION_DURATION}s`)
      .sign(new TextEncoder().encode(secret))

    const response = NextResponse.json({ success: true })
    response.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: SESSION_DURATION,
      path: '/',
    })
    return response
  } catch (error) {
    console.error('Change password error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}