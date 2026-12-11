# Maintainer guide

How to run konteyCodey as an open-source project with many users: one-click GitHub sign-in, releases, counting users without tracking anyone, and what changes (and does not) at 1,000 users.

## Why 1,000 users costs nothing to run

konteyCodey has no server. Each user's library lives in their own browser, and their record lives in their own GitHub repository.

| Part | Who pays or carries the load | What grows with users |
|---|---|---|
| Library and analytics | Each user's browser (IndexedDB) | Nothing on your side |
| GitHub sync | Each user's own GitHub account and token. GitHub's API limits are per user. | Nothing on your side |
| Platform results (LeetCode, Codeforces…) | Each user's browser, calling the platform's public data, rate-limited in the extension | Nothing on your side |
| AI assistant | Each user's own key for the provider they choose (free Groq, Gemini or OpenRouter keys, a local server, or Anthropic) | Nothing on your side |
| Downloads | GitHub Releases, or the Chrome Web Store | Free |

What does grow: issues and questions, and keeping platform support working when a site changes its pages. The [contributing guide](../CONTRIBUTING.md) and the [page-sample tool](page-samples.md) exist so users can help with both.

## One-click GitHub sign-in (shared GitHub App)

Without this, every user has to create a fine-grained token by hand, which loses many people. With it, they click **Sign in with GitHub**, enter a code, and install the app on their repository.

A GitHub App needs no server for this. konteyCodey uses GitHub's device flow, which needs only the app's **client ID**. The client ID is public. No client secret or private key is created, stored or shipped. Tokens from the device flow can be refreshed without a secret.

### 1. Register the app (once, about 5 minutes)

1. On GitHub: your profile picture → **Settings** → **Developer settings** → **GitHub Apps** → **New GitHub App**.
2. **GitHub App name**: for example `konteyCodey`. If that is taken, try `konteycodey-sync`. Names are unique across GitHub. The app's address (its *slug*) comes from this name.
3. **Homepage URL**: `https://github.com/MAYANKKONTEY/Konteycodey`
4. **Callback URL**: leave empty.
5. Tick **Enable Device Flow**.
6. **Webhook**: untick **Active**. konteyCodey has no server to receive webhooks.
7. **Permissions → Repository permissions → Contents: Read and write.** Leave every other permission at *No access*. GitHub adds *Metadata: Read-only* by itself.
8. **Where can this GitHub App be installed?** → **Any account**, so other people can install it.
9. Click **Create GitHub App**.
10. On the app's page, copy the **Client ID** (it starts with `Iv`). Do **not** generate a client secret or a private key. konteyCodey does not need them.
11. Note the app's public address, `https://github.com/apps/<slug>`. The slug is the last part.

### 2. Put the two public values into the release build

In the Konteycodey repository: **Settings** → **Secrets and variables** → **Actions** → **Variables** tab → **New repository variable**:

| Name | Value |
|---|---|
| `KONTEYCODEY_APP_CLIENT_ID` | the client ID from step 10 |
| `KONTEYCODEY_APP_SLUG` | the slug from step 11 |

Use **Variables**, not Secrets. These values are public and appear in the built extension.

### 3. Release

Raise `version` in `package.json`, merge to `main`, and the [Release workflow](../.github/workflows/release.yml) builds a zip with **Sign in with GitHub** in it. Builds without the variables, such as a fork or a local `npm run build`, still offer the token and own-app options.

To build locally with the shared app:

```bash
WXT_GITHUB_APP_CLIENT_ID=Iv23li... WXT_GITHUB_APP_SLUG=konteycodey npm run zip
```

### What users see

Dashboard → **GitHub** → **Allow GitHub access** → **Sign in with GitHub (recommended)**:

1. Create a repository for the record, or reuse one.
2. **Install konteyCodey's GitHub App** → *Only select repositories* → that repository.
3. **Get sign-in code** → enter it on github.com → choose the repository.

The app can read and write files only in repositories the user installed it on. Users can remove it any time on GitHub: **Settings → Applications → Installed GitHub Apps**.

> **Not yet checked against github.com.** The device-flow code is unit-tested with recorded responses. The shared app has not been run end to end, because it does not exist until you register it. After step 3, connect once with your own account and sync one question before announcing it.

## Counting users without tracking anyone

konteyCodey's [privacy policy](PRIVACY.md) and store listing say it collects nothing. Keep it that way: no analytics, no "anonymous" pings. These numbers need no code in the extension:

| Number | Where to see it | What it means |
|---|---|---|
| Release downloads | README badge, or `gh api repos/MAYANKKONTEY/Konteycodey/releases --jq '.[] \| [.tag_name, (.assets[] \| .download_count)] \| @tsv'` | Zip downloads per version. One person can download several times. Not active users. |
| Chrome Web Store users | Developer Dashboard → your item → **Analytics** (and the user count on the public listing) | Chrome's own count of installs that check for updates. The best "active users" number. Only after store publication. |
| GitHub App installations | The app's settings on GitHub. Or the REST API `GET /app/installations`, which needs a private key: generate one only for this, keep it on your own computer, delete it after. | People who connected GitHub with one-click sign-in |
| Stars, forks, traffic | Repository → **Insights** → **Traffic** (last 14 days) | Interest, not use |

## Getting to 1,000 users

1. **Publish on the Chrome Web Store.** Loading an unpacked zip needs Developer mode, shows a warning on every Chrome start, and never updates by itself. Store installs update automatically.
   - Register a developer account at the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole). There is a one-time registration fee.
   - Upload the zip from the latest release. Fill in the listing and privacy answers from [store-listing.md](store-listing.md).
   - Review takes days, sometimes longer.
   - Each later release: raise the version, merge, then upload that release's zip.
2. **Turn on one-click GitHub sign-in** (above).
3. **Finish NextWave detection.** Most of the audience is on NextWave. It needs [page samples](page-samples.md), starting with your own.
4. **Turn on GitHub's safety features** for the repository: **Settings → Code security** → *Private vulnerability reporting*, *Dependabot alerts* and *Dependabot security updates*. [SECURITY.md](../SECURITY.md) points reporters to private reporting.
5. **Share it** where your audience is: your NextWave batch, college groups, LinkedIn. The install section in the README is written for people who do not code.

## Receiving page samples

Samples contain real page structure and can still contain personal details the cleaner did not know about. Handle them like personal data:

- Accept them only in a private repository shared with you, never in public issues. The [Platform support form](../.github/ISSUE_TEMPLATE/platform_support.yml) asks people not to attach them.
- Before committing a sample as a test fixture, search it again for names, roll numbers and ids. Commit it only with the contributor's agreement.
- Build from the samples, test against them, then test on the live site before calling support working.
