import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { jwtVerify } from 'jose'
import { db } from '@/db/client'
import { authSettings } from '@/db/schema'

const SESSION_COOKIE_NAME = 'session'
const PUBLIC_PATHS = ['/login', '/api/auth/login', '/api/auth/status', '/api/auth/logout', '/api/incumbents', '/api/settings']

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl

  // Allow public paths
  if (PUBLIC_PATHS.some(path => pathname.startsWith(path))) {
    return NextResponse.next()
  }

  // Allow cron endpoints (they verify their own auth)
  if (pathname.startsWith('/api/agents/')) {
    return NextResponse.next()
  }

  // Check for session cookie
  const sessionCookie = request.cookies.get(SESSION_COOKIE_NAME)
  if (!sessionCookie?.value) {
    return NextResponse.redirect(new URL('/login', request.url))
  }

  try {
    // Get session secret from database
    const settings = await db.select().from(authSettings).limit(1)
    if (settings.length === 0 || !settings[0].sessionSecret) {
      return NextResponse.redirect(new URL('/login', request.url))
    }

    const secret = new TextEncoder().encode(settings[0].sessionSecret)
    await jwtVerify(sessionCookie.value, secret)
    return NextResponse.next()
  } catch {
    return NextResponse.redirect(new URL('/login', request.url))
  }
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public folder
     */
    '/((?!_next/static|_next/image|favicon.ico|.*\\.png$).*)',
  ],
}