# konteyCodey

**Solve. Track. Learn. Prove.** A Chrome extension that records your coding practice across NextWave, LeetCode, HackerRank, CodeChef and Codeforces, keeps it in a local library you own, and mirrors it to your own GitHub repository as a permanent, commit-by-commit record.

> Status: Phases 0–7 built; see [docs/06-roadmap.md](docs/06-roadmap.md) for exactly what is verified and what is not. NextWave question pages are not recognised automatically yet (needs real page snapshots), and GitHub sync has been tested against a fake GitHub API, not yet against github.com.

![Overview](docs/screenshots/07-overview.png)

## Features

**Tracking**
- Active-time tracker on recognised question pages: counts only while the tab is visible, focused and you interacted in the last 2 minutes (configurable). Stops on exam/assessment pages. Start it by hand on any page of the five platforms (popup → Start timer).
- In-page pill with a live clock and **Save**; the toolbar popup shows the same timer, today's numbers and revisions due.
- **Save** reads the code from the page's editor (Monaco, CodeMirror 5 or Ace public API, read-only) and opens a pre-filled form. Nothing is ever typed, clicked or submitted for you.

**Library**
- Capture form with every PRD field; values are labelled by origin (*from platform*, *auto-filled*, *suggested*, *by you*). Empty stays unknown — difficulty, attempts and complexity are never guessed.
- Question details from public APIs (LeetCode, HackerRank, CodeChef) fill only empty fields.
- Imports: full Codeforces submission history (every verdict becomes an attempt), LeetCode's last 20 accepted.
- Append-only solutions (original never changes), attempts, per-question history, duplicate detection, search, filters, multi-select export.

**Dashboards**
- Overview, activity calendar with three separate sources (practice / konteyCodey commits / GitHub contributions), weekly report, recommendations.
- Breakdowns by platform, subject, topic, language and difficulty; daily/weekly/monthly activity; tracked sessions.
- Analytics: spaced-repetition queue (1, 3, 7, 14, 30, 60, 120 days), weak and strong topics, recurring mistakes — rule-based, with the evidence shown.
- Every chart has a table view and keyboard-readable tooltips.

**GitHub**
- Connect with a fine-grained token or your own GitHub App (device flow); GitHub access is an optional permission requested only then.
- One meaningful commit per learning-record change (`docs(leetcode): add Two Sum solution`), no empty or duplicate commits, analytics commits only when numbers change.
- Folders by platform / subject / topic / difficulty with `metadata.json`, solutions, attempts, notes and history; `Analytics/` JSON, heatmap SVGs and a portfolio README.
- Contribution dashboard: konteyCodey commits, streaks, files, questions documented, GitHub's own contribution calendar — and which commits will not count, and why.
- Offline-safe queue with backoff; tokens never leave the extension's storage.

**Data**: JSON backup/restore, CSV and Markdown export (whole library or selection), delete everything.

## Install (load unpacked)

Requirements: Node.js 22+, Chrome or another Chromium browser.

```bash
npm install
```

```bash
npm run build
```

Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and choose `.output/chrome-mv3`.

For development with auto-reload:

```bash
npm run dev
```

## Connect GitHub

1. Create the repository for your record on GitHub, for example `coding-journey` (private recommended). GitHub repository names are case-insensitive, so `konteyCodey` would clash with this source repository (`Konteycodey`); alternatively use this repository with a folder such as `practice`.
2. Create a [fine-grained token](https://github.com/settings/personal-access-tokens/new): *Only select repositories* → that repository; *Repository permissions* → **Contents: Read and write**.
3. Dashboard → **GitHub** → Allow GitHub access → paste the token → pick the repository → Connect and sync.

Commits count on your contribution graph only on the default branch of a non-fork repository; the GitHub page warns otherwise. Details: [docs/04-github.md](docs/04-github.md).

## Tests

```bash
npm test
```

```bash
npm run typecheck
```

End-to-end tests build the extension and drive it in Chromium (platform and GitHub hosts are blocked; stand-in pages are served locally). First run only: `npx playwright install chromium`.

```bash
npm run test:e2e
```

## Documentation

| Doc | Contents |
|---|---|
| [01-feasibility](docs/01-feasibility.md) | NextWave findings, platform comparison, risks |
| [02-architecture](docs/02-architecture.md) | System design, modules, folder structure, decisions |
| [03-data-model](docs/03-data-model.md) | Records, indexes, duplicate rules, analytics formulas, backup format |
| [04-github](docs/04-github.md) | Record repository layout, commit policy, sync engine, contribution tracking, implementation status |
| [05-security](docs/05-security.md) | GitHub auth, token storage, permissions, privacy |
| [06-roadmap](docs/06-roadmap.md) | Phase status, what is verified and how, inputs needed |

## Limitations

- **NextWave**: no automatic question detection or capture until real page snapshots are available (01-feasibility.md §1). Manual timer and manual capture work.
- **Submission results** are not read from platform pages (their structure is unverified); outcomes come from you, Codeforces' API or LeetCode's recent-accepted list.
- **LeetCode** exposes only the last 20 accepted submissions publicly; no code, failures or attempt counts.
- **GitHub** sync has not yet been run against github.com from this project; please run one sync and check the repository.
- Time is an estimate of active time, labelled as such.

## Privacy

No analytics, no servers. The extension can only see the five platform domains; GitHub access is added only when you connect. Requests to platforms and GitHub never carry your browser cookies. Your data stays in this browser until you connect GitHub, and then goes only to the repository you pick. Uninstalling the extension deletes its local data, so export a backup from **Settings** first.
