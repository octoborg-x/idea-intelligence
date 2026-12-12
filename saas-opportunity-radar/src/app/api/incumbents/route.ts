import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db/client'
import { incumbents } from '@/db/schema'
import { eq, desc } from 'drizzle-orm'

export async function GET() {
  try {
    const data = await db.select().from(incumbents).orderBy(desc(incumbents.createdAt))
    return NextResponse.json(data)
  } catch (error) {
    console.error('Incumbents GET error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { name, slug, category, pricingUrl, homepageUrl, githubRepo, description, tier, isActive } = body

    if (!name || !slug || !category) {
      return NextResponse.json({ error: 'Name, slug, and category are required' }, { status: 400 })
    }

    const inserted = await db.insert(incumbents).values({
      name,
      slug,
      category,
      pricingUrl: pricingUrl || null,
      homepageUrl: homepageUrl || null,
      githubRepo: githubRepo || null,
      description: description || null,
      tier: tier || 1,
      isActive: isActive !== false,
    }).returning()

    return NextResponse.json(inserted[0])
  } catch (error) {
    console.error('Incumbents POST error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}