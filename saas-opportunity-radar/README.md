# SaaS Opportunity Radar

> Personal SaaS opportunity discovery and validation tool. Automatically finds market gaps by monitoring Reddit, Hacker News, GitHub, and competitor pricing changes.

## What It Does

| Agent | Schedule | Purpose |
|-------|----------|---------|
| **Daily Sweep** | 6 AM daily | Shallow scan: Reddit (14 queries), HN (6), GitHub (6) → cluster → score |
| **Weekly Deep** | Monday 6 AM | Deep scan: pricing changes, Reddit complaints, re-score all with V2 |
| **Execution Planner** | On-demand | Validation plan, MVP scope, GTM strategy, risks, timeline |

## Screenshots

### Dashboard
Stats cards + top opportunities + recent run logs

### Opportunities
Filterable, paginated list with V2 scores, friction types, signal counts

### Opportunity Detail
Raw signals → V1/V2 score breakdown → Execution plan (validation/MVP/GTM) → Score history

### Incumbents
28 pre-seeded SaaS companies across 7 categories (design, writing, productivity, video, PDF, notes, developer)

### Settings
7 tabs: LLM, Web Search, GitHub, Sources, Scoring weights, Execution, Account

## Quick Start

```bash
# Clone
git clone https://github.com/octoborg-x/idea-intelligence.git
cd idea-intelligence/saas-opportunity-radar

# Install
npm install

# Configure
cp .env.example .env
# Edit .env with your Neon DATABASE_URL

# Database
npm run db:push
npm run db:seed

# Develop
npm run dev
# Open http://localhost:3000
```

## Deploy to Vercel

1. Import repo at https://vercel.com/new
2. Root Directory: `saas-opportunity-radar`
3. Add Environment Variables:
   - `DATABASE_URL` (Neon direct connection)
   - `CRON_SECRET` (generate: `openssl rand -base64 32`)
   - Optional: `GITHUB_TOKEN`, `TAVILY_API_KEY`, `ANTHROPIC_API_KEY`
4. Deploy
5. Visit `/login?first=true` to set password
6. Configure Settings → test agents manually

## Architecture

```
┌─────────────┐     ┌─────────────┐     ┌─────────────┐
│   Vercel    │────▶│    Neon     │◀───│  Web Search │
│   Cron      │     │ PostgreSQL  │     │ (Tavily)    │
└─────────────┘     └─────────────┘     └─────────────┘
       │                   │                   │
       ▼                   ▼                   ▼
┌─────────────────────────────────────────────────────┐
│              Next.js 16 (App Router)                │
│  Dashboard • Opportunities • Incumbents • Runs     │
│  Settings • Auth (JWT + bcrypt)                    │
└─────────────────────────────────────────────────────┘
```

## Documentation

| File | Purpose |
|------|---------|
| [AGENTS.md](AGENTS.md) | Agent guidelines, architecture, workflows |
| [DEPLOYMENT.md](DEPLOYMENT.md) | Vercel + Neon deployment guide |
| [SECURITY.md](SECURITY.md) | Threat model, secrets, auth, cron security |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Scope, setup, PR process |
| [CHANGELOG.md](CHANGELOG.md) | Version history |

## Tech Stack

- **Framework:** Next.js 16.5.1 (App Router, Turbopack)
- **Database:** Neon PostgreSQL + Drizzle ORM
- **Styling:** Tailwind CSS v4
- **Auth:** JWT (HS256) + bcrypt(12)
- **Scheduling:** Vercel Cron
- **Deployment:** Vercel Hobby

## License

MIT — Personal use encouraged.