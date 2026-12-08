# 06 · MVP plan, milestones and status

Phase 0 deliverables 7 (MVP implementation plan) and 10 (first milestone), plus the Phase 1 report.

## Phases

| Phase | Deliverable | Status |
|---|---|---|
| 0 | Research and architecture (docs 01–06) | **Done** (NextWave limited to public evidence; see 01) |
| 1 | Local-first extension: popup, domain detection, manual capture, IndexedDB, search, backup | **Done**: 82 unit + 6 end-to-end tests passing |
| 2 | NextWave adapter + active-time tracker | Blocked on page snapshots from you (01-feasibility.md §1) |
| 3 | GitHub connection, sync queue, commit log, contribution data (04-github.md) | Designed; needs a GitHub App registered (05-security.md) |
| 4 | Dashboard analytics + GitHub contribution dashboard | Formulas fixed in 03-data-model.md |
| 5 | LeetCode, Codeforces, HackerRank, CodeChef adapters | Feasibility in 01 |
| 6 | Learning intelligence (weak topics, mistakes, revision, weekly report) | — |
| 7 | Portfolio README | — |
| 8 | Production hardening, store listing | — |

## First milestone (M1 = Phase 1): local-first manual capture

**Goal:** every question you solve, on any site, can be saved, found again and backed up, with no automation that could record wrong data.

### Phase 1 acceptance (PRD §18 items that belong to this phase)

| Criterion | Result | Evidence |
|---|---|---|
| Detects supported platforms | ✅ URL level, 5 platforms | `platforms.test.ts`; E2E "popup detects a supported platform" |
| Detects question pages | ✅ LeetCode, HackerRank, CodeChef, Codeforces by URL. ⏳ NextWave (needs real URLs) | `platforms.test.ts` |
| Supports manual capture | ✅ all PRD §3.2 fields | E2E "manual capture → …" |
| Supports manual correction | ✅ edit page; provenance switches to "by you" | `draft.test.ts` (round-trip) |
| Stores records locally | ✅ IndexedDB, survives reload | E2E reload step |
| Supports multiple languages per question | ✅ append solutions; original preserved | `repository.test.ts`; E2E revision step |
| Prevents duplicate records | ✅ unique index + live warning | `repository.test.ts`; E2E duplicate step |
| Supports search and filters | ✅ text, platform, subject, difficulty, language, status, sort, paging | `search.test.ts`; E2E search step |
| Supports backup and restore | ✅ versioned JSON, non-destructive import | `backup.test.ts`; E2E backup step |
| Minimal permissions | ✅ no `tabs`, no `<all_urls>`; other sites invisible | E2E permission tests |
| Captures question details / code / outcome automatically | ⏳ Phase 2 (by design) | — |
| Tracks active time | ⏳ Phase 2; manual minutes today | — |

### Known limitations of Phase 1

- No automatic extraction: you type or paste. Only URL, platform, platform ID and (LeetCode/HackerRank) a title suggestion are filled in, and they are marked "auto-filled".
- NextWave question IDs are not recognised yet; duplicates there are detected by URL, then by title.
- Notes are stored as Markdown text but shown as plain text (no Markdown rendering yet).
- Search does not look inside solution code.
- The LeetCode tab-title pattern (`Two Sum - LeetCode`) could not be checked from this environment, because LeetCode blocks automated fetches here.
- The popup's "Library" and "Solved today" numbers are local; there is no timer yet.
- Data lives only in this browser profile until you export a backup or GitHub sync ships.

## Next milestone (M2 = Phase 2): NextWave tracker

Inputs needed from you: HTML snapshots and example URLs (01-feasibility.md §1).

1. Turn snapshots into fixtures under `tests/fixtures/nextwave/` (personal data removed).
2. `src/platforms/nextwave/`: route detector per surface, question extractor, submission-result extractor, code extractor; each returns `null` when unsure.
3. Content script on `learning.ccbp.in` with SPA navigation handling; inactive on exam and assessment routes.
4. Background worker as the single writer: zod-validated messages; capture review toast (Review / Save / Dismiss); auto-capture only after an explicitly detected accepted result, if you enable it.
5. Active-time tracker: visibility + input activity, 2-minute inactivity default, survives reloads, no double counting across tabs.
6. Popup: live timer, detected question, capture status.
7. Tests: fixtures for each surface + layout-change test (missing elements → `null`, never wrong data).

Exit criteria: all NextWave items in PRD §16 pass on fixtures **and** you confirm on the live portal.

## Milestone M3 (Phase 3): GitHub as the permanent record

Includes your "Complete GitHub contribution & activity tracking" request; design in 04-github.md.

1. GitHub App (device flow), repo/branch selection, access test, disconnect.
2. Sync queue in the background worker; Git Data API commits; one meaningful commit per learning-record change, conventional messages, no empty or duplicate commits.
3. Everything you record goes to the `konteyCodey` repo: questions, solutions, attempts, time, notes, mistakes, revision status, daily/weekly/monthly activity files.
4. Local commit log (every commit konteyCodey made: SHA, time, message, files added/changed/removed, questions touched).
5. GitHub contribution data via GraphQL when authorized, stored as snapshots and shown separately from local activity.
6. Offline queue with retries; nothing is lost.

## Milestone M4 (Phase 4): dashboards

Overview, heatmaps (questions / minutes / attempts), platform, subject, language and difficulty pages, and the **GitHub contribution dashboard** (04-github.md §Contribution tracking).
