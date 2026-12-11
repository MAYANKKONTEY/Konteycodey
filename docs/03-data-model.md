# 03 · Data model

Phase 0 deliverable 4. The code is the source of truth: `src/core/model.ts` (zod schemas) and `src/db/database.ts` (IndexedDB indexes).

## Rules that apply to every record

- **IDs**: random UUIDs (`crypto.randomUUID()`), stable forever. Platform IDs are stored separately.
- **Timestamps**: ISO-8601 in UTC (`2026-12-08T06:45:00.000Z`). Displayed in your local timezone.
- **Unknown stays `null`**: no default difficulty, no assumed attempts, no invented complexity.
- **Schema version**: every question carries `schemaVersion`; the database has numbered Dexie versions with upgrade functions; backups carry `formatVersion`.

## Entities

```mermaid
erDiagram
  QUESTION ||--o{ SOLUTION : has
  QUESTION ||--o{ ATTEMPT : has
  QUESTION ||--o{ ACTIVITY_SESSION : has
  QUESTION ||--o{ SYNC_JOB : queues
  QUESTION {
    string id PK
    string dedupeKey UK
    string platformId
    string platformQuestionId
    string title
    string subject
    string_array topics
    string difficulty
    string status
    string_array languages
  }
  SOLUTION {
    string id PK
    string questionId FK
    string language
    string code
    string origin
  }
  ATTEMPT {
    string id PK
    string questionId FK
    int attemptNumber
    string status
  }
  ACTIVITY_SESSION {
    string id PK
    string questionId FK
    int activeSeconds
    int elapsedSeconds
  }
  SYNC_JOB {
    string id PK
    string questionId FK
    string state
  }
```

| PRD entity | Where it lives |
|---|---|
| Question, Solution, Attempt, ActivitySession, SyncJob | IndexedDB tables |
| UserSettings, GitHubConnection | `settings` key-value table (GitHub tokens: see 05-security.md) |
| Platform | `src/platforms/registry.ts` (code); `other` + free-text `platformLabel` for anything else |
| Subject, Topic, Language, CompanyTag | Built-in vocabularies in `src/core/taxonomy.ts`; records store plain strings, so custom values need no schema change |

### Question (table `questions`)

| Field | Type | Notes |
|---|---|---|
| `id` | string | UUID |
| `schemaVersion` | 1 | |
| `dedupeKey` | string | **unique index**, see below |
| `platformId` | `nextwave · leetcode · hackerrank · codechef · codeforces · other` | |
| `platformLabel` | string \| null | name of an `other` platform |
| `platformQuestionId` | string \| null | e.g. `two-sum`, `1915A`, `START01` |
| `url`, `canonicalUrl` | string \| null | canonical URL strips tabs, query and hash where the platform allows |
| `title`, `description` | string / string \| null | description is plain text (rendered as text, never as HTML) |
| `subject`, `topics[]`, `subtopic`, `questionType` | | `topics[0]` is the primary topic (used for the GitHub path) |
| `companyTags[]` | string[] | only from the platform or you |
| `platformDifficulty` | string \| null | exactly as the platform shows it |
| `difficulty` | `easy · medium · hard · unknown · custom` | numeric ratings are **not** mapped automatically |
| `status` | `accepted · partially_accepted · wrong_answer · time_limit_exceeded · memory_limit_exceeded · runtime_error · compilation_error · attempted · unknown` | |
| `languages[]` | string[] | denormalized from solutions, for filters |
| `attemptCount` | int \| null | |
| `activeSeconds` | int \| null | tracker estimate or manual entry |
| `timeComplexity`, `spaceComplexity` | string \| null | |
| `notes` | `{ problem, initialApproach, mistakes, whyFailed, approach, explanation, learned, general, canSolveAgain }` | Markdown text answering the PRD §5.3 prompts (*What was the problem?* … *What did I learn?*); `canSolveAgain` is `yes · with_hints · not_yet · null`. Synced to your repo (see 04-github.md §1) |
| `concepts` | string[] | *Which concepts did I use?* — free text, never inferred |
| `assignment` | `{ title, part } \| null` | Links the parts of one assignment (for example a NextWave assignment with several questions). Questions with the same platform and normalized title are shown together |
| `revisionStatus` | `none · needs_revision · learning · understood · mastered` | |
| `provenance` | `{ [field]: extracted · derived · suggested · manual · ai }` | per tracked field (`ai` is used only for code the AI assistant suggested and you chose to save) |
| `attemptedAt`, `solvedAt`, `createdAt`, `updatedAt` | UTC ISO \| null | `solvedAt` only when `status = accepted` |
| `sync` | `{ state, remotePath, lastSyncedAt, lastError }` | `local_only · pending · synced · error` |

Indexes: `id, &dedupeKey, platformId, subject, difficulty, status, createdAt, updatedAt, solvedAt, *topics, *languages, sync.state`.

### Solution (table `solutions`) — append-only

`id, questionId, language, code, origin (submitted · revision · optimized · ai_generated), author (user · ai), provenance, submittedAt, createdAt`. Code is stored byte-for-byte, including trailing whitespace. Nothing updates a solution after it is written. AI-suggested code is stored only when you press *Save code as AI-generated solution*, always with `origin: ai_generated`, `author: ai`, `provenance: ai`, and it does not add to the languages you solved in.

### Attempt (table `attempts`)

`id, questionId, attemptNumber, status, language, code, activeSeconds, provenance, externalId, platformVerdict, submittedAt, createdAt`. Only created from evidence: a platform import (with the platform's own submission ID in `externalId`, so re-importing adds nothing) or your own entry. `platformVerdict` keeps the platform's text verbatim. `attemptCount` on the question can be known while individual attempts are not.

### ActivitySession (table `activitySessions`)

`id, pageKey, questionId, platformId, url, title, startedAt, lastSeenAt, endedAt, activeSeconds, elapsedSeconds, trigger (auto · manual)`. Keyed by `pageKey`, the same identity as a question's `dedupeKey`, so time spent before you save a question attaches to it when you do. Active time counts only while the tab is visible, focused and used within the inactivity limit (default 2 minutes).

### QuestionEvent (table `events`)

`id, questionId, at, kind, from, to, via`. The append-only history timeline (`created`, `imported`, `status_changed`, `revision_status_changed`, `solution_added`, `notes_updated`, `details_updated`, `attempt_recorded`, `reviewed`), synced as `history.json`. `via: import` marks changes caused by a platform import, so they are not counted as practice on that day.

### Review (table `reviews`)

`id, questionId, reviewedAt, outcome (again · hard · good · easy)`. Spaced-repetition reviews; the next due date is computed from them, not stored.

### CaptureDraft (table `drafts`)

`id, createdAt, url, title, code, language, editor`. What the popup read from a page, waiting for you in the capture form. Nothing becomes a question until you save; the draft is deleted on save.

### GitHub tables

- `githubCommits`: konteyCodey's own commit log (source B in 04-github.md §5), keyed by `sha`.
- `contributionSnapshots`: the GitHub contribution calendar per login and year (source A).
- `remoteDeletions`: question folders you asked to remove from GitHub, waiting for the next sync.
- `syncJobs`: `id, questionId, state (queued · running · failed · done), tries, nextRunAt, lastError, createdAt`.
- `secrets`: the GitHub token and, if you add them, your AI API keys (one per provider, ids `anthropic.apiKey` and `ai.<provider>.apiKey`). Stored only here. Never exported, never synced; removed on disconnect / *Remove key* / delete-all.

### AiResult (table `aiResults`)

`id, questionId (null for the weekly review), solutionId, task (explain · review · optimize · weekly), provider (groq · gemini · openrouter · ollama · lmstudio · custom · anthropic; answers saved before 0.4.0 have none and are read as anthropic), requestedModel, model (the model that wrote it), fellBack, effort (Claude only, else null), text (Markdown), truncated, inputTokens, outputTokens, createdAt`. Answers from the optional AI assistant. Kept apart from your notes and solutions, always shown under an *AI-generated* label, included in backups, deleted with their question, never synced to GitHub.

### Versions

- Database version 2 added `events`, `reviews`, `drafts`, the GitHub tables, and the `pageKey`/`externalId` indexes. The upgrade gives each existing question a `created` event.
- Version 3 added the full set of note prompts, `concepts` and `assignment`. The upgrade fills them empty; nothing is guessed.
- Version 4 added `aiResults`. No data changes.

## Duplicate detection

`dedupeKey` uses the strongest evidence available (`src/core/identity.ts`):

1. `platform|id|<platformQuestionId>` — LeetCode slug, Codeforces `contestId+index`, HackerRank slug, CodeChef code.
2. `url|<canonical URL>` — when there is no platform ID (NextWave until its URLs are verified).
3. `platform|title|<normalized title>` — content fallback. Normalization: Unicode NFKC, lower-case, punctuation removed, spaces collapsed. Letters, combining marks (so Hindi vowel signs survive) and digits are kept.

Examples: `leetcode.com/problems/two-sum/description/` and `leetcode.com/problems/two-sum/submissions/123/` are the same question; Codeforces `/contest/1915/problem/A` and `/problemset/problem/1915/a` are the same; "Two Sum" and "Two Sum II" are different.

## Formulas (fixed so analytics are reproducible)

- **Unique questions** = rows in `questions`.
- **Solved questions** = questions with `status = accepted`.
- **Success rate** = solved ÷ questions whose status is not `unknown` × 100. Shown as "—" when the denominator is 0.
- **Average active time** = Σ `activeSeconds` ÷ questions with non-null `activeSeconds`.
- **Streak** = consecutive local calendar days with ≥ 1 qualifying activity (a save, a solve or a tracked session), in your configured timezone.
- Submissions are never counted as solutions; failed GitHub syncs never affect learning stats.

## Backup format

```json
{
  "format": "konteycodey-backup",
  "formatVersion": 2,
  "schemaVersion": 1,
  "exportedAt": "2026-12-08T06:45:00.000Z",
  "data": {
    "questions": [], "solutions": [], "attempts": [], "activitySessions": [],
    "events": [], "reviews": [], "githubCommits": [], "contributionSnapshots": [],
    "aiResults": []
  }
}
```

Secrets (GitHub token, AI API keys), drafts, sync jobs and settings are never in a backup. Version 1 files still import, and version 2 files written before `aiResults` existed import unchanged (the list defaults to empty).

Import validates the whole file first and only adds records. It never overwrites a local question; matches by ID or dedupe key are skipped and reported.
