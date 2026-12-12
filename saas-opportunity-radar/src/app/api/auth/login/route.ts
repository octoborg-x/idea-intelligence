import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db/client'
import { authSettings } from '@/db/schema'
import { eq } from 'drizzle-orm'
import { createHash, randomBytes } from 'crypto'
import { SignJWT, jwtVerify } from 'jose'

const SESSION_COOKIE_NAME = 'session'
const SESSION_DURATION = 60 * 60 * 24 * 30 // 30 days

async function getSessionSecret(): Promise<string> {
  const settings = await db.select().from(authSettings).limit(1)
  if (settings.length === 0 || !settings[0].sessionSecret) {
    // Generate and store a new secret
    const secret = randomBytes(32).toString('hex')
    if (settings.length === 0) {
      await db.insert(authSettings).values({ sessionSecret: secret })
    } else {
      await db.update(authSettings).set({ sessionSecret: secret }).where(eq(authSettings.id, settings[0].id))
    }
    return secret
  }
  return settings[0].sessionSecret
}

function hashPassword(password: string): string {
  return createHash('sha256').update(password).digest('hex')
}

async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return hashPassword(password) === hash
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { password, isFirstRun } = body

    if (!password || password.length < 8) {
      return NextResponse.json({ error: 'Password must be at least 8 characters' }, { status: 400 })
    }

    const settings = await db.select().from(authSettings).limit(1)
    const secret = await getSessionSecret()

    if (isFirstRun || settings.length === 0 || !settings[0].passwordHash) {
      // First run - set password
      const passwordHash = hashPassword(password)
      
      if (settings.length === 0) {
        await db.insert(authSettings).values({ passwordHash, sessionSecret: secret })
      } else {
        await db.update(authSettings).set({ passwordHash }).where(eq(authSettings.id, settings[0].id))
      }

      // Create session
      const token = await new SignJWT({ authenticated: true })
        .setProtectedHeader({ alg: 'HS256' })
        .setIssuedAt()
        .setExpirationTime(`${SESSION_DURATION}s`)
        .sign(new TextEncoder().encode(secret))

      const response = NextResponse.json({ success: true, firstRun: true })
      response.cookies.set(SESSION_COOKIE_NAME, token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: SESSION_DURATION,
        path: '/',
      })
      return response
    }

    // Verify password
    const isValid = await verifyPassword(password, settings[0].passwordHash!)
    if (!isValid) {
      return NextResponse.json({ error: 'Invalid password' }, { status: 401 })
    }

    // Create session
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
    console.error('Login error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}