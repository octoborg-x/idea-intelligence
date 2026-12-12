# Changelog

All notable changes to this project will be documented in this format.

## [Unreleased]

### Added
- Initial release of SaaS Opportunity Radar
- Next.js 16 App Router with Tailwind v4
- Neon PostgreSQL + Drizzle ORM (10 tables)
- 3 automated agents: daily-sweep, weekly-deep, execution-planner
- Dashboard with stats, recent opportunities, run logs
- Opportunities list (filterable, paginated, sortable)
- Opportunity detail with signals, V1/V2 scores, execution plan, score history
- Incumbents management (CRUD, 28 pre-seeded across 7 categories)
- Runs history with error details and metadata
- Settings UI (7 tabs: LLM, Web Search, GitHub, Sources, Scoring, Execution, Account)
- Auth system (magic link + password, JWT sessions, middleware protection)
- Vercel Cron configuration (daily 6 AM, weekly Monday 6 AM)
- Comprehensive documentation: AGENTS.md, DEPLOYMENT.md, SECURITY.md, CONTRIBUTING.md

### Fixed
- TypeScript build errors (nullable scores, metadata typing)
- Login page Suspense boundary for useSearchParams()
- Middleware public path allowlist for API routes
- Tailwind v4 syntax migration (@import "tailwindcss"; + CSS variables)
- Neon direct connection for seeding compatibility

### Security
- CRON_SECRET authentication for agent endpoints
- bcrypt(12) password hashing
- httpOnly Secure cookies for sessions
- No secrets in code or logs

---

## Version Format
`MAJOR.MINOR.PATCH` — but this is a personal tool, so versions are informal.

## Release Process
1. Update this file
2. Commit: `git commit -am "chore: release vX.Y.Z"`
3. Tag: `git tag vX.Y.Z`
4. Push: `git push origin main --tags`
5. Vercel auto-deploys