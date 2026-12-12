# Contributing to SaaS Opportunity Radar

This is a **personal tool** — contributions are welcome but the scope is intentionally narrow.

## What's In Scope
- Bug fixes
- TypeScript type improvements
- UI/UX polish (Tailwind, accessibility)
- Performance optimizations
- Documentation improvements
- New signal sources (if they fit the existing abstraction)

## What's Out of Scope
- Multi-user / team features
- Paid integrations (SEMrush, SensorTower, G2/Capterra, paid X APIs)
- ML layers (pgvector, Bayesian, Brier-score)
- Major architecture changes without discussion

## Development Setup
```bash
cd saas-opportunity-radar
cp .env.example .env
# Edit .env with your Neon direct connection string
npm install
npm run db:push
npm run db:seed
npm run dev
```

## Code Quality
- `npm run build` must pass (type-checks + lint)
- `npm run lint` for ESLint
- No console.log in production code (use structured logging in run_logs)
- All API inputs validated with Zod

## Pull Requests
1. Fork → branch → PR to `main`
2. Describe the change and why
3. Include screenshots for UI changes
4. `npm run build` must pass in CI
5. Single commit preferred (squash on merge)

## Adding a Signal Source
1. Add query to `sources` in Settings UI (or `app_settings` directly)
2. Implement fetcher in `web-search.ts` if new provider
3. Add source type to `signals` table enum (schema + migration)
4. Update daily-sweep/weekly-deep to use it
5. Test with `npm run dev` and manual API call

## Adding a Scoring Factor
1. Add weight to `scoring` settings (sum should = 1.0)
2. Implement calculation in `weekly-deep.ts` V2 scoring
3. Update `opportunity_scores` breakdown JSON
4. Display in Opportunity Detail page

## Questions?
Open an issue — this is a personal project so response time varies.