import { pgTable, uuid, text, timestamp, jsonb, boolean, integer, real, index, uniqueIndex } from 'drizzle-orm/pg-core'
import { relations } from 'drizzle-orm'

// Core entities
export const incumbents = pgTable('incumbents', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  slug: text('slug').unique().notNull(),
  category: text('category').notNull(),
  pricingUrl: text('pricing_url'),
  homepageUrl: text('homepage_url'),
  githubRepo: text('github_repo'),
  description: text('description'),
  tier: integer('tier').default(1), // 1, 2, or 3
  isActive: boolean('is_active').default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
})

export const pricingSnapshots = pgTable('pricing_snapshots', {
  id: uuid('id').primaryKey().defaultRandom(),
  incumbentId: uuid('incumbent_id').references(() => incumbents.id).notNull(),
  snapshot: jsonb('snapshot').notNull(), // full pricing page JSON
  fetchedAt: timestamp('fetched_at').defaultNow().notNull(),
  hasChanges: boolean('has_changes').default(false),
  changeSummary: text('change_summary'),
}, (table) => ({
  incumbentIdx: index('pricing_snapshots_incumbent_idx').on(table.incumbentId),
  fetchedAtIdx: index('pricing_snapshots_fetched_at_idx').on(table.fetchedAt),
}))

// Signals from various sources
export const signals = pgTable('signals', {
  id: uuid('id').primaryKey().defaultRandom(),
  source: text('source').notNull(), // 'reddit', 'hackernews', 'github', 'pricing'
  sourceId: text('source_id').notNull(), // external ID (Reddit post ID, HN story ID, GitHub issue/PR number, etc.)
  url: text('url').notNull(),
  title: text('title'),
  content: text('content'), // snippet or full text
  author: text('author'),
  metadata: jsonb('metadata'), // source-specific extra data
  fetchedAt: timestamp('fetched_at').defaultNow().notNull(),
  // For deduping
  contentHash: text('content_hash').notNull(),
}, (table) => ({
  sourceSourceIdIdx: uniqueIndex('signals_source_source_id_idx').on(table.source, table.sourceId),
  contentHashIdx: index('signals_content_hash_idx').on(table.contentHash),
  fetchedAtIdx: index('signals_fetched_at_idx').on(table.fetchedAt),
}))

// Opportunities identified from signals
export const opportunities = pgTable('opportunities', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: text('slug').unique().notNull(),
  title: text('title').notNull(),
  problemSummary: text('problem_summary').notNull(),
  targetCustomer: text('target_customer').notNull(),
  frictionType: text('friction_type').notNull(), // 'switching_cost', 'missing_feature', 'pricing', 'workflow', 'integration', 'other'
  incumbentIds: uuid('incumbent_ids').array().notNull(), // array of incumbent IDs
  labels: text('labels').array().default([]), // e.g., 'ai', 'pdf', 'design', 'productivity'
  status: text('status').default('new'), // 'new', 'triaged', 'validating', 'planned', 'archived'
  v1Score: real('v1_score'), // initial heuristic score
  latestV2Score: real('latest_v2_score'), // latest weighted score from Agent 2
  signalCount: integer('signal_count').default(0),
  firstSeenAt: timestamp('first_seen_at').defaultNow().notNull(),
  lastUpdatedAt: timestamp('last_updated_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  statusIdx: index('opportunities_status_idx').on(table.status),
  v2ScoreIdx: index('opportunities_v2_score_idx').on(table.latestV2Score),
  frictionTypeIdx: index('opportunities_friction_type_idx').on(table.frictionType),
}))

// Opportunity <-> Signal many-to-many
export const opportunitySignals = pgTable('opportunity_signals', {
  id: uuid('id').primaryKey().defaultRandom(),
  opportunityId: uuid('opportunity_id').references(() => opportunities.id).notNull(),
  signalId: uuid('signal_id').references(() => signals.id).notNull(),
  relevanceScore: real('relevance_score'), // how relevant this signal is to the opportunity
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  opportunityIdx: index('opportunity_signals_opportunity_idx').on(table.opportunityId),
  signalIdx: index('opportunity_signals_signal_idx').on(table.signalId),
  uniqueOpportunitySignal: uniqueIndex('opportunity_signals_unique_idx').on(table.opportunityId, table.signalId),
}))

// Score history for evolution chart
export const opportunityScores = pgTable('opportunity_scores', {
  id: uuid('id').primaryKey().defaultRandom(),
  opportunityId: uuid('opportunity_id').references(() => opportunities.id).notNull(),
  v1Score: real('v1_score'),
  v2Score: real('v2_score'),
  scoreBreakdown: jsonb('score_breakdown'), // detailed breakdown of V2 components
  signalCountAtTime: integer('signal_count_at_time'),
  computedAt: timestamp('computed_at').defaultNow().notNull(),
}, (table) => ({
  opportunityIdx: index('opportunity_scores_opportunity_idx').on(table.opportunityId),
  computedAtIdx: index('opportunity_scores_computed_at_idx').on(table.computedAt),
}))

// Execution plans from Agent 3
export const executionPlans = pgTable('execution_plans', {
  id: uuid('id').primaryKey().defaultRandom(),
  opportunityId: uuid('opportunity_id').references(() => opportunities.id),
  customIdea: text('custom_idea'), // if not linked to an opportunity
  targetCustomer: text('target_customer'),
  problem: text('problem'),
  plan: jsonb('plan').notNull(), // the full JSON from Agent 3
  verdict: text('verdict').notNull(), // 'strong execution path' | 'needs validation' | 'difficult to execute' | 'not worth pursuing'
  nextAction: text('next_action').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  opportunityIdx: index('execution_plans_opportunity_idx').on(table.opportunityId),
}))

// Run logs for monitoring
export const runLogs = pgTable('run_logs', {
  id: uuid('id').primaryKey().defaultRandom(),
  agent: text('agent').notNull(), // 'daily-sweep', 'weekly-deep', 'execution-planner'
  status: text('status').notNull(), // 'running', 'completed', 'failed', 'stopped'
  startedAt: timestamp('started_at').defaultNow().notNull(),
  completedAt: timestamp('completed_at'),
  signalsFetched: integer('signals_fetched').default(0),
  signalsNew: integer('signals_new').default(0),
  opportunitiesNew: integer('opportunities_new').default(0),
  opportunitiesUpdated: integer('opportunities_updated').default(0),
  error: text('error'),
  metadata: jsonb('metadata'),
  // Sub-task progress tracking
  currentStep: text('current_step'),
  totalSteps: integer('total_steps'),
  completedSteps: integer('completed_steps').default(0),
  stepDetails: jsonb('step_details'), // array of {step, status, details, startedAt, completedAt}
  stopRequested: boolean('stop_requested').default(false),
}, (table) => ({
  agentIdx: index('run_logs_agent_idx').on(table.agent),
  startedAtIdx: index('run_logs_started_at_idx').on(table.startedAt),
}))

// App settings - all configuration lives here
export const appSettings = pgTable('app_settings', {
  id: uuid('id').primaryKey().defaultRandom(),
  key: text('key').unique().notNull(),
  value: jsonb('value').notNull(),
  description: text('description'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
})

// Auth
export const authSettings = pgTable('auth_settings', {
  id: uuid('id').primaryKey().defaultRandom(),
  passwordHash: text('password_hash'),
  sessionSecret: text('session_secret'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
})

// Relations
export const incumbentsRelations = relations(incumbents, ({ many }) => ({
  pricingSnapshots: many(pricingSnapshots),
}))

export const pricingSnapshotsRelations = relations(pricingSnapshots, ({ one }) => ({
  incumbent: one(incumbents, { fields: [pricingSnapshots.incumbentId], references: [incumbents.id] }),
}))

export const signalsRelations = relations(signals, ({ many }) => ({
  opportunitySignals: many(opportunitySignals),
}))

export const opportunitiesRelations = relations(opportunities, ({ many }) => ({
  opportunitySignals: many(opportunitySignals),
  scores: many(opportunityScores),
  executionPlans: many(executionPlans),
}))

export const opportunitySignalsRelations = relations(opportunitySignals, ({ one }) => ({
  opportunity: one(opportunities, { fields: [opportunitySignals.opportunityId], references: [opportunities.id] }),
  signal: one(signals, { fields: [opportunitySignals.signalId], references: [signals.id] }),
}))

export const opportunityScoresRelations = relations(opportunityScores, ({ one }) => ({
  opportunity: one(opportunities, { fields: [opportunityScores.opportunityId], references: [opportunities.id] }),
}))

export const executionPlansRelations = relations(executionPlans, ({ one }) => ({
  opportunity: one(opportunities, { fields: [executionPlans.opportunityId], references: [opportunities.id] }),
}))

// Type exports
export type Incumbent = typeof incumbents.$inferSelect
export type NewIncumbent = typeof incumbents.$inferInsert
export type PricingSnapshot = typeof pricingSnapshots.$inferSelect
export type NewPricingSnapshot = typeof pricingSnapshots.$inferInsert
export type Signal = typeof signals.$inferSelect
export type NewSignal = typeof signals.$inferInsert
export type Opportunity = typeof opportunities.$inferSelect
export type NewOpportunity = typeof opportunities.$inferInsert
export type OpportunitySignal = typeof opportunitySignals.$inferSelect
export type NewOpportunitySignal = typeof opportunitySignals.$inferInsert
export type OpportunityScore = typeof opportunityScores.$inferSelect
export type NewOpportunityScore = typeof opportunityScores.$inferInsert
export type ExecutionPlan = typeof executionPlans.$inferSelect
export type NewExecutionPlan = typeof executionPlans.$inferInsert
export type RunLog = typeof runLogs.$inferSelect
export type NewRunLog = typeof runLogs.$inferInsert
export type AppSetting = typeof appSettings.$inferSelect
export type NewAppSetting = typeof appSettings.$inferInsert
export type AuthSetting = typeof authSettings.$inferSelect
export type NewAuthSetting = typeof authSettings.$inferInsert