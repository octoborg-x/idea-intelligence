import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db/client'
import { incumbents } from '@/db/schema'
import { eq } from 'drizzle-orm'

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const body = await request.json()
    const { name, slug, category, pricingUrl, homepageUrl, githubRepo, description, tier, isActive } = body

    if (!name || !slug || !category) {
      return NextResponse.json({ error: 'Name, slug, and category are required' }, { status: 400 })
    }

    const updated = await db.update(incumbents).set({
      name,
      slug,
      category,
      pricingUrl: pricingUrl || null,
      homepageUrl: homepageUrl || null,
      githubRepo: githubRepo || null,
      description: description || null,
      tier: tier || 1,
      isActive: isActive !== false,
      updatedAt: new Date(),
    }).where(eq(incumbents.id, id)).returning()

    if (updated.length === 0) {
      return NextResponse.json({ error: 'Incumbent not found' }, { status: 404 })
    }

    return NextResponse.json(updated[0])
  } catch (error) {
    console.error('Incumbent PUT error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params

    const deleted = await db.delete(incumbents).where(eq(incumbents.id, id)).returning()

    if (deleted.length === 0) {
      return NextResponse.json({ error: 'Incumbent not found' }, { status: 404 })
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Incumbent DELETE error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}