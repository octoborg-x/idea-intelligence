import 'dotenv/config'
import { neon } from '@neondatabase/serverless'
import { drizzle } from 'drizzle-orm/neon-http'
import { incumbents } from '../src/db/schema'
import * as schema from '../src/db/schema'
import { eq } from 'drizzle-orm'

const sql = neon(process.env.DATABASE_URL!)
const db = drizzle(sql, { schema })

const INITIAL_INCUMBENTS = [
  // PDF Tools
  { name: 'remove.bg', slug: 'remove-bg', category: 'design', pricingUrl: 'https://www.remove.bg/pricing', homepageUrl: 'https://www.remove.bg', tier: 1 },
  { name: 'PhotoRoom', slug: 'photoroom', category: 'design', pricingUrl: 'https://www.photoroom.com/pricing', homepageUrl: 'https://www.photoroom.com', tier: 1 },
  { name: 'Smallpdf', slug: 'smallpdf', category: 'pdf', pricingUrl: 'https://smallpdf.com/pricing', homepageUrl: 'https://smallpdf.com', tier: 1 },
  { name: 'iLovePDF', slug: 'ilovepdf', category: 'pdf', pricingUrl: 'https://www.ilovepdf.com/pricing', homepageUrl: 'https://www.ilovepdf.com', tier: 1 },
  { name: 'Adobe Acrobat Online', slug: 'adobe-acrobat-online', category: 'pdf', pricingUrl: 'https://acrobat.adobe.com/us/en/pricing.html', homepageUrl: 'https://acrobat.adobe.com', tier: 1 },
  
  // Writing/Content
  { name: 'QuillBot', slug: 'quillbot', category: 'writing', pricingUrl: 'https://quillbot.com/pricing', homepageUrl: 'https://quillbot.com', tier: 1 },
  { name: 'Grammarly', slug: 'grammarly', category: 'writing', pricingUrl: 'https://www.grammarly.com/premium', homepageUrl: 'https://www.grammarly.com', tier: 1 },
  { name: 'Copy.ai', slug: 'copy-ai', category: 'writing', pricingUrl: 'https://www.copy.ai/pricing', homepageUrl: 'https://www.copy.ai', tier: 2 },
  { name: 'Jasper', slug: 'jasper', category: 'writing', pricingUrl: 'https://www.jasper.ai/pricing', homepageUrl: 'https://www.jasper.ai', tier: 2 },
  
  // Design
  { name: 'Canva', slug: 'canva', category: 'design', pricingUrl: 'https://www.canva.com/pricing', homepageUrl: 'https://www.canva.com', tier: 1 },
  { name: 'Figma', slug: 'figma', category: 'design', pricingUrl: 'https://www.figma.com/pricing', homepageUrl: 'https://www.figma.com', tier: 1 },
  { name: 'Adobe Express', slug: 'adobe-express', category: 'design', pricingUrl: 'https://www.adobe.com/express/pricing.html', homepageUrl: 'https://www.adobe.com/express', tier: 2 },
  
  // Productivity
  { name: 'Notion', slug: 'notion', category: 'productivity', pricingUrl: 'https://www.notion.so/pricing', homepageUrl: 'https://www.notion.so', tier: 1 },
  { name: 'Obsidian', slug: 'obsidian', category: 'productivity', pricingUrl: 'https://obsidian.md/pricing', homepageUrl: 'https://obsidian.md', tier: 2 },
  { name: 'Roam Research', slug: 'roam-research', category: 'productivity', pricingUrl: 'https://roamresearch.com/pricing', homepageUrl: 'https://roamresearch.com', tier: 2 },
  { name: 'Linear', slug: 'linear', category: 'productivity', pricingUrl: 'https://linear.app/pricing', homepageUrl: 'https://linear.app', tier: 2 },
  { name: 'Raycast', slug: 'raycast', category: 'productivity', pricingUrl: 'https://www.raycast.com/pricing', homepageUrl: 'https://www.raycast.com', tier: 2 },
  
  // Video/Audio
  { name: 'Descript', slug: 'descript', category: 'video', pricingUrl: 'https://www.descript.com/pricing', homepageUrl: 'https://www.descript.com', tier: 1 },
  { name: 'Loom', slug: 'loom', category: 'video', pricingUrl: 'https://www.loom.com/pricing', homepageUrl: 'https://www.loom.com', tier: 1 },
  { name: 'Riverside', slug: 'riverside', category: 'video', pricingUrl: 'https://riverside.fm/pricing', homepageUrl: 'https://riverside.fm', tier: 2 },
  
  // Developer Tools
  { name: 'Vercel', slug: 'vercel', category: 'developer', pricingUrl: 'https://vercel.com/pricing', homepageUrl: 'https://vercel.com', tier: 1 },
  { name: 'Netlify', slug: 'netlify', category: 'developer', pricingUrl: 'https://www.netlify.com/pricing', homepageUrl: 'https://www.netlify.com', tier: 2 },
  { name: 'Railway', slug: 'railway', category: 'developer', pricingUrl: 'https://railway.app/pricing', homepageUrl: 'https://railway.app', tier: 2 },
  { name: 'Supabase', slug: 'supabase', category: 'developer', pricingUrl: 'https://supabase.com/pricing', homepageUrl: 'https://supabase.com', tier: 2 },
  { name: 'Neon', slug: 'neon', category: 'developer', pricingUrl: 'https://neon.tech/pricing', homepageUrl: 'https://neon.tech', tier: 2 },
  
  // Communication
  { name: 'Slack', slug: 'slack', category: 'communication', pricingUrl: 'https://slack.com/pricing', homepageUrl: 'https://slack.com', tier: 1 },
  { name: 'Discord', slug: 'discord', category: 'communication', pricingUrl: 'https://discord.com/pricing', homepageUrl: 'https://discord.com', tier: 1 },
  { name: 'Zoom', slug: 'zoom', category: 'communication', pricingUrl: 'https://zoom.us/pricing', homepageUrl: 'https://zoom.us', tier: 1 },
]

async function seed() {
  console.log('Seeding incumbents...')
  
  for (const incumbent of INITIAL_INCUMBENTS) {
    try {
      const existing = await db.select().from(incumbents).where(eq(incumbents.slug, incumbent.slug)).limit(1)
      if (existing.length > 0) {
        console.log(`  ${incumbent.name} already exists, skipping`)
        continue
      }
      
      await db.insert(incumbents).values({
        ...incumbent,
        description: null,
        githubRepo: null,
        isActive: true,
      })
      console.log(`  ✓ Added ${incumbent.name}`)
    } catch (error) {
      console.error(`  ✗ Failed to add ${incumbent.name}:`, error)
    }
  }
  
  console.log('Seeding complete!')
}

seed().catch(console.error)