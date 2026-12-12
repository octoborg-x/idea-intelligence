import { db } from '@/db/client'
import { opportunities, executionPlans, signals, opportunitySignals, incumbents, runLogs } from '@/db/schema'
import { eq, inArray } from 'drizzle-orm'
import { callLLMWithRetry } from '@/lib/llm'

export interface ExecutionPlanInput {
  opportunityId?: string
  customIdea?: string
  targetCustomer?: string
  problem?: string
}

export interface ExecutionPlanOutput {
  validationPlan: { goal: string; steps: string[] }
  mvpPlan: { coreFeatures: string[]; excludedFeatures: string[]; buildTimeEstimate: string }
  goToMarket: { channels: string[]; firstUserStrategy: string; acquisitionSteps: string[] }
  risks: string[]
  tractionSignals: string[]
  timeline: string
  verdict: 'strong execution path' | 'needs validation' | 'difficult to execute' | 'not worth pursuing'
  nextAction: string
}

export async function runExecutionPlanner(input: ExecutionPlanInput): Promise<ExecutionPlanOutput> {
  const runLog = await db.insert(runLogs).values({
    agent: 'execution-planner',
    status: 'running',
    startedAt: new Date(),
  }).returning({ id: runLogs.id })

  const runLogId = runLog[0].id

  try {
    let opportunityContext = ''
    let targetCustomer = input.targetCustomer || ''
    let problem = input.problem || ''

    if (input.opportunityId) {
      // Fetch opportunity with signals and incumbents
      const opp = await db.select().from(opportunities).where(eq(opportunities.id, input.opportunityId)).limit(1)
      if (opp.length === 0) throw new Error('Opportunity not found')

      const opportunity = opp[0]
      targetCustomer = opportunity.targetCustomer
      problem = opportunity.problemSummary

      const linkedSignals = await db.select({ signal: signals })
        .from(opportunitySignals)
        .innerJoin(signals, eq(opportunitySignals.signalId, signals.id))
        .where(eq(opportunitySignals.opportunityId, opportunity.id))

      const incumbentData = await db.select().from(incumbents).where(inArray(incumbents.id, opportunity.incumbentIds))

      const signalsText = linkedSignals.map(l => 
        `Source: ${l.signal.source}\nTitle: ${l.signal.title}\nContent: ${l.signal.content}\nURL: ${l.signal.url}`
      ).join('\n---\n')

      const incumbentsText = incumbentData.map(i => `${i.name} (${i.category}) - ${i.homepageUrl || 'N/A'}`).join('\n')

      opportunityContext = `
OPPORTUNITY: ${opportunity.title}
PROBLEM: ${opportunity.problemSummary}
TARGET CUSTOMER: ${opportunity.targetCustomer}
FRICTION TYPE: ${opportunity.frictionType}
INCUMBENTS: ${incumbentsText}
V1 SCORE: ${opportunity.v1Score}
V2 SCORE: ${opportunity.latestV2Score}
SIGNALS (${linkedSignals.length}):
${signalsText}
`
    } else if (input.customIdea) {
      opportunityContext = `
CUSTOM IDEA: ${input.customIdea}
TARGET CUSTOMER: ${targetCustomer}
PROBLEM: ${problem}
`
    } else {
      throw new Error('Either opportunityId or customIdea must be provided')
    }

    const prompt = `ROLE
You are a world-class SaaS operator and growth strategist. You specialize in
validating ideas quickly, getting first users, reaching first revenue, and
executing lean MVPs. You think in terms of speed of execution, real traction,
practical steps, and low-cost validation. You avoid theory.

INPUT: ${opportunityContext}

TASK
1. Define how to validate the idea quickly (≤7 days, low cost, measurable)
2. Define a simple MVP (buildable in ≤2-3 weeks, one core problem, no extras)
3. Define how to get first users (where they already are, direct outreach, no complex marketing)
4. Identify execution risks
5. Provide a clear action plan

OUTPUT FORMAT (STRICT JSON)
{
 "validation_plan": { "goal": "", "steps": [] },
 "mvp_plan": { "core_features": [], "excluded_features": [], "build_time_estimate": "" },
 "go_to_market": { "channels": [], "first_user_strategy": "", "acquisition_steps": [] },
 "risks": [], "traction_signals": [], "timeline": "", "verdict": "", "next_action": ""
}

VERDICT LOGIC: strong execution path | needs validation | difficult to execute | not worth pursuing
BEHAVIOR: practical, not theoretical; no generic advice; one clear next_action.`

    const response = await callLLMWithRetry([
      { role: 'system', content: 'You are a world-class SaaS operator and growth strategist. Return only valid JSON.' },
      { role: 'user', content: prompt }
    ], { responseFormat: 'json_object', temperature: 0.3 })

    const plan = JSON.parse(response.content) as ExecutionPlanOutput

    // Store the execution plan
    await db.insert(executionPlans).values({
      opportunityId: input.opportunityId || null,
      customIdea: input.customIdea || null,
      targetCustomer,
      problem,
      plan: plan as any,
      verdict: plan.verdict,
      nextAction: plan.nextAction,
    })

    // Update run log
    await db.update(runLogs)
      .set({
        status: 'completed',
        completedAt: new Date(),
        opportunitiesNew: 1, // Using this field to track plans created
        metadata: { verdict: plan.verdict },
      })
      .where(eq(runLogs.id, runLogId))

    return plan
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error)
    
    await db.update(runLogs)
      .set({
        status: 'failed',
        completedAt: new Date(),
        error: errorMsg,
      })
      .where(eq(runLogs.id, runLogId))

    throw error
  }
}