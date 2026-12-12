# 02 · System architecture

Covers Phase 0 deliverables 3 (system architecture) and 8 (source folder structure), plus the decision log.

## Overview

konteyCodey is **one Chrome extension**. The dashboard is a page inside the extension, not a hosted website, so there is no server to run and the data never has to leave the browser unless you turn on GitHub sync.

```mermaid
flowchart LR
  subgraph Page["Platform tab (e.g. learning.ccbp.in)"]
    CS["Content scripts<br/>page tracker + editor bridge"]
  end
  subgraph Ext["Extension origin (chrome-extension://…)"]
    BG["Background service worker<br/>single writer · sync queue"]
    DB[("IndexedDB<br/>Dexie")]
    POP["Popup"]
    DASH["Dashboard page"]
  end
  GH[("Your GitHub repo")]

  CS -- "validated messages" --> BG
  BG --> DB
  POP <--> DB
  DASH <--> DB
  BG -- "batched commits (opt-in)" --> GH
```

### Why the pieces sit where they do

- **Content scripts** run in the page's origin. They cannot open the extension's IndexedDB, so they send zod-validated messages to the background worker, which is the only writer for captured data.
- **Popup and dashboard** share the extension origin, so they read IndexedDB directly. Dexie's live queries push changes between them (and across open tabs) as soon as a record is written.
- **GitHub is a mirror, not the database.** Everything works offline and with GitHub disconnected. Sync failures leave local data untouched and queue a retry.

## Modules (PRD §13.2)

| # | Module | Location | Status |
|---|---|---|---|
| 1 | Extension manager (manifest, lifecycle) | `wxt.config.ts`, `src/entrypoints/background.ts` | Done |
| 2 | Platform detection | `src/platforms/registry.ts`, `src/platforms/<platform>/` | Done at URL level for LeetCode, HackerRank, CodeChef, Codeforces. NextWave: host only (question URL shape unverified) |
| 3 | Question metadata | `src/platforms/metadata.ts`, `src/platforms/api/` | Done via public endpoints (LeetCode, HackerRank, CodeChef). No in-page DOM extraction |
| 4 | Submission detection | `src/platforms/submissions.ts`, `src/background/page-intel.ts` | Done from **public data only**, never from page DOM: Codeforces `user.status` (every verdict) and LeetCode `recentAcSubmissionList` (accepted only), polled every 30 s while a question page is visible and your handle is set. Not available for NextWave, HackerRank, CodeChef. History import covers Codeforces (all) and LeetCode (last 20 accepted) |
| 5 | Code extraction | `src/content/editor-reader.ts` + MAIN-world bridge | Done for Monaco / CodeMirror 5 / Ace public APIs, on request, read-only; always shown for review before saving |
| 6 | Classification engine | `src/core/taxonomy.ts` | Done: vocabulary, aliases, difficulty normalization, suggestions marked `suggested` |
| 7 | Time tracking | `src/core/tracker.ts`, `src/content/page-tracker.ts`, `src/db/sessions.ts` | Done |
| 8 | Local storage | `src/db/` | Done |
| 9 | GitHub authentication | `src/github/auth.ts`, `src/core/project.ts` | Done: fine-grained token, device flow with your own GitHub App, or **Sign in with GitHub** through the project's shared App when the build has its public client ID (build-time variables; docs/maintainer.md). The shared App is not yet registered, so not yet run against github.com |
| 10 | GitHub sync | `src/github/engine.ts`, `src/background/sync-runner.ts` | Done; tested against an in-memory GitHub fake. Live test `npm run test:live` exists; not yet run against github.com (needs your token) |
| 11 | Analytics engine | `src/core/analytics.ts`, `src/core/heatmap.ts`, `src/github/repo-analytics.ts` | Done (pure functions) |
| 12 | Learning intelligence | `src/core/insights.ts`, `src/core/self-review.ts`; optional AI: `src/core/ai.ts`, `src/core/ai-providers.ts`, `src/ai/` (`run.ts`, `openai.ts`, `client.ts`), `src/dashboard/ai.tsx`, `src/dashboard/AiSettings.tsx` | Rule-based insights and a **Review without AI** checklist per question (0.4.0). Optional AI assistant (off by default): Groq, Google Gemini, OpenRouter, Ollama, LM Studio, any OpenAI-compatible address, or Claude; explain / review / optimize a solution, weekly review; answers labelled AI-generated with provider and model |
| 13 | Dashboard | `src/dashboard/` | Done: overview, questions (with date-range filter), capture, detail, breakdowns with drill-down pages per platform/subject/topic/language/difficulty, activity, analytics, GitHub, import, settings |
| 14 | Settings and privacy | `src/dashboard/pages/SettingsPage.tsx` | Done: tracking, capture mode, result detection, defaults, revision intervals, sync, AI assistant, export, import, delete |
| 15 | Page samples | `src/core/page-sample.ts` (text and URL rules), `src/content/page-sample.ts` (DOM walk), popup | Done: the user saves a cleaned copy of a supported page to share privately, so platform support is built from real structure (docs/page-samples.md). Refused on exam/assessment pages |
| 16 | Licensing in the build | `LICENSE`, `build-tools/notices.ts`, `wxt.config.ts` hook | Every build carries `LICENSE.txt` and `THIRD_PARTY_NOTICES.txt` (licenses of the bundled production dependencies, read from `package-lock.json`) |
| 17 | Study tools | `src/core/study.ts`, `src/db/activity.ts`, `src/background/reminders.ts`, `src/ui/study.tsx` | Done (0.3.0): daily goal (questions and/or active minutes), goal history for 7 days, goal streak, optional once-a-day revision reminder. Reminders need the optional `notifications` permission, asked for only when turned on |
| 18 | First-run setup | `src/dashboard/pages/WelcomePage.tsx`, `src/core/checklist.ts`, `src/dashboard/GettingStarted.tsx` | Done (0.3.0): five optional steps opened on install; a getting-started checklist on the overview built from real state (pinned, first question, handles, goal, GitHub, backup) |
| 19 | Platform stats | `src/core/platform-stats.ts`, `src/platforms/api/leetcode.ts`, `src/platforms/api/codeforces.ts`, `src/db/platform-stats.ts`, `src/dashboard/pages/StatsPage.tsx` | Done (0.3.0) for LeetCode (public GraphQL) and Codeforces (`user.info`, `user.rating`), checked against both sites on 2026-12-09. Fetched only when you open the page or press Refresh; cached for 6 h; shown as platform data, separate from your own library |
| 20 | Size budgets | `build-tools/size-report.mjs`, `src/core/platform-ids.ts`, `src/core/vocab.ts`, `src/core/ai-options.ts` | Done (0.3.0): per-entry budgets checked in CI; zod-free constant modules and `zod/mini` keep schema code out of the page script; dashboard pages load on demand |

Rule: platform-specific code lives only under `src/platforms/` and `src/import/`. `core`, `db` and `dashboard` know nothing about any website.

## Source folder structure

```text
Konteycodey/
├── wxt.config.ts            # manifest: permissions, host permissions, optional GitHub hosts
├── docs/                    # these documents + screenshots
├── public/icon/             # toolbar/store icons (from the cat logo)
├── src/
│   ├── entrypoints/         # what Chrome loads
│   │   ├── background.ts            # message router, alarms, sync scheduling
│   │   ├── tracker.content.ts       # page detection + time tracking (isolated world)
│   │   ├── editor-bridge.content.ts # reads editor text on request (main world, read-only)
│   │   ├── popup/                   # index.html + main.tsx
│   │   └── dashboard/               # index.html + main.tsx (→ dashboard.html)
│   ├── background/          # content-script handlers, GitHub sync runner, reminders
│   ├── content/             # page tracker, editor reader, on-page pill
│   ├── core/                # pure domain logic, no browser APIs
│   │   ├── model.ts         # zod schemas = record types
│   │   ├── taxonomy.ts      # subjects, topics, languages, difficulty, statuses
│   │   ├── identity.ts      # IDs, title normalization, dedupe keys
│   │   ├── draft.ts         # manual-capture validation → records
│   │   ├── search.ts        # search, filters, sorting, paging
│   │   ├── tracker.ts       # active-time state machine (visibility, inactivity)
│   │   ├── analytics.ts heatmap.ts history.ts insights.ts
│   │   ├── export.ts        # CSV (formula-injection guard), Markdown
│   │   ├── html.ts          # statement sanitizer
│   │   ├── messages.ts settings.ts format.ts
│   │   ├── markdown.ts notes.ts # safe Markdown subset → data tree; note sections
│   │   ├── ai.ts            # optional AI: models, prompts (what is sent), result schema
│   │   ├── study.ts study-limits.ts # daily goal, goal history, streaks, reminder text
│   │   ├── checklist.ts     # getting-started items from real state
│   │   ├── platform-stats.ts # LeetCode / Codeforces profile types, cache age
│   │   ├── platform-ids.ts vocab.ts ai-options.ts # zod-free constants (keep page code small)
│   ├── platforms/           # everything site-specific
│   │   ├── types.ts registry.ts hosts.ts url-utils.ts page-key.ts tab-title.ts
│   │   ├── metadata.ts      # public metadata lookups (LeetCode GraphQL, Codeforces API)
│   │   ├── api/             # thin fetch wrappers for those public APIs
│   │   └── nextwave/ leetcode/ hackerrank/ codechef/ codeforces/
│   ├── import/              # history import (Codeforces, LeetCode public APIs)
│   ├── github/              # auth, REST/GraphQL client, sync engine, paths, renderers,
│   │                        # commit messages, contribution snapshot, repo analytics
│   ├── ai/                  # AI clients: OpenAI-compatible fetch client, Anthropic (lazy-loaded SDK), run.ts picks one
│   ├── db/                  # IndexedDB (Dexie): schema, repository, drafts, sessions, backup, AI answers
│   ├── dashboard/           # dashboard app: App, Sidebar, pages/
│   ├── popup/               # popup app
│   └── ui/                  # design tokens, components, charts, router, theme, hooks
├── build-tools/            # third-party notices, size report and budgets
└── tests/
    ├── unit/                # Vitest + fake-indexeddb
    ├── fixtures/            # recorded public-API responses used by tests
    └── e2e/                 # Playwright, loads the built extension in Chromium
```

## Decision log

| # | Decision | Alternatives | Why |
|---|---|---|---|
| D1 | **WXT** (Vite-based extension framework) + React 19 + TypeScript + Tailwind v4 | CRXJS plugin; hand-written multi-build Vite config | MV3 content scripts must be single-file bundles and the manifest must match the entrypoints. WXT handles both, keeps Vite (PRD stack) and ships a Vitest plugin. Cost: one framework dependency with a fast release cycle; versions are pinned in `package-lock.json`. |
| D2 | Dashboard as an **extension page** | Separate hosted web app | Same IndexedDB as the popup, works offline, no hosting, no auth. A hosted public portfolio can come from the GitHub README (Phase 7). |
| D3 | **Dexie** over raw IndexedDB | idb, localForage | Typed tables, compound/multi-entry indexes, transactions, versioned migrations and cross-tab live queries in a small library. |
| D4 | **Zod schemas as the source of truth** | Hand-written types + validators | The same schema validates backup imports and content-script messages. |
| D5 | **Append-only solutions** | Editable code field | Guarantees the original submission is never modified (PRD §5.1). Edits become `revision` records. |
| D6 | **Provenance per field** (`extracted / derived / suggested / manual`) | One global "auto/manual" flag | PRD §4.1. Lets analytics and the UI show how much to trust each value. |
| D7 | **Unique dedupe key**, enforced by a unique index | App-level checks only | The database itself refuses a second record for the same question, even with two tabs racing. |
| D8 | Host permissions for the five platforms only; **no `tabs` permission** | `activeTab`, `<all_urls>` | The popup can read the URL and title of supported sites only. Other sites stay invisible (verified by an E2E test). The same hosts are needed by the content scripts. |
| D9 | **GitHub App + device flow**, no backend | OAuth web flow + token-exchange server; personal access token | See 05-security.md. No client secret is needed, tokens are limited to the repos you pick, and there is nothing to host. |
| D10 | Theme preference in `localStorage`; everything else in IndexedDB | All in IndexedDB | Synchronous read avoids a wrong-theme flash on first paint. |
| D11 | In-memory search | IndexedDB full-text index | Personal libraries are small; a scan is simpler and fast enough. Revisit above ~20k questions. |
| D13 | **Page samples saved by the user**, cleaned in the browser and downloaded; never uploaded | Asking users for raw "Save page as" files; a remote collection endpoint | Raw saved pages carry scripts, tokens, avatars and names. A remote endpoint would be tracking. The cleaner works on an inert copy (nothing loads or runs), removes what is not structure, and the user checks the file and shares it privately. |
| D14 | **Shared GitHub App optional, set at build time** from public repository variables | A client ID in the source; no shared App | Forks and local builds work unchanged, nothing secret exists, and the maintainer can turn one-click sign-in on without a code change. |
| D15 | **Platform stats fetched on demand** from each site's public API, cached 6 h, kept out of backups | Background polling; scraping profile pages | Nothing runs unless you open the page. Public APIs are stable and documented (Codeforces) or used by the site itself (LeetCode GraphQL); page scraping would break and could touch more than needed. Codeforces' one-request-per-2-s rule is respected. |
| D16 | **Reminders behind an optional permission** | `notifications` in the install permissions | Most people never turn reminders on, so they never see the permission. Turning reminders off removes it again. |
| D17 | **Size budgets in CI** | Measuring by hand | A budget that fails the build keeps the page script small as features are added. Constants moved to zod-free modules so importing one value does not pull in the schema library. |
| D12 | Optional AI calls go **straight from the dashboard to the provider you choose, with your own key** | A konteyCodey proxy server holding a shared key | No server to run or trust, no shared secret in the source, and you control cost and data. Anthropic, Groq, OpenRouter and Gemini's OpenAI-compatible endpoint allow extension origins (CORS preflights checked on 2026-12-08 and 2026-12-11), so they need no browser permission. The Anthropic SDK is loaded only when Claude is the provider. |
| D18 | **One OpenAI-compatible client for every non-Claude provider** (0.4.0), with presets and a custom address | A separate SDK per provider | Groq, Gemini, OpenRouter, Ollama and LM Studio all speak `POST /chat/completions` and `GET /models`, so one small `fetch` client (no new dependency) covers them and any other compatible API. Model IDs are read from the provider's `/models` with your key instead of being hard-coded, because free model line-ups change often. |
| D19 | **Local and custom AI addresses behind optional, per-origin host permissions** | `<all_urls>` or `https://*/*` granted at install | Most people never use a custom address, so they never see a prompt. A grant covers only the host the user typed, is asked for from their click, and is removed by **Delete everything**. Plain http is accepted only for localhost. |
| D20 | **Bundled OFL fonts** as look-alikes for the reference fonts | The fonts in the reference images; a web font service | The reference fonts' licences are unknown. A font service would tell a third party each time the dashboard opens. Amatic SC and Pixelify Sans are OFL, ship inside the package (latin subset, 39 kB together) and are used only for display text and numbers. |
