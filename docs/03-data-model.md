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
| `notes` | `{ approach, mistakes, learned, general }` | Markdown text; synced to your repo (see 04-github.md §1) |
| `revisionStatus` | `none · needs_revision · learning · understood · mastered` | |
| `provenance` | `{ [field]: extracted · derived · suggested · manual }` | per tracked field |
| `attemptedAt`, `solvedAt`, `createdAt`, `updatedAt` | UTC ISO \| null | `solvedAt` only when `status = accepted` |
| `sync` | `{ state, remotePath, lastSyncedAt, lastError }` | `local_only · pending · synced · error` |

Indexes: `id, &dedupeKey, platformId, subject, difficulty, status, createdAt, updatedAt, solvedAt, *topics, *languages, sync.state`.

### Solution (table `solutions`) — append-only

`id, questionId, language, code, origin (submitted · revision · optimized · ai_generated), author (user · ai), provenance, submittedAt, createdAt`. Code is stored byte-for-byte, including trailing whitespace. Nothing updates a solution after it is written.

### Attempt (table `attempts`) — Phase 2

`id, questionId, attemptNumber, status, language, code, activeSeconds, provenance, submittedAt, createdAt`. Only created from evidence the platform shows. `attemptCount` on the question can be known while individual attempts are not.

### ActivitySession (table `activitySessions`) — Phase 2

`id, questionId, platformId, startedAt, endedAt, activeSeconds, elapsedSeconds`. Active time excludes hidden tabs and inactivity (default 2 minutes).

### Phase 3 additions

`githubCommits` (konteyCodey's commit log) and `contributionSnapshots` (GitHub contribution calendar), defined in 04-github.md §5.

### SyncJob (table `syncJobs`) — Phase 3

`id, questionId, state (queued · running · failed · done), tries, nextRunAt, lastError, createdAt`.

## Duplicate detection

`dedupeKey` uses the strongest evidence available (`src/core/identity.ts`):

1. `platform|id|<platformQuestionId>` — LeetCode slug, Codeforces `contestId+index`, HackerRank slug, CodeChef code.
2. `url|<canonical URL>` — when there is no platform ID (NextWave until its URLs are verified).
3. `platform|title|<normalized title>` — content fallback. Normalization: Unicode NFKC, lower-case, punctuation removed, spaces collapsed. Letters, combining marks (so Hindi vowel signs survive) and digits are kept.

Examples: `leetcode.com/problems/two-sum/description/` and `leetcode.com/problems/two-sum/submissions/123/` are the same question; Codeforces `/contest/1915/problem/A` and `/problemset/problem/1915/a` are the same; "Two Sum" and "Two Sum II" are different.

## Formulas (Phase 4, fixed now so analytics are reproducible)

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
  "formatVersion": 1,
  "schemaVersion": 1,
  "exportedAt": "2026-12-08T06:45:00.000Z",
  "data": { "questions": [], "solutions": [], "attempts": [], "activitySessions": [] }
}
```

Import validates the whole file first and only adds records. It never overwrites a local question; matches by ID or dedupe key are skipped and reported.
