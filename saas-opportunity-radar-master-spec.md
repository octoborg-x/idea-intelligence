# SaaS Opportunity Radar — Personal Build Master Spec (v1.1)

**Audience:** an agentic coding tool (e.g. Claude Code) building this end-to-end.
**Owner:** single user, personal use only.
**Hosting:** Vercel, Hobby (free) plan, non-commercial.
**Status:** build spec — no code written yet.

**v1.1 changes from v1:** (1) no LLM brand is hardcoded anywhere — the app talks to a personal/self-hosted model over a generic OpenAI-compatible interface, configured at runtime; (2) Reddit is sourced through the agent's own `web_search` tool instead of Reddit's official API, removing the Reddit-access dependency entirely; (3) almost all configuration — including things that would normally be env vars — lives in the database and is visible and editable from a Settings page in the app, not hidden in deployment config.

---

## 0. What this is

One Next.js app, deployed free on Vercel, that merges three things the owner already designed separately into one tool with a dashboard:

1. A **Daily Signal Sweep** agent (cron) — shallow, fast, last 7–30 days.
2. A **Weekly Deep Sweep** agent (cron) — deep, 90-day window, week-over-week score tracking.
3. An **Execution Planner** agent (on-demand) — turns one chosen opportunity into a 7-day validation / MVP / GTM plan.

All three write to one Postgres database. The database *is* the memory between runs — there is no "paste the previous run's URLs back in" step. Every new signal is checked against what's already stored before it's shown as new.

### Explicit non-goals (keep this lean)

- No billing, no Stripe, no paid tiers, no multi-tenant auth — single user.
- No reselling of scraped content, no public marketplace, no API for other people.
- No sources that require a paid plan (SEMrush, SensorTower, paid X/Twitter API, G2/Capterra scraping). Those stay as a manual "go look at this yourself" step, not an automated agent, in v1.
- Don't build the pgvector semantic clustering / Bayesian confidence / Brier-score layers from the original spec docs yet — those are v3 ideas for a commercial product with volume. Heuristic + weighted scoring (the V1/V2 models already designed) is enough for personal use.
- No hardcoded AI vendor. The app is written against one generic "LLM client" interface; which model answers it is a runtime setting, not a dependency.

---

## 1. Verify-before-building checklist

These are current as of research done in **December 2026**. They determine real architecture choices below, and they change without notice — confirm each one before writing the code that depends on it.

| # | Item | What I found (Dec 2026) | Why it matters |
|---|---|---|---|
| 1 | **Reddit's official API** | Reddit stopped accepting *new* public API access requests on Oct 31, 2026, requiring approval under a "Responsible Builder Policy." | This is exactly why Reddit sourcing in this spec does **not** use Reddit's API at all — see §4. The agent reaches Reddit content only through its web-search tool. |
| 2 | **A web-search tool with a sustainable free tier** | As of Dec 2026, Google's Custom Search JSON API is closed to new customers (shutting down entirely Jan 1, 2027) and Brave Search API removed its zero-cost tier (now $5/mo in credits, card required). The options with a genuinely free, card-free, *recurring* monthly allowance right now are agent-oriented search APIs such as Tavily and Exa (both roughly in the low-thousands of free searches/month) — or a self-hosted, no-quota option like SearXNG if you'd rather not depend on a third party at all. | This is the backend behind the agent's `web_search` tool (§4). Free quotas in this space are shrinking and changing fast — re-check before picking one, and keep the integration behind one interface so swapping providers is a Settings change, not a code change. |
| 3 | **Vercel Hobby cron limits** | Up to 100 cron jobs per project, but **minimum interval is once per day**, with scheduling precision of ±59 minutes (it fires sometime in the scheduled hour, not exactly on it). Hobby is explicitly scoped to non-commercial personal use. | Daily and weekly cadence both fit inside "once per day or less often" — no problem. Don't design anything that needs to run more than once a day; that needs a paid plan or an external scheduler. |
| 4 | **Free Postgres** | Neon's free plan (available as a Vercel Marketplace integration) gives ~1 GB storage, 100 compute-hours/project, scale-to-zero after 5 min idle. | Plenty for a personal signal DB. Expect a short cold-start (a few hundred ms) on the first dashboard load after idle periods — not a bug. |
| 5 | **Your personal LLM** | Not researched here on purpose — this is a runtime choice, not a build-time one. Whatever you point it at (a locally-run model exposed over a tunnel, or an account on any provider with an OpenAI-compatible endpoint), it almost certainly has *some* rate or quota ceiling. | The AI-calling code must retry-with-backoff on 429s/rate-limit errors and cap how many items each agent run processes, regardless of which model is behind it. |

Do not treat the numbers in this table as permanent. Re-check them at the start of the build, and again if anything starts failing with auth or rate-limit errors.

---

## 2. Tech stack (all free tier)

| Layer | Choice | Why |
|---|---|---|
| Framework | Next.js (App Router), TypeScript | Native fit for Vercel; API routes double as cron targets and on-demand endpoints |
| Hosting | Vercel Hobby | Free, matches "personal use only" by Vercel's own fair-use terms |
| Database | Postgres via Neon free tier (Vercel Marketplace integration) | Free, serverless-friendly, works natively with Vercel |
| ORM | Drizzle (or Prisma — either is fine; Drizzle is lighter) | Typed schema, easy migrations |
| Scheduling | Vercel Cron Jobs (`vercel.json`) | Native, free, no external scheduler needed at this cadence |
| **LLM** | **No brand hardcoded.** A generic OpenAI-compatible chat-completion client, pointed at whatever base URL / API key / model name you set in Settings — a self-hosted model (reached directly or via a tunnel such as ngrok), or a personal account on any provider that exposes that interface. | Keeps the app provider-agnostic and swappable without a redeploy |
| **Web search tool** | An AI-agent-oriented search API with a recurring free tier (e.g. Tavily or Exa — verify current limits, see §1) **or** a self-hosted SearXNG instance for a no-quota option | Gives the agents a `web_search(query)` capability without needing Reddit's (or any platform's) official API |
| Signal sources (v1) | **Reddit:** reached only through the agent's `web_search` tool (queries scoped to `site:reddit.com`), never the Reddit API. **Hacker News:** Algolia API, free, no key. **GitHub:** free API with a personal token. | Reddit's official API is excluded by design (§1); HN and GitHub keep their own free official APIs since those still work fine |
| Signal sources (v1, manual) | Incumbent pricing pages (fetched + diffed, see §5) | No paid tooling needed — plain HTTP fetch + text diff |
| Signal sources (deferred) | G2/Capterra, Twitter/X, Google Trends/SEMrush/SensorTower | All either need a paid API or carry real scraping-ToS risk; leave as a manual research step for now |
| Auth | One password, set on first run, hashed and stored in the database; httpOnly session cookie | Zero cost, single user, no external auth provider |
| Config | Almost everything lives in the database and is edited from a Settings page — see §7 | This is the point of v1.1: no config buried in files you can't see from the app |

---

## 3. Data model

```sql
-- Tools being watched (seeded from the existing Tier 1-3 list: remove.bg, PhotoRoom,
-- Smallpdf, iLovePDF, Adobe Acrobat Online, QuillBot, Canva, Grammarly, Notion, etc.)
incumbents (
  id            uuid primary key,
  name          text not null,
  slug          text unique not null,
  tier          int,                 -- 1, 2, or 3
  homepage_url  text,
  pricing_url   text,
  created_at    timestamptz default now()
);

-- Raw content, never modified after insert. external_url is the dedupe key.
raw_signals (
  id              uuid primary key,
  source          text not null,     -- 'reddit_websearch' | 'hackernews' | 'github' | 'pricing_page'
  external_url    text unique not null,
  title           text,
  content         text,              -- short paraphrase/snippet, not a full reproduction (see §4)
  upvotes          int,
  comments        int,
  published_at    timestamptz,
  fetched_at      timestamptz default now(),
  raw_json        jsonb              -- full original search/API payload, for reprocessing later
);

-- AI Pain Extractor output, one row per raw_signal that passed the "has a clear problem" filter
extracted_signals (
  id                 uuid primary key,
  raw_signal_id      uuid references raw_signals(id),
  incumbent_id       uuid references incumbents(id),
  problem            text,
  target_user        text,
  current_workaround text,
  pain_level         text,           -- low | medium | high
  friction_type      text,           -- signup_wall | usage_limit | watermark | paywall | price_hike | ...
  created_at         timestamptz default now()
);

-- Generated opportunities, deduped by cluster_key = incumbent_slug + ':' + task_slug
opportunities (
  id                   uuid primary key,
  cluster_key          text unique not null,
  title                text,
  problem_summary      text,
  target_customer      text,
  suggested_solution   text,
  incumbent_id         uuid references incumbents(id),
  signals_30d          int default 0,
  independent_sources  int default 0,
  created_at           timestamptz default now(),
  updated_at           timestamptz default now()
);

-- One row per scoring event -> this IS the "Evolution" / week-over-week trend
opportunity_scores (
  id             uuid primary key,
  opportunity_id uuid references opportunities(id),
  model_version  text,              -- 'v1_heuristic' | 'v2_weighted'
  score_total    numeric,
  score_max      numeric,
  breakdown      jsonb,             -- per-dimension scores
  label          text,              -- build | validate_more | risky | skip
  scored_at      timestamptz default now()
);

-- Weekly pricing/limit-change detection for the incumbent watchlist
pricing_snapshots (
  id             uuid primary key,
  incumbent_id   uuid references incumbents(id),
  content_hash   text,
  raw_text       text,
  snapshot_at    timestamptz default now()
);

-- Output of Agent 3, linked to an opportunity OR a free-typed custom idea
execution_plans (
  id              uuid primary key,
  opportunity_id  uuid references opportunities(id),  -- nullable
  custom_idea     text,                                -- nullable, used if no opportunity_id
  plan_json       jsonb not null,                       -- the strict JSON schema from §6
  created_at      timestamptz default now()
);

-- Every agent run, so the dashboard can show "last run" and you can re-trigger manually
run_log (
  id             uuid primary key,
  agent_name     text,              -- 'daily_sweep' | 'weekly_sweep' | 'execution_planner'
  started_at     timestamptz,
  finished_at    timestamptz,
  status         text,              -- 'ok' | 'error' | 'partial'
  summary        jsonb              -- counts: signals_fetched, new_opportunities, errors, etc.
);

-- Every configurable value the app needs, grouped for the Settings page (see §7).
-- This is where the LLM endpoint, the web-search tool, GitHub token, password hash,
-- and session secret all live instead of being hidden in deployment env vars.
app_settings (
  key           text primary key,   -- e.g. 'llm.base_url', 'llm.api_key', 'llm.model',
                                     -- 'websearch.provider', 'websearch.api_key',
                                     -- 'github.token', 'auth.password_hash', 'auth.session_secret',
                                     -- 'scoring.v1_strong_threshold', etc.
  value         text,
  category      text,               -- 'llm' | 'websearch' | 'sources' | 'auth' | 'scoring'
  is_secret     boolean default false, -- UI hint only — values are shown plainly either way (§7)
  updated_at    timestamptz default now()
);
```

**Dedupe rule (replaces the old manual "paste previous run URLs" step):**
Before inserting a raw signal, check `raw_signals.external_url`. Before inserting an opportunity, check `opportunities.cluster_key` — if it exists, update its `signals_30d` / `independent_sources` and add a new `opportunity_scores` row instead of creating a duplicate opportunity. This is the whole fix for the duplication problem that started this project.

---

## 4. Agent 1 — Daily Signal Sweep (cron, once/day)

**Trigger:** `vercel.json` cron, e.g. `0 7 * * *` (fires inside that hour on Hobby).
**Route:** `POST /api/cron/daily-sweep` (protected by `CRON_SECRET` — see §8).

**Pipeline:**
1. For each incumbent in the watchlist, give the agent one callable tool — `web_search(query: string) -> results[]` — backed by whichever provider is set in Settings (§7). The agent itself decides and issues the queries (e.g. `site:reddit.com "[incumbent]" alternative`, `site:reddit.com "[incumbent]" "no signup"`, `site:news.ycombinator.com "[incumbent]"` as a backup if Algolia misses something) rather than the app hardcoding a fixed query list. This is also how Reddit is reached — never the Reddit API.
2. In parallel, fetch Hacker News directly via the Algolia API (query: "alternative to", "no signup", "no login", + incumbent names) and GitHub directly via its API (issues/discussions mentioning incumbent names + "alternative").
3. Skip anything already in `raw_signals` by `external_url`.
4. Run the Pain Extractor prompt (below) on each new item. Store only a short paraphrase/snippet (<15 words) of the source text in `raw_signals.content` — never a full reproduction of the thread or page, even for personal use; it costs nothing to do this correctly and avoids storing content you don't need.
5. Discard anything with no clear problem.
6. Generate/update an `opportunities` row (upsert by `cluster_key`).
7. Score with the V1 heuristic formula below.
8. Write a `run_log` row with counts.

**Pain Extractor system prompt** (model-agnostic — works with whatever is configured in Settings):

```
ROLE
You are a SaaS signal hunter with a web_search tool. Find evidence that people
are frustrated by "free" tools that add friction (signup walls, usage limits,
watermarks, paywalls after N free uses, export limits, forced installs, price
hikes) and want simpler, no-signup, cheaper, or privacy-friendly alternatives.
You report evidence. You do not generate ideas or hype.

TOOLS
web_search(query: string) -> [{ title, url, snippet, published_at? }]
Use it to find Reddit discussions about the incumbent tool you were given.
Prefer site:reddit.com queries. Issue 2-4 distinct queries per incumbent,
not repeats of the same phrasing.

INPUT: one incumbent name + its friction keywords, OR one raw item already
fetched from Hacker News / GitHub (title, content, url, upvotes, comments).

TASK: for each relevant result, extract, as JSON only:
{
 "problem": "", "target_user": "", "current_workaround": "",
 "pain_level": "low|medium|high",
 "friction_type": "signup_wall|usage_limit|watermark|paywall|price_hike|
   feature_removed|reliability|ads|app_forced|other",
 "incumbent_tool": "", "evidence_type": "verified_fact|user_opinion",
 "raw_quote": "(<15 words, paraphrase if needed)",
 "source_url": ""
}

HARD RULES
- Never invent complaints, quotes, numbers, or facts not in the search result
  or input you were given.
- If there's no clear problem, return {"discard": true}.
- Separate verified facts (pricing/changelog pages) from user opinions.
- Never quote more than a short phrase — paraphrase the rest in your own words.
```

**V1 heuristic score:**
```
score = (+2 if upvotes > 20) + (+2 if comments > 10) +
        (+3 if pain_level == "high") + (+2 if this incumbent+task cluster
        already has 2+ independent sources in the last 30 days)
# max 9. 7-9 strong, 4-6 medium, <4 weak.
```

**Dashboard output for this agent:** "New this run" (opportunities created/updated today), "Rising" (clusters that crossed into "strong" this run), "Watchlist" (score < 4).

---

## 5. Agent 2 — Weekly Deep Sweep (cron, once/week)

**Trigger:** `vercel.json` cron, e.g. `0 7 * * 1` (Monday).
**Route:** `POST /api/cron/weekly-sweep`.

**Pipeline (adds to what Agent 1 does):**
1. Everything Agent 1 does, but with a 90-day lookback where the source allows it, and the web-search tool given more queries per incumbent to cover the wider window.
2. GitHub: check starred "no-signup tool" / "awesome-*" lists for new entries or star-velocity jumps (compare count to last week's snapshot).
3. **Pricing/limit-change detection** for each row in `incumbents`: fetch `pricing_url`, strip HTML to plain text, hash it, compare to the latest `pricing_snapshots` row for that incumbent. If the hash differs, store the new snapshot and emit a "Rising" signal with `friction_type = price_hike` or `feature_removed` depending on a simple keyword diff (look for new occurrences of "limit", "credits", "watermark", "$" amounts).
4. Re-score every opportunity touched this week with the **V2 weighted model**:
   ```
   total = 0.25*pain + 0.20*frequency + 0.20*budget +
           0.15*automation + 0.10*competition_gap + 0.10*distribution
   # each dimension scored 0-5 by the model from the signals on file; max 30
   # 24-30 build | 18-23 validate_more | 12-17 risky | <12 skip
   ```
5. Insert a new `opportunity_scores` row per opportunity — this is what powers the week-over-week **Evolution** chart on the dashboard (Week 1 → 18, Week 2 → 24, etc.), with no extra table needed.

**Dashboard output:** "Top 10 board" (ranked by latest V2 score), "Evolution" (score trend per opportunity), "Pricing & limit changes" table (incumbent, old snapshot date, new snapshot date, what changed), "Directory watch" (GitHub star jumps), "Watchlist".

---

## 6. Agent 3 — Execution Planner (on-demand, button click)

**Trigger:** user clicks "Plan this" on an opportunity's detail page, or fills a "New idea" form.
**Route:** `POST /api/agents/execution-plan` with `{ opportunity_id }` or `{ custom_idea, target_customer, problem }`.

This is the "SaaS Operator & Execution Specialist" prompt, unchanged in substance and model-agnostic by nature — it doesn't need a web-search tool, it just reasons over what it's given:

```
ROLE
You are a world-class SaaS operator and growth strategist. You specialize in
validating ideas quickly, getting first users, reaching first revenue, and
executing lean MVPs. You think in terms of speed of execution, real traction,
practical steps, and low-cost validation. You avoid theory.

INPUT: SaaS idea description, target customer, problem description, optional
validation signals (pulled from the opportunity's stored signals if available).

TASK
1. Define how to validate the idea quickly (≤7 days, low cost, measurable)
2. Define a simple MVP (buildable in ≤2-3 weeks, one core problem, no extras)
3. Define how to get first users (where they already are, direct outreach,
   no complex marketing)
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
BEHAVIOR: practical, not theoretical; no generic advice; one clear next_action.
```

Store the returned JSON in `execution_plans`, linked to the opportunity (or the free-typed idea). Render it on the opportunity detail page as the four sections (validation / MVP / GTM / risks) plus the verdict badge and the single next action highlighted.

---

## 7. Dashboard (pages) and the Settings page

- **`/` (Overview):** last run time + status per agent (from `run_log`), today's "New this run", top 5 opportunities by latest score, a "Run now" button per agent for manual testing outside the cron schedule.
- **`/opportunities` (Feed):** filterable/sortable list — by score, label, incumbent, friction type, source.
- **`/opportunities/[id]` (Detail):** problem summary, target customer, score breakdown (both V1 and latest V2), evolution chart (score over time from `opportunity_scores`), linked raw signals with their short quotes/URLs, "Plan this" button (→ Agent 3), and the execution plan once generated.
- **`/incumbents` (Watchlist):** add/edit/remove tracked tools and their `pricing_url`; shows last snapshot date and whether a change was detected.
- **`/runs` (Run log):** history of all agent runs with counts and any errors — useful for diagnosing rate limits on whatever LLM or search quota you're on.
- **`/settings` (Configuration — everything, visible):** every value the app needs, grouped into cards, read from and written directly to `app_settings`, shown as plain editable fields rather than masked:
  - **LLM connection** — base URL, API key, model name. (No vendor assumed; point this at a self-hosted model, a tunnel such as ngrok, or any OpenAI-compatible account.)
  - **Web search tool** — provider selection, API key or SearXNG instance URL.
  - **GitHub** — personal access token (optional, raises the free rate limit).
  - **Sources** — toggle HN / GitHub / Reddit-via-search on or off individually.
  - **Scoring** — the thresholds used in §4/§5 (e.g. "strong" cutoffs), editable rather than hardcoded.
  - **Account** — change the login password (re-hashed and stored, see §8).
  - **Platform (read-only)** — the two values that technically cannot live here, shown for convenience: `DATABASE_URL` status (connected/not) and the current `CRON_SECRET` as set in Vercel. See §8 for why these two stay outside the database.

---

## 8. Auth & security (personal-use, single user)

- **First run:** if `auth.password_hash` isn't set in `app_settings`, the app shows a one-time "set your password" screen instead of a login screen. From then on, login checks the hash in the DB; Settings → Account lets you change it any time.
- `auth.session_secret` is generated automatically on first run and stored in `app_settings`; it's used to sign the httpOnly session cookie.
- `middleware.ts` checks the cookie on every route except `/login` and the cron routes.
- **Two values genuinely can't live in the database, for mechanical reasons, not policy:**
  - `DATABASE_URL` — the app needs this to reach Postgres *before* it can read anything from Postgres, including its own settings. It must be a real Vercel project environment variable.
  - `CRON_SECRET` — Vercel's own cron-triggering infrastructure reads this from your project's environment variables and sends it as the `Authorization` header when it invokes a cron route; your app can't relocate that into its own database because Vercel's platform, not your code, is the thing reading it. It must also be a real Vercel environment variable.
  Both are still shown (read-only) on the Settings page so you always know their status from the app itself — they just can't be *edited* there.
- Everything else — the LLM key, the search-tool key, the GitHub token, the password hash — is stored in `app_settings` and fully visible/editable in Settings. Because this is a single-user app sitting behind the password gate above, showing secret values in plaintext in the UI is a reasonable trade-off rather than a real exposure — just worth knowing that's the trade-off you're making, since anyone who gets past the login screen sees everything.

---

## 9. Environment variables (the only two)

```
DATABASE_URL=     # Neon connection string — needed to reach the DB at all
CRON_SECRET=      # read by Vercel's own cron infrastructure, not by your app's settings UI
```

Everything else is a row in `app_settings`, set from the `/settings` page the first time you deploy.

---

## 10. Build phases

1. **Skeleton:** Next.js app, DB schema + migrations (including `app_settings`), first-run password setup, `run_log` + manual "Run now" API routes (no cron yet).
2. **Settings page first:** build `/settings` and the `app_settings` read/write layer before wiring any agent — every other piece depends on being able to configure the LLM and search tool from the UI.
3. **Prove the pipeline on one free, zero-auth source:** wire Agent 1 to Hacker News only end-to-end (fetch → extract → score → store → dedupe → dashboard feed). This validates the whole chain before touching the web-search tool.
4. **Add the web_search tool and GitHub as sources**, turn on Reddit-via-search. Turn on the daily cron.
5. **Agent 2:** weekly cron, pricing-snapshot diffing, V2 weighted scoring, Evolution chart on the opportunity detail page.
6. **Agent 3:** execution-plan button + rendering on the opportunity detail page.
7. **Polish (optional):** incumbent watchlist management UI, basic charts on `/`.

**Definition of done for v1:** both crons run unattended on Vercel Hobby for a week without manual intervention, every piece of config (LLM, search tool, GitHub token, scoring thresholds) is visible and editable from `/settings` with no redeploy required to change them, the dashboard shows opportunities with no duplicate clusters across runs, and clicking "Plan this" on any opportunity produces a usable execution plan.
