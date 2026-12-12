# Security Policy

## Scope
This is a **personal, single-user application** deployed on Vercel with Neon PostgreSQL. No multi-tenant data, no PII beyond your own password.

## Threat Model
| Asset | Risk | Mitigation |
|-------|------|------------|
| Database credentials | High | Stored only in Vercel env vars, never in code |
| LLM/Web search API keys | Medium | Stored in DB (app_settings), encrypted at rest in Neon |
| GitHub token | Low | Read-only public_repo scope, in Vercel env |
| Session secret | High | Generated on first login, stored in DB, rotated on password change |
| User password | High | bcrypt(12), never logged |

## Secrets Management

### Never Commit
- `.env` (in `.gitignore`)
- `.env.local`, `.env.production`
- Any API keys, tokens, passwords

### Vercel Environment Variables
All secrets go in Vercel Dashboard → Settings → Environment Variables:
- `DATABASE_URL`
- `CRON_SECRET`
- `GITHUB_TOKEN` (optional)
- Web search API keys (optional)
- LLM API keys (optional)

### Database-Stored Secrets
Settings UI writes to `app_settings` table (JSONB):
- LLM config (apiKey, baseUrl)
- Web search config (apiKey, baseUrl)
- Scoring weights
- Source configurations

These are **your personal keys** — Neon encrypts at rest.

## Authentication

### Session
- JWT (HS256) in httpOnly, Secure, SameSite=Lax cookie
- Secret generated on first login, stored in `auth_settings.session_secret`
- 30-day expiry, refreshed on each request
- Middleware validates on every request (except public paths)

### Password
- bcrypt with 12 rounds
- Min 8 characters enforced client + server
- Change password: `POST /api/auth/change-password` (requires current password)

### Public Paths (no auth required)
- `/login`
- `/api/auth/login`
- `/api/auth/status`
- `/api/incumbents` (read-only for dashboard stats)
- `/api/settings` (read-only for dashboard stats)
- `/api/agents/*` (cron secret verified instead)

## Cron Security
- Vercel Cron sends `Authorization: Bearer <CRON_SECRET>`
- Agent routes verify: `authHeader === \`Bearer ${process.env.CRON_SECRET}\``
- 401 if missing/mismatched
- `CRON_SECRET` only in Vercel env, never in DB or logs

## Data Handling
- **No external data export** — all data stays in your Neon DB
- **No analytics/tracking** — no GA, no Sentry, no third-party scripts
- **Signals content** — stored from public sources (Reddit, HN, GitHub)
- **Pricing snapshots** — full HTML stored for diffing

## Dependency Security
```bash
# Audit
npm audit

# Update
npm update
npm audit fix
```
- Dependencies pinned in `package-lock.json`
- Renovate/Dependabot recommended for automated PRs

## Reporting Issues
This is a personal project — no formal security program.
If you find a genuine vulnerability, open a private GitHub security advisory.

## Checklist for Deploy
- [ ] `.env` not committed
- [ ] `CRON_SECRET` set in Vercel (not default)
- [ ] `DATABASE_URL` is direct connection (not pooler)
- [ ] GitHub token has minimal scope (`public_repo` only)
- [ ] Web search/LLM keys have minimal permissions
- [ ] First login creates strong password
- [ ] Vercel Cron shows both jobs configured