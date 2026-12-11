<div align="center">

<img src="./src/assets/logo.png" alt="konteyCodey logo" width="96" />

<h1>konteyCodey</h1>

<p><b>Solve. Track. Learn. Prove.</b><br/>
A Chrome extension that records your coding practice on NextWave, LeetCode, HackerRank, CodeChef and Codeforces,<br/>keeps it in a local library you own, and mirrors it to your own GitHub repo, one commit per thing you learned.</p>

[![Latest release](https://img.shields.io/github/v/release/MAYANKKONTEY/Konteycodey)](https://github.com/MAYANKKONTEY/Konteycodey/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/MAYANKKONTEY/Konteycodey/total)](https://github.com/MAYANKKONTEY/Konteycodey/releases)
![License](https://img.shields.io/github/license/MAYANKKONTEY/Konteycodey)
![Last commit](https://img.shields.io/github/last-commit/MAYANKKONTEY/Konteycodey)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React_19-20232A?logo=react&logoColor=61DAFB)
![Manifest V3](https://img.shields.io/badge/Chrome-Manifest_V3-4285F4?logo=googlechrome&logoColor=white)
![Stars](https://img.shields.io/github/stars/MAYANKKONTEY/Konteycodey?style=social)

<p>
<a href="#-install-2-minutes-no-coding">Install</a> ·
<a href="#-quick-start">Quick start</a> ·
<a href="#-features">Features</a> ·
<a href="#-how-it-works">How it works</a> ·
<a href="#-build-from-source">Build</a> ·
<a href="#-contributing">Contribute</a>
</p>

<img src="./docs/screenshots/07-overview.png" alt="konteyCodey dashboard overview" width="100%" />

</div>

---

## 💡 Why

You solve hundreds of problems across five sites, and none of it adds up to one record. konteyCodey turns each solve into a structured entry (code, attempts, time, what you learned), tells you what to revise and when, and publishes it to GitHub as proof of work. No servers, no account, no analytics: your data stays in your browser until **you** connect GitHub.

## 📦 Install (2 minutes, no coding)

1. Open **[Releases → latest](https://github.com/MAYANKKONTEY/Konteycodey/releases/latest)** and download `konteycodey-<version>-chrome.zip` under *Assets*.
2. Unzip it into a folder you will keep (e.g. `Documents/konteyCodey`). Chrome runs the extension from there.
3. In Chrome, Edge or Brave, open `chrome://extensions` and switch on **Developer mode**.
4. Click **Load unpacked** and pick the unzipped folder (the one with `manifest.json`).
5. Pin **konteyCodey** from the puzzle-piece menu. The dashboard opens by itself.

<details>
<summary><b>Updating to a new version</b></summary>

Export a backup first (Dashboard → Settings → Export backup). Unzip the new version **into the same folder**, replacing the files, then press reload on konteyCodey in `chrome://extensions`. Your library is kept, because Chrome ties it to that folder.
</details>

No release yet, or want the newest code? → [Build from source](#-build-from-source).

## 🚀 Quick start

| Where | What happens |
|---|---|
| **LeetCode · HackerRank · CodeChef · Codeforces** | Question pages are recognised. The timer starts on its own and a *Question detected* card offers **Save**. Add your handle on **Import** to get Codeforces/LeetCode results. |
| **NextWave** (learning.ccbp.in) | Popup → **Start timer**, solve as usual, then popup → **Save this question**. The form opens with the link and title filled in. |
| **Anywhere else** | Dashboard → **New question** to add one by hand. |

**Help make NextWave automatic:** on NextWave, the popup has **Help add NextWave support: save a page sample**. It saves a cleaned copy of the page to your computer: no scripts, images, typed text, e-mails, phone numbers or tokens, and your name hidden if you list it. Nothing is sent anywhere. Save one before submitting, one after a passed and one after a failed submission, check them, and share them privately ([how](./docs/page-samples.md)).

On install, a one-minute **setup** walks through tracking, your handles, a daily goal and GitHub; every step is optional. Then [connect GitHub](#-connect-github) for a permanent record, and export a backup from **Settings** now and then.

<table>
<tr>
<td width="50%"><img src="./docs/screenshots/10-page-card.png" alt="Question detected card on a problem page" /><br/><sub><b>Question detected</b> card with live timer</sub></td>
<td width="50%"><img src="./docs/screenshots/02-capture-form.png" alt="Capture form" /><br/><sub><b>Capture form</b>, every field labelled by where it came from</sub></td>
</tr>
<tr>
<td><img src="./docs/screenshots/08-activity.png" alt="Activity calendar" /><br/><sub><b>Activity</b>: practice, commits and GitHub contributions</sub></td>
<td><img src="./docs/screenshots/09-github-connect.png" alt="GitHub connect page" /><br/><sub><b>GitHub sync</b> to a repo you pick</sub></td>
</tr>
</table>

## ✨ Features

- **Smart timer**: counts only while the tab is visible, focused and you were active in the last 2 minutes. Pauses on exam/assessment pages.
- **One-click capture**: reads your code from the page's editor (Monaco, CodeMirror 5, Ace), read-only. Nothing is ever typed, clicked or submitted for you.
- **Honest data**: difficulty, attempts and complexity are never guessed. Unknown stays unknown.
- **Imports**: full Codeforces history (every verdict) and LeetCode's last 20 accepted.
- **Learning notes**: guided prompts (*what did I get wrong? why did my first approach fail?*), safe Markdown, append-only solution history.
- **Spaced repetition**: revision queue at 1, 3, 7, 14, 30, 60, 120 days (configurable), plus weak/strong topics and recurring mistakes, with the evidence shown.
- **Daily goal and streaks**: questions and/or active minutes a day, progress in the popup, the last 7 days on the Overview, and an optional once-a-day reminder when revisions are due (asks for the notifications permission only if you turn it on).
- **Platform stats**: what LeetCode (solved by difficulty, ranking, contest rating) and Codeforces (rating, rank, full rating history) report about your public profile, labelled with source and fetch time and kept apart from your own records.
- **First-run setup and checklist**: a short setup on install and a *Getting started* list worked out from real state (pinned, first question, handle, goal, GitHub, backup).
- **Light**: the script on question pages is 58 kB; dashboard pages load when opened. `npm run size` reports it and CI enforces budgets.
- **Dashboards**: overview, heatmaps, weekly report, drill-downs by platform, subject, topic, language and difficulty. Every chart has a table view.
- **GitHub mirror**: one meaningful commit per change (`docs(leetcode): add Two Sum solution`), organised folders, analytics JSON, heatmap SVGs and a portfolio README. Offline-safe queue with backoff.
- **Page samples**: save a cleaned copy of a supported page so support for a site is built from its real structure, never from guesses ([how](./docs/page-samples.md)). Refused on exam and assessment pages.
- **Review without AI**: every question gets a checklist built only from what you recorded (result, failed attempts, code, complexity, your explanation, revision date, time against your own average). Nothing is sent anywhere.
- **Optional AI assistant** (off by default): explain, review or optimise a solution with a free provider (Groq, Google Gemini or OpenRouter's free models, using your own free key), a free model on your own computer (Ollama, LM Studio), any other OpenAI-compatible API, or Claude with your Anthropic key. You preview exactly what is sent; answers name the provider and model, are labelled AI-generated and are never synced.
- **Desert-sunset look**: warm light and dark themes, hand-drawn titles and pixel-style numbers (fonts bundled, nothing loaded from the web).
- **Your data, portable**: JSON backup/restore, CSV and Markdown export, delete everything.

<details>
<summary><b>More screenshots</b></summary>

| | |
|---|---|
| ![All questions](./docs/screenshots/04-all-questions.png) | ![Question detail](./docs/screenshots/03-question-detail.png) |
| ![Platform breakdown](./docs/screenshots/11-platform-detail.png) | ![Toolbar popup](./docs/screenshots/06-popup.png) |
| ![AI answer](./docs/screenshots/13-ai-answer.png) | ![Settings](./docs/screenshots/05-settings.png) |
| ![Daily goal](./docs/screenshots/15-daily-goal.png) | ![Platform stats](./docs/screenshots/19-platform-stats.png) |
| ![First-run setup](./docs/screenshots/17-welcome.png) | ![Popup with daily goal](./docs/screenshots/16-popup-goal.png) |
| ![Review without AI](./docs/screenshots/21-review-without-ai.png) | ![Answer from a free AI provider](./docs/screenshots/20-free-ai-answer.png) |
</details>

## 🧠 How it works

```mermaid
flowchart LR
    A[Problem page<br/>5 platforms] -->|content script:<br/>timer + editor read| B[Background<br/>service worker]
    P[Public APIs<br/>LC · CF · HR · CC] -->|metadata & verdicts| B
    B --> D[(IndexedDB library<br/>Dexie)]
    D --> UI[Dashboard & popup<br/>React]
    D -->|sync queue| G[Your GitHub repo]
    UI -.->|opt-in, previewed| AI[AI provider you choose<br/>free cloud · your computer · Claude]
```

Content scripts detect the question and track active time. The background worker saves records to a local IndexedDB library and enriches them from public platform APIs. The dashboard reads that library. When GitHub is connected, a queue turns each change into one commit in a repo you choose. Deep dive: [docs/02-architecture.md](./docs/02-architecture.md).

## 🔗 Connect GitHub

**If your copy shows *Sign in with GitHub*** (Dashboard → GitHub → Allow GitHub access): create a repo for your record (e.g. `coding-journey`, private recommended), install konteyCodey's GitHub App on that repo only (the link is on the page), click **Get sign-in code**, enter it on github.com, and pick the repo. No token to create or paste.

**Otherwise, with a token:**

1. Create a repo for your record, e.g. `coding-journey` (private recommended). If you forked this project, use a different name: GitHub names are case-insensitive, so `konteyCodey` and `Konteycodey` clash.
2. Create a [fine-grained token](https://github.com/settings/personal-access-tokens/new): *Only select repositories* → that repo; **Contents: Read and write**.
3. Dashboard → **GitHub** → Allow GitHub access → paste the token → pick the repo → **Connect and sync**.

Commits count on your contribution graph only on the default branch of a non-fork repo. The GitHub page warns you otherwise. Details: [docs/04-github.md](./docs/04-github.md).

## 🛠 Build from source

Requires **Node.js 22+** and a Chromium browser.

```bash
git clone https://github.com/MAYANKKONTEY/Konteycodey.git
cd Konteycodey
npm install
npm run build
```

Load `.output/chrome-mv3` with **Load unpacked**. For auto-reload while developing:

```bash
npm run dev
```

<details>
<summary><b>Tests & release</b></summary>

```bash
npm test             # unit tests (Vitest)
npm run typecheck    # TypeScript
npm run test:e2e     # builds and drives the extension in Chromium (first run: npx playwright install chromium)
npm run size         # builds and reports the JavaScript each part loads, against its budget
```

Live test against github.com (dry run unless `KC_LIVE_WRITE=1`; writes only to a temporary branch that is deleted afterwards):

```bash
KC_LIVE_REPO=owner/repo KC_LIVE_TOKEN=<fine-grained token> npm run test:live
```

`npm run zip` produces `.output/konteycodey-<version>-chrome.zip`. On every merge to `main`, the **Release** workflow builds and, if `package.json` has a new version, publishes `v<version>` with the zip attached. Store listing: [docs/store-listing.md](./docs/store-listing.md).
</details>

## 🗂 Project structure

```text
src/
├── entrypoints/   # background, content scripts, dashboard & popup entry
├── content/       # page tracker, editor reader, in-page card
├── platforms/     # NextWave, LeetCode, HackerRank, CodeChef, Codeforces
├── import/        # Codeforces & LeetCode history import
├── db/            # IndexedDB (Dexie): questions, sessions, drafts, backup
├── core/          # analytics, heatmap, search, notes, export, tracker
├── github/        # auth, sync engine, commit messages, rendering
├── ai/            # optional AI clients (OpenAI-compatible, Anthropic)
├── dashboard/     # React dashboard pages
└── popup/         # toolbar popup
build-tools/       # build-time helpers (license notices in every zip, size budgets)
docs/              # architecture, data model, security, roadmap, privacy, page samples, maintainer guide
tests/             # unit, e2e (Playwright), live GitHub
```

**Stack:** TypeScript · React 19 · WXT · Tailwind CSS 4 · Dexie · Zod · Vitest · Playwright

## 🧭 Status & limitations

- [x] Tracking, capture, library, dashboards, analytics, GitHub sync engine, AI assistant, export
- [x] Privacy policy, store listing and release zip prepared
- [x] Page-sample tool, MIT license, contributing and security guides, optional one-click GitHub sign-in
- [x] v0.3.0: first-run setup, daily goal and reminders, platform stats (LeetCode and Codeforces endpoints verified live), smaller page script
- [x] v0.4.0: desert-sunset redesign, free and local AI providers, "Review without AI" checklist
- [ ] Automatic NextWave question detection (needs real page samples, [you can help](./docs/page-samples.md); manual timer and capture work)
- [ ] Sync verified against github.com itself (tested against a fake GitHub API so far)
- [ ] Chrome Web Store submission

<details>
<summary><b>Known limitations</b></summary>

- Submission results are never scraped from pages. They come from you, Codeforces' public API (every verdict) or LeetCode's public recent-accepted list (accepted only).
- LeetCode exposes only the last 20 accepted submissions publicly: no code, failures or attempt counts.
- The AI assistant is tested with stubbed APIs (Anthropic and Groq shapes), not with real keys; answers can be wrong and are always labelled. Free-tier limits and data terms are set by each provider and can change.
- Ollama blocks requests from extensions unless you start it with `OLLAMA_ORIGINS=chrome-extension://*`; LM Studio needs its "Enable CORS" switch on.
- Time is an estimate of active time, labelled as such.
- Platform stats exist only for LeetCode and Codeforces: NextWave, HackerRank and CodeChef expose no public profile data konteyCodey can read.
- Goal history checks past days against your current goal.
- Revision reminders are tested with a stand-in notifications API; Chrome's real permission prompt cannot be accepted in automated tests.

Full detail: [docs/06-roadmap.md](./docs/06-roadmap.md).
</details>

## 🔒 Privacy

No analytics, no servers. The extension sees only the five platform domains; GitHub access and notifications are optional permissions added only when you connect GitHub or turn on reminders. Requests never carry your browser cookies. The AI assistant contacts the provider you chose (or a server on your own computer) only when you press Send; a local or custom address needs your permission for that one host first. Uninstalling deletes local data, so export a backup first. Full policy: [docs/PRIVACY.md](./docs/PRIVACY.md) · Security: [docs/05-security.md](./docs/05-security.md).

## 🤝 Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](./CONTRIBUTING.md) first: the rules that keep the record trustworthy (no guessed selectors, no made-up numbers, no tracking) apply to every change.

- **Bug or idea**: [open an issue](https://github.com/MAYANKKONTEY/Konteycodey/issues/new/choose).
- **Help with a platform**: [save page samples](./docs/page-samples.md) and share them privately. Never attach them to a public issue.
- **Security problem**: report it privately ([SECURITY.md](./SECURITY.md)).
- **Running your own copy for many users**: [maintainer guide](./docs/maintainer.md) (one-click GitHub sign-in, releases, counting users without tracking).

## 📄 License

[MIT](./LICENSE): free to use, modify and share. Every release zip carries `LICENSE.txt` and `THIRD_PARTY_NOTICES.txt` (the licenses of the libraries inside it). Forking? Change `PROJECT_URL` in `src/core/project.ts` so the in-app guide links point to your copy.

<div align="center">
<sub>Built by <a href="https://github.com/MAYANKKONTEY">Mayank Kontey</a> · <a href="https://www.linkedin.com/in/mayank-kontey-312770370/">LinkedIn</a></sub>
</div>
