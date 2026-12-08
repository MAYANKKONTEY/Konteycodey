# konteyCodey

**Solve. Track. Learn. Prove.** A Chrome extension that records your coding practice across NextWave, LeetCode, HackerRank, CodeChef and Codeforces, keeps it in a local library you own, and (from Phase 3) mirrors it to your own GitHub repository.

> Status: **Phase 1 of 8**: local-first manual capture. Automatic capture starts with NextWave in Phase 2. See [docs/06-roadmap.md](docs/06-roadmap.md).

![All questions](docs/screenshots/04-all-questions.png)

## What works today

- **Popup** recognises the five platforms and, on LeetCode / HackerRank / CodeChef / Codeforces, the question from the URL. Shows whether the question is already saved. Other websites are invisible to the extension.
- **Capture form** for any question from any site: URL, title, platform, description, subject, topics, platform and normalized difficulty, company tags, language, code, status, attempts, time, solved date, complexity, learning notes, revision status. Auto-filled values are labelled; anything you leave empty stays unknown.
- **Duplicate detection** by platform question ID, canonical URL, then normalized title, enforced by the database.
- **Question pages** with every stored solution. The original submission is never modified; new versions are stored as revisions.
- **Search and filters** across title, topics, notes, IDs, platform, subject, difficulty, language and status.
- **Backup**: versioned JSON export, non-destructive import, delete-all.
- Dark-first UI with a light theme.

## Install (load unpacked)

Requirements: Node.js 22+, Chrome or another Chromium browser.

```bash
npm install
```

```bash
npm run build
```

Then open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and choose `.output/chrome-mv3`.

For development with auto-reload:

```bash
npm run dev
```

## Tests

```bash
npm test
```

```bash
npm run typecheck
```

End-to-end tests build the extension and drive it in Chromium. First run only: `npx playwright install chromium`.

```bash
npm run test:e2e
```

## Documentation

| Doc | Contents |
|---|---|
| [01-feasibility](docs/01-feasibility.md) | NextWave findings, platform comparison, risks |
| [02-architecture](docs/02-architecture.md) | System design, modules, folder structure, decisions |
| [03-data-model](docs/03-data-model.md) | Records, indexes, duplicate rules, analytics formulas, backup format |
| [04-github](docs/04-github.md) | Data repository layout, sync engine, contribution tracking |
| [05-security](docs/05-security.md) | GitHub auth (App + device flow), token storage, permissions, privacy |
| [06-roadmap](docs/06-roadmap.md) | Phases, Phase 1 acceptance results, next milestones |

## Privacy

No analytics, no servers. The extension only has access to the five platform domains. Your data stays in this browser until you connect GitHub, and then goes only to the repository you pick. Uninstalling the extension deletes its local data, so export a backup from **Settings** first.
