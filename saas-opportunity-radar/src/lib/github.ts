import { db } from '@/db/client'
import { appSettings } from '@/db/schema'
import { eq } from 'drizzle-orm'

export interface GitHubRepo {
  id: number
  name: string
  fullName: string
  description: string | null
  stargazersCount: number
  forksCount: number
  htmlUrl: string
  language: string | null
  topics: string[]
  createdAt: string
  updatedAt: string
  pushedAt: string
}

export interface GitHubIssue {
  id: number
  number: number
  title: string
  body: string | null
  state: string
  htmlUrl: string
  user: { login: string }
  labels: { name: string }[]
  createdAt: string
  updatedAt: string
  comments: number
}

async function getGitHubToken(): Promise<string | null> {
  const settings = await db.select().from(appSettings).where(eq(appSettings.key, 'github'))
  if (settings.length === 0 || !settings[0].value) {
    return null
  }
  return (settings[0].value as Record<string, unknown>).token as string
}

async function githubFetch(path: string): Promise<any> {
  const token = await getGitHubToken()
  const headers: Record<string, string> = {
    'Accept': 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`
  }

  const response = await fetch(`https://api.github.com${path}`, { headers })
  
  if (!response.ok) {
    if (response.status === 403) {
      const reset = response.headers.get('X-RateLimit-Reset')
      const waitTime = reset ? (parseInt(reset) * 1000 - Date.now()) : 60000
      throw new Error(`GitHub rate limited. Reset in ${Math.ceil(waitTime / 1000)}s`)
    }
    throw new Error(`GitHub API error (${response.status}): ${await response.text()}`)
  }

  return response.json()
}

export async function searchGitHubRepos(query: string, perPage = 30): Promise<GitHubRepo[]> {
  const data = await githubFetch(`/search/repositories?q=${encodeURIComponent(query)}&sort=stars&order=desc&per_page=${perPage}`)
  return data.items.map((repo: any) => ({
    id: repo.id,
    name: repo.name,
    fullName: repo.full_name,
    description: repo.description,
    stargazersCount: repo.stargazers_count,
    forksCount: repo.forks_count,
    htmlUrl: repo.html_url,
    language: repo.language,
    topics: repo.topics || [],
    createdAt: repo.created_at,
    updatedAt: repo.updated_at,
    pushedAt: repo.pushed_at,
  }))
}

export async function getGitHubRepo(owner: string, repo: string): Promise<GitHubRepo> {
  const data = await githubFetch(`/repos/${owner}/${repo}`)
  return {
    id: data.id,
    name: data.name,
    fullName: data.full_name,
    description: data.description,
    stargazersCount: data.stargazers_count,
    forksCount: data.forks_count,
    htmlUrl: data.html_url,
    language: data.language,
    topics: data.topics || [],
    createdAt: data.created_at,
    updatedAt: data.updated_at,
    pushedAt: data.pushed_at,
  }
}

export async function searchGitHubIssues(query: string, perPage = 30): Promise<GitHubIssue[]> {
  const data = await githubFetch(`/search/issues?q=${encodeURIComponent(query)}&sort=created&order=desc&per_page=${perPage}`)
  return data.items.map((issue: any) => ({
    id: issue.id,
    number: issue.number,
    title: issue.title,
    body: issue.body,
    state: issue.state,
    htmlUrl: issue.html_url,
    user: { login: issue.user.login },
    labels: issue.labels.map((l: any) => ({ name: l.name })),
    createdAt: issue.created_at,
    updatedAt: issue.updated_at,
    comments: issue.comments,
  }))
}

export async function getRepoStarsHistory(owner: string, repo: string): Promise<{ date: string; stars: number }[]> {
  // This would require a more complex implementation using GitHub's stargazers API with pagination
  // For now, return current star count as a single data point
  const repoData = await getGitHubRepo(owner, repo)
  return [{ date: new Date().toISOString().split('T')[0], stars: repoData.stargazersCount }]
}