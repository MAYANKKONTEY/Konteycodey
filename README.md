# konteyCodey

[![Latest release](https://img.shields.io/github/v/release/MAYANKKONTEY/Konteycodey)](https://github.com/MAYANKKONTEY/Konteycodey/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/MAYANKKONTEY/Konteycodey/total)](https://github.com/MAYANKKONTEY/Konteycodey/releases)
[![License: MIT](https://img.shields.io/github/license/MAYANKKONTEY/Konteycodey)](LICENSE)

**Solve. Track. Learn. Prove.** A Chrome extension that records your coding practice across NextWave, LeetCode, HackerRank, CodeChef and Codeforces, keeps it in a local library you own, and mirrors it to your own GitHub repository as a permanent, commit-by-commit record.

> Status: Phases 0–7 built, Phase 8 prepared (privacy policy, store listing, zip); see [docs/06-roadmap.md](docs/06-roadmap.md) for exactly what is verified and what is not. Not yet done: automatic NextWave question detection (needs real page samples: [you can help](docs/page-samples.md)), a sync against github.com itself (tested against a fake GitHub API; `npm run test:live` needs a token), and the Chrome Web Store submission.
>
> Free and open source under the [MIT license](LICENSE). Contributions welcome: [CONTRIBUTING.md](CONTRIBUTING.md).

![Overview](docs/screenshots/07-overview.png)

## Install (2 minutes, no coding)

1. Open **[Releases → latest](https://github.com/MAYANKKONTEY/Konteycodey/releases/latest)** and download `konteycodey-<version>-chrome.zip` (under *Assets*).
2. Unzip it into a folder you will keep, for example `Documents/konteyCodey`. Chrome runs the extension from this folder, so do not delete it.
3. In Chrome, Edge or Brave open `chrome://extensions` and turn on **Developer mode** (top right).
4. Click **Load unpacked** and choose the unzipped folder (the one that contains `manifest.json`).
5. Click the puzzle-piece icon in the toolbar and pin **konteyCodey**.

The dashboard opens on its own. Your library stays in your browser; nothing is sent anywhere until you connect GitHub.

**Updating:** export a backup first (Dashboard → Settings → Export backup). Unzip the new version **into the same folder**, replacing the files, then press the reload icon on konteyCodey in `chrome://extensions`. Your library is kept, because Chrome ties it to that folder.

No release yet, or want the newest code? See [Build from source](#build-from-source-developers).

## Quick start

**On NextWave (learning.ccbp.in)**

1. Open a coding question.
2. Click konteyCodey in the toolbar → **Start timer**. NextWave questions are not recognised automatically yet, so the timer starts when you press it.
3. Solve the question on NextWave as usual.
4. Click konteyCodey → **Save this question**. The form opens with the page's link and title. Paste your code if it was not read from the editor, choose the result, write what you learned, and **Save question**.

**Help make NextWave automatic**: the popup on NextWave has **Help add NextWave support: save a page sample**. It saves a cleaned copy of the page (no scripts, images, typed text, e-mails, phone numbers or tokens; your name hidden if you list it) to your computer. Nothing is sent anywhere. Save one before submitting, one after a passed and one after a failed submission, check them, and share them privately as described in [docs/page-samples.md](docs/page-samples.md).

**On LeetCode, HackerRank, CodeChef and Codeforces** question pages are recognised: the timer starts by itself and a small *Question detected* card offers **Save**. On Codeforces and LeetCode, add your handle on the dashboard's **Import** page to have results detected.

**Anywhere else**: Dashboard → **New question** to add one by hand.

Then, when you are ready: [connect GitHub](#connect-github) to keep a permanent public or private record, and export a backup from **Settings** now and then.

## Features

**Tracking**
- Active-time tracker on recognised question pages: counts only while the tab is visible, focused and you interacted in the last 2 minutes (configurable). Stops on exam/assessment pages. Start it by hand on any page of the five platforms (popup → Start timer).
- In-page **Question detected** card with a live clock: platform, subject, difficulty, language, result and capture status, with **Review**, **Save** and **Dismiss**. The toolbar popup shows the question, result, today's coding time and revisions due.
- **Save** reads the code from the page's editor (Monaco, CodeMirror 5 or Ace public API, read-only) and opens a pre-filled form. Nothing is ever typed, clicked or submitted for you.
- **Page samples**: a cleaned copy of a supported page, saved by you, so support for a site can be built from its real structure instead of guesses ([how](docs/page-samples.md)). Refused on exam and assessment pages.
- **Submission results** from public data while you are on a question page: Codeforces (every verdict) and LeetCode (accepted only), with your handle set. **Capture modes**: *manual* (nothing is saved until you click) or *automatic* (saved after a verified Accepted result).

**Library**
- Capture form with every PRD field; values are labelled by origin (*from platform*, *auto-filled*, *suggested*, *by you*). Empty stays unknown — difficulty, attempts and complexity are never guessed.
- Question details from public APIs (LeetCode, HackerRank, CodeChef) fill only empty fields.
- Imports: full Codeforces submission history (every verdict becomes an attempt), LeetCode's last 20 accepted.
- Append-only solutions (original never changes), attempts, per-question history, duplicate detection, search, filters (including a saved / solved / updated date range), multi-select export.
- Learning notes with the PRD prompts (*What was the problem? What did I get wrong? Why did my first approach fail? What is the correct approach? What did I learn? Can I solve this again without help?*), related concepts, and links between the parts of one assignment. Notes render as safe Markdown.
- Time to first solve, derived only from recorded evidence (otherwise shown as unknown).

**Dashboards**
- Overview, activity calendar with three separate sources (practice / konteyCodey commits / GitHub contributions), weekly report, recommendations.
- Breakdowns by platform, subject, topic, language and difficulty, each with a drill-down page (monthly progress, outcomes, most/least practised topics, language comparison); daily/weekly/monthly activity; tracked sessions; heatmap by questions practised, solved, attempts or active minutes.
- Analytics: spaced-repetition queue (1, 3, 7, 14, 30, 60, 120 days by default, configurable), weak and strong topics, recurring mistakes — rule-based, with the evidence shown.
- Every chart has a table view and keyboard-readable tooltips.

**GitHub**
- Connect with **Sign in with GitHub** (in builds that include the project's GitHub App), a fine-grained token or your own GitHub App (device flow); GitHub access is an optional permission requested only then.
- One meaningful commit per learning-record change (`docs(leetcode): add Two Sum solution`), no empty or duplicate commits, analytics commits only when numbers change.
- Folders by platform / subject / topic / difficulty with `metadata.json`, solutions, attempts, notes and history; `Analytics/` JSON, heatmap SVGs and a portfolio README.
- Contribution dashboard: konteyCodey commits, streaks, files, questions documented, GitHub's own contribution calendar — and which commits will not count, and why.
- Offline-safe queue with backoff; tokens never leave the extension's storage.

**Optional AI assistant** (off by default, your own Anthropic API key): explain or review a solution, suggest an optimized version, write a weekly review from aggregate numbers. You see exactly what will be sent before anything is sent; answers are labelled AI-generated with the model that wrote them, kept apart from your notes and never synced. Details: [docs/05-security.md](docs/05-security.md).

**Data**: JSON backup/restore, CSV and Markdown export (whole library or selection), delete everything.

## Build from source (developers)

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

**If your copy shows *Sign in with GitHub*** (Dashboard → GitHub → Allow GitHub access): create a repository for your record (for example `coding-journey`, private recommended), install konteyCodey's GitHub App on that repository only (the link is on the page), click **Get sign-in code**, enter the code on github.com, and pick the repository. No token to create or paste.

**Otherwise, with a token:**

1. Create a repository for your record on GitHub, for example `coding-journey` (private recommended), or use an existing one with a folder such as `practice`. If you forked this project, give the record repository a different name: GitHub names are case-insensitive, so `konteyCodey` and `Konteycodey` clash.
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

Live test against github.com (dry run unless `KC_LIVE_WRITE=1`; writes only to a temporary branch that is deleted afterwards):

```bash
KC_LIVE_REPO=owner/repo KC_LIVE_TOKEN=<fine-grained token> npm run test:live
```

## Release

```bash
npm run zip
```

Produces `.output/konteycodey-<version>-chrome.zip`. You do not need to do this by hand for GitHub: on every merge to `main`, the **Release** workflow checks and builds the extension and, if `package.json` has a version with no release yet, publishes release `v<version>` with the zip attached. To ship an update, raise `version` in `package.json` and merge. The same zip is what you upload to the Chrome Web Store. Listing text, permission justifications and data disclosures: [docs/store-listing.md](docs/store-listing.md). Privacy policy: [docs/PRIVACY.md](docs/PRIVACY.md).

## Documentation

| Doc | Contents |
|---|---|
| [01-feasibility](docs/01-feasibility.md) | NextWave findings, platform comparison, risks |
| [02-architecture](docs/02-architecture.md) | System design, modules, folder structure, decisions |
| [03-data-model](docs/03-data-model.md) | Records, indexes, duplicate rules, analytics formulas, backup format |
| [04-github](docs/04-github.md) | Record repository layout, commit policy, sync engine, contribution tracking, implementation status |
| [05-security](docs/05-security.md) | GitHub auth, token storage, permissions, privacy |
| [06-roadmap](docs/06-roadmap.md) | Phase status, what is verified and how, inputs needed |
| [PRIVACY](docs/PRIVACY.md) | Privacy policy |
| [store-listing](docs/store-listing.md) | Chrome Web Store text, permission justifications, data disclosures |
| [page-samples](docs/page-samples.md) | Save and share cleaned page samples so platform support can be built |
| [maintainer](docs/maintainer.md) | One-click GitHub sign-in setup, releases, counting users without tracking, scaling |
| [CONTRIBUTING](CONTRIBUTING.md) | Project rules, development setup, adding a platform |
| [SECURITY](SECURITY.md) | Reporting a vulnerability privately |

## Limitations

- **NextWave**: no automatic question detection or capture until real page samples are available (01-feasibility.md §1; [save and share samples](docs/page-samples.md)). Manual timer and manual capture work.
- **Submission results** are never read from platform pages (their structure is unverified); outcomes come from you, Codeforces' public API (every verdict) or LeetCode's public recent-accepted list (accepted only). HackerRank, CodeChef and NextWave results come from you.
- **LeetCode** exposes only the last 20 accepted submissions publicly; no code, failures or attempt counts.
- **GitHub** sync has not yet been run against github.com from this project; run `npm run test:live` or one sync from the dashboard and check the repository.
- **AI assistant**: tested with a stubbed API; no real answer from Claude has been checked from this project (needs your key). Answers can be wrong; they are always labelled.
- Time is an estimate of active time, labelled as such.

## Open source

konteyCodey is free software under the [MIT license](LICENSE): use it, copy it, change it and share it, keeping the copyright notice. Every release zip carries `LICENSE.txt` and `THIRD_PARTY_NOTICES.txt` (the licenses of the libraries inside it).

- **Report a bug or ask for a feature**: [Issues](https://github.com/MAYANKKONTEY/Konteycodey/issues/new/choose).
- **Help with a platform**: [save page samples](docs/page-samples.md) and share them privately; never attach them to a public issue.
- **Contribute code**: read [CONTRIBUTING.md](CONTRIBUTING.md). The rules that keep the record trustworthy (no guessed selectors, no made-up numbers, no tracking) apply to every change.
- **Security problem**: report it privately, as [SECURITY.md](SECURITY.md) explains.
- **Forking**: change `PROJECT_URL` in `src/core/project.ts` so the in-app guide links point to your copy, and register your own GitHub App if you want one-click sign-in ([maintainer guide](docs/maintainer.md)).

## Privacy

No analytics, no servers. The extension can only see the five platform domains; GitHub access is added only when you connect. Requests to platforms and GitHub never carry your browser cookies. The optional AI assistant sends a request to api.anthropic.com only when you press Send, with what the preview showed. Full policy: [docs/PRIVACY.md](docs/PRIVACY.md). Your data stays in this browser until you connect GitHub, and then goes only to the repository you pick. Uninstalling the extension deletes its local data, so export a backup from **Settings** first.
