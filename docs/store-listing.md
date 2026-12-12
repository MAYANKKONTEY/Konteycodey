# Chrome Web Store listing (draft)

Text and answers for the Chrome Web Store developer dashboard. Nothing here has been submitted. Check each answer against the form's current wording when you submit; the facts behind each one are in 05-security.md.

## Package

```bash
npm run zip
```

Upload `.output/konteycodey-<version>-chrome.zip`. Bump `version` in `package.json` before each upload.

## Store listing

**Name**: konteyCodey

**Summary** (132 characters max):

> Track your coding practice on NextWave, LeetCode, HackerRank, CodeChef and Codeforces, and keep the record on your own GitHub.

**Category**: Developer Tools (alternative: Education)

**Language**: English

**Description**:

> konteyCodey keeps a record of the coding questions you practise, in a library you own.
>
> • Save questions from LeetCode, HackerRank, CodeChef, Codeforces and NextWave with your code, attempts and notes. The original submission is never changed; later versions are kept as revisions.
> • Active-time tracking on question pages, counted only while the page is visible and you are working. Exam and assessment pages are never tracked.
> • Submission results from the platforms' public data (Codeforces: every verdict; LeetCode: accepted), and imports of your public history.
> • Learning notes with guided prompts: what went wrong, why the first approach failed, the correct approach, what you learned.
> • Dashboards: activity calendar, breakdowns by platform, subject, topic, language and difficulty, weak and strong topics, recurring mistakes, and a spaced-revision queue.
> • A daily goal (questions or active minutes) with progress in the toolbar, your last seven days, and an optional once-a-day reminder when revisions are due.
> • Platform stats: what LeetCode and Codeforces report about your public profile (solved by difficulty, contest rating, rating history), labelled with where each number came from.
> • Optional GitHub sync: one meaningful commit per change to a repository you choose, plus analytics files and a portfolio README. The contribution dashboard shows which commits count on your GitHub graph and why.
> • A "Review without AI" checklist on every question, built only from what you recorded.
> • Optional AI assistant: use a free provider with your own free key (Groq, Google Gemini, OpenRouter's free models), a free model on your own computer (Ollama, LM Studio), any OpenAI-compatible API, or Claude with your Anthropic key. Explain or review your solution, suggest an optimized version, write a weekly review. Off by default; every answer is labelled AI-generated with the provider and model.
>
> Private by design: no servers, no accounts, no analytics. The extension can see only the five supported sites, never reads passwords or cookies, and never types, clicks or submits anything for you. Export or delete everything at any time.

**Screenshots** (1280×800 or 640×400, up to 5): not included. Take them from your own library so they show real data, for example: Overview, a question page with notes, the GitHub contribution dashboard, the popup, the page card on a question.

**Icon**: `public/icon/128.png` (already in the package).

**Official URL / homepage**: https://github.com/MAYANKKONTEY/Konteycodey

**Privacy policy URL**: the public URL of [PRIVACY.md](PRIVACY.md), for example `https://github.com/MAYANKKONTEY/Konteycodey/blob/main/docs/PRIVACY.md` once this branch is merged.

## Privacy practices tab

**Single purpose**:

> Record the user's own coding-practice activity on supported coding platforms (questions, code, attempts, notes, active time) in a local library, with optional sync to the user's own GitHub repository.

**Permission justifications**:

| Permission | Justification |
|---|---|
| `storage` | Saves non-secret preferences (tracking on/off, inactivity threshold) that the content script on question pages must read. |
| `unlimitedStorage` | The question library, code and notes are stored locally in IndexedDB; this keeps the browser from evicting it. |
| `alarms` | Runs the GitHub sync shortly after a change and every 15 minutes (retrying after a failure or offline period), hourly local clean-up (closes stale time-tracking sessions and removes old capture drafts), and the optional daily revision reminder. |
| Host `https://learning.ccbp.in/*`, `https://leetcode.com/*`, `https://www.hackerrank.com/*`, `https://www.codechef.com/*`, `https://codeforces.com/*` | The content script detects question pages and measures active time there; the popup reads the tab URL/title only on these sites; public question details and submission results are fetched from these platforms. |
| Optional host `https://api.github.com/*`, `https://github.com/*` | Requested only when the user connects GitHub, to commit to the repository the user chooses and to sign in with GitHub's device flow. |
| Optional `notifications` | Requested only when the user turns on revision reminders in Settings: at most one notification a day, at the hour the user picks, when revisions are due or the daily goal is not met. Removed again when reminders are turned off. |
| Optional host `http://localhost/*`, `http://127.0.0.1/*`, `https://*/*` | Only for the optional AI assistant, when the user chooses an AI server on their own computer (Ollama, LM Studio) or types another OpenAI-compatible API address. Chrome asks for that **one** origin when the user presses "Allow and check"; nothing is granted at install, content scripts never use these hosts, and "Delete everything" gives the grants back. The built-in cloud providers (Groq, Google Gemini, OpenRouter, Anthropic) need no permission. |

**Remote code**: No. All code is in the package. The optional AI assistant calls the HTTPS API of the provider the user chose (or a server on the user's own computer) for text answers; it does not load or run code from the network. Fonts are bundled.

**Data usage** (what the extension handles; tick what the form asks about after reading its definitions):

| Data type (store's categories) | Handled? | Notes |
|---|---|---|
| Personally identifiable information | Only what you type: platform usernames for imports; your GitHub login after connecting | Stored locally |
| Authentication information | GitHub token and AI API keys, if you add them | Stored locally; each sent only to its own service (GitHub, or the AI provider it belongs to) |
| Website content | Question details and your code on the five supported sites | Stored locally; sent to your GitHub repository if you connect it; sent to the AI provider you chose only when you press Send in the AI assistant |
| User activity | Active time on supported question pages (that input happened, not keystrokes) | Stored locally; daily totals synced to your repository if you connect GitHub |
| Web history | No: only supported question pages are recognised, not browsing history | — |
| Health, financial, location, personal communications | No | — |

**Certifications** (true for this build):

- Data is not sold to third parties.
- Data is not used or transferred for purposes unrelated to the single purpose.
- Data is not used or transferred to determine creditworthiness or for lending.

## Before submitting

- [ ] `npm run typecheck && npm test && npm run test:e2e` pass.
- [ ] One real GitHub sync checked (or `npm run test:live` with your token).
- [ ] Screenshots from your own library.
- [ ] Privacy policy published at a public URL.
- [ ] Version bumped in `package.json`.
