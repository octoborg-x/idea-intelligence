# Deployment Guide

## Vercel Deployment (Recommended)

### 1. Import Repository
- Go to https://vercel.com/new
- Import `octoborg-x/idea-intelligence`
- **Root Directory:** `saas-opportunity-radar`

### 2. Environment Variables (Required)

| Variable | Value | Notes |
|----------|-------|-------|
| `DATABASE_URL` | `postgresql://neondb_owner:...@ep-frosty-wildflower-bhtocanu.c-10.eu-central-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require` | **Direct connection** (not pooler) |
| `CRON_SECRET` | `dp9Ebqvdxjomw8fnmvTL0aGBmmOk5HgyuO6LEYeIa8E=` | 32+ char random string |

### 3. Environment Variables (Optional but Recommended)

| Variable | Purpose | Example |
|----------|---------|---------|
| `GITHUB_TOKEN` | GitHub API (5k req/hr) | `ghp_xxx` (fine-grained, public_repo) |
| `TAVILY_API_KEY` | Web search (Tavily) | `tvly-xxx` |
| `EXA_API_KEY` | Web search (Exa) | `exa_xxx` |
| `SEARXNG_URL` | Self-hosted SearXNG | `https://searxng.example.com` |
| `ANTHROPIC_API_KEY` | LLM via Anthropic | `sk-ant-xxx` |
| `OPENAI_API_KEY` | LLM via OpenAI/OpenRouter | `sk-xxx` |

### 4. Deploy
- Click **Deploy**
- Wait for build (should pass ~50s)
- Vercel auto-configures cron from `vercel.json`

## Post-Deploy Setup

### 1. Initialize Auth
Visit: `https://your-app.vercel.app/login?first=true`
- Set your password (min 8 chars)
- This creates the session secret in DB

### 2. Configure Settings
Visit: `https://your-app.vercel.app/settings`
Configure each tab:
- **LLM:** Provider, model, API key, base URL
- **Web Search:** Provider (Tavily/Exa/SearXNG), API key
- **GitHub:** Token (optional but recommended)
- **Sources:** Enable/disable Reddit, HN, GitHub, Pricing
- **Scoring:** Adjust V2 weights (must sum to 1.0)
- **Execution:** Planner model/temperature

### 3. Test Agents
```bash
# Manual daily sweep
curl -X POST https://your-app.vercel.app/api/agents/daily-sweep \
  -H "Authorization: Bearer dp9Ebqvdxjomw8fnmvTL0aGBmmOk5HgyuO6LEYeIa8E="

# Manual weekly deep
curl -X POST https://your-app.vercel.app/api/agents/weekly-deep \
  -H "Authorization: Bearer dp9Ebqvdxjomw8fnmvTL0aGBmmOk5HgyuO6LEYeIa8E="
```

Check runs at: `https://your-app.vercel.app/runs`

## Cron Verification

### Vercel Dashboard
- Project → **Cron Jobs** tab
- Should show:
  - `daily-sweep` — 0 6 * * * (6 AM daily)
  - `weekly-deep` — 0 6 * * 1 (6 AM Monday)

### Logs
- Project → **Functions** → `api/agents/daily-sweep`
- Check **Invocations** for success/failure

## Neon Database

### Branch Strategy
- **Production:** Use `main` branch connection string (direct)
- **Preview:** Vercel creates preview deployments; use same DB or create Neon branch

### Connection Pooling
- **DO NOT** use pooler URL for seeding/migrations (`db:push`, `db:seed`)
- Pooler works for runtime but breaks Drizzle Kit operations
- Use direct connection string everywhere

## Troubleshooting

| Problem | Solution |
|---------|----------|
| Build fails: `useSearchParams` | Ensure `/login/page.tsx` wraps in `<Suspense>` |
| Seeding fails | Use direct Neon URL (not pooler) |
| Cron 401 Unauthorized | Verify `CRON_SECRET` matches in Vercel + code |
| LLM errors | Check Settings → LLM tab: baseUrl + model name |
| No signals found | Configure web search API key in Settings |
| Tailwind missing | Use `@import "tailwindcss";` not `@tailwind base;` |

## Rollback
- Vercel: Project → Deployments → click `...` → **Promote to Production**
- Database: Neon → Branches → restore from point-in-time

## Monitoring
- **Runs page:** `/runs` shows last 50 executions with errors
- **Vercel Logs:** Functions tab for each agent endpoint
- **Neon Dashboard:** Query performance, connection count