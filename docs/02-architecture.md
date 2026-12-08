# 02 · System architecture

Covers Phase 0 deliverables 3 (system architecture) and 8 (source folder structure), plus the decision log.

## Overview

konteyCodey is **one Chrome extension**. The dashboard is a page inside the extension, not a hosted website, so there is no server to run and the data never has to leave the browser unless you turn on GitHub sync.

```mermaid
flowchart LR
  subgraph Page["Platform tab (e.g. learning.ccbp.in)"]
    CS["Content script<br/>platform adapter<br/>(Phase 2)"]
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
  BG -- "Phase 3: batched commits" --> GH
```

### Why the pieces sit where they do

- **Content scripts** run in the page's origin. They cannot open the extension's IndexedDB, so from Phase 2 they send zod-validated messages to the background worker, which is the only writer for captured data.
- **Popup and dashboard** share the extension origin, so they read IndexedDB directly. Dexie's live queries push changes between them (and across open tabs) as soon as a record is written.
- **GitHub is a mirror, not the database.** Everything works offline and with GitHub disconnected. Sync failures leave local data untouched and queue a retry.

## Modules (PRD §13.2)

| # | Module | Location | Phase | Status |
|---|---|---|---|---|
| 1 | Extension manager (manifest, lifecycle) | `wxt.config.ts`, `src/entrypoints/background.ts` | 1 | Done |
| 2 | Platform detection | `src/platforms/registry.ts` | 1 | Done (URL level) |
| 3 | Platform adapters | `src/platforms/<platform>/` | 2, 5 | Interface defined (`types.ts`) |
| 4 | Question extraction | adapter `extractQuestion` | 2, 5 | — |
| 5 | Submission detection | adapter `extractSubmission` | 2, 5 | — |
| 6 | Code extraction | adapter + review step | 2, 5 | Manual paste works now |
| 7 | Classification engine | `src/core/taxonomy.ts` (+ rules later) | 1 → 6 | Vocabulary + difficulty normalization done |
| 8 | Time tracking | `src/tracking/` (planned) | 2 | Schema ready (`activitySessions`) |
| 9 | Local storage | `src/db/` | 1 | Done |
| 10 | GitHub authentication | `src/github/auth.ts` (planned) | 3 | Designed (05-security.md) |
| 11 | GitHub sync | `src/github/sync.ts` (planned) | 3 | Designed (04-github.md), schema ready (`syncJobs`) |
| 12 | Analytics engine | `src/analytics/` (planned, pure functions) | 4 | — |
| 13 | Learning intelligence | `src/insights/` (planned) | 6 | — |
| 14 | Dashboard | `src/dashboard/` | 1 → 4 | Questions, capture, detail, settings done |
| 15 | Settings and privacy | `src/dashboard/pages/SettingsPage.tsx` | 1 | Theme, export, import, delete done |

Rule: platform-specific code lives only under `src/platforms/`. `core`, `db`, `dashboard` and (later) `analytics` know nothing about any website.

## Source folder structure

```text
konteycodey-extension/
├── wxt.config.ts            # manifest: permissions, host permissions
├── docs/                    # these documents + screenshots
├── public/icon/             # toolbar/store icons (from the cat logo)
├── src/
│   ├── entrypoints/         # what Chrome loads
│   │   ├── background.ts
│   │   ├── popup/           # index.html + main.tsx
│   │   └── dashboard/       # index.html + main.tsx (→ dashboard.html)
│   ├── core/                # pure domain logic, no browser APIs
│   │   ├── model.ts         # zod schemas = record types
│   │   ├── taxonomy.ts      # subjects, topics, languages, difficulty, statuses
│   │   ├── identity.ts      # IDs, title normalization, dedupe keys
│   │   ├── draft.ts         # manual-capture validation → records
│   │   ├── search.ts        # search, filters, sorting, paging
│   │   └── format.ts        # UTC ↔ local display helpers
│   ├── platforms/           # everything site-specific
│   │   ├── types.ts         # PlatformDefinition + PlatformAdapter contracts
│   │   ├── registry.ts      # detectFromUrl()
│   │   ├── tab-title.ts
│   │   └── nextwave/ leetcode/ hackerrank/ codechef/ codeforces/
│   ├── db/                  # IndexedDB (Dexie): schema, repository, backup
│   ├── dashboard/           # dashboard app: App, Sidebar, pages/
│   ├── popup/               # popup app
│   └── ui/                  # design tokens, components, router, theme
└── tests/
    ├── unit/                # Vitest + fake-indexeddb
    └── e2e/                 # Playwright, loads the built extension in Chromium
```

Planned additions: `src/entrypoints/<platform>.content.ts`, `src/tracking/`, `src/github/`, `src/analytics/`, `src/insights/`, `tests/fixtures/<platform>/*.html`.

## Decision log

| # | Decision | Alternatives | Why |
|---|---|---|---|
| D1 | **WXT** (Vite-based extension framework) + React 19 + TypeScript + Tailwind v4 | CRXJS plugin; hand-written multi-build Vite config | MV3 content scripts must be single-file bundles and the manifest must match the entrypoints. WXT handles both, keeps Vite (PRD stack) and ships a Vitest plugin. Cost: one framework dependency with a fast release cycle; versions are pinned in `package-lock.json`. |
| D2 | Dashboard as an **extension page** | Separate hosted web app | Same IndexedDB as the popup, works offline, no hosting, no auth. A hosted public portfolio can come from the GitHub README (Phase 7). |
| D3 | **Dexie** over raw IndexedDB | idb, localForage | Typed tables, compound/multi-entry indexes, transactions, versioned migrations and cross-tab live queries in a small library. |
| D4 | **Zod schemas as the source of truth** | Hand-written types + validators | The same schema validates backup imports now and content-script messages in Phase 2. |
| D5 | **Append-only solutions** | Editable code field | Guarantees the original submission is never modified (PRD §5.1). Edits become `revision` records. |
| D6 | **Provenance per field** (`extracted / derived / suggested / manual`) | One global "auto/manual" flag | PRD §4.1. Lets analytics and the UI show how much to trust each value. |
| D7 | **Unique dedupe key**, enforced by a unique index | App-level checks only | The database itself refuses a second record for the same question, even with two tabs racing. |
| D8 | Host permissions for the five platforms only; **no `tabs` permission** | `activeTab`, `<all_urls>` | The popup can read the URL and title of supported sites only. Other sites stay invisible (verified by an E2E test). The same hosts are needed for Phase 2 content scripts anyway. |
| D9 | **GitHub App + device flow**, no backend | OAuth web flow + token-exchange server; personal access token | See 05-security.md. No client secret is needed, tokens are limited to the repos you pick, and there is nothing to host. |
| D10 | Theme preference in `localStorage`; everything else in IndexedDB | All in IndexedDB | Synchronous read avoids a wrong-theme flash on first paint. |
| D11 | In-memory search | IndexedDB full-text index | Personal libraries are small; a scan is simpler and fast enough. Revisit above ~20k questions. |
