# 01 · Technical feasibility

Covers Phase 0 deliverables 1 (NextWave feasibility), 2 (platform comparison) and 9 (risks).

Evidence date: **2026-12-08**. Every claim below is marked as one of:

- **Verified**: checked from this build environment on that date.
- **Documented**: stated in official docs or used by well-known open-source tools, not re-checked here.
- **Unknown**: needs inspection of logged-in pages.

---

## 1. NextWave / CCBP (learning.ccbp.in)

### What I could verify without logging in

| Finding | Evidence | Status |
|---|---|---|
| The portal is a client-rendered React single-page app. Its HTML is a shell with `<div id="root">`; content loads after JS runs. | Public `index.html` | Verified |
| All course and question content sits behind a login. | Public shell has no content; app requires auth | Verified |
| The main bundle is code-split. Coding features load as lazy chunks. | Chunk map in `/static/js/index.*.js` | Verified |
| There are **several separate coding surfaces**, not one. Chunk names include `coding-practice`, `coding-practice-question-list`, `coding-question-submission-details`, `coding-exam`, `contest-assessment`, `ide-submissions`, `ipython-coding-submission-details`, `html-text-practice`, `code-diff-editor`, `dsa-home-page`. | Chunk map | Verified |
| Code evaluation runs on a separate host: `nw-compiler.ccbp.in` (config key `CODE_SYNCHRONOUS_EVALUATION_BASE_URL`). | Bundle config | Verified |
| Some coding happens on **other subdomains**: `ide.ccbp.in` (online IDE), `dsa-lab.ccbp.in` (DSA playground), `agentic-ide.ccbp.in`. | Bundle config | Verified |
| Main API host: `nkb-backend-ccbp-prod-apis.ccbp.in`. | `<link rel=preconnect>` + bundle | Verified |
| The HTML includes a `faceio-modal` element (face verification), which suggests proctored assessments exist. | Public `index.html` | Verified (purpose inferred) |
| Which code editor the coding pages use (Monaco, CodeMirror, Ace, other). | Not in the main bundle; it is in a lazy chunk | Unknown |
| Question page URL shape and where the question ID appears (path, query, or only in app state). | Needs a logged-in session | Unknown |
| How submission results are shown (inline panel, separate page, toast). | Needs a logged-in session | Unknown |
| Whether earlier attempts are listed anywhere. | Needs a logged-in session | Unknown |

I did not call any private NextWave API and did not try to get past the login.

### What this means for the integration

1. **SPA navigation.** Opening a new question will usually not reload the page. The content script must watch URL changes (History API and the `navigation` event) and re-run detection each time, not only on page load.
2. **One adapter per surface.** Practice questions, the IPython/notebook surface, HTML/CSS practice, contests and the separate IDE subdomains need their own detectors and extractors behind one `nextwave` adapter.
3. **Permissions grow in steps.** Phase 1 asks only for `learning.ccbp.in`. Adding `ide.ccbp.in`, `dsa-lab.ccbp.in` and the rest should happen only after we confirm that questions are solved there. Chrome shows a new permission prompt when an update adds hosts.
4. **Exams and proctored assessments.** konteyCodey must not run during `coding-exam` or `contest-assessment` flows by default. A browser extension reading an exam page could break exam rules or trigger proctoring flags. The safe default is to stay inactive on those routes and offer a capture **after** the exam, if the portal shows the submission then.
5. **Code capture options**, most to least preferred:
   1. Read the submission details view the portal renders after a submit (DOM). This is closest to the code the platform actually accepted.
   2. Read the editor's DOM. This is unreliable for Monaco and CodeMirror 6, which only render the visible lines.
   3. Watch the page's own network responses from a MAIN-world script. This works but is more invasive and breaks easily. Opt-in only, if 1 and 2 fail.
   4. Fall back to copy-paste in the capture form. This already works today.

   konteyCodey will **not** call NextWave's private APIs on its own with the user's session cookies. That risks the user's account and may breach the platform's terms.

### What I need from you to build the NextWave adapter (Phase 2)

I cannot log in to the portal from here. Any one of these is enough:

- **Saved HTML snapshots** (Chrome: *Save page as → Webpage, Single file*, or DevTools → right-click `<html>` → *Copy outerHTML*) of:
  1. a coding practice question before you submit,
  2. the same question after an **accepted** submission,
  3. after a **failed** submission,
  4. a submission-details / history page, if one exists,
  5. one HTML/CSS or SQL practice question,
  6. a question list page.

  Remove your name, email and photo first. I will turn them into test fixtures.
- **Example URLs** of those pages (IDs can be altered). With Phase 1 installed you can also click **Capture this question** on each page. The capture form shows the exact URL it saw.
- Which surfaces you actually use (practice, IPython, IDE subdomain, contests).

---

## 2. Platform comparison

| | NextWave | LeetCode | HackerRank | CodeChef | Codeforces |
|---|---|---|---|---|---|
| Priority | Critical | High | High | High | High |
| Login needed to see questions | Yes | No | No | No | No |
| Page type | React SPA, several surfaces | SPA | SPA | SPA (server HTML is generic) | Server-rendered |
| Question URL pattern | Unknown | `/problems/{slug}/` — **Verified** (slug confirmed via LeetCode's GraphQL `titleSlug`) | `/challenges/{slug}/…` — **Verified** | `/problems/{CODE}` and `/{CONTEST}/problems/{CODE}` — **Verified** | `/problemset/problem/{c}/{i}`, `/contest/{c}/problem/{i}` — **Documented**; ID scheme `contestId+index` **Verified** via official API |
| Question metadata source | DOM (unknown structure) | Public GraphQL `question(titleSlug)` returns `questionFrontendId`, `title`, `difficulty` — **Verified**; topic tags/content — **Documented** | DOM — Unknown | DOM — Unknown | Official API `problemset.problems` returns name, rating, tags — **Verified** |
| Difficulty format | Unknown | Easy/Medium/Hard | Easy/Medium/Hard (**Documented**) | Numeric difficulty rating (**Documented**) | Numeric rating, e.g. 800 — **Verified** |
| Submission outcome | Unknown | Submission result shown in page — **Documented** (used by LeetHub) | DOM — Unknown | DOM — Unknown | Official API `user.status` gives verdicts — **Documented** |
| Submitted code | Unknown (see options above) | Own submission page — **Documented** | DOM — Unknown | DOM — Unknown | Not in API; own submission page — **Documented** |
| Previous attempts | Unknown | Submissions list — **Documented** | Submissions tab — **Documented** | My submissions — **Documented** | `user.status` — **Documented** |
| Bot protection seen from here | None on the shell | Cloudflare challenge on pages (403) | None | None | Cloudflare challenge on pages (403); API open |
| Overall feasibility | **Medium until inspected** | **High** | **Medium** | **Medium** | **High** for metadata and verdicts, **Medium** for code |

Bot protection only affects automated fetching from servers. Content scripts run inside your own browser session, so it does not block the extension. It does mean adapter tests must use saved HTML fixtures, not live pages.

---

## 3. Risks and technical limitations

| # | Risk | Impact | Mitigation |
|---|---|---|---|
| R1 | NextWave DOM and routes are unknown and can change without notice | Capture breaks silently | Fixture-based tests; every extractor returns `null` instead of guessing; capture always ends in a review screen; a version check warns when expected elements disappear |
| R2 | Proctored exams / assessments | Exam rule violations, account flags | Inactive on exam and assessment routes by default; no network interception there |
| R3 | Virtualized code editors expose only visible lines | Truncated code | Prefer the submission-details view; mark code `extracted` only when complete; otherwise ask for paste |
| R4 | Uninstalling the extension deletes its IndexedDB | Data loss | Backup export/import ships in Phase 1; GitHub sync in Phase 3; Settings warns about this |
| R5 | Platform terms of service | Account risk | No private API calls with session cookies, no automated submissions, no CAPTCHA or anti-bot workarounds, read only what the page already shows you |
| R6 | Active-time tracking is an estimate | Misleading analytics | Label it as an estimate; pause on hidden tab and inactivity; let the user correct it |
| R7 | GitHub token theft (malicious page, compromised extension) | Repo write access | GitHub App limited to one repo + Contents permission; tokens kept out of `chrome.storage.local` (readable by content scripts); 8-hour access tokens |
| R8 | Classification mistakes (wrong subject/topic) | Wrong analytics | Suggestions only; provenance shown per field; manual override always wins |
| R9 | Path changes when a question is reclassified | Orphaned files in the repo | Old and new paths changed in one commit (Git Data API); question ID → path index in `.konteycodey/` |
| R10 | GitHub rate limits and outages | Sync delay | Local-first queue with backoff; reads `X-RateLimit-*` headers instead of assuming limits; batches many files per commit |
| R11 | Chrome extension review if published to the Web Store | Rejection for broad permissions | Host permissions limited to listed platforms; no remote code |
| R12 | Search speed past roughly 20k questions | Slow typing in search | Full scan is fine for personal libraries; add an index if needed |
