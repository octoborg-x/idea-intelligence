import { db } from '@/db/client'
import { appSettings } from '@/db/schema'
import { eq } from 'drizzle-orm'

export interface SearchResult {
  title: string
  url: string
  content: string
  score?: number
  publishedAt?: string
}

export interface WebSearchConfig {
  provider: 'tavily' | 'exa' | 'searxng'
  apiKey?: string
  instanceUrl?: string
}

async function getWebSearchConfig(): Promise<WebSearchConfig | null> {
  const settings = await db.select().from(appSettings).where(eq(appSettings.key, 'web_search'))
  if (settings.length === 0 || !settings[0].value) {
    return null
  }
  return settings[0].value as WebSearchConfig
}

async function searchTavily(query: string, config: WebSearchConfig): Promise<SearchResult[]> {
  if (!config.apiKey) throw new Error('Tavily API key not configured')

  const response = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      api_key: config.apiKey,
      query,
      search_depth: 'basic',
      include_answer: false,
      include_images: false,
      include_raw_content: false,
      max_results: 10,
    }),
  })

  if (!response.ok) {
    throw new Error(`Tavily search failed: ${response.statusText}`)
  }

  const data = await response.json()
  return data.results.map((r: any) => ({
    title: r.title,
    url: r.url,
    content: r.content,
    score: r.score,
    publishedAt: r.published_date,
  }))
}

async function searchExa(query: string, config: WebSearchConfig): Promise<SearchResult[]> {
  if (!config.apiKey) throw new Error('Exa API key not configured')

  const response = await fetch('https://api.exa.ai/search', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': config.apiKey,
    },
    body: JSON.stringify({
      query,
      numResults: 10,
      useAutoprompt: true,
      type: 'neural',
    }),
  })

  if (!response.ok) {
    throw new Error(`Exa search failed: ${response.statusText}`)
  }

  const data = await response.json()
  return data.results.map((r: any) => ({
    title: r.title,
    url: r.url,
    content: r.text,
    score: r.score,
    publishedAt: r.publishedDate,
  }))
}

async function searchSearXNG(query: string, config: WebSearchConfig): Promise<SearchResult[]> {
  if (!config.instanceUrl) throw new Error('SearXNG instance URL not configured')

  const url = new URL(`${config.instanceUrl}/search`)
  url.searchParams.set('q', query)
  url.searchParams.set('format', 'json')
  url.searchParams.set('categories', 'general')
  url.searchParams.set('safesearch', '1')

  const response = await fetch(url.toString())
  if (!response.ok) {
    throw new Error(`SearXNG search failed: ${response.statusText}`)
  }

  const data = await response.json()
  return data.results.map((r: any) => ({
    title: r.title,
    url: r.url,
    content: r.content,
    score: r.score,
    publishedAt: r.publishedDate,
  }))
}

export async function webSearch(query: string): Promise<SearchResult[]> {
  const config = await getWebSearchConfig()
  if (!config) {
    throw new Error('Web search not configured. Please set up web search in Settings.')
  }

  switch (config.provider) {
    case 'tavily':
      return searchTavily(query, config)
    case 'exa':
      return searchExa(query, config)
    case 'searxng':
      return searchSearXNG(query, config)
    default:
      throw new Error(`Unknown web search provider: ${config.provider}`)
  }
}

export async function searchReddit(query: string): Promise<SearchResult[]> {
  // Search Reddit via web search tool with site:reddit.com
  return webSearch(`${query} site:reddit.com`)
}

export async function searchHackerNews(query: string): Promise<SearchResult[]> {
  // Search HN via web search tool with site:news.ycombinator.com
  return webSearch(`${query} site:news.ycombinator.com`)
}