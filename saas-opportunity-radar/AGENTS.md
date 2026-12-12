# SaaS Opportunity Radar - Agent Guidelines

## Project Overview
Personal SaaS opportunity discovery and validation tool. Next.js 16 (App Router) + Tailwind v4 + Neon PostgreSQL + Drizzle ORM. Single-user, deployed on Vercel Hobby.

## Architecture

### Tech Stack
- **Framework:** Next.js 16.5.1 (App Router, Turbopack)
- **Database:** Neon PostgreSQL (serverless) with Drizzle ORM
- **Styling:** Tailwind CSS v4 (new syntax: `@import "tailwindcss";` + CSS variables)
- **Auth:** Magic link + password, JWT in httpOnly cookie, middleware protection
- **Scheduling:** Vercel Cron (daily 6 AM, weekly Monday 6 AM)
- **Deployment:** Vercel (Hobby plan)

### Key Directories
```
src/
├── app/                    # App Router pages & API routes
│   ├── api/agents/         # Agent endpoints (cron-targeted)
│   ├── api/auth/           # Login, status, password change
│   ├── api/incumbents/     # Incumbent CRUD
│   ├── api/settings/       # Settings management
│   ├── (pages)/            # Dashboard, opportunities, incumbents, runs, settings, login
├── db/
│   ├── client.ts           # Drizzle client (singleton)
│   └── schema.ts           # All 10 tables
├── lib/
│   ├── agents/             # Agent implementations
│   │   ├── daily-sweep.ts      # Shallow scan (Reddit, HN, GitHub)
│   │   ├── weekly-deep.ts      # Deep analysis + pricing + V2 scoring
│   │   └── execution-planner.ts # Validation/MVP/GTM planning
│   ├── llm.ts              # LLM abstraction (OpenAI-compatible)
│   ├── web-search.ts       # Web search abstraction (Tavily/Exa/SearXNG)
│   └── github.ts           # GitHub API client
├── middleware.ts           # Auth protection + public path allowlist
```

### Database Schema (10 tables)
| Table | Purpose |
|-------|---------|
| `incumbents` | Tracked SaaS companies (28 seeded) |
| `pricing_snapshots` | Historical pricing page HTML/JSON |
| `signals` | Raw signals from Reddit, HN, GitHub, pricing |
| `opportunities` | Clustered opportunities from signals |
| `opportunity_signals` | Many-to-many link with relevance score |
| `opportunity_scores` | V1/V2 score history + breakdown |
| `execution_plans` | Agent 3 output (validation, MVP, GTM) |
| `run_logs` | Agent execution history |
| `app_settings` | All configuration (LLM, search, scoring, sources) |
| `auth_settings` | Password hash, session secret |

## Development Commands
```bash
# Development
npm run dev              # Start dev server (port 3000)

# Database
npm run db:generate      # Generate migrations from schema
npm run db:push          # Push schema to Neon (no migration files)
npm run db:seed          # Seed 28 incumbents
npm run db:studio        # Open Drizzle Studio

# Build & Deploy
npm run build            # Production build (type-checks)
npm run lint             # ESLint
```

## Agent Workflows

### Daily Sweep (shallow, ~2 min)
1. Fetch signals from Reddit (14 queries), HN (6 queries), GitHub (6 queries) via web search
2. Deduplicate & store new signals
3. Cluster signals into opportunities via LLM
4. Score new opportunities (V1 fast heuristic)
5. Update existing opportunities with new signals

### Weekly Deep (deep, ~5-10 min)
1. Fetch pricing pages for all active Tier 1/2 incumbents
2. Detect changes vs last snapshot (diff HTML/JSON)
3. Deep Reddit search for pricing complaints, feature removals, migrations
4. Re-score ALL opportunities with V2 (7 weighted factors)
5. Update incumbent data from GitHub/homepage

### Execution Planner (on-demand)
1. Takes opportunity + signals + incumbents + scores
2. Generates: Validation plan (≤7 days), MVP plan (2-3 weeks), GTM strategy, Risks, Traction signals, Timeline
3. Stores in `execution_plans` table

## Configuration (via Settings UI → `app_settings` table)
| Key | Description |
|-----|-------------|
| `llm` | Provider, model, baseUrl, apiKey, temperature, maxTokens |
| `web_search` | Provider (tavily/exa/searxng), apiKey, baseUrl |
| `github` | Token (for 5k req/hr vs 60 unauthenticated) |
| `sources` | Enable/disable Reddit, HN, GitHub, pricing; custom queries |
| `scoring` | V2 weights (signalVolume, recency, painIntensity, incumbentVulnerability, marketTiming, searchVolume, githubActivity) |
| `execution` | Model, temperature for planner |

## Coding Conventions

### TypeScript
- Strict mode enabled
- Prefer `type` over `interface` for unions/primitives
- Use `?? 0` for nullable numbers (V2 score can be null)
- Zod schemas for all API input validation

### React/Next.js
- Server Components by default (`async function Page()`)
- Client Components only when needed (`'use client'`)
- `useSearchParams()` always wrapped in `<Suspense>`
- Middleware is a **Proxy** (Next.js 16), not legacy middleware

### Database (Drizzle)
- All queries in `src/db/` or API routes
- Use `eq`, `desc`, `inArray`, `and` from `drizzle-orm`
- JSONB columns cast explicitly: `as Record<string, unknown>`
- Never commit `.env` — use `.env.example`

### API Routes
- All agents: `POST` with cron secret verification
- Incumbents: RESTful `GET/POST` + `GET/PUT/DELETE :id`
- Settings: `GET` (all) + `PUT` (upsert by key)
- Auth: `POST /login`, `GET /status`, `POST /change-password`

## Security
- **Never** log secrets (API keys, DB URLs, session secrets)
- `CRON_SECRET` only in Vercel env, verified in agent routes
- Passwords: bcrypt (12 rounds) in `auth_settings`
- Sessions: JWT (HS256) in httpOnly cookie, secret in DB
- Middleware allows public paths: `/login`, `/api/auth/*`, `/api/incumbents`, `/api/settings`, `/api/agents/*`

## Deployment Checklist
- [ ] `DATABASE_URL` (direct Neon connection, not pooler)
- [ ] `CRON_SECRET` (32+ char random string)
- [ ] `GITHUB_TOKEN` (fine-grained, `public_repo` scope)
- [ ] Web search API key (Tavily/Exa/SearXNG)
- [ ] LLM API key (OpenAI-compatible: OpenRouter, Anthropic, etc.)
- [ ] Vercel Cron enabled (auto from `vercel.json`)

## Troubleshooting
| Issue | Fix |
|-------|-----|
| Build fails on `/login` | Wrap `useSearchParams()` in `<Suspense>` |
| Seeding fails | Use direct Neon URL (not pooler) in `DATABASE_URL` |
| Tailwind v4 not working | Use `@import "tailwindcss";` + `@theme` in globals.css |
| Cron not running | Check Vercel Cron dashboard, verify `CRON_SECRET` |
| LLM errors | Check provider `baseUrl` + model name in Settings |

## Key Files to Understand
- `src/lib/agents/daily-sweep.ts:357` — main sweep entry
- `src/lib/agents/weekly-deep.ts:255` — main deep entry
- `src/lib/agents/execution-planner.ts` — planner prompt
- `src/db/schema.ts` — full schema reference
- `src/middleware.ts` — auth protection logic
- `vercel.json` — cron schedule + proxy config

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
