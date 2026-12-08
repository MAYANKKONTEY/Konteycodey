# 04 · GitHub: permanent record, sync and contribution tracking

Phase 0 deliverable 5, extended with the **Complete GitHub contribution & activity tracking** requirement (2026-12-08). Implementation: Phase 3 (sync, commit log, contribution data) and Phase 4 (contribution dashboard).

Two repositories are involved; keep them apart:

| Repository | Holds | Name |
|---|---|---|
| **Source code** (this project) | the extension | `MAYANKKONTEY/Konteycodey` |
| **Your learning record** (written by the extension) | everything you practise | your choice; the UI suggests `coding-journey` |

GitHub repository names are case-insensitive, so the PRD's suggested name `konteyCodey` is already taken by the source repository under the same account. Either use a separate repository for the record (recommended: it keeps commits that are only learning records out of the code history), or point konteyCodey at the source repository with a **folder** (for example `practice`). konteyCodey writes only inside that folder, plus `README.md` at the root only if it carries konteyCodey's marker comment (`<!-- konteycodey:portfolio -->`); an existing README without the marker is never touched, and the portfolio goes to `PORTFOLIO.md` instead.

## 1. What gets saved to GitHub

Local IndexedDB stays the working copy and the offline queue. GitHub is the permanent record. Everything below is synced:

| Learning data | File |
|---|---|
| Question details, platform, subject, topics, difficulty (platform + normalized), status, dates, time spent, attempts count, complexity, company tags, revision status, field sources; related concepts, assignment and part, and time to first solve (marked `derived`) when known | `<question>/metadata.json` |
| Original submitted solution per language | `<question>/solutions/<language>.<ext>` (never rewritten) |
| Later revisions / optimized versions | `<question>/solutions/<language>.revision-<n>.<ext>` |
| Code the AI assistant suggested, only if you chose to save it | `<question>/solutions/<language>.ai-<n>.<ext>` (never named like your own code) |
| Failed and successful attempts the platform showed | `<question>/attempts/attempt-<nnn>.json` |
| Your answers to the learning-note prompts (problem, initial approach, mistakes, why it failed, correct approach, explanation, concepts, what you learned, can you solve it again, other notes) | `<question>/notes.md` |
| Revision history (status changes over time) | `<question>/history.json` (append-only) + Git history |
| Questions opened but not solved (Phase 2 tracker) | listed in the daily activity file; get their own folder once you save them |
| Daily, weekly and monthly activity | `Analytics/activity/<yyyy>/<mm>.json` (one row per day), `Analytics/weekly.json`, `Analytics/monthly-progress.json` |
| Totals by platform, subject, language, difficulty | `Analytics/*-stats.json` |
| Portfolio summary (Phase 7) | `README.md` |

### Notes and visibility

Your new requirement (store notes and mistakes on GitHub) and PRD §11 (do not expose private notes unless selected) both hold if **the repository's visibility decides who sees them**:

- **Private repo (recommended default):** everything is synced, notes included.
- **Public repo:** the "Learning notes" option starts **off** and shows a warning; turn it on only if you want notes public. If it is off, `notes.md` is skipped; everything else is synced.
- **Problem statements** (the platform's own text) are **not** published by default, because most platforms' terms do not allow republishing their content. An option on the GitHub page turns them on.
- Tokens, the Anthropic API key, settings that identify you and local-only fields are never committed.
- Answers from the optional AI assistant are never committed; they stay in the browser.
- New `metadata.json` keys (`concepts`, `assignment`, `firstSolve`) are written only when they have a value, so existing questions produce no commit after an upgrade.

## 2. Repository layout

Folders appear only when a record needs them.

```text
konteyCodey/
├── README.md
├── LeetCode/DSA/Arrays/Easy/Two-Sum/
│   ├── metadata.json
│   ├── solutions/python.py
│   ├── solutions/python.revision-1.py
│   ├── solutions/cpp.cpp
│   ├── attempts/attempt-001.json
│   ├── notes.md
│   └── history.json
├── NextWave/Programming/Python/Unknown/Reverse-a-String/…
├── Codeforces/Competitive-Programming/Greedy/1800/Watermelon--4A/…
├── Analytics/
│   ├── activity/2026/12.json
│   ├── weekly.json  monthly-progress.json
│   └── platform-stats.json  subject-stats.json  language-stats.json  difficulty-stats.json
└── .konteycodey/
    ├── schema-version.json
    ├── configuration.json       # non-secret settings
    └── index.json               # question ID → current path
```

Change from the PRD example: solutions always sit in `solutions/`, even with one language, so adding a second language never moves the first file. Language is visible in every file name, which covers "organized by language" without duplicating folders.

### Path rules

`<Platform>/<Subject>/<Primary topic>/<Difficulty>/<Question folder>/`

| Segment | Rule |
|---|---|
| Platform | `NextWave`, `LeetCode`, `HackerRank`, `CodeChef`, `Codeforces`, or `Other/<label>` |
| Subject | `DSA`, `Programming`, `Web-Development`, `Backend`, `DBMS`, `AI-ML`, `Mathematics`, `Competitive-Programming`, or a custom subject slug |
| Primary topic | `topics[0]`, slugged; `General` if none |
| Difficulty | `Easy`, `Medium`, `Hard`, `Unknown`; `custom` uses the platform label (e.g. `1800`) |
| Question folder | title slug: ASCII letters/digits kept, others → `-`, collapsed, max 80 chars, Windows-safe; non-Latin titles transliterated where possible, else the platform ID |
| Collisions | a different question at that path gets `--<platformQuestionId>` (or `--<id prefix>`), recorded in `index.json` |

Path generation will be a pure, unit-tested function (collisions, emoji, long titles, reserved names such as `CON` and `.git`).

## 3. Commit policy

Every commit should mean something in your history. One commit per **learning-record change**, written with the Git Data API (blobs → tree → commit → fast-forward ref), so a question's files land together and a reclassified question moves atomically.

| Change | Commit message |
|---|---|
| New question with code | `docs(leetcode): add Two Sum solution` |
| New question without code | `docs(nextwave): add Python practice question "Reverse a String"` |
| New language for a question | `docs(leetcode): add C++ solution for Two Sum` |
| Revision / optimized version | `docs(leetcode): revise Two Sum (Python)` |
| Attempt recorded | `docs(codeforces): record attempt 2 for Watermelon` |
| Notes changed | `docs(dsa): update Binary Search notes` |
| Details changed | `docs(hackerrank): update Employee Salaries details` |
| Reclassified | `docs(leetcode): move Two Sum to DSA/Hash-Maps` |
| Activity and stats files | `analytics: update December 2026 coding activity` |

Every commit body ends with a trailer, `Generated-by: konteyCodey`, so the commit log can be rebuilt from the repository on a new device.

Rules that keep commits meaningful:

- **No-op detection.** Before committing, compute each file's Git blob SHA locally and compare it with the remote tree. Unchanged files are left out; if nothing changed, there is no commit.
- **Coalescing.** Several edits to the same question while it waits in the queue (default 30 s window) become one commit with the most significant message.
- **Analytics separately and sparingly.** Activity and stats files are regenerated at most as often as the Settings cadence allows (default: every 6 hours; options: every sync, daily, manual) and committed only if a JSON file changed. The README and heatmap SVGs ride along with such a commit but never cause one on their own, so a date change alone never produces a commit.
- **Bookkeeping rides along.** `.konteycodey/index.json` and `schema.json` are written with question commits but never cause a commit by themselves.
- **No padding.** konteyCodey never creates commits to raise counts: no empty commits, no timestamp-only updates, no backdated commits.

## 4. Sync engine

```mermaid
sequenceDiagram
  participant UI as Popup / dashboard
  participant DB as IndexedDB
  participant BG as Background worker
  participant GH as GitHub
  UI->>DB: 1. save locally (sync.state = pending)
  DB-->>BG: enqueue SyncJob
  BG->>GH: 2–3. blobs + tree (changed files only) + commit
  BG->>GH: fast-forward ref (default branch)
  alt branch moved meanwhile
    BG->>GH: refetch head, rebuild tree, retry
  end
  BG->>GH: GET commit (is the author linked to your account?)
  BG->>DB: 4. record commit in commit log; sync.state = synced
  BG->>GH: 5. analytics commit if stats changed
  DB-->>UI: 6. live queries refresh the dashboard
```

- **Offline:** jobs wait in IndexedDB; nothing is dropped. The popup shows pending count, last sync time and last error.
- **Retries:** exponential backoff with jitter (30 s → 1 h). `401` refreshes the token once, then asks you to reconnect. `403`/`429` waits for the rate-limit reset in `X-RateLimit-Reset`. `409`/`422` on the ref retries from the new head.
- **Duplicates:** the local dedupe key plus `index.json` mean re-capturing a question updates its existing folder.

## 5. Contribution tracking

### Three sources, never mixed

| Source | What it measures | Where it comes from | Exactness |
|---|---|---|---|
| **A. GitHub contributions** | what GitHub shows on your profile graph (all repositories) | GraphQL `viewer.contributionsCollection` | GitHub's own numbers |
| **B. konteyCodey commits** | commits konteyCodey made to your repo, with files and questions | local commit log, from GitHub's API responses | exact |
| **C. Learning activity** | questions saved/solved, attempts, active minutes | local IndexedDB | exact for what was recorded; time is an estimate |

A solved question is **not** a GitHub contribution. It becomes one only if its sync commit qualifies under GitHub's rules below, and the dashboard says so per commit.

### When a konteyCodey commit counts on your GitHub graph

From GitHub's documentation (read 2026-12-08):

- The commit's email must be connected to your GitHub account, or be your GitHub noreply address. Commits created through the API are authored as the signed-in user by default, and konteyCodey does not override the author.
- It must be on the repository's **default branch** (or `gh-pages`). Choosing another branch in konteyCodey shows a warning: those commits will not count until merged.
- Commits in a **fork** do not count. konteyCodey warns when the chosen repository is a fork (it still works as a record, but nothing will count).
- It can take **up to 24 hours** to appear on the graph.
- In a **private** repository, contributions appear to others only as anonymized counts, and only if you choose to share private contribution counts in your profile settings.

After each commit konteyCodey reads it back and records whether GitHub linked it to your account (`linkedToAccount`). Commits that will not count are flagged with the reason.

### Metrics and formulas

| Metric | Source | Formula |
|---|---|---|
| Total commits made by konteyCodey | B | count of commit-log entries (rebuildable from the `Generated-by` trailer) |
| Contributions attributable to the repository | A | `commitContributionsByRepository` entry for this repo |
| Total GitHub contributions | A | `contributionCalendar.totalContributions` for the selected year |
| Private contributions you cannot see listed | A | `restrictedContributionsCount` (shown only if non-zero) |
| Questions documented | B | distinct questions touched by konteyCodey commits to the connected repository |
| Solutions uploaded | B | files added under `solutions/` by konteyCodey commits |
| Files created / updated / removed | B | sums of `filesAdded` / `filesModified` / `filesRemoved` |
| Daily / weekly / monthly / yearly contributions | A, and separately B | GitHub calendar days; commit log grouped by local date (ISO weeks, Monday start) |
| Current / longest streak | A, B and C, each separately | consecutive local calendar days with ≥ 1 qualifying event; today without activity does not break a streak until the day ends |
| Active coding hours | C | Σ `activeSeconds` ÷ 3600, labelled as an estimate |

Not yet verified against a real token: what `contributionsCollection` returns for a fine-grained token or a GitHub App user token, in particular for private repositories (GitHub's schema notes private contributions are included only with the `read:user` OAuth scope). The dashboard therefore shows source A exactly as GitHub returns it for the token in use, with the fetch time, and never fills gaps from B or C. Source B works fully either way. Snapshots are refreshed at most every 6 hours (or on **Refresh contributions**), since GitHub itself can lag by up to 24.

### Contribution dashboard (Phase 4)

- **Heatmap** with a source switch: *Practice* (C: distinct questions worked on per day) · *konteyCodey commits* (B) · *GitHub contributions* (A). The description under the title always names the source and what it is not.
- **Tiles:** total commits (B), GitHub contributions this year (A), questions documented, solutions uploaded, active coding hours (C), current and longest streak (with the source shown).
- **Progress charts:** daily and monthly bars per source.
- **Repository stats:** files created/updated/removed, commits by type (question / analytics / readme), last commit link.
- **Sync status:** connected repo and branch, queue size, last sync, last error, rate-limit remaining, commits that will not count and why.

### Data model additions (schema v2, Phase 3)

```text
githubCommits:          sha (PK), repo, branch, onDefaultBranch, kind (question|analytics|readme|config),
                        message, committedAt (UTC), questionIds[], filesAdded[], filesModified[],
                        filesRemoved[], linkedToAccount (true|false|null)
contributionSnapshots:  id = "<login>:<year>" (PK), fetchedAt, totalContributions,
                        days[{date, count}], totalCommitContributions,
                        repoCommitContributions, restrictedContributionsCount
```

Both tables are included in backups from backup `formatVersion` 2.

## 6. Implementation status (2026-12-08)

| Part | Code | Verified how |
|---|---|---|
| Connect: optional host permission, fine-grained token or device flow (your own GitHub App's client ID), repository/branch/folder choice, push-permission check | `src/github/auth.ts`, `src/dashboard/pages/GitHubPage.tsx` | Unit tests for the device-flow states; the UI's permission step in E2E. Not run against github.com. |
| Sync engine: Git Data API commits, blob-SHA no-op detection, fast-forward retry, empty-repository bootstrap, moves, removals, backoff | `src/github/engine.ts`, `client.ts` | Unit tests against an in-memory fake of the GitHub REST API (`tests/unit/fake-github.ts`). A live test against github.com exists (`npm run test:live`, below) but has **not been run** from this project: it needs your token. |
| Commit messages, paths, rendered files | `commit-message.ts`, `paths.ts`, `render.ts` | Unit tests; blob SHA checked against `git hash-object`. |
| Analytics files, heatmap SVGs, portfolio README | `repo-analytics.ts` | Unit tests. |
| Contribution snapshot (GraphQL) | `contributions.ts` | Unit test with a recorded-shape response. Not run against github.com. |
| Contribution dashboard, commit log | `GitHubPage.tsx`, `OverviewPage.tsx` | E2E for page rendering; numbers come only from the commit log and snapshots. |

Retargeting: when the repository, branch or folder changes, every question is queued again for the new target and pending removals for the old one are dropped (`setSyncTarget`). Changing what is published (notes, statements) re-checks every synced question; only files that actually change are committed.

### Live test against github.com

```bash
KC_LIVE_REPO=owner/repo KC_LIVE_TOKEN=<fine-grained token> npm run test:live
```

Without `KC_LIVE_WRITE=1` it is a dry run: real reads of your repository, and the write requests the engine would send are built and checked but never sent. With `KC_LIVE_WRITE=1` it writes only to a temporary branch `konteycodey-live-test-<time>` inside a `konteycodey-live-test/` folder and deletes the branch afterwards; commits there never count as contributions. The token needs Contents read/write on that repository only.

