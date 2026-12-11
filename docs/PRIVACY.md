# konteyCodey privacy policy

Effective 9 December 2026. Applies to the konteyCodey browser extension.

konteyCodey is a personal practice tracker. It has **no servers, no accounts, no analytics and no telemetry**. The developer receives none of your data.

## What the extension handles, and where it stays

| Data | When | Where it is kept |
|---|---|---|
| Questions you save: title, URL, platform, subject, topics, difficulty, status, dates, your code, your notes, attempts | When you save or edit a question, import your public history, or (in automatic mode) after the platform's public data confirms an accepted submission | In the extension's own storage (IndexedDB) in this browser profile |
| Active time on recognised question pages | While a supported question page is visible, focused and you interacted recently. Only *that* input happened is recorded, never which keys | Same local storage |
| Your Codeforces handle / LeetCode username | If you enter them for imports or result detection | Local settings |
| GitHub access token | If you connect GitHub | Local extension storage only |
| AI API keys (one per provider) | If you turn on the optional AI assistant and add a key | Local extension storage only |
| AI provider, model and address choices | When you choose them in Settings | Local settings |
| Answers from the AI assistant | When you press Send | Local extension storage |
| Daily goal, reminder time, setup choices | When you set them | Local settings |
| Platform profile numbers (LeetCode: solved counts, ranking, contest rating; Codeforces: rating, rank, rating history) | When the Platform stats page fetches them for the handle you entered | Local extension storage, replaced on each refresh. Codeforces also returns names, city, organisation and photos; those are dropped and never stored |
| Page samples (a cleaned copy of the page you are on) | Only when you click **Save cleaned sample** in the popup | A file in your Downloads folder. The extension keeps no copy and sends it nowhere; you decide whether to share it |

The extension can see only these sites: `learning.ccbp.in`, `leetcode.com`, `www.hackerrank.com`, `www.codechef.com`, `codeforces.com`. It cannot see any other site you visit. It never reads passwords, cookies, form fields or the site's own storage, and never types, clicks or submits anything for you. Pages that look like exams or assessments are not tracked.

## What leaves your browser, and only when

- **Coding platforms** — public question details, your public submission history and public profile numbers, requested without your login cookies, when you open the capture form for a recognised question, press Import, open the Platform stats page, or have result detection on while you are on a question page.
- **GitHub** — only if you connect it: your saved questions, code, notes (unless you turn notes off) and activity summaries are committed to **the one repository you choose**, using the token you provide. Nothing is sent to GitHub otherwise.
- **The AI provider you choose** — only if you turn on the AI assistant and press **Send**: the request you can preview on screen (question details, the code you chose, and your notes only if you tick the box; or, for the weekly review, aggregate numbers only). It goes to the one provider you picked: Groq, Google Gemini, OpenRouter, Anthropic (Claude), another API address you entered, or a server on your own computer (Ollama, LM Studio), in which case it does not leave your machine. The provider processes it under your own agreement with it; some free tiers (Google's, for example) may use requests to improve the provider's products. Checking a key sends only the key, to list the provider's models.

All requests use HTTPS, except to an AI server on your own computer (`localhost`), which never leaves the machine. Nothing is sold, shared with or sent to the developer or any other party.

## Your control

- **Export**: Settings → Export backup (JSON), CSV or Markdown, at any time.
- **Delete**: delete single questions, remove an AI key, disconnect GitHub (removes the token), or Settings → Delete everything (removes all local data, tokens and keys, and gives back any AI address permissions). Uninstalling the extension also deletes its local data.
- **GitHub**: data already committed to your repository is in your GitHub account; manage or delete it there. Revoke the token on GitHub when you disconnect.
- **Turn things off**: time tracking, the page card, result detection, GitHub sync, revision reminders and the AI assistant each have their own switch.
- **Reminders**: shown by Chrome on your computer, computed from local data. Turning them off also gives back the notifications permission.

## Children

konteyCodey is a general-audience developer tool and does not knowingly collect information from children.

## Changes

Changes to this policy are published in this file in the project repository, with a new effective date.

## Contact

Open an issue at <https://github.com/MAYANKKONTEY/Konteycodey/issues>. For security problems, report privately as described in [SECURITY.md](../SECURITY.md).
