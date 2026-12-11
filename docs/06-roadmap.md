# 06 · MVP plan, milestones and status

Phase 0 deliverables 7 (MVP implementation plan) and 10 (first milestone), the Phase 1 report, and current status.

## Phases

Status on 2026-12-11 (0.4.0): 285 unit tests and 15 end-to-end tests (Chromium, built extension) pass, including a layout check of every dashboard page in both themes at desktop and phone width.

| Phase | Deliverable | Status |
|---|---|---|
| 0 | Research and architecture (docs 01–06) | **Done** (NextWave limited to public evidence; see 01) |
| 1 | Local-first extension: popup, domain detection, manual capture, IndexedDB, search, backup | **Done** |
| 2 | Active-time tracker + assisted capture | **Done** for URL-recognised question pages (LeetCode, HackerRank, CodeChef, Codeforces) and manual start anywhere on the five platforms: in-page “Question detected” card (Review / Save / Dismiss), manual and automatic capture modes. **NextWave automatic detection is not built**: it needs real pages. The popup's **page sample** tool now lets anyone save a cleaned copy of a NextWave page to share privately ([page-samples.md](page-samples.md)) |
| 3 | GitHub connection, sync queue, commit log, contribution data | **Done**; tested against an in-memory GitHub API fake. A live test (`npm run test:live`) exists but **has not been run against github.com**: it needs your token |
| 4 | Dashboards + GitHub contribution dashboard | **Done**, including drill-down pages per platform, subject, topic, language and difficulty, PRD §9.1 overview tiles, heatmap measures and a date-range filter |
| 5 | LeetCode, Codeforces, HackerRank, CodeChef | **Done via public APIs**: question details (LeetCode, HackerRank, CodeChef), full submission import (Codeforces), last 20 accepted (LeetCode), and live result detection while you are on a question page (Codeforces every verdict, LeetCode accepted only). Nothing is read from page DOM |
| 6 | Learning intelligence: weak/strong topics, recurring mistakes, spaced revision, weekly report, recommendations | **Done**, rule-based, with configurable revision intervals. **Optional AI assistant done** (your own Anthropic key, off by default): explain / review / optimize a solution and a weekly review, all labelled AI-generated |
| 7 | Portfolio README in the record repository | **Done** (marker-protected; `PORTFOLIO.md` when the README is yours) |
| 8 | Production hardening, store listing | Permission tests, CSV-injection guard, sender checks, prompt-injection guard. Privacy policy ([PRIVACY.md](PRIVACY.md)) and listing text ([store-listing.md](store-listing.md)) drafted; `npm run zip` builds the upload, and the **Release** GitHub Actions workflow publishes that zip on the Releases page for each new version merged to `main`, so anyone can install it without building. **Not submitted**: needs your Chrome Web Store developer account and store screenshots taken on the live platforms. **Open source** (0.2.0): MIT license, `LICENSE.txt` and `THIRD_PARTY_NOTICES.txt` in every build, contributing and security guides, issue forms. Optional **Sign in with GitHub** through a shared GitHub App, switched on by two repository variables once the App is registered ([maintainer.md](maintainer.md)) |
| 9 | 0.3.0: setup, study tools, platform stats, size | **Done**. First-run setup and a *Getting started* checklist from real state. Daily goal (questions and/or active minutes), 7-day goal record and streak in the popup and Overview, optional once-a-day revision reminder (optional `notifications` permission). **Platform stats** page: LeetCode solved by difficulty, ranking and contest rating; Codeforces rating, rank and full rating history. Page script 129.8 → 57.3 kB, popup 468.9 → 424.5 kB, dashboard first load 648.3 → 447.5 kB (before the 0.3.0 features; current sizes from `npm run size`), with budgets enforced in CI |
| 10 | 0.4.0: redesign, free AI, review without AI | **Done**. Desert-sunset light and dark themes (every text colour pair checked at WCAG AA 4.5:1; heatmap steps checked for even lightness), hand-drawn display titles and pixel-style numbers with two bundled OFL fonts (Amatic SC, Pixelify Sans; look-alikes for the fonts in the reference images, whose licences are unknown). AI assistant providers: Groq, Google Gemini, OpenRouter (free tiers, your own key), Ollama and LM Studio on your computer, any OpenAI-compatible address, and Claude. **Review without AI** checklist on every question. Page script 57.6 → 58.2 kB, popup 434.7 → 436.0 kB, dashboard first load 462.9 → 466.0 kB |

## What is verified, and how

| Area | Verified by | Not verified |
|---|---|---|
| URL detection, dedupe, drafts, search, date filters, backup v1→v2 (+ AI answers) | unit tests | — |
| Database upgrades v2→v3 (note prompts, concepts, assignment) and →v4 (AI answers) | unit tests on real Dexie upgrades (fake-indexeddb) | — |
| Active-time rules (visible + focused + recent input, inactivity cut-off, clamping) | unit tests with a fake clock | real typing sessions on each platform |
| Content script ↔ popup ↔ background messaging, page drafts, capture card | E2E on a routed stand-in LeetCode page | the live platforms' pages |
| Editor reading (Monaco / CodeMirror 5 / Ace public APIs) | unit tests with stub editors | which editor each platform uses today |
| Platform public endpoints, submission-result parsing | live requests on 2026-12-08, saved as fixtures; parsers tested on them | that they stay available and unchanged |
| GitHub sync, commit policy, removals, retries | unit tests against `tests/unit/fake-github.ts` | github.com itself: run `npm run test:live` with your token (04-github.md §6) |
| Contribution calendar (GraphQL) | parser tests | what a fine-grained token / App token returns |
| Dashboard pages, drill-downs, charts, exports | E2E + screenshots | — |
| Page sample cleaner: text and URL rules; DOM walk on a stand-in page with scripts, styles, images, typed values, hidden fields, e-mail, phone, tokens, a frame and a shadow root; refusal on assessment pages | unit tests; E2E downloads the file and checks what is kept and removed | real NextWave pages (the cleaner may miss personal details it cannot recognise, hence the check step) |
| Shared GitHub App sign-in: build-time config, install link, sign-in screen | unit tests; the sign-in screen rendered from a build with test values | the real App: it does not exist until registered (maintainer.md) |
| Daily goal, goal streak, reminder timing and text | unit tests (any time zone); E2E sets a goal and checks the popup and Overview | — |
| Revision reminder: off until enabled and permitted, once a day, test button | unit tests with a stand-in notifications/permissions API | Chrome's real permission prompt and notification (cannot be accepted in headless Chromium) |
| First-run setup and checklist | unit tests for the checklist rules; E2E opens setup on install, saves each step, hides the checklist | the toolbar pin state on a real profile |
| Platform stats endpoints (LeetCode `matchedUser`/`userContestRanking`/`allQuestionsCount`; Codeforces `user.info`/`user.rating`), including unknown users | live requests on 2026-12-09, saved as fixtures (names and photos replaced); parsers, cache and page tested on them | that they stay available and unchanged |
| Size of what each part loads | `npm run size`; CI fails over budget | load time on a slow machine |
| AI assistant (Claude): request shape, headers, fallback opt-in, refusal and error handling | unit tests with the real SDK and a fake `fetch`; E2E with api.anthropic.com routed to a stub; a real CORS preflight to api.anthropic.com | a real answer from Claude (needs your API key) |
| AI assistant (OpenAI-compatible): address rules, model list (Gemini's `models/` prefix, OpenRouter prices), request body and headers, `<think>` removal, errors (401, Ollama 403, 402/429, 5xx, network, timeout), permission check for local and custom addresses, upgrade keeps earlier Claude users on Claude | unit tests with a fake `fetch`; E2E with api.groq.com routed to a stub (save key, list models, send, label); real CORS preflights from a `chrome-extension://` origin to Groq, OpenRouter, Gemini on 2026-12-11; Ollama's allowed origins read from its source | a real answer from any provider (needs your keys or a local server); Chrome's real permission prompt for a local address |
| Review without AI checklist | unit tests for every item (missing data, done items, failed-attempt summary, revision dates, time against at least 3 of your own questions); E2E on the question page | — |

## Inputs needed from you

1. **NextWave**: page samples saved with the popup's **Help add NextWave support** tool (question before submitting, after an accepted and after a failed submission, submission details), checked and shared privately ([page-samples.md](page-samples.md)). That unlocks automatic question detection and capture there.
2. **GitHub**: a record repository (for example `coding-journey`, or a folder in `Konteycodey`) and a fine-grained token with Contents read/write on it; then `KC_LIVE_REPO=owner/repo KC_LIVE_TOKEN=… npm run test:live` (dry run), or one real sync from the dashboard.
3. Confirm the first real commits appear on your contribution graph (default branch, your account as author).
4. **AI (optional)**: a free Groq, Gemini or OpenRouter key, Ollama or LM Studio on your computer, or an Anthropic key, if you want to try the assistant with a real provider.
5. **Chrome Web Store**: a developer account, then upload the zip from the latest release with the text in [store-listing.md](store-listing.md).
6. **One-click GitHub sign-in (optional)**: register the shared GitHub App and set the two repository variables ([maintainer.md](maintainer.md)), then connect once yourself to check it.

## Phase 1 report (historical): local-first manual capture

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

## Next milestone: NextWave automatic capture

Blocked on the page snapshots above. Plan: fixtures under `tests/fixtures/nextwave/`; route detector, question and result extractors that return `null` when unsure; tracker auto-start on recognised question routes; assessment routes stay excluded. Exit: all NextWave PRD §16 items pass on fixtures **and** you confirm on the live portal.
