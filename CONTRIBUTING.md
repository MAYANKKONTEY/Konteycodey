# Contributing to konteyCodey

Thanks for helping. konteyCodey is a record people show to others, such as recruiters, so every number and every "detected" label must be true. The rules below keep it that way. They apply to every change.

## Project rules

1. **No guessed integrations.** Never invent DOM selectors, API endpoints, URL patterns or submission mechanisms. Build platform support from the real site: its public API, or [page samples](docs/page-samples.md). Mark anything not checked against the live site as unverified, in code and in docs.
2. **No made-up data.** No sample or placeholder statistics in the product. When something is not known, store `null` and show "unknown".
3. **Never act for the user.** The extension never clicks, types, submits or changes anything on a platform page, including in automatic mode.
4. **Minimum permissions.** Host permissions only for supported platforms. GitHub stays an optional permission. Adding a permission needs a reason in [docs/05-security.md](docs/05-security.md) and in [docs/store-listing.md](docs/store-listing.md).
5. **No tracking.** No analytics, telemetry, error reporting services or "anonymous" usage pings. The only network requests are the platforms' public data, GitHub when connected, and Anthropic when the user presses Send.
6. **No secrets in code.** No client secrets, tokens or keys in the repository or the build. Public values (such as a GitHub App client ID) come from build-time variables.
7. **Exams and assessments are off limits.** Do not track, capture or copy them.
8. **AI stays optional and labelled.** The product must work without it. AI output is always marked as AI-generated and kept apart from the user's own notes.
9. **Sanitize what you render.** Question text and notes from pages are untrusted. Render through the existing safe Markdown and HTML helpers, never `dangerouslySetInnerHTML` with raw input, and never `eval` captured code.

## Development setup

Requirements: Node.js 22+, Chrome or another Chromium browser.

```bash
npm install
```

```bash
npm run dev
```

`npm run dev` opens a browser with the extension loaded and reloads it on changes. To load a build by hand, run `npm run build` and load `.output/chrome-mv3` with **Load unpacked** on `chrome://extensions`.

Before you open a pull request:

```bash
npm run typecheck
```

```bash
npm test
```

```bash
npm run test:e2e
```

End-to-end tests drive the built extension in Chromium. Every platform, GitHub and Anthropic host is blocked in them, and tests serve their own stand-in pages, so no test touches a real site.

## Where things are

| Folder | What |
|---|---|
| `src/core` | Pure logic: data model, analytics, Markdown, settings, page-sample cleaning. No browser APIs. |
| `src/platforms` | One folder per platform: URL analysis, plus public-API clients in `api/`. `hosts.ts` is the single list of allowed sites. |
| `src/content` | Code that runs in platform pages: time tracker, in-page card, editor reader, page sampler. |
| `src/background` | The service worker: validates every message from pages, talks to platform APIs, runs sync. |
| `src/github` | GitHub sign-in, the sync engine, commit messages, contribution tracking. |
| `src/dashboard`, `src/popup`, `src/ui` | The extension's pages and shared components. |
| `src/db` | IndexedDB (Dexie) storage and backups. |
| `tests/unit`, `tests/e2e`, `tests/fixtures` | Vitest unit tests, Playwright tests, recorded API responses. |

Design and decisions: [docs/02-architecture.md](docs/02-architecture.md). Data model: [docs/03-data-model.md](docs/03-data-model.md).

## Adding or fixing a platform

1. Collect evidence first: the platform's public API, or [page samples](docs/page-samples.md) saved with the extension.
2. Put the URL rules in `src/platforms/<platform>/index.ts`, and API clients in `src/platforms/api/`. Set `urlPatternStatus` honestly.
3. A new site needs its host in `src/platforms/hosts.ts`, plus a reason in the security and store-listing docs.
4. Add recorded responses or cleaned samples under `tests/fixtures/`, with unit tests against them. Only commit samples whose owner agreed, after checking them again for personal data.
5. Test on the live site with your own account before calling it working. In the pull request, say what you tested and how.

## Pull requests

- Keep each pull request to one change, with tests.
- Commit messages: a short imperative summary (`Add Codeforces gym support`), then why, if it is not obvious.
- Update the docs the change touches, such as the README, `docs/06-roadmap.md` and the security notes.
- Screenshots for visible changes help review.

## Be kind

Be respectful and patient with other people, especially newcomers. Harassment, insults and personal attacks are not accepted in issues, pull requests or discussions.

## License

By contributing, you agree that your contribution is licensed under the project's [MIT license](LICENSE).
