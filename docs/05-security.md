# 05 · Authentication, security and privacy

Phase 0 deliverable 6.

## GitHub authentication (Phase 3)

### Recommendation: a GitHub App using the device flow, no backend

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

1. You click **Connect GitHub**. The extension asks Chrome for `https://github.com/*` and `https://api.github.com/*` as **optional** host permissions at that moment, so they are not requested at install.
2. Extension → `POST https://github.com/login/device/code` with the public `client_id`.
3. The dashboard shows the one-time code and opens `github.com/login/device`.
4. The background worker polls `POST https://github.com/login/oauth/access_token`, respecting `interval` and `slow_down`.
5. Tokens are stored (below). The dashboard lists repositories the App can reach; you pick one and a branch; **Test access** writes nothing and checks read access, then a dry-run tree build.

### App permissions

- Repository → **Contents: read and write** (files and commits).
- Repository → **Metadata: read** (mandatory for every App).
- Nothing else. Install the App on **only** your data repository. You create that repository on GitHub yourself; that avoids giving the App administration rights.

The `client_id` is public and may live in the source. There is no client secret anywhere in the extension.

### Token storage

| Token | Where | Why |
|---|---|---|
| Refresh token, access token, expiry | A `secrets` table in the extension's own IndexedDB | Content scripts run in the page's origin and cannot read it. `chrome.storage.local` is readable by content scripts, so tokens never go there. |
| Access token cache | `chrome.storage.session` (memory only; default access level excludes content scripts) | Avoids repeated IndexedDB reads in the service worker |

Tokens are not encrypted at rest. A key stored next to them would add nothing; anyone who can read your Chrome profile can read them. The protections that matter are scope (one repo, contents only) and expiry (8 h).

**Disconnect** deletes the tokens locally and links to GitHub → Settings → Applications → Authorized GitHub Apps. Revoking a GitHub App token through the API needs the client secret, so the extension cannot do it without a server; this is stated in the UI.

## Extension security

- **Permissions**: `unlimitedStorage` + host permissions for exactly `learning.ccbp.in`, `leetcode.com`, `www.hackerrank.com`, `www.codechef.com`, `codeforces.com`. No `tabs`, no `<all_urls>`, no `cookies`, no `webRequest`. An E2E test asserts this and checks that the popup cannot see an unsupported site's title.
- **Manifest V3 CSP**: no remote code, no `eval`, no inline scripts.
- **Messages (Phase 2)**: the background worker accepts captures only from its own content scripts (`sender.id`), only from supported hosts (`sender.url`), validates every payload with zod and caps sizes (e.g. code ≤ 1 MB).
- **Rendering**: React text rendering only; no `dangerouslySetInnerHTML`. If a platform gives HTML descriptions, they are converted to text or sanitized (DOMPurify) before display. External links open only for `http(s)` URLs (blocks `javascript:` URLs from imported files).
- **Captured code is never executed.**
- **Content scripts (Phase 2)** read only the question and submission containers. They never read password fields, cookies, or the site's local storage, and never click, type or submit.
- **Assessments**: inactive on exam/assessment routes by default (see 01-feasibility.md, R2).
- **Dependencies**: five runtime packages (`react`, `react-dom`, `dexie`, `dexie-react-hooks`, `zod`); versions pinned by `package-lock.json`.

## Privacy

- No analytics, no telemetry, no servers.
- Data stays in this browser until you connect GitHub, and then goes only to the repository you choose.
- Notes and mistakes are synced to your `konteyCodey` repo. In a private repo only you can read them. If the repo is public, konteyCodey asks once whether to sync notes at all (04-github.md §1). The portfolio README (Phase 7) includes only what you mark public.
- Export, import and delete-all are available in Settings. A backup file contains your private notes; treat it like a personal document.
