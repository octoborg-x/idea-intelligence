import crypto from 'crypto'
import fs from 'fs'
import path from 'path'
import type {
  AppSettingsMap,
  EnrichedOpportunity,
  ExecutionPlanRecord,
  Incumbent,
  Opportunity,
  OpportunityScorePoint,
  RunLog,
  Signal,
} from './types.ts'

const INITIAL_INCUMBENTS: Array<{
  name: string
  slug: string
  category: string
  pricingUrl: string
  homepageUrl: string
  tier: number
  description: string
}> = [
  { name: 'remove.bg', slug: 'remove-bg', category: 'design', pricingUrl: 'https://www.remove.bg/pricing', homepageUrl: 'https://www.remove.bg', tier: 1, description: 'Automated background removal API and web tool' },
  { name: 'PhotoRoom', slug: 'photoroom', category: 'design', pricingUrl: 'https://www.photoroom.com/pricing', homepageUrl: 'https://www.photoroom.com', tier: 1, description: 'AI product photo studio and background editor' },
  { name: 'Smallpdf', slug: 'smallpdf', category: 'pdf', pricingUrl: 'https://smallpdf.com/pricing', homepageUrl: 'https://smallpdf.com', tier: 1, description: 'Cloud PDF compression, conversion, and signing suite' },
  { name: 'iLovePDF', slug: 'ilovepdf', category: 'pdf', pricingUrl: 'https://www.ilovepdf.com/pricing', homepageUrl: 'https://www.ilovepdf.com', tier: 1, description: 'Online PDF utilities for teams and individuals' },
  { name: 'Adobe Acrobat Online', slug: 'adobe-acrobat-online', category: 'pdf', pricingUrl: 'https://acrobat.adobe.com/us/en/pricing.html', homepageUrl: 'https://acrobat.adobe.com', tier: 1, description: 'Enterprise document editing and e-signature platform' },
  { name: 'QuillBot', slug: 'quillbot', category: 'writing', pricingUrl: 'https://quillbot.com/pricing', homepageUrl: 'https://quillbot.com', tier: 1, description: 'Paraphrasing, grammar, and citation assistant' },
  { name: 'Grammarly', slug: 'grammarly', category: 'writing', pricingUrl: 'https://www.grammarly.com/premium', homepageUrl: 'https://www.grammarly.com', tier: 1, description: 'Writing assistant for teams and professionals' },
  { name: 'Copy.ai', slug: 'copy-ai', category: 'writing', pricingUrl: 'https://www.copy.ai/pricing', homepageUrl: 'https://www.copy.ai', tier: 2, description: 'GTM copywriting and workflow automation platform' },
  { name: 'Jasper', slug: 'jasper', category: 'writing', pricingUrl: 'https://www.jasper.ai/pricing', homepageUrl: 'https://www.jasper.ai', tier: 2, description: 'Enterprise marketing content platform' },
  { name: 'Canva', slug: 'canva', category: 'design', pricingUrl: 'https://www.canva.com/pricing', homepageUrl: 'https://www.canva.com', tier: 1, description: 'Collaborative visual design and publishing tool' },
  { name: 'Figma', slug: 'figma', category: 'design', pricingUrl: 'https://www.figma.com/pricing', homepageUrl: 'https://www.figma.com', tier: 1, description: 'Collaborative interface design and prototyping platform' },
  { name: 'Adobe Express', slug: 'adobe-express', category: 'design', pricingUrl: 'https://www.adobe.com/express/pricing.html', homepageUrl: 'https://www.adobe.com/express', tier: 2, description: 'Template-driven social and brand content creator' },
  { name: 'Notion', slug: 'notion', category: 'productivity', pricingUrl: 'https://www.notion.so/pricing', homepageUrl: 'https://www.notion.so', tier: 1, description: 'Connected workspace for docs, wikis, and projects' },
  { name: 'Obsidian', slug: 'obsidian', category: 'productivity', pricingUrl: 'https://obsidian.md/pricing', homepageUrl: 'https://obsidian.md', tier: 2, description: 'Local-first markdown knowledge base' },
  { name: 'Roam Research', slug: 'roam-research', category: 'productivity', pricingUrl: 'https://roamresearch.com/pricing', homepageUrl: 'https://roamresearch.com', tier: 2, description: 'Networked thought note-taking tool' },
  { name: 'Linear', slug: 'linear', category: 'productivity', pricingUrl: 'https://linear.app/pricing', homepageUrl: 'https://linear.app', tier: 2, description: 'Issue tracking and product planning for software teams' },
  { name: 'Raycast', slug: 'raycast', category: 'productivity', pricingUrl: 'https://www.raycast.com/pricing', homepageUrl: 'https://www.raycast.com', tier: 2, description: 'Extensible macOS launcher and developer workflow hub' },
  { name: 'Descript', slug: 'descript', category: 'video', pricingUrl: 'https://www.descript.com/pricing', homepageUrl: 'https://www.descript.com', tier: 1, description: 'Text-based audio and video editing workspace' },
  { name: 'Loom', slug: 'loom', category: 'video', pricingUrl: 'https://www.loom.com/pricing', homepageUrl: 'https://www.loom.com', tier: 1, description: 'Async video messaging for teams' },
  { name: 'Riverside', slug: 'riverside', category: 'video', pricingUrl: 'https://riverside.fm/pricing', homepageUrl: 'https://riverside.fm', tier: 2, description: 'Studio-quality remote podcast and video recording' },
  { name: 'Vercel', slug: 'vercel', category: 'developer', pricingUrl: 'https://vercel.com/pricing', homepageUrl: 'https://vercel.com', tier: 1, description: 'Frontend cloud deployment and edge hosting platform' },
  { name: 'Netlify', slug: 'netlify', category: 'developer', pricingUrl: 'https://www.netlify.com/pricing', homepageUrl: 'https://www.netlify.com', tier: 2, description: 'Web hosting and serverless workflow platform' },
  { name: 'Railway', slug: 'railway', category: 'developer', pricingUrl: 'https://railway.app/pricing', homepageUrl: 'https://railway.app', tier: 2, description: 'Full-stack cloud infrastructure deployment platform' },
  { name: 'Supabase', slug: 'supabase', category: 'developer', pricingUrl: 'https://supabase.com/pricing', homepageUrl: 'https://supabase.com', tier: 2, description: 'Open-source Postgres, auth, and backend platform' },
  { name: 'Neon', slug: 'neon', category: 'developer', pricingUrl: 'https://neon.tech/pricing', homepageUrl: 'https://neon.tech', tier: 2, description: 'Serverless branched Postgres platform' },
  { name: 'Slack', slug: 'slack', category: 'communication', pricingUrl: 'https://slack.com/pricing', homepageUrl: 'https://slack.com', tier: 1, description: 'Team messaging and channel collaboration hub' },
  { name: 'Discord', slug: 'discord', category: 'communication', pricingUrl: 'https://discord.com/pricing', homepageUrl: 'https://discord.com', tier: 1, description: 'Voice, text, and community server platform' },
  { name: 'Zoom', slug: 'zoom', category: 'communication', pricingUrl: 'https://zoom.us/pricing', homepageUrl: 'https://zoom.us', tier: 1, description: 'Video conferencing and webinar platform' },
]

export interface PricingSnapshot {
  id: string
  incumbentId: string
  contentHash: string
  fetchedAt: string
  hasChanges: boolean
  changeSummary: string | null
}

type RunListener = (run: RunLog) => void

class RadarStore {
  incumbents: Incumbent[] = []
  signals: Signal[] = []
  opportunities: Opportunity[] = []
  opportunitySignalLinks: Array<{ opportunityId: string; signalId: string; relevanceScore: number }> = []
  opportunityScores: OpportunityScorePoint[] = []
  executionPlans: ExecutionPlanRecord[] = []
  pricingSnapshots: PricingSnapshot[] = []
  runLogs: RunLog[] = []
  settings: AppSettingsMap = {
    llm: null,
    web_search: null,
    github: null,
    sources: {
      reddit: true,
      hackernews: true,
      github: true,
      pricing: true,
    },
    scoring: {
      signalVolumeWeight: 0.25,
      recencyWeight: 0.2,
      painIntensityWeight: 0.25,
      incumbentVulnerabilityWeight: 0.15,
      marketTimingWeight: 0.15,
      strongThreshold: 0.7,
      moderateThreshold: 0.4,
    },
  }

  private runListeners = new Map<string, Set<RunListener>>()

  constructor() {
    const now = new Date().toISOString()
    this.incumbents = INITIAL_INCUMBENTS.map((inc) => ({
      id: crypto.randomUUID(),
      name: inc.name,
      slug: inc.slug,
      category: inc.category,
      pricingUrl: inc.pricingUrl,
      homepageUrl: inc.homepageUrl,
      githubRepo: null,
      description: inc.description,
      tier: inc.tier,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    }))
  }

  private persistenceEnabled(): boolean {
    return Boolean(process.env.STATE_FILE) && !process.env.VERCEL
  }

  private serialize() {
    return {
      version: 1,
      savedAt: new Date().toISOString(),
      incumbents: this.incumbents,
      signals: this.signals,
      opportunities: this.opportunities,
      opportunitySignalLinks: this.opportunitySignalLinks,
      opportunityScores: this.opportunityScores,
      executionPlans: this.executionPlans,
      pricingSnapshots: this.pricingSnapshots,
      runLogs: this.runLogs,
      settings: this.settings,
    }
  }

  loadState(): void {
    if (!this.persistenceEnabled()) return
    const file = process.env.STATE_FILE as string
    try {
      if (!fs.existsSync(file)) {
        this.saveState()
        return
      }
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, any>
      const assign = <T>(current: T[], next: unknown): T[] =>
        Array.isArray(next) ? (next as T[]) : current

      this.incumbents = assign(this.incumbents, parsed.incumbents)
      this.signals = assign(this.signals, parsed.signals)
      this.opportunities = assign(this.opportunities, parsed.opportunities)
      this.opportunitySignalLinks = assign(this.opportunitySignalLinks, parsed.opportunitySignalLinks)
      this.opportunityScores = assign(this.opportunityScores, parsed.opportunityScores)
      this.executionPlans = assign(this.executionPlans, parsed.executionPlans)
      this.pricingSnapshots = assign(this.pricingSnapshots, parsed.pricingSnapshots)
      this.runLogs = assign(this.runLogs, parsed.runLogs)
      if (parsed.settings && typeof parsed.settings === 'object') {
        this.settings = {
          ...this.settings,
          ...parsed.settings,
          sources: { ...this.settings.sources, ...(parsed.settings.sources || {}) },
          scoring: { ...this.settings.scoring, ...(parsed.settings.scoring || {}) },
        }
      }
    } catch (err) {
      console.error('[store] failed to load state, keeping seeded defaults:', err)
    }
  }

  saveState(): void {
    if (!this.persistenceEnabled()) return
    const file = process.env.STATE_FILE as string
    const tmp = `${file}.tmp`
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(tmp, JSON.stringify(this.serialize()))
      fs.renameSync(tmp, file)
    } catch (err) {
      console.error('[store] failed to save state:', err)
    }
  }

  subscribeRun(runId: string, listener: RunListener): () => void {
    let set = this.runListeners.get(runId)
    if (!set) {
      set = new Set()
      this.runListeners.set(runId, set)
    }
    set.add(listener)
    return () => {
      const listeners = this.runListeners.get(runId)
      if (!listeners) return
      listeners.delete(listener)
      if (listeners.size === 0) {
        this.runListeners.delete(runId)
      }
    }
  }

  emitRunUpdate(run: RunLog): void {
    const listeners = this.runListeners.get(run.id)
    if (!listeners) return
    const snapshot = structuredClone(run)
    for (const listener of listeners) {
      listener(snapshot)
    }
  }

  getEnrichedOpportunities(): EnrichedOpportunity[] {
    return this.opportunities.map((opp) => this.enrichOpportunity(opp))
  }

  enrichOpportunity(opp: Opportunity): EnrichedOpportunity {
    const signalIds = this.opportunitySignalLinks
      .filter((l) => l.opportunityId === opp.id)
      .map((l) => l.signalId)
    const linkedSignals = this.signals
      .filter((s) => signalIds.includes(s.id))
      .sort((a, b) => new Date(b.fetchedAt).getTime() - new Date(a.fetchedAt).getTime())
    const linkedIncumbents = this.incumbents.filter((i) => opp.incumbentIds.includes(i.id))
    const scoreHistory = this.opportunityScores
      .filter((s) => s.opportunityId === opp.id)
      .sort((a, b) => new Date(b.computedAt).getTime() - new Date(a.computedAt).getTime())
    const plan =
      this.executionPlans
        .filter((p) => p.opportunityId === opp.id)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0] ?? null

    return {
      ...opp,
      signals: linkedSignals,
      incumbents: linkedIncumbents,
      scoreHistory,
      executionPlan: plan,
    }
  }

  getDashboardStats() {
    const todayStart = new Date()
    todayStart.setHours(0, 0, 0, 0)
    return {
      opportunities: this.opportunities.length,
      signals: this.signals.length,
      incumbents: this.incumbents.filter((i) => i.isActive).length,
      newToday: this.opportunities.filter((o) => new Date(o.createdAt) >= todayStart).length,
      plansCreated: this.executionPlans.length,
    }
  }
}

export const store = new RadarStore()
