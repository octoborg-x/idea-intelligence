import { db } from '@/db/client'
import { appSettings } from '@/db/schema'
import { eq } from 'drizzle-orm'

export interface LLMMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface LLMResponse {
  content: string
  usage?: {
    promptTokens: number
    completionTokens: number
    totalTokens: number
  }
}

export interface LLMConfig {
  baseUrl: string
  apiKey: string
  model: string
}

async function getLLMConfig(): Promise<LLMConfig | null> {
  const settings = await db.select().from(appSettings).where(eq(appSettings.key, 'llm'))
  if (settings.length === 0 || !settings[0].value) {
    return null
  }
  const config = settings[0].value as Record<string, unknown>
  return {
    baseUrl: config.baseUrl as string,
    apiKey: config.apiKey as string,
    model: config.model as string,
  }
}

export async function callLLM(messages: LLMMessage[], options?: { temperature?: number; maxTokens?: number; responseFormat?: 'json_object' | 'text' }): Promise<LLMResponse> {
  const config = await getLLMConfig()
  if (!config) {
    throw new Error('LLM not configured. Please set up LLM connection in Settings.')
  }

  const { baseUrl, apiKey, model } = config
  const url = `${baseUrl.replace(/\/$/, '')}/chat/completions`

  const body: Record<string, unknown> = {
    model,
    messages,
    temperature: options?.temperature ?? 0.3,
    max_tokens: options?.maxTokens ?? 4000,
  }

  if (options?.responseFormat === 'json_object') {
    body.response_format = { type: 'json_object' }
  }

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
  })

  if (!response.ok) {
    const error = await response.text()
    if (response.status === 429) {
      throw new Error(`LLM rate limited: ${error}`)
    }
    throw new Error(`LLM error (${response.status}): ${error}`)
  }

  const data = await response.json()
  return {
    content: data.choices[0]?.message?.content ?? '',
    usage: data.usage ? {
      promptTokens: data.usage.prompt_tokens,
      completionTokens: data.usage.completion_tokens,
      totalTokens: data.usage.total_tokens,
    } : undefined,
  }
}

export async function callLLMWithRetry(messages: LLMMessage[], options?: { temperature?: number; maxTokens?: number; responseFormat?: 'json_object' | 'text'; maxRetries?: number }): Promise<LLMResponse> {
  const maxRetries = options?.maxRetries ?? 3
  let lastError: Error | null = null

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await callLLM(messages, options)
    } catch (error) {
      lastError = error as Error
      if (error instanceof Error && error.message.includes('rate limited')) {
        // Exponential backoff: 1s, 2s, 4s
        const delay = Math.pow(2, attempt) * 1000
        await new Promise(resolve => setTimeout(resolve, delay))
        continue
      }
      throw error
    }
  }

  throw lastError
}