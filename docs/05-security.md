# 05 · Authentication, security and privacy

Phase 0 deliverable 6.

## GitHub authentication (Phase 3)

### What is implemented

Three ways to sign in, all without a backend and without any client secret:

1. **Sign in with GitHub** (shown first, only in builds that include the project's shared GitHub App): the user installs that App on their record repository and signs in with the device flow. The App's client ID and slug are public values, set at build time from repository variables (`KONTEYCODEY_APP_CLIENT_ID`, `KONTEYCODEY_APP_SLUG`; docs/maintainer.md). No secret or private key is created for it. Builds without the variables, such as forks and local builds, do not show this option.
2. **Fine-grained personal access token**: one repository, Contents read/write. Nothing to register; the token expires when you choose.
3. **Device flow with your own GitHub App**: you register an App (Device Flow on, Contents read/write), install it on your record repository and paste its public client ID.

Device-flow tokens expire after 8 hours and are renewed with the refresh token (no secret needed for device-flow tokens). A shared App means trusting its owner not to change its permissions: GitHub asks every installer to approve any new permission before it applies. The comparison below is the original analysis.

### Options considered

| Option | Client secret needed | Repo access | Backend | Verdict |
|---|---|---|---|---|
| **GitHub App + device flow** | No | Only repos where the App is installed, and only the permissions the App has | None | **Use this** |
| GitHub App/OAuth App + web flow via `chrome.identity` | Yes, for the code exchange | App: scoped. OAuth App: broad `repo` scope | Small token-exchange server | Only if device flow is ever disabled |
| Fine-grained personal access token pasted in Settings | No | One repo, Contents read/write | None | Fallback for people who do not want an App |

Facts behind this, from GitHub's docs (read 2026-12-08):

- GitHub Apps can use the device flow once **Enable Device Flow** is switched on in the App settings; the device-code and token requests take only the `client_id`. No client secret.
- User access tokens expire after **8 hours**; refresh tokens after **6 months**. Refreshing needs the client secret *unless the token came from the device flow*.
- A GitHub App user token "only has permissions that both the user and the app have", and only reaches resources both can access.
- From **5 January 2027**, newly registered GitHub Apps and OAuth apps only support expiring user tokens. The design assumes expiring tokens anyway.

### Flow

1. On the GitHub page, **Allow GitHub access** asks Chrome for `https://api.github.com/*` and `https://github.com/*` as **optional** host permissions, so they are not requested at install.
2. Token: the pasted token is checked with `GET /user`. Device flow: `POST https://github.com/login/device/code` with the public `client_id`; the dashboard shows the one-time code and a link to `github.com/login/device`, then polls `POST https://github.com/login/oauth/access_token`, respecting `interval` and `slow_down`.
3. You pick a repository (or create one, if the token may), a branch and an optional folder. `GET /repos/{owner}/{repo}` checks that the token can push; nothing is written until you press **Connect and sync**.
4. The token is stored (below) and the first sync runs.

### App permissions

- Repository → **Contents: read and write** (files and commits).
- Repository → **Metadata: read** (mandatory for every App).
- Nothing else. Install the App on **only** your data repository. You create that repository on GitHub yourself; that avoids giving the App administration rights.

The `client_id` is public and may live in the source. There is no client secret anywhere in the extension.

### Token storage

| Token | Where | Why |
|---|---|---|
| Access token, refresh token, expiries | A `secrets` table in the extension's own IndexedDB | Content scripts run in the page's origin and cannot read it. `chrome.storage.local` is readable by content scripts, so tokens never go there (only non-secret preferences live there). |

Tokens are not encrypted at rest. A key stored next to them would add nothing; anyone who can read your Chrome profile can read them. The protections that matter are scope (one repo, contents only) and expiry (8 h).

**Disconnect** deletes the token and connection settings locally, removes the optional GitHub host permissions, and links to the page where you revoke the token on GitHub (fine-grained tokens, or Authorized GitHub Apps). Revoking through the API needs the client secret, so the extension cannot do it without a server; the UI says so. Requests to GitHub are sent with `credentials: 'omit'`, so your github.com browser session is never used.

## Page samples

The popup can save a cleaned copy of the current page ([page-samples.md](page-samples.md)) so platform support can be built from real page structure.

- Only on the user's click, only on the five supported sites, never on pages that look like exams or assessments (same rule as the tracker).
- The page is copied into a document with no browsing context, so nothing in the copy loads or runs. The live page is only read.
- Removed: scripts, styles, stylesheets, frames, objects, media, templates, comments, meta tags (except charset and viewport), inline event handlers, image sources, hidden inputs, input values and text-area contents.
- Hidden: e-mail addresses, Indian phone numbers, JWTs, long opaque tokens and base64 blobs (UUIDs are kept, as question ids), secret-looking URL parameter values (`token`, `key`, `session`, `code`, `email`…), and every word the user lists (their name, roll number), case-insensitively. Patterns run before the word list, so an e-mail containing a hidden name goes whole.
- The file goes to the user's Downloads folder through a local `blob:` link. konteyCodey keeps no copy and sends it nowhere. The guide tells people to check it and share it only privately.
- Limits: the cleaner cannot know every personal detail a page shows (for example a classmate's name in a leaderboard), hence the check step. Open shadow roots and frames are not copied; the header says how many were left out.

## Optional AI assistant (a provider you choose)

Off by default. The rest of konteyCodey never needs it: each question also has a **Review without AI** checklist (`src/core/self-review.ts`), built only from the user's own records, with no network access.

**Providers** (`src/core/ai-providers.ts`):

| Provider | Address | Key | Browser permission |
|---|---|---|---|
| Groq, Google Gemini (OpenAI-compatible endpoint), OpenRouter | fixed HTTPS address | the user's own (free tiers exist; limits and data terms are the provider's) | none: each answered a CORS preflight from a `chrome-extension://` origin when checked on 2026-12-11 |
| Ollama, LM Studio (on the user's computer) | `http://localhost:…` by default, editable | none | optional `http://localhost/*` or `http://127.0.0.1/*`, requested from the user's click |
| Any other OpenAI-compatible API | typed by the user | optional | optional permission for **that one origin**, requested from the user's click |
| Claude (Anthropic) | `https://api.anthropic.com` | the user's own (paid) | none |

- **Addresses**: `checkBaseUrl` accepts `https://` anywhere and plain `http://` only for `localhost` / `127.0.0.1` (traffic stays on the machine). It rejects user names, passwords, query strings and fragments. Saved addresses are used only for providers whose address can change; a stored address for Groq, Gemini, OpenRouter or Anthropic is ignored.
- **Optional host permissions**: the manifest lists `http://localhost/*`, `http://127.0.0.1/*` and `https://*/*` as **optional**. Nothing is granted at install. A grant is requested one origin at a time (`https://llm.example.com/*`), only when the user presses **Allow and check** next to an address they typed, and Chrome shows its own prompt. Content scripts never get these hosts. **Delete everything** removes every granted origin that is not a supported platform or GitHub.
- **Ollama** refuses `chrome-extension://` origins by default (its built-in allowed origins cover localhost, `app://`, `file://`, `tauri://` and VS Code webviews). The user must set `OLLAMA_ORIGINS=chrome-extension://*`; Settings and the 403 error message say so. LM Studio needs its *Enable CORS* switch.
- **Key storage**: one key per provider, in the same `secrets` table as the GitHub token (extension IndexedDB, unreadable by content scripts), never in `chrome.storage`, settings, backups, exports or GitHub. Settings shows only the last four characters. **Remove key** and **Delete everything** delete it. Like the GitHub token it is not encrypted at rest, for the same reason.
- **Where requests go**: from the dashboard page directly to the chosen address. No konteyCodey server. OpenAI-compatible requests (`src/ai/openai.ts`) use `fetch` with `credentials: 'omit'`, `referrerPolicy: 'no-referrer'`, a 120-second timeout, and the key only as `Authorization: Bearer` (no header at all without a key). Claude requests use the official `@anthropic-ai/sdk`, loaded only when Claude is the provider. Checking a key lists models (`GET /models`) and generates no text.
- **What is sent**: only after you press **Send**, and the exact request (instructions and message) can be previewed first, together with the host, model and cost note it goes to. For a question: title, platform, subject, difficulty, topics, URL, the stored statement (if any), the solution you choose, a count of attempts by result with platform verdicts (no attempt code), and your notes **only if you tick the box**. For the weekly review: totals, topic names with their success rates, and mistake-pattern labels — no titles, code, statements or notes. Long fields are capped and the cut is marked.
- **Prompt injection**: pasted platform text and your code are placed inside tags, the instructions say that this material never changes them, and any occurrence of those tag names inside the material is escaped so it cannot close its section.
- **Answers**: rendered with the same text-only Markdown renderer as notes (no HTML, `http(s)` links only), always under an *AI-generated* label naming the provider and model that wrote it and the date, kept in `aiResults`, never merged into your notes and never synced. A leading `<think>…</think>` block from local reasoning models is dropped. Suggested code becomes a solution only if you press *Save code as AI-generated solution*; it is then stored and published as AI-written (`<lang>.ai-<n>.<ext>`). Nothing in an answer is executed.
- **Errors**: provider error text is shown cut to 300 characters; 401/403, 404, 402/429, 5xx and network failures each get a specific message.
- **Declines**: a refusal (Claude's `refusal` stop reason; `content_filter` or a `refusal` field from OpenAI-compatible APIs) is shown as declined and nothing from it is kept. Claude requests to Opus and Sonnet opt into Anthropic's server-side fallback (`fallbacks: "default"`, beta `server-side-fallback-2026-07-01`), so a request a safety classifier declines is retried on Anthropic's recommended fallback model; the answer then names that model. Haiku has no server-side fallback.
- **Cost**: free tiers are rate-limited by each provider; Claude is billed to your Anthropic account. Settings shows each provider's cost note and a link to create a key.
- **Upgrade**: users who had turned the assistant on or saved an Anthropic key before 0.4 stay on Claude (`src/background/migrate.ts`); everyone else starts on Groq, with the assistant still off.

## Extension security

- **Permissions**: `unlimitedStorage`, `storage` (non-secret preferences), `alarms` (sync and maintenance timers), host permissions for exactly `learning.ccbp.in`, `leetcode.com`, `www.hackerrank.com`, `www.codechef.com`, `codeforces.com`, **optional** `api.github.com` / `github.com` requested only when you connect, **optional** `notifications` requested only when you turn on revision reminders (and given back when you turn them off), and **optional** AI addresses (`http://localhost/*`, `http://127.0.0.1/*`, `https://*/*`) requested one origin at a time only for a local server or custom AI address you enter. No `tabs`, no `<all_urls>`, no `cookies`, no `webRequest`, no `scripting`. An E2E test asserts this, checks that content scripts match only those hosts, and checks that the popup cannot see an unsupported site's title.
- **Manifest V3 CSP**: no remote code, no `eval`, no inline scripts.
- **Messages**: the background worker accepts content messages only from its own content scripts (`sender.id`) in a tab on a supported `https` host (`sender.url`), and extension-page messages only from its own pages. Every payload is validated with zod and size-capped (code ≤ 1 MB). The captured page URL is taken from `sender.url`, not from the message.
- **Rendering**: React text rendering only; no `dangerouslySetInnerHTML`. HTML descriptions from platform APIs are converted to plain text (`src/core/html.ts`, no DOM parsing). External links open only for `http(s)` URLs (blocks `javascript:` URLs from imported files). The in-page pill is built with DOM APIs in a closed shadow root.
- **Exports**: CSV cells starting with `=`, `+`, `-`, `@`, tab or CR are prefixed with `'` so a spreadsheet never evaluates them. Markdown exports fence code with a fence longer than any backtick run in it.
- **Captured code is never executed.**
- **Content scripts** measure time from input *events* (that input happened, never which keys) plus visibility and focus. Code is read only when you press **Save**, through the editor's public read API (Monaco, CodeMirror 5, Ace) in a small main-world bridge that answers a nonce-tagged request with the text. They never read password fields, cookies or the site's storage, and never click, type or submit.
- **Platform APIs**: question details and imports use public endpoints with `credentials: 'omit'` (your platform login is never used): LeetCode GraphQL, HackerRank and CodeChef problem JSON, Codeforces `user.status`, `user.info` and `user.rating`. Requests are made only when you open the capture form for a recognised question, press Import or open Platform stats (at most once per six hours per handle unless you press Refresh), and Codeforces requests are two seconds apart. Only rating fields are kept from `user.info`; its names, location, organisation and photo URLs are dropped.
- **Assessments**: inactive on exam/assessment routes by default (see 01-feasibility.md, R2).
- **Dependencies**: six code packages (`react`, `react-dom`, `dexie`, `dexie-react-hooks`, `zod`, and `@anthropic-ai/sdk`, which is bundled as a separate chunk loaded only when Claude is the AI provider) and two font packages (`@fontsource/amatic-sc`, `@fontsource-variable/pixelify-sans`, OFL-licensed; their woff2 files are bundled, so no font is fetched from the web); versions pinned by `package-lock.json`.

## Privacy

- No analytics, no telemetry, no servers.
- Data stays in this browser until you connect GitHub, and then goes only to the repository you choose.
- If you turn on the AI assistant, a request goes to the provider you chose (or a server on your own computer) only when you press Send, with what the preview showed. Each provider's handling of API data is governed by your agreement with it; some free tiers (Google's, for example) may use requests to improve the provider's products.
- Notes are synced to your record repository unless you turn that off; for a public repository the option starts off and warns (04-github.md §1). Problem statements are not published unless you turn that on. The portfolio README contains aggregate numbers and links to your question folders, not notes.
- Export, import and delete-all are available in Settings. A backup file contains your private notes; treat it like a personal document.
