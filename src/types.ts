export type FrictionType =
  | 'switching_cost'
  | 'missing_feature'
  | 'pricing'
  | 'workflow'
  | 'integration'
  | 'other'

export type OpportunityStatus =
  | 'new'
  | 'triaged'
  | 'validating'
  | 'planned'
  | 'archived'

export type AgentType = 'daily-sweep' | 'weekly-deep' | 'execution-planner'
export type RunStatus = 'running' | 'completed' | 'failed' | 'stopped'
export type StepStatus = 'pending' | 'running' | 'completed' | 'failed' | 'skipped'

export interface StepDetail {
  id: string
  step: string
  description: string
  status: StepStatus
  details: string
  startedAt: string | null
  completedAt: string | null
  durationMs: number | null
}

export interface Incumbent {
  id: string
  name: string
  slug: string
  category: string
  pricingUrl: string | null
  homepageUrl: string | null
  githubRepo: string | null
  description: string | null
  tier: number
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export interface Signal {
  id: string
  source: string
  sourceId: string
  url: string
  title: string | null
  content: string | null
  author: string | null
  metadata: Record<string, unknown> | null
  fetchedAt: string
}

export interface ScoreBreakdown {
  volume: number
  recency: number
  pain: number
  incumbentVulnerability: number
  marketTiming: number
}

export interface OpportunityScorePoint {
  id: string
  opportunityId: string
  v1Score: number | null
  v2Score: number | null
  scoreBreakdown: ScoreBreakdown | null
  signalCountAtTime: number
  computedAt: string
}

export interface ExecutionPlanData {
  validation_plan: {
    goal: string
    steps: string[]
  }
  mvp_plan: {
    core_features: string[]
    excluded_features: string[]
    build_time_estimate: string
  }
  go_to_market: {
    channels: string[]
    first_user_strategy: string
    acquisition_steps: string[]
  }
  risks: string[]
  traction_signals: string[]
  timeline: string
  verdict: 'strong execution path' | 'needs validation' | 'difficult to execute' | 'not worth pursuing'
  next_action: string
}

export interface ExecutionPlanRecord {
  id: string
  opportunityId: string | null
  customIdea: string | null
  targetCustomer: string | null
  problem: string | null
  plan: ExecutionPlanData
  verdict: ExecutionPlanData['verdict']
  nextAction: string
  createdAt: string
}

export interface EnrichedOpportunity {
  id: string
  slug: string
  title: string
  problemSummary: string
  targetCustomer: string
  frictionType: FrictionType
  incumbentIds: string[]
  labels: string[]
  status: OpportunityStatus
  v1Score: number | null
  latestV2Score: number | null
  signalCount: number
  firstSeenAt: string
  lastUpdatedAt: string
  createdAt: string
  signals: Signal[]
  incumbents: Incumbent[]
  scoreHistory: OpportunityScorePoint[]
  executionPlan: ExecutionPlanRecord | null
}

export interface RunLog {
  id: string
  agent: AgentType
  status: RunStatus
  startedAt: string
  completedAt: string | null
  signalsFetched: number
  signalsNew: number
  opportunitiesNew: number
  opportunitiesUpdated: number
  error: string | null
  metadata: Record<string, unknown> | null
  currentStep: string | null
  totalSteps: number
  completedSteps: number
  stepDetails: StepDetail[]
  stopRequested: boolean
}

export interface AppSettingsMap {
  llm: { baseUrl: string; apiKey: string; model: string } | null
  web_search: { provider: 'tavily' | 'exa' | 'searxng'; apiKey?: string; instanceUrl?: string } | null
  github: { token: string } | null
  sources: { reddit: boolean; hackernews: boolean; github: boolean; pricing: boolean }
  scoring: {
    signalVolumeWeight: number
    recencyWeight: number
    painIntensityWeight: number
    incumbentVulnerabilityWeight: number
    marketTimingWeight: number
    strongThreshold: number
    moderateThreshold: number
  }
}

export interface WorkspaceStats {
  opportunities: number
  signals: number
  incumbents: number
  newToday: number
  plansCreated: number
}

export interface WorkspaceSnapshot {
  stats: WorkspaceStats
  opportunities: EnrichedOpportunity[]
  incumbents: Incumbent[]
  runs: RunLog[]
  customPlans: ExecutionPlanRecord[]
  settings: AppSettingsMap
}
